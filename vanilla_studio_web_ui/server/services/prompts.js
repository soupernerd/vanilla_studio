const fs = require('fs');
const path = require('path');
const config = require('../config');
const personality = require('./personality');

/**
 * Prompts Service - Vanilla Mode
 *
 * Defaults to a minimal system prompt. If a personality is configured,
 * load system and mode prompts from that folder.
 */

const DEFAULT_SYSTEM_PROMPT = 'You are a helpful AI assistant.';

function resolvePersonalityPath() {
    return personality.resolvePersonalityPath();
}

function readFirstExisting(baseDir, candidates) {
    if (!baseDir) return null;
    for (const rel of candidates) {
        const fullPath = path.join(baseDir, rel);
        if (fs.existsSync(fullPath)) {
            return fs.readFileSync(fullPath, 'utf-8');
        }
    }
    return null;
}

function loadSystemPrompt() {
    const personalityPath = resolvePersonalityPath();
    const prompt = readFirstExisting(personalityPath, [
        'system.txt',
        'system.md',
        'prompts/system.txt',
        'prompts/system.md'
    ]);
    return prompt || DEFAULT_SYSTEM_PROMPT;
}

/**
 * Get mode-specific prompt - use personality if available
 */
function getModePrompt(phase) {
    if (!phase) return null;
    const personalityPath = resolvePersonalityPath();
    const normalized = String(phase).toLowerCase();
    return readFirstExisting(personalityPath, [
        `modes/${normalized}.txt`,
        `modes/${normalized}.md`,
        `prompts/${normalized}.txt`,
        `prompts/${normalized}.md`
    ]);
}

function getPersonalityInfo() {
    const info = personality.getPersonalityInfo();
    return { name: info?.name || null, path: info?.path || null };
}

module.exports = {
    DEFAULT_SYSTEM_PROMPT,
    loadSystemPrompt,
    getModePrompt,
    getPersonalityInfo
};
