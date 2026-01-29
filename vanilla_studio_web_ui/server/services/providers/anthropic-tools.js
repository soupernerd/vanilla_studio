/**
 * Anthropic Provider with Tool Calling (VAN-0034)
 * 
 * This is the new architecture that uses Anthropic's native tool_use
 * instead of parsing JSON from text responses.
 * 
 * Key differences from old provider:
 * 1. Tools are defined in the API request
 * 2. Claude returns structured tool_use blocks
 * 3. We execute tools and return results
 * 4. Claude sees results and can retry/continue
 */

const prompts = require('../prompts');
const projects = require('../projects');
const conversations = require('../conversations');
const fileTools = require('../file-tools');
const responseValidator = require('../response-validator');

// In-memory cache: WebSocket -> active conversation
const activeConversations = new WeakMap();

// VAN-0034: Pending approval requests
const pendingApprovals = new Map();

/**
 * VAN-0034: Wait for user approval of tool operations
 * Returns a promise that resolves when user approves or rejects
 */
function waitForApproval(ws, approvalId, timeoutMs = 60000) {
    return new Promise((resolve) => {
        const cleanup = () => {
            pendingApprovals.delete(approvalId);
            ws.removeListener('message', messageHandler);
            clearTimeout(timer);
        };

        const messageHandler = (data) => {
            try {
                // Handle both string and Buffer data
                const dataStr = typeof data === 'string' ? data : data.toString('utf8');
                const msg = JSON.parse(dataStr);
                if (msg.type === 'tool_approval_response' && msg.approvalId === approvalId) {
                    console.log(`[Tool Mode] Approval received: approved=${msg.approved}`);
                    cleanup();
                    resolve({ approved: msg.approved === true });
                }
            } catch (e) {
                // Ignore parse errors
                console.log(`[Tool Mode] Message parse error in approval handler:`, e.message);
            }
        };

        // Timeout - auto-reject after 60s
        const timer = setTimeout(() => {
            console.log(`[Tool Mode] Approval timeout for ${approvalId}`);
            cleanup();
            resolve({ approved: false, reason: 'timeout' });
        }, timeoutMs);

        pendingApprovals.set(approvalId, { resolve, cleanup });
        ws.on('message', messageHandler);

        console.log(`[Tool Mode] Waiting for approval: ${approvalId}`);
    });
}

// Token estimation (char count / 4)
function estimateTokens(text) {
    if (!text) return 0;
    const str = typeof text === 'string' ? text : JSON.stringify(text);
    return Math.ceil(str.length / 4);
}

function getActiveConversation(ws, projectName, autoCreate = true) {
    // MS-0017: Check if explicitly set to null (e.g., after delete)
    // If null, don't auto-create - let user start new chat naturally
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

    if (projectName) {
        let conv = conversations.getLatestConversation(projectName);
        if (!conv || isConversationStale(conv)) {
            conv = conversations.createConversation(projectName);
        }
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
        maxContext: 200000,
        input: 0.25, output: 1.25, cached: 0.10
    },
    'claude-sonnet-4-20250514': {
        name: 'Claude Sonnet 4 $3/$15',
        maxOutput: 64000,
        maxContext: 200000,
        input: 3.00, output: 15.00, cached: 0.30
    },
    'claude-opus-4-20250514': {
        name: 'Claude Opus 4 $15/$75',
        maxOutput: 32000,
        maxContext: 200000,
        input: 15.00, output: 75.00, cached: 0.30
    },
    'claude-opus-4-1-20250805': {
        name: 'Claude Opus 4.1 $15/$75',
        maxOutput: 32000,
        maxContext: 200000,
        input: 15.00, output: 75.00, cached: 0.30
    },
    'claude-sonnet-4-5-20250929': {
        name: 'Claude Sonnet 4.5 (Smart, Coding) $3/$15',
        maxOutput: 64000,
        maxContext: 200000,
        input: 3.00, output: 15.00, cached: 0.30
    },
    'claude-haiku-4-5-20251001': {
        name: 'Claude Haiku 4.5 (Fast) $1/$5',
        maxOutput: 64000,
        maxContext: 200000,
        input: 1.00, output: 5.00, cached: 0.20
    },
    'claude-opus-4-5-20251101': {
        name: 'Claude Opus 4.5 (Premium) $5/$25',
        maxOutput: 64000,
        maxContext: 200000,
        input: 5.00, output: 25.00, cached: 0.50
    }
};

// MS-0019: Model fallback chain for rate limit scenarios
// When a model hits rate limits, try the next one in the chain
const MODEL_FALLBACK_CHAIN = {
    // Sonnet 4.5 -> Haiku 4.5 -> Haiku 3
    'claude-sonnet-4-5-20250929': 'claude-haiku-4-5-20251001',
    'claude-haiku-4-5-20251001': 'claude-3-haiku-20240307',
    // Opus models -> Sonnet 4.5 -> Haiku
    'claude-opus-4-5-20251101': 'claude-sonnet-4-5-20250929',
    'claude-opus-4-1-20250805': 'claude-sonnet-4-5-20250929',
    'claude-opus-4-20250514': 'claude-sonnet-4-5-20250929',
    // Sonnet 4 -> Haiku 4.5
    'claude-sonnet-4-20250514': 'claude-haiku-4-5-20251001',
    // Haiku 3 has no fallback (cheapest)
    'claude-3-haiku-20240307': null
};

const DEFAULT_MODEL = 'claude-sonnet-4-5-20250929';

async function getModels(apiKey) {
    return Object.entries(MODEL_CONFIG).map(([id, config]) => ({
        id,
        name: config.name
    }));
}

/**
 * Safely send message to WebSocket, handling disconnection
 */
function safeSend(ws, data) {
    if (ws.readyState === 1) { // WebSocket.OPEN
        try {
            ws.send(JSON.stringify(data));
            return true;
        } catch (e) {
            console.error('[Tool Mode] Failed to send message:', e.message);
            return false;
        }
    }
    console.warn('[Tool Mode] WebSocket not open, cannot send:', data.type);
    return false;
}

/**
 * Build tool-aware system prompt
 */
function buildToolSystemPrompt(basePrompt) {
    return `${basePrompt}

=== FILE OPERATIONS (IMPORTANT) ===
You have access to file operation tools. Use them to:
- read_file: Read file contents BEFORE editing
- create_file: Create new files
- write_file: Overwrite existing files completely
- edit_file: Make targeted edits (replace specific text)
- delete_file: Delete files
- rename_file: Rename or move files
- create_folder: Create directories
- list_files: Explore project structure

CRITICAL RULES:
1. ALWAYS use read_file before editing to verify current content
2. Use create_file for NEW files, write_file for EXISTING files
3. For small changes, use edit_file with exact text matching
4. Tool results tell you if operations succeeded or failed
5. If a tool fails, you can adjust and retry
6. NEVER claim you created/edited a file until you see success in tool results

EVIDENCE REQUIREMENT:
- When you list findings or issues, cite the exact file path and relevant lines.
- If you cannot cite evidence from files you read, say it is unknown and do not create issues.

You will receive tool results showing exactly what happened. Use this feedback to ensure accuracy.
=== END FILE OPERATIONS ===`;
}

// ============================================================
// MS-0017: Circuit Breaker Pattern
// Prevents excessive API calls when service is consistently failing
// ============================================================

const circuitBreaker = {
    failures: 0,
    lastFailureTime: null,
    isOpen: false,
    openedAt: null,
    // Configuration
    failureThreshold: 5,      // Open circuit after 5 consecutive failures
    resetTimeMs: 5 * 60 * 1000, // 5 minutes cooldown
    halfOpenMaxTries: 1       // Allow 1 test request when half-open
};

/**
 * Check if circuit breaker allows request
 * Returns: { allowed: boolean, reason?: string }
 */
function checkCircuitBreaker() {
    if (!circuitBreaker.isOpen) {
        return { allowed: true };
    }

    // Check if cooldown period has passed
    const timeSinceOpen = Date.now() - circuitBreaker.openedAt;
    if (timeSinceOpen >= circuitBreaker.resetTimeMs) {
        console.log('[Circuit Breaker] Cooldown elapsed, entering half-open state');
        return { allowed: true, halfOpen: true };
    }

    const remainingMs = circuitBreaker.resetTimeMs - timeSinceOpen;
    const remainingSec = Math.ceil(remainingMs / 1000);
    return {
        allowed: false,
        reason: `Circuit breaker open after ${circuitBreaker.failureThreshold} consecutive failures. Retry in ${remainingSec}s.`
    };
}

/**
 * Record a successful API call - resets circuit breaker
 */
function recordSuccess() {
    if (circuitBreaker.failures > 0 || circuitBreaker.isOpen) {
        console.log('[Circuit Breaker] Success - resetting circuit breaker');
    }
    circuitBreaker.failures = 0;
    circuitBreaker.isOpen = false;
    circuitBreaker.openedAt = null;
    circuitBreaker.lastFailureTime = null;
}

/**
 * Record a failed API call - may trip circuit breaker
 */
function recordFailure() {
    circuitBreaker.failures++;
    circuitBreaker.lastFailureTime = Date.now();

    console.log(`[Circuit Breaker] Failure recorded (${circuitBreaker.failures}/${circuitBreaker.failureThreshold})`);

    if (circuitBreaker.failures >= circuitBreaker.failureThreshold && !circuitBreaker.isOpen) {
        circuitBreaker.isOpen = true;
        circuitBreaker.openedAt = Date.now();
        console.log(`[Circuit Breaker] OPENED - blocking requests for ${circuitBreaker.resetTimeMs / 1000}s`);
    }
}

/**
 * MS-0019: Custom error for rate limit exhaustion - signals that model fallback should be tried
 */
class RateLimitError extends Error {
    constructor(message, model) {
        super(message);
        this.name = 'RateLimitError';
        this.model = model;
    }
}

/**
 * MS-0013: Fetch with exponential backoff and retry on rate limits
 * Implements retry logic for 429 errors with jitter and retry-after header support
 * MS-0019: Throws RateLimitError when all retries exhausted (allows caller to try fallback model)
 */
async function fetchWithRetry(url, options, maxRetries = 3, currentModel = null) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const response = await fetch(url, options);

            // Rate limit detection (429)
            if (response.status === 429) {
                if (attempt === maxRetries - 1) {
                    const errorText = await response.text();
                    // MS-0019: Throw RateLimitError to signal fallback should be tried
                    throw new RateLimitError(`Rate limit exceeded after ${maxRetries} attempts: ${errorText}`, currentModel);
                }

                const retryAfter = response.headers.get('retry-after');
                const baseWaitMs = retryAfter
                    ? parseInt(retryAfter) * 1000
                    : Math.min(1000 * Math.pow(2, attempt), 30000);

                const jitter = baseWaitMs * 0.25 * (Math.random() - 0.5);
                const waitMs = Math.floor(baseWaitMs + jitter);

                console.log(`[Rate Limit] Attempt ${attempt + 1}/${maxRetries} failed. Waiting ${waitMs}ms before retry...`);
                await new Promise(resolve => setTimeout(resolve, waitMs));
                continue;
            }

            // Auth failures (401/403) - MS-0016
            if (response.status === 401 || response.status === 403) {
                const errorText = await response.text();
                throw new Error(`Authentication failed. Please check your API key. Details: ${errorText}`);
            }

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Anthropic error: ${response.status} - ${errorText}`);
            }

            return response;

        } catch (err) {
            if (err.name === 'AbortError') {
                throw err;
            }

            if (attempt === maxRetries - 1) {
                throw err;
            }

            const waitMs = Math.min(1000 * Math.pow(2, attempt), 10000);
            console.log(`[Network Error] Attempt ${attempt + 1}/${maxRetries} failed: ${err.message}. Retrying in ${waitMs}ms...`);
            await new Promise(resolve => setTimeout(resolve, waitMs));
        }
    }
    // Safety net: should never reach here, but throw if we do
    throw new Error('fetchWithRetry exhausted all attempts without success or explicit error');
}

/**
 * Stream response with tool calling support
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

    // MS-0017: Check circuit breaker before making API call
    const circuitStatus = checkCircuitBreaker();
    if (!circuitStatus.allowed) {
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: circuitStatus.reason
        }));
        return null;
    }

    try {
        // MS-0017: When user sends a message, auto-create is appropriate
        // Clear any explicit null state so we create fresh conversation
        if (activeConversations.get(ws) === null) {
            activeConversations.delete(ws);
        }
        const conv = getActiveConversation(ws, projectName);

        // Build system prompt with tool guidance
        let baseInstructions = prompts.loadSystemPrompt();
        baseInstructions = buildToolSystemPrompt(baseInstructions);

        const modePrompt = prompts.getModePrompt(phase);
        if (modePrompt) {
            baseInstructions += `\n\n=== CURRENT MODE: ${phase.toUpperCase()} ===\n${modePrompt}\n=== END MODE ===`;
        }

        let contextBlock = '';
        if (projectContext) {
            contextBlock = `\n\n=== CURRENT PROJECT CONTEXT ===\n${projectContext}\n=== END CONTEXT ===`;
        }

        conversations.addMessage(conv, 'user', userMessage);

        // Setup abort controller
        const controller = new AbortController();
        const onWsClose = () => {
            console.log('Client disconnected, aborting Anthropic request');
            controller.abort();
        };
        ws.once('close', onWsClose);

        // MS-0021: Get model spec early for context limits
        const modelToUse = model || DEFAULT_MODEL;
        const modelSpec = MODEL_CONFIG[modelToUse] || MODEL_CONFIG[DEFAULT_MODEL];
        const MAX_CONTEXT_TOKENS = modelSpec.maxContext || 200000;

        // MS-0020: Smart context pruning - preserve important messages
        // Priority: 1) First user message (intent), 2) Tool results, 3) Recent messages

        // Calculate base token usage
        let currentTokens = estimateTokens(baseInstructions) + estimateTokens(contextBlock);
        const newMsg = conv.messages[conv.messages.length - 1];
        currentTokens += estimateTokens(newMsg.content);

        const historyToInclude = [];
        const messagesWithoutNew = conv.messages.slice(0, -1); // Exclude the new message

        if (messagesWithoutNew.length === 0) {
            // No history yet
        } else {
            // Calculate which messages to keep
            // Strategy: Keep first message + as many recent as fit, prioritizing tool results

            const firstMessage = messagesWithoutNew[0];
            const firstMsgTokens = estimateTokens(firstMessage.content);
            let remainingBudget = MAX_CONTEXT_TOKENS - currentTokens;

            // Reserve space for first message (if user message)
            const preserveFirst = firstMessage.role === 'user' && firstMsgTokens < remainingBudget * 0.2;
            if (preserveFirst) {
                remainingBudget -= firstMsgTokens;
            }

            // Fill from most recent, tracking what we can fit
            const recentMessages = [];
            for (let i = messagesWithoutNew.length - 1; i >= (preserveFirst ? 1 : 0); i--) {
                const msg = messagesWithoutNew[i];
                const tokens = estimateTokens(msg.content);

                // Tool results get priority - always try to include if they fit
                const isToolResult = Array.isArray(msg.content) ||
                    (typeof msg.content === 'string' && msg.content.includes('tool_result'));

                if (tokens <= remainingBudget) {
                    recentMessages.unshift({ msg, i });
                    remainingBudget -= tokens;
                } else if (!isToolResult) {
                    // Non-tool messages: drop when budget exceeded
                    console.log(`[MS-0020] Dropping message ${i} (${tokens} tokens) - budget exceeded`);
                } else {
                    console.log(`[MS-0020] Dropping tool result at ${i} (${tokens} tokens) - too large`);
                }
            }

            // Assemble final list: first message (if preserved) + recent messages in order
            if (preserveFirst) {
                historyToInclude.push(firstMessage);
            }

            for (const { msg } of recentMessages) {
                historyToInclude.push(msg);
            }

            if (messagesWithoutNew.length > historyToInclude.length) {
                console.log(`[MS-0020] Context pruning: kept ${historyToInclude.length}/${messagesWithoutNew.length} messages (preserved first: ${preserveFirst})`);
            }
        }

        // Build messages for Anthropic (with caching)
        const messagesForAnthropic = historyToInclude.map((m, index) => {
            const isLastInHistory = index === historyToInclude.length - 1;
            const role = m.role === 'assistant' ? 'assistant' : 'user';

            if (Array.isArray(m.content)) {
                return { role, content: m.content };
            }

            if (!isLastInHistory || typeof m.content !== 'string' || m.content.trim().length === 0) {
                return { role, content: m.content };
            }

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

        messagesForAnthropic.push({
            role: newMsg.role === 'assistant' ? 'assistant' : 'user',
            content: newMsg.content
        });

        console.log(`[Tool Mode] Sending ${messagesForAnthropic.length} messages to Anthropic (model: ${modelToUse}, context: ${MAX_CONTEXT_TOKENS})`);

        // System blocks with caching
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

        ws.send(JSON.stringify({ type: 'chat_start' }));

        // The main conversation loop - handles tool calls
        let fullResponse = '';
        let totalUsage = {
            input_tokens: 0,
            output_tokens: 0,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0
        };
        let iterationCount = 0;
        const MAX_ITERATIONS = 10; // Prevent infinite loops

        // Track tool results for client display
        const toolResults = [];

        while (iterationCount < MAX_ITERATIONS) {
            iterationCount++;
            console.log(`[Tool Mode] Iteration ${iterationCount}`);

            // MS-0013 + MS-0014: Use fetchWithRetry with timeout
            // MS-0019: Pass current model for fallback tracking
            const timeoutSignal = AbortSignal.timeout(60000);
            const combinedSignal = AbortSignal.any([controller.signal, timeoutSignal]);

            const response = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'anthropic-beta': 'prompt-caching-2024-07-31'
                },
                body: JSON.stringify({
                    model: modelToUse,
                    max_tokens: modelSpec.maxOutput,
                    system: systemBlocks,
                    messages: messagesForAnthropic,
                    tools: fileTools.FILE_TOOLS,
                    stream: true
                }),
                signal: combinedSignal
            }, 3, modelToUse);

            // fetchWithRetry handles error checking

            // Stream and collect response
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let iterationText = '';
            let toolUseBlocks = [];
            let currentToolUse = null;
            let stopReason = null;

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop();

                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue;
                    const data = line.slice(6);
                    if (data === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(data);

                        // Capture usage
                        if (parsed.type === 'message_start' && parsed.message?.usage) {
                            totalUsage.input_tokens += parsed.message.usage.input_tokens || 0;
                            totalUsage.cache_creation_input_tokens += parsed.message.usage.cache_creation_input_tokens || 0;
                            totalUsage.cache_read_input_tokens += parsed.message.usage.cache_read_input_tokens || 0;
                        }
                        if (parsed.type === 'message_delta') {
                            if (parsed.usage) {
                                totalUsage.output_tokens += parsed.usage.output_tokens || 0;
                            }
                            if (parsed.delta?.stop_reason) {
                                stopReason = parsed.delta.stop_reason;
                            }
                        }

                        // Content block start
                        if (parsed.type === 'content_block_start') {
                            if (parsed.content_block?.type === 'tool_use') {
                                currentToolUse = {
                                    id: parsed.content_block.id,
                                    name: parsed.content_block.name,
                                    input: ''
                                };
                            }
                        }

                        // Content delta
                        if (parsed.type === 'content_block_delta') {
                            if (parsed.delta?.type === 'text_delta' && parsed.delta.text) {
                                iterationText += parsed.delta.text;
                                fullResponse += parsed.delta.text;
                                ws.send(JSON.stringify({
                                    type: 'chat_chunk',
                                    content: parsed.delta.text
                                }));
                            }
                            if (parsed.delta?.type === 'input_json_delta' && currentToolUse) {
                                currentToolUse.input += parsed.delta.partial_json || '';
                            }
                        }

                        // Content block stop
                        if (parsed.type === 'content_block_stop') {
                            if (currentToolUse) {
                                // Parse accumulated JSON input
                                try {
                                    currentToolUse.input = JSON.parse(currentToolUse.input);
                                } catch (e) {
                                    console.error('Failed to parse tool input:', currentToolUse.input);
                                    currentToolUse.input = null;
                                    currentToolUse.parseError = 'Invalid tool input JSON. Ensure the tool input is a valid JSON object.';
                                }
                                toolUseBlocks.push(currentToolUse);
                                currentToolUse = null;
                            }
                        }
                    } catch (e) {
                        // JSON parse error, ignore
                    }
                }
            }

            // If no tool use, we're done
            if (stopReason !== 'tool_use' || toolUseBlocks.length === 0) {
                console.log(`[Tool Mode] Completed after ${iterationCount} iteration(s). Stop reason: ${stopReason}`);
                break;
            }

            // Execute tool calls
            console.log(`[Tool Mode] Executing ${toolUseBlocks.length} tool(s)`);

            // Build assistant message with tool uses
            const assistantContent = [];
            if (iterationText) {
                assistantContent.push({ type: 'text', text: iterationText });
            }
            for (const toolUse of toolUseBlocks) {
                assistantContent.push({
                    type: 'tool_use',
                    id: toolUse.id,
                    name: toolUse.name,
                    input: toolUse.input
                });
            }

            // Add assistant message to conversation
            messagesForAnthropic.push({
                role: 'assistant',
                content: assistantContent
            });

            const invalidToolUses = [];
            const validToolUses = [];
            for (const toolUse of toolUseBlocks) {
                if (!toolUse.input || typeof toolUse.input !== 'object' || toolUse.parseError) {
                    invalidToolUses.push(toolUse);
                } else {
                    validToolUses.push(toolUse);
                }
            }

            // Collect results (including invalid tool inputs)
            const toolResultsContent = [];
            for (const toolUse of invalidToolUses) {
                const errorMsg = toolUse.parseError || 'Invalid tool input. Expected a JSON object.';

                toolResults.push({
                    tool: toolUse.name,
                    input: toolUse.input,
                    success: false,
                    result: null,
                    error: errorMsg
                });

                safeSend(ws, {
                    type: 'tool_result',
                    tool: toolUse.name,
                    success: false,
                    error: errorMsg
                });

                toolResultsContent.push({
                    type: 'tool_result',
                    tool_use_id: toolUse.id,
                    content: `Error: ${errorMsg}`
                });
            }

            if (validToolUses.length === 0) {
                messagesForAnthropic.push({
                    role: 'user',
                    content: toolResultsContent
                });
                continue;
            }

            // VAN-0034: Request approval for destructive operations
            const destructiveTools = ['create_file', 'write_file', 'edit_file', 'delete_file', 'rename_file', 'create_folder'];
            const needsApproval = validToolUses.some(t => destructiveTools.includes(t.name));

            if (needsApproval) {
                // Send approval request to client
                const approvalId = `approval_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

                safeSend(ws, {
                    type: 'tool_approval_request',
                    approvalId,
                    tools: validToolUses.map(t => ({
                        name: t.name,
                        input: t.input
                    }))
                });

                // Wait for client response
                const approvalResult = await waitForApproval(ws, approvalId);

                if (!approvalResult.approved) {
                    console.log(`[Tool Mode] User rejected tool execution`);
                    // Add rejection as tool result so AI knows
                    const rejectionResults = validToolUses.map(toolUse => ({
                        type: 'tool_result',
                        tool_use_id: toolUse.id,
                        content: 'Error: User rejected this operation. Ask the user what they would like to do instead.'
                    }));

                    messagesForAnthropic.push({
                        role: 'user',
                        content: rejectionResults
                    });

                    // Send rejection notice to client
                    safeSend(ws, {
                        type: 'tool_rejected',
                        tools: validToolUses.map(t => t.name)
                    });

                    continue; // Let AI respond to rejection
                }

                console.log(`[Tool Mode] User approved tool execution`);
            }

            // Execute tools and collect results
            for (const toolUse of validToolUses) {
                try {
                    console.log(`[Tool Mode] Executing: ${toolUse.name}(${JSON.stringify(toolUse.input).slice(0, 100)}...)`);

                    // Notify client about tool execution
                    safeSend(ws, {
                        type: 'tool_executing',
                        tool: toolUse.name,
                        input: toolUse.input
                    });

                    const result = await fileTools.executeTool(toolUse.name, toolUse.input, projectName);

                    console.log(`[Tool Mode] Tool result: success=${result.success}${result.error ? `, error=${result.error}` : ''}`);

                    // Store for client display
                    toolResults.push({
                        tool: toolUse.name,
                        input: toolUse.input,
                        success: result.success,
                        result: result.success ? result.result : null,
                        error: result.error || null
                    });

                    // Notify client about result
                    safeSend(ws, {
                        type: 'tool_result',
                        tool: toolUse.name,
                        success: result.success,
                        result: result.result,
                        error: result.error
                    });

                    // MS-0027: Notify client if this created a pending change
                    if (result.success && result.result?.pending && result.result?.changeId) {
                        safeSend(ws, {
                            type: 'file_pending',
                            changeId: result.result.changeId,
                            filePath: result.result.path,
                            action: result.result.action,
                            projectName: projectName
                        });
                    }

                    toolResultsContent.push({
                        type: 'tool_result',
                        tool_use_id: toolUse.id,
                        content: result.success
                            ? JSON.stringify(result.result, null, 2)
                            : `Error: ${result.error}`
                    });
                } catch (toolError) {
                    console.error(`[Tool Mode] Tool execution error:`, toolError);

                    // Send error to client
                    safeSend(ws, {
                        type: 'tool_result',
                        tool: toolUse.name,
                        success: false,
                        error: toolError.message
                    });

                    toolResultsContent.push({
                        type: 'tool_result',
                        tool_use_id: toolUse.id,
                        content: `Error: ${toolError.message}`
                    });
                }
            }

            // Add tool results to conversation
            messagesForAnthropic.push({
                role: 'user',
                content: toolResultsContent
            });
        }

        // Save conversation
        conversations.addMessage(conv, 'assistant', fullResponse);
        if (projectName && conv.id !== 'ephemeral') {
            conversations.saveConversation(projectName, conv);
        }

        // Calculate costs
        const modelPricing = MODEL_CONFIG[modelToUse] || MODEL_CONFIG[DEFAULT_MODEL];
        const inputCost = (totalUsage.input_tokens / 1000000) * modelPricing.input;
        const cachedCost = (totalUsage.cache_read_input_tokens / 1000000) * modelPricing.cached;
        const outputCost = (totalUsage.output_tokens / 1000000) * modelPricing.output;
        const totalCost = inputCost + cachedCost + outputCost;
        const savingsFromCache = (totalUsage.cache_read_input_tokens / 1000000) * (modelPricing.input - modelPricing.cached);

        console.log(`[Tool Mode] Token usage: ${totalUsage.input_tokens} input, ${totalUsage.output_tokens} output, ${totalUsage.cache_read_input_tokens} cached | Cost: $${totalCost.toFixed(6)}`);

        // Validate response for protocol compliance
        const commandStats = {
            readOps: toolResults.filter(r => r.success && r.tool === 'read_file').length,
            writeOps: toolResults.filter(r => r.success && ['create_file', 'write_file', 'edit_file', 'delete_file', 'rename_file', 'create_folder'].includes(r.tool)).length
        };
        const validation = responseValidator.validate(fullResponse, commandStats);
        if (!validation.valid && validation.violations.length > 0) {
            validation.violations.forEach(v => {
                responseValidator.logViolation(v, ws._clientId, options.projectName || 'unknown');
            });

            safeSend(ws, {
                type: 'protocol_warning',
                message: `Assistant made ${validation.violations.length} claim(s) without file operations.`,
                details: {
                    violations: validation.violations.length,
                    types: validation.violations.map(v => v.type)
                }
            });
        }

        ws.send(JSON.stringify({
            type: 'chat_end',
            content: fullResponse,
            tokenUsage: {
                ...totalUsage,
                cost: totalCost,
                savings: savingsFromCache,
                model: modelToUse
            },
            toolResults: toolResults.length > 0 ? toolResults : undefined
        }));

        // MS-0017: Successful response - reset circuit breaker
        recordSuccess();

        // Cleanup
        ws.off('close', onWsClose);
        return fullResponse;

    } catch (err) {
        if (err.name === 'AbortError') {
            console.log('Stream aborted by user');
            return null;
        }

        // MS-0019: Handle rate limit with model fallback
        if (err.name === 'RateLimitError' && err.model) {
            const fallbackModel = MODEL_FALLBACK_CHAIN[err.model];
            if (fallbackModel && MODEL_CONFIG[fallbackModel]) {
                console.log(`[MS-0019] Rate limit on ${err.model}, falling back to ${fallbackModel}`);
                ws.send(JSON.stringify({
                    type: 'chat_chunk',
                    content: `\n\n*[Rate limit hit on ${err.model}, falling back to ${fallbackModel}...]*\n\n`
                }));
                // Recursively retry with fallback model
                return streamResponse(userMessage, ws, {
                    ...options,
                    model: fallbackModel
                });
            }
        }

        // MS-0017: Record failure for circuit breaker (don't record aborts or fallback attempts)
        recordFailure();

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
