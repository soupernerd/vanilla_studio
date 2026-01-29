/**
 * Conversation Persistence Service
 * Manages conversation files per project
 */

const fs = require('fs');
const path = require('path');
const config = require('../config');

// Constants
const MAX_AGE_DAYS = 30;
const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
const CONVERSATIONS_DIR = path.join('.studio', 'conversations');

/**
 * Get conversations directory for a project
 */
function getConversationsDir(projectName) {
    if (!projectName || projectName === 'undefined' || projectName === 'null') {
        throw new Error('Invalid project name for conversations');
    }
    return path.join(config.PROJECTS_ROOT, projectName, CONVERSATIONS_DIR);
}

/**
 * Generate a conversation ID based on timestamp
 */
function generateConversationId() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
}

/**
 * Create a new conversation
 */
function createConversation(projectName) {
    const id = generateConversationId();
    const conversation = {
        id,
        projectName,
        startedAt: new Date().toISOString(),
        lastActivity: new Date().toISOString(),
        messages: []
    };

    // Save immediately to create the file
    saveConversation(projectName, conversation);

    return conversation;
}

/**
 * Load a conversation by ID
 */
function loadConversation(projectName, id) {
    const dir = getConversationsDir(projectName);
    const filePath = path.join(dir, `${id}.json`);

    if (!fs.existsSync(filePath)) {
        return null;
    }

    try {
        const content = fs.readFileSync(filePath, 'utf-8');
        return JSON.parse(content);
    } catch (err) {
        console.error(`Error loading conversation ${id}:`, err.message);
        return null;
    }
}

/**
 * Save a conversation to disk
 */
function saveConversation(projectName, conversation) {
    const dir = getConversationsDir(projectName);

    // Ensure directory exists
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    conversation.lastActivity = new Date().toISOString();

    const filePath = path.join(dir, `${conversation.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(conversation, null, 2), 'utf-8');
}

/**
 * Add a message to a conversation
 */
function addMessage(conversation, role, content) {
    conversation.messages.push({
        role,
        content,
        ts: Date.now()
    });
    conversation.lastActivity = new Date().toISOString();
    return conversation;
}

/**
 * Get messages formatted for Ollama (role + content only)
 */
function getMessagesForOllama(conversation) {
    return conversation.messages.map(m => ({
        role: m.role,
        content: m.content
    }));
}

/**
 * List all conversations for a project
 */
function listConversations(projectName) {
    const dir = getConversationsDir(projectName);

    if (!fs.existsSync(dir)) {
        return [];
    }

    try {
        const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
        const conversations = [];

        for (const file of files) {
            try {
                const content = fs.readFileSync(path.join(dir, file), 'utf-8');
                const conv = JSON.parse(content);
                conversations.push({
                    id: conv.id,
                    startedAt: conv.startedAt,
                    lastActivity: conv.lastActivity,
                    messageCount: conv.messages?.length || 0
                });
            } catch (e) {
                // Skip invalid files
            }
        }

        // Sort by lastActivity descending (most recent first)
        conversations.sort((a, b) =>
            new Date(b.lastActivity) - new Date(a.lastActivity)
        );

        return conversations;
    } catch (err) {
        console.error(`Error listing conversations for ${projectName}:`, err.message);
        return [];
    }
}

/**
 * Get the most recent conversation for a project
 */
function getLatestConversation(projectName) {
    const list = listConversations(projectName);
    if (list.length === 0) {
        return null;
    }

    // Load the most recent one
    return loadConversation(projectName, list[0].id);
}

/**
 * Clean up conversations older than MAX_AGE_DAYS
 */
function cleanupOldConversations(projectName) {
    const dir = getConversationsDir(projectName);

    if (!fs.existsSync(dir)) {
        return { deleted: 0 };
    }

    const now = Date.now();
    let deleted = 0;

    try {
        const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));

        for (const file of files) {
            const filePath = path.join(dir, file);
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                const conv = JSON.parse(content);
                const lastActivity = new Date(conv.lastActivity).getTime();

                if ((now - lastActivity) > MAX_AGE_MS) {
                    fs.unlinkSync(filePath);
                    deleted++;
                    console.log(`Deleted old conversation: ${file}`);
                }
            } catch (e) {
                // Skip files we can't read
            }
        }
    } catch (err) {
        console.error(`Error cleaning up conversations for ${projectName}:`, err.message);
    }

    return { deleted };
}

/**
 * Delete a specific conversation
 */
function deleteConversation(projectName, id) {
    const dir = getConversationsDir(projectName);
    const filePath = path.join(dir, `${id}.json`);

    try {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            return true;
        }
    } catch (err) {
        console.error(`Error deleting conversation ${id}:`, err.message);
    }
    return false;
}

/**
 * Run cleanup for all projects
 */
function cleanupAllProjects() {
    try {
        if (!fs.existsSync(config.PROJECTS_ROOT)) return;

        const entries = fs.readdirSync(config.PROJECTS_ROOT, { withFileTypes: true });
        let totalDeleted = 0;

        for (const entry of entries) {
            if (entry.isDirectory() && entry.name !== 'undefined' && entry.name !== 'null') {
                const result = cleanupOldConversations(entry.name);
                totalDeleted += result.deleted;
            }
        }

        if (totalDeleted > 0) {
            console.log(`Cleaned up ${totalDeleted} old conversation(s)`);
        }
    } catch (err) {
        console.error('Error during conversation cleanup:', err.message);
    }
}

module.exports = {
    createConversation,
    loadConversation,
    saveConversation,
    addMessage,
    getMessagesForOllama,
    listConversations,
    getLatestConversation,
    deleteConversation,
    cleanupOldConversations,
    cleanupAllProjects,
    MAX_AGE_DAYS
};
