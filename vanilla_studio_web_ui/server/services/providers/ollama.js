/**
 * Ollama Provider
 * Local LLM inference via Ollama
 */

const config = require('../../config');
const prompts = require('../prompts');
const projects = require('../projects');
const conversations = require('../conversations');

// In-memory cache: WebSocket -> active conversation
const activeConversations = new WeakMap();

/**
 * Get or create active conversation for a WebSocket + project
 */
function getActiveConversation(ws, projectName, autoCreate = true) {
    // MS-0017: Check if explicitly set to null (e.g., after delete)
    if (activeConversations.has(ws)) {
        const conv = activeConversations.get(ws);
        if (conv === null) {
            return null;
        }
        if (conv && conv.projectName === projectName) return conv;
    }

    if (!autoCreate) return null;

    let conv;
    if (projectName) {
        conv = conversations.getLatestConversation(projectName);
        if (!conv || isConversationStale(conv)) {
            conv = conversations.createConversation(projectName);
            console.log(`Created new conversation: ${conv.id}`);
        } else {
            console.log(`Resumed conversation: ${conv.id} (${conv.messages.length} messages)`);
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
    const oneHour = 60 * 60 * 1000;
    return (Date.now() - lastActivity) > oneHour;
}

function clearHistory(ws, projectName) {
    if (projectName) {
        const conv = conversations.createConversation(projectName);
        activeConversations.set(ws, conv);
        console.log(`Started new conversation: ${conv.id}`);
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

function setActiveConversation(ws, conversation) {
    activeConversations.set(ws, conversation);
    console.log(`Switched active conversation to: ${conversation.id}`);
}

/**
 * Get available Ollama models
 */
async function getModels() {
    try {
        const response = await fetch(`${config.OLLAMA_URL}/api/tags`);
        if (!response.ok) {
            throw new Error(`Ollama error: ${response.status}`);
        }
        const data = await response.json();
        return data.models.map(m => ({
            id: m.name,
            name: m.name,
            size: m.size,
            modified: m.modified_at
        }));
    } catch (err) {
        console.error('Failed to fetch Ollama models:', err);
        return [];
    }
}

/**
 * Stream response from Ollama
 */
async function streamResponse(userMessage, ws, options = {}) {
    const { projectContext = '', phase = null, projectName = null, model } = options;

    try {
        // MS-0017: Clear explicit null state so we create fresh conversation on new message
        if (activeConversations.get(ws) === null) {
            activeConversations.delete(ws);
        }
        const conv = getActiveConversation(ws, projectName);

        // Build system prompt
        let fullSystemPrompt = prompts.loadSystemPrompt();

        const modePrompt = prompts.getModePrompt(phase);
        if (modePrompt) {
            fullSystemPrompt += `\n\n=== CURRENT MODE: ${phase.toUpperCase()} ===\n${modePrompt}\n=== END MODE ===`;
        }

        if (projectContext) {
            fullSystemPrompt += `\n\n=== CURRENT PROJECT CONTEXT ===\n${projectContext}\n=== END CONTEXT ===`;
        }



        conversations.addMessage(conv, 'user', userMessage);

        const messagesForOllama = conversations.getMessagesForOllama(conv);

        const messages = [
            { role: 'system', content: fullSystemPrompt },
            ...messagesForOllama
        ];

        const modelToUse = model || config.OLLAMA_MODEL;
        console.log(`Sending ${messages.length} messages to Ollama (model: ${modelToUse})`);

        const response = await fetch(`${config.OLLAMA_URL}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: modelToUse,
                messages: messages,
                stream: true
            })
        });

        if (!response.ok) {
            throw new Error(`Ollama error: ${response.status}`);
        }

        ws.send(JSON.stringify({ type: 'chat_start' }));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullResponse = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split('\n').filter(line => line.trim());

            for (const line of lines) {
                try {
                    const data = JSON.parse(line);
                    const content = data.message?.content || data.response;
                    if (content) {
                        fullResponse += content;
                        ws.send(JSON.stringify({
                            type: 'chat_chunk',
                            content: content
                        }));
                    }
                } catch (e) { }
            }
        }

        conversations.addMessage(conv, 'assistant', fullResponse);

        if (projectName && conv.id !== 'ephemeral') {
            conversations.saveConversation(projectName, conv);
        }

        ws.send(JSON.stringify({
            type: 'chat_end',
            content: fullResponse
        }));

        return fullResponse;

    } catch (err) {
        console.error('Ollama error:', err);
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: `Failed to connect to Ollama: ${err.message}. Is Ollama running?`
        }));
        return null;
    }
}

module.exports = {
    name: 'ollama',
    streamResponse,
    getModels,
    clearHistory,
    getActiveConversation,
    setActiveConversation
};
