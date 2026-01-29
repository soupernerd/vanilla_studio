/**
 * Google (Gemini) Provider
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
 * Get available Gemini models
 */
async function getModels(apiKey) {
    return [
        { id: 'gemini-2.0-flash-exp', name: 'Gemini 2.0 Flash (Experimental)' },
        { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
        { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
        { id: 'gemini-1.5-flash-8b', name: 'Gemini 1.5 Flash 8B' }
    ];
}

/**
 * Stream response from Google Gemini
 */
async function streamResponse(userMessage, ws, options = {}) {
    const { projectContext = '', phase = null, projectName = null, model, apiKey } = options;

    if (!apiKey) {
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: 'Google API key not configured. Please add your API key in Settings.'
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

        // Build Gemini format
        const contents = recentMessages.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
        }));

        const modelToUse = model || 'gemini-1.5-flash';
        console.log(`Sending ${contents.length} messages to Google (model: ${modelToUse})${conv.messages.length > MAX_MESSAGES ? ` (truncated from ${conv.messages.length})` : ''}`);

        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelToUse}:streamGenerateContent?key=${apiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: fullSystemPrompt }] },
                    contents: contents
                })
            }
        );

        if (!response.ok) {
            const error = await response.text();
            throw new Error(`Google API error: ${response.status} - ${error}`);
        }

        ws.send(JSON.stringify({ type: 'chat_start' }));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullResponse = '';
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });

            // Google returns JSON array chunks
            try {
                // Try to parse complete JSON objects from buffer
                const jsonMatch = buffer.match(/\{[^{}]*"text"\s*:\s*"[^"]*"[^{}]*\}/g);
                if (jsonMatch) {
                    for (const json of jsonMatch) {
                        try {
                            const parsed = JSON.parse(json);
                            const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                            if (text) {
                                fullResponse += text;
                                ws.send(JSON.stringify({
                                    type: 'chat_chunk',
                                    content: text
                                }));
                            }
                        } catch (e) { }
                    }
                }
            } catch (e) { }
        }

        // Final parse attempt
        try {
            const allData = JSON.parse('[' + buffer.replace(/\]\s*\[/g, ',') + ']');
            for (const item of allData.flat()) {
                const text = item.candidates?.[0]?.content?.parts?.[0]?.text;
                if (text && !fullResponse.includes(text)) {
                    fullResponse += text;
                }
            }
        } catch (e) { }

        conversations.addMessage(conv, 'assistant', fullResponse);

        if (projectName && conv.id !== 'ephemeral') {
            conversations.saveConversation(projectName, conv);
        }

        // Estimate tokens (Google doesn't return token counts in streaming)
        const tokenUsage = {
            input_tokens: Math.ceil(JSON.stringify(contents).length / 4),
            output_tokens: Math.ceil(fullResponse.length / 4)
        };

        // Calculate costs (Google pricing per 1M tokens)
        const pricing = {
            'gemini-2.0-flash-exp': { input: 0.00, output: 0.00 },  // Free tier
            'gemini-1.5-pro': { input: 1.25, output: 5.00 },
            'gemini-1.5-flash': { input: 0.075, output: 0.30 },
            'gemini-1.5-flash-8b': { input: 0.0375, output: 0.15 }
        };
        const modelPricing = pricing[modelToUse] || pricing['gemini-1.5-flash'];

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
        console.error('Google error:', err);
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: `Google API error: ${err.message}`
        }));
        return null;
    }
}

module.exports = {
    name: 'google',
    streamResponse,
    getModels,
    clearHistory,
    getActiveConversation,
    setActiveConversation
};
