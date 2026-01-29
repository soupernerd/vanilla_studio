/**
 * OpenAI (ChatGPT) Provider
 */

const prompts = require('../prompts');
const projects = require('../projects');
const conversations = require('../conversations');

const activeConversations = new WeakMap();

function getActiveConversation(ws, projectName, autoCreate = true) {
    // MS-0017: Check if explicitly set to null (e.g., after delete)
    if (activeConversations.has(ws)) {
        const conv = activeConversations.get(ws);
        if (conv === null) {
            return null;
        }
        if (conv) return conv;
    }

    if (!autoCreate) return null;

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

/**
 * Get available OpenAI models
 */
async function getModels(apiKey) {
    if (!apiKey) {
        return [
            { id: 'gpt-4o', name: 'GPT-4o (Latest)' },
            { id: 'gpt-4o-mini', name: 'GPT-4o Mini (Fast)' },
            { id: 'gpt-4-turbo', name: 'GPT-4 Turbo' },
            { id: 'gpt-4', name: 'GPT-4' },
            { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo' }
        ];
    }

    try {
        const response = await fetch('https://api.openai.com/v1/models', {
            headers: { 'Authorization': `Bearer ${apiKey}` }
        });
        if (!response.ok) throw new Error('Failed to fetch models');
        const data = await response.json();

        // Filter to chat models
        const chatModels = data.data
            .filter(m => m.id.includes('gpt'))
            .map(m => ({ id: m.id, name: m.id }))
            .slice(0, 10);

        return chatModels.length > 0 ? chatModels : [
            { id: 'gpt-4o', name: 'GPT-4o' },
            { id: 'gpt-4o-mini', name: 'GPT-4o Mini' }
        ];
    } catch {
        return [
            { id: 'gpt-4o', name: 'GPT-4o (Latest)' },
            { id: 'gpt-4o-mini', name: 'GPT-4o Mini (Fast)' }
        ];
    }
}

/**
 * Stream response from OpenAI
 */
async function streamResponse(userMessage, ws, options = {}) {
    const { projectContext = '', phase = null, projectName = null, model, apiKey } = options;

    if (!apiKey) {
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: 'OpenAI API key not configured. Please add your API key in Settings.'
        }));
        return null;
    }

    try {
        // MS-0017: Clear explicit null state so we create fresh conversation on new message
        if (activeConversations.get(ws) === null) {
            activeConversations.delete(ws);
        }
        const conv = getActiveConversation(ws, projectName);

        let fullSystemPrompt = prompts.loadSystemPrompt();

        const modePrompt = prompts.getModePrompt(phase);
        if (modePrompt) {
            fullSystemPrompt += `\n\n=== CURRENT MODE: ${phase.toUpperCase()} ===\n${modePrompt}\n=== END MODE ===`;
        }

        if (projectContext) {
            fullSystemPrompt += `\n\n=== CURRENT PROJECT CONTEXT ===\n${projectContext}\n=== END CONTEXT ===`;
        }



        conversations.addMessage(conv, 'user', userMessage);

        // Limit to last 40 messages to preserve context window
        const MAX_MESSAGES = 40;
        const recentMessages = conv.messages.slice(-MAX_MESSAGES);
        const messages = [
            { role: 'system', content: fullSystemPrompt },
            ...recentMessages.map(m => ({ role: m.role, content: m.content }))
        ];

        const modelToUse = model || 'gpt-4o';
        console.log(`Sending ${messages.length} messages to OpenAI (model: ${modelToUse})${conv.messages.length > MAX_MESSAGES ? ` (truncated from ${conv.messages.length})` : ''}`);

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: modelToUse,
                messages: messages,
                stream: true
            })
        });

        if (!response.ok) {
            const error = await response.text();
            throw new Error(`OpenAI error: ${response.status} - ${error}`);
        }

        ws.send(JSON.stringify({ type: 'chat_start' }));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullResponse = '';
        let buffer = '';
        let tokenUsage = { input_tokens: 0, output_tokens: 0 };

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop();

            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const data = line.slice(6);
                    if (data === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(data);
                        const content = parsed.choices?.[0]?.delta?.content;
                        if (content) {
                            fullResponse += content;
                            ws.send(JSON.stringify({
                                type: 'chat_chunk',
                                content: content
                            }));
                        }
                        // Capture usage from final chunk (if present)
                        if (parsed.usage) {
                            tokenUsage.input_tokens = parsed.usage.prompt_tokens || 0;
                            tokenUsage.output_tokens = parsed.usage.completion_tokens || 0;
                        }
                    } catch (e) { }
                }
            }
        }

        // Estimate tokens if not provided (streaming doesn't always include usage)
        if (tokenUsage.input_tokens === 0) {
            tokenUsage.input_tokens = Math.ceil(JSON.stringify(messages).length / 4);
            tokenUsage.output_tokens = Math.ceil(fullResponse.length / 4);
        }

        conversations.addMessage(conv, 'assistant', fullResponse);

        if (projectName && conv.id !== 'ephemeral') {
            conversations.saveConversation(projectName, conv);
        }

        // Calculate costs (OpenAI pricing)
        const pricing = {
            'gpt-4o': { input: 2.50, output: 10.00 },
            'gpt-4o-mini': { input: 0.15, output: 0.60 },
            'gpt-4-turbo': { input: 10.00, output: 30.00 },
            'gpt-4': { input: 30.00, output: 60.00 },
            'gpt-3.5-turbo': { input: 0.50, output: 1.50 }
        };
        const modelPricing = pricing[modelToUse] || pricing['gpt-4o'];

        const inputCost = (tokenUsage.input_tokens / 1000000) * modelPricing.input;
        const outputCost = (tokenUsage.output_tokens / 1000000) * modelPricing.output;
        const totalCost = inputCost + outputCost;

        console.log(`Token usage: ${tokenUsage.input_tokens} input, ${tokenUsage.output_tokens} output | Cost: $${totalCost.toFixed(6)}`);

        ws.send(JSON.stringify({
            type: 'chat_end',
            content: fullResponse,
            tokenUsage: {
                ...tokenUsage,
                cache_read_input_tokens: 0,
                cost: totalCost,
                savings: 0,
                model: modelToUse
            }
        }));

        return fullResponse;

    } catch (err) {
        console.error('OpenAI error:', err);
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: `OpenAI API error: ${err.message}`
        }));
        return null;
    }
}

module.exports = {
    name: 'openai',
    streamResponse,
    getModels,
    clearHistory,
    getActiveConversation,
    setActiveConversation
};
