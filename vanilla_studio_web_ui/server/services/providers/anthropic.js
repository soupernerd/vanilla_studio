/**
 * Anthropic (Claude) Provider
 */

const prompts = require('../prompts');
const projects = require('../projects');
const conversations = require('../conversations');
const responseValidator = require('../response-validator');

// In-memory cache: WebSocket -> active conversation
const activeConversations = new WeakMap();

// Helper: Estimate tokens (char count / 4 is a safe, fast heuristic)
function estimateTokens(text) {
    if (!text) return 0;
    // If it's not a string (e.g. array of content blocks), stringify it roughly
    const str = typeof text === 'string' ? text : JSON.stringify(text);
    return Math.ceil(str.length / 4);
}

function getActiveConversation(ws, projectName, autoCreate = true) {
    // MS-0017: Check if explicitly set to null (e.g., after delete)
    if (activeConversations.has(ws)) {
        const conv = activeConversations.get(ws);
        if (conv === null) {
            // Explicitly cleared - return null, don't auto-create
            return null;
        }
        if (conv) return conv;
    }

    // No entry exists - optionally auto-create
    if (!autoCreate) return null;

    // No conversation in memory - try to load or create one
    let conv;
    if (projectName) {
        conv = conversations.getLatestConversation(projectName);
        if (!conv || isConversationStale(conv)) {
            conv = conversations.createConversation(projectName);
        }
    } else {
        conv = {
            id: 'ephemeral',
            projectName: null,
            startedAt: new Date().toISOString(),
            lastActivity: new Date().toISOString(),
            messages: []
        };
    }
    activeConversations.set(ws, conv);
    return conv;
}

function isConversationStale(conv) {
    const lastActivity = new Date(conv.lastActivity).getTime();
    return (Date.now() - lastActivity) > 60 * 60 * 1000;
}

function setActiveConversation(ws, conversation) {
    activeConversations.set(ws, conversation);
}

function clearHistory(ws, projectName) {
    if (projectName) {
        const conv = conversations.createConversation(projectName);
        activeConversations.set(ws, conv);
        return conv;
    } else {
        const conv = {
            id: 'ephemeral',
            projectName: null,
            startedAt: new Date().toISOString(),
            lastActivity: new Date().toISOString(),
            messages: []
        };
        activeConversations.set(ws, conv);
        return conv;
    }
}

const MODEL_CONFIG = {
    'claude-3-haiku-20240307': {
        name: 'Claude Haiku 3 $0.25/$1.25',
        maxOutput: 4096,
        input: 0.25, output: 1.25, cached: 0.10
    },
    'claude-sonnet-4-20250514': {
        name: 'Claude Sonnet 4 $3/$15',
        maxOutput: 64000,
        input: 3.00, output: 15.00, cached: 0.30
    },
    'claude-opus-4-20250514': {
        name: 'Claude Opus 4 $15/$75',
        maxOutput: 32000,
        input: 15.00, output: 75.00, cached: 0.30
    },
    'claude-opus-4-1-20250805': {
        name: 'Claude Opus 4.1 $15/$75',
        maxOutput: 32000,
        input: 15.00, output: 75.00, cached: 0.30
    },
    'claude-sonnet-4-5-20250929': {
        name: 'Claude Sonnet 4.5 (Smart, Coding) $3/$15',
        maxOutput: 64000,
        input: 3.00, output: 15.00, cached: 0.30
    },
    'claude-haiku-4-5-20251001': {
        name: 'Claude Haiku 4.5 (Fast) $1/$5',
        maxOutput: 64000,
        input: 1.00, output: 5.00, cached: 0.20
    },
    'claude-opus-4-5-20251101': {
        name: 'Claude Opus 4.5 (Premium) $5/$25',
        maxOutput: 64000,
        input: 5.00, output: 25.00, cached: 0.50
    }
};

// Default model to use if none specified or invalid (must be a valid key in MODEL_CONFIG)
const DEFAULT_MODEL = 'claude-sonnet-4-5-20250929';

/**
 * Get available Claude models
 */
async function getModels(apiKey) {
    return Object.entries(MODEL_CONFIG).map(([id, config]) => ({
        id,
        name: config.name
    }));
}

/**
 * Extract command statistics from response text
 * @param {string} text - Full response text
 * @returns {Object} { readOps: number, writeOps: number }
 */
function extractCommandStats(text) {
    if (!text) return { readOps: 0, writeOps: 0 };
    
    let readOps = 0;
    let writeOps = 0;
    
    // Match file-ops command blocks
    const commandBlockPattern = /```(?:studio-command|file-ops|fileops|json)?\s*([\s\S]*?)```/gi;
    const matches = text.matchAll(commandBlockPattern);
    
    for (const match of matches) {
        try {
            const blockContent = match[1].trim();
            // Try to parse as JSON
            const parsed = JSON.parse(blockContent);
            
            // Check for actions array
            const actions = parsed.actions || parsed.ops || (Array.isArray(parsed) ? parsed : []);
            
            actions.forEach(action => {
                const op = (action.op || action.action || '').toLowerCase();
                if (op === 'read') {
                    readOps++;
                } else if (['write', 'create_file', 'patch', 'apply_patch', 'delete', 'rename'].includes(op)) {
                    writeOps++;
                }
            });
        } catch (err) {
            // Not JSON or not a command block, skip
        }
    }
    
    return { readOps, writeOps };
}

/**
 * Stream response from Anthropic
 */
async function streamResponse(userMessage, ws, options = {}) {
    const { projectContext = '', phase = null, projectName = null, model, apiKey } = options;

    if (!apiKey) {
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: 'Anthropic API key not configured. Please add your API key in Settings.'
        }));
        return null;
    }

    try {
        // MS-0017: Clear explicit null state so we create fresh conversation on new message
        if (activeConversations.get(ws) === null) {
            activeConversations.delete(ws);
        }
        const conv = getActiveConversation(ws, projectName);

        // Build separate system blocks for Tiered Caching
        // Tier 1: Static System Instructions (Rarely changes)
        let baseInstructions = prompts.loadSystemPrompt();

        const modePrompt = prompts.getModePrompt(phase);
        if (modePrompt) {
            baseInstructions += `\n\n=== CURRENT MODE: ${phase.toUpperCase()} ===\n${modePrompt}\n=== END MODE ===`;
        }

        // Tier 2: Dynamic Project Context (Changes frequently with file edits)
        let contextBlock = '';
        if (projectContext) {
            contextBlock = `\n\n=== CURRENT PROJECT CONTEXT ===\n${projectContext}\n=== END CONTEXT ===`;
        }

        conversations.addMessage(conv, 'user', userMessage);

        // 1. SETUP ABORT CONTROLLER (Kill switch if user disconnects)
        const controller = new AbortController();
        const onWsClose = () => {
            console.log('Client disconnected, aborting Anthropic request');
            controller.abort();
        };
        ws.once('close', onWsClose);

        // 2. CONTEXT PACKING (Token-based instead of message count)
        const MAX_CONTEXT_TOKENS = 180000; // Leave 20k safety buffer
        // Calculate tokens for both system blocks
        let currentTokens = estimateTokens(baseInstructions) + estimateTokens(contextBlock);

        // Always include the very last message (new user prompt)
        const newMsg = conv.messages[conv.messages.length - 1];
        const newMsgTokens = estimateTokens(newMsg.content);
        currentTokens += newMsgTokens;

        const historyToInclude = [];

        // Iterate backwards from the message BEFORE the new one
        for (let i = conv.messages.length - 2; i >= 0; i--) {
            const msg = conv.messages[i];
            const tokens = estimateTokens(msg.content);

            if (currentTokens + tokens > MAX_CONTEXT_TOKENS) {
                console.log(`Context limit reached. Dropping ${i} older messages.`);
                break;
            }

            currentTokens += tokens;
            historyToInclude.unshift(msg);
        }

        // 3. BUILD & CACHE MESSAGES
        // We want to cache the last "stable" message (the one right before the new user input).
        // This makes the entire history virtually free on the next turn.
        const messagesForAnthropic = historyToInclude.map((m, index) => {
            const isLastInHistory = index === historyToInclude.length - 1;
            const role = m.role === 'assistant' ? 'assistant' : 'user';

            if (Array.isArray(m.content)) {
                return { role, content: m.content };
            }

            // Just return normal message if not the cache target
            if (!isLastInHistory) {
                return { role, content: m.content };
            }

            if (typeof m.content !== 'string' || m.content.trim().length === 0) {
                return { role, content: m.content };
            }

            // For the cache target, we must use the content block structure
            console.log(`Caching history checkpoint at message ${index} (${m.role})`);
            return {
                role,
                content: [
                    {
                        type: 'text',
                        text: m.content,
                        cache_control: { type: 'ephemeral' }
                    }
                ]
            };
        });

        // Add the new message (never cached yet)
        messagesForAnthropic.push({
            role: newMsg.role === 'assistant' ? 'assistant' : 'user',
            content: newMsg.content
        });

        const modelToUse = model || DEFAULT_MODEL;
        const modelSpec = MODEL_CONFIG[modelToUse] || MODEL_CONFIG[DEFAULT_MODEL];

        console.log(`Sending ${messagesForAnthropic.length} messages to Anthropic (model: ${modelToUse}). Context Tokens: ~${currentTokens}/${MAX_CONTEXT_TOKENS}`);

        // Use prompt caching for system prompt (90% cost reduction after first message)
        const systemBlocks = [];
        if (baseInstructions && baseInstructions.trim().length > 0) {
            systemBlocks.push({
                type: "text",
                text: baseInstructions,
                cache_control: { type: "ephemeral" }
            });
        }
        if (contextBlock && contextBlock.trim().length > 0) {
            systemBlocks.push({
                type: "text",
                text: contextBlock,
                cache_control: { type: "ephemeral" }
            });
        }

        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01',
                'anthropic-beta': 'prompt-caching-2024-07-31'  // Enable prompt caching
            },
            body: JSON.stringify({
                model: modelToUse,
                max_tokens: modelSpec.maxOutput,
                // Format system prompt for caching (multi-block tiered caching)
                system: systemBlocks,
                messages: messagesForAnthropic,
                stream: true
            }),
            signal: controller.signal // Bind kill switch
        });

        if (!response.ok) {
            const error = await response.text();
            throw new Error(`Anthropic error: ${response.status} - ${error}`);
        }

        ws.send(JSON.stringify({ type: 'chat_start' }));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullResponse = '';
        let buffer = '';
        let tokenUsage = {
            input_tokens: 0,
            output_tokens: 0,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0
        };

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // Keep incomplete line in buffer

            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const data = line.slice(6);
                    if (data === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(data);

                        // Capture token usage from message_start event
                        if (parsed.type === 'message_start' && parsed.message?.usage) {
                            tokenUsage.input_tokens = parsed.message.usage.input_tokens || 0;
                            tokenUsage.cache_creation_input_tokens = parsed.message.usage.cache_creation_input_tokens || 0;
                            tokenUsage.cache_read_input_tokens = parsed.message.usage.cache_read_input_tokens || 0;
                        }

                        // Capture output tokens from message_delta event
                        if (parsed.type === 'message_delta' && parsed.usage) {
                            tokenUsage.output_tokens = parsed.usage.output_tokens || 0;
                        }

                        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
                            fullResponse += parsed.delta.text;
                            ws.send(JSON.stringify({
                                type: 'chat_chunk',
                                content: parsed.delta.text
                            }));
                        }
                    } catch (e) { }
                }
            }
        }

        conversations.addMessage(conv, 'assistant', fullResponse);

        if (projectName && conv.id !== 'ephemeral') {
            conversations.saveConversation(projectName, conv);
        }

        // Calculate costs (Anthropic pricing January 2025 per MTok)
        const modelPricing = MODEL_CONFIG[modelToUse] || MODEL_CONFIG[DEFAULT_MODEL];

        // Cost calculation (per million tokens)
        const inputCost = (tokenUsage.input_tokens / 1000000) * modelPricing.input;
        const cachedCost = (tokenUsage.cache_read_input_tokens / 1000000) * modelPricing.cached;
        const outputCost = (tokenUsage.output_tokens / 1000000) * modelPricing.output;
        const totalCost = inputCost + cachedCost + outputCost;

        // Calculate savings from caching
        const savingsFromCache = (tokenUsage.cache_read_input_tokens / 1000000) * (modelPricing.input - modelPricing.cached);

        // Log token usage
        console.log(`Token usage: ${tokenUsage.input_tokens} input, ${tokenUsage.output_tokens} output, ${tokenUsage.cache_read_input_tokens} cached | Cost: $${totalCost.toFixed(6)} | Saved: $${savingsFromCache.toFixed(6)}`);

        // Validate response for protocol compliance
        const commandResult = extractCommandStats(fullResponse);
        const validation = responseValidator.validate(fullResponse, commandResult);
        
        if (!validation.valid && validation.violations.length > 0) {
            // Log violations
            validation.violations.forEach(v => {
                responseValidator.logViolation(v, ws._clientId, options.projectName || 'unknown');
            });
            
            // Send warning to client
            ws.send(JSON.stringify({
                type: 'protocol_warning',
                message: `Assistant made ${validation.violations.length} claim(s) without file operations.`,
                details: {
                    violations: validation.violations.length,
                    types: validation.violations.map(v => v.type)
                }
            }));
        }

        ws.send(JSON.stringify({
            type: 'chat_end',
            content: fullResponse,
            tokenUsage: {
                ...tokenUsage,
                cost: totalCost,
                savings: savingsFromCache,
                model: modelToUse
            }
        }));

        // Cleanup listener
        ws.off('close', onWsClose);
        return fullResponse;

    } catch (err) {
        if (err.name === 'AbortError') {
            console.log('Stream aborted by user');
            return null;
        }
        console.error('Anthropic error:', err);
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: `Anthropic API error: ${err.message}`
        }));
        return null;
    }
}

module.exports = {
    name: 'anthropic',
    streamResponse,
    getModels,
    clearHistory,
    getActiveConversation,
    setActiveConversation
};
