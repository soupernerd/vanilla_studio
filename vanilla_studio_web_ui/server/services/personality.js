/**
 * Personality Service
 * 
 * Loads and manages personality configurations from .default_personality/ folder.
 * Supports manifest.json, tools.json, ui.json, system prompts, and modes.
 */

const fs = require('fs');
const path = require('path');
const config = require('../config');

// Default personality schema
const DEFAULT_PERSONALITY = {
    manifest: {
        name: 'Vanilla Studio',
        version: '1.0.0',
        description: 'Default vanilla IDE personality',
        author: 'System',
        extends: null
    },
    tools: {
        terminal: { enabled: false, allowlist: [] },
        wysiwyg: { enabled: true },
        preview: { enabled: true },
        search: { enabled: true },
        git: { enabled: false },
        fileOps: { enabled: false }
    },
    ui: {
        layout: {
            leftPaneWidth: 400,
            chatHeight: '50%',
            showTerminal: false
        },
        theme: 'dark',
        fonts: {
            code: "'SF Mono', 'Consolas', 'Liberation Mono', monospace",
            ui: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif"
        },
        features: {
            costVisibility: false,
            explanations: false,
            hints: false
        }
    },
    ai: {
        defaultProvider: 'ollama',
        defaultModel: '',
        contextFiles: 0,
        contextFilesOnDemand: 3,
        verboseResponses: false
    },
    system: null,
    modes: {}
};

// Baseline profiles
const BASELINE_PROFILES = {
    minimal: {
        tools: {
            terminal: { enabled: false, allowlist: [] },
            wysiwyg: { enabled: false },
            preview: { enabled: true },
            search: { enabled: true },
            git: { enabled: false },
            fileOps: { enabled: false }
        },
        ui: {
            layout: { showTerminal: false, showChat: false },
            features: { costVisibility: false, explanations: false, hints: false }
        },
        ai: {
            defaultProvider: 'ollama',
            contextFiles: 0,
            verboseResponses: false
        }
    },
    learning: {
        tools: {
            terminal: { enabled: true, allowlist: ['npm', 'node', 'git'] },
            wysiwyg: { enabled: true },
            preview: { enabled: true },
            search: { enabled: true },
            git: { enabled: false },
            fileOps: { enabled: false }
        },
        ui: {
            features: { costVisibility: true, explanations: true, hints: true }
        },
        ai: {
            verboseResponses: true,
            contextFiles: 3
        }
    },
    'full-ide': {
        tools: {
            terminal: { enabled: true, allowlist: ['npm', 'node', 'git', 'npx', 'pnpm', 'yarn'] },
            wysiwyg: { enabled: true },
            preview: { enabled: true },
            search: { enabled: true },
            git: { enabled: true },
            fileOps: { enabled: false }
        },
        ui: {
            layout: { showTerminal: true },
            features: { costVisibility: true, explanations: false, hints: false }
        },
        ai: {
            contextFiles: 5,
            verboseResponses: false
        }
    }
};

/**
 * Resolve the personality folder path
 */
function resolvePersonalityPath() {
    // Priority 1: PERSONALITY_PATH env var
    if (config.PERSONALITY_PATH) {
        return path.isAbsolute(config.PERSONALITY_PATH)
            ? config.PERSONALITY_PATH
            : path.resolve(config.WORKSPACE_ROOT, config.PERSONALITY_PATH);
    }

    // Priority 2: PERSONALITY_NAME in personalities folder (if it exists)
    if (config.PERSONALITY_NAME) {
        const namedPersonality = path.join(config.PERSONALITIES_ROOT, config.PERSONALITY_NAME);
        if (fs.existsSync(namedPersonality)) {
            return namedPersonality;
        }
    }

    // Priority 3: .default_personality folder in WEBUI root
    const dotPersonality = path.join(config.WEBUI_ROOT, '.default_personality');
    if (fs.existsSync(dotPersonality)) {
        return dotPersonality;
    }

    return null;
}

/**
 * Deep merge utility (source overrides target)
 */
function deepMerge(target, source) {
    if (!source) return target;
    if (!target) return source;

    const result = { ...target };

    for (const key of Object.keys(source)) {
        if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
            result[key] = deepMerge(result[key] || {}, source[key]);
        } else {
            result[key] = source[key];
        }
    }

    return result;
}

/**
 * Read JSON file safely
 */
function readJsonFile(filePath) {
    try {
        if (fs.existsSync(filePath)) {
            const content = fs.readFileSync(filePath, 'utf-8');
            return JSON.parse(content);
        }
    } catch (e) {
        console.warn(`Failed to read JSON file ${filePath}:`, e.message);
    }
    return null;
}

/**
 * Read text file safely
 */
function readTextFile(filePath) {
    try {
        if (fs.existsSync(filePath)) {
            return fs.readFileSync(filePath, 'utf-8');
        }
    } catch (e) {
        console.warn(`Failed to read text file ${filePath}:`, e.message);
    }
    return null;
}

/**
 * Load full personality configuration
 */
function loadPersonality() {
    const personalityPath = resolvePersonalityPath();

    // Start with default
    let personality = JSON.parse(JSON.stringify(DEFAULT_PERSONALITY));

    if (!personalityPath || !fs.existsSync(personalityPath)) {
        console.log('No personality folder found, using defaults');
        return personality;
    }

    console.log(`Loading personality from: ${personalityPath}`);

    // 1. Load manifest.json
    const manifest = readJsonFile(path.join(personalityPath, 'manifest.json'));
    if (manifest) {
        personality.manifest = deepMerge(personality.manifest, manifest);

        // If manifest extends a baseline profile, merge that first
        if (manifest.extends && BASELINE_PROFILES[manifest.extends]) {
            personality = deepMerge(personality, BASELINE_PROFILES[manifest.extends]);
        }
    }

    // 2. Load tools.json
    const tools = readJsonFile(path.join(personalityPath, 'tools.json'));
    if (tools) {
        personality.tools = deepMerge(personality.tools, tools);
    }

    // 3. Load ui.json
    const ui = readJsonFile(path.join(personalityPath, 'ui.json'));
    if (ui) {
        personality.ui = deepMerge(personality.ui, ui);
    }

    // 3b. Load ai.json
    const ai = readJsonFile(path.join(personalityPath, 'ai.json'));
    if (ai) {
        personality.ai = deepMerge(personality.ai, ai);
    }

    // 4. Load system prompt
    const systemPrompt = readTextFile(path.join(personalityPath, 'system.txt'))
        || readTextFile(path.join(personalityPath, 'system.md'));
    
    // 4b. Load base rules (always included before system prompt)
    const baseRules = readTextFile(path.join(config.WEBUI_ROOT, 'prompts', 'BASE_RULES.txt'));
    
    if (baseRules && systemPrompt) {
        personality.system = baseRules + '\n\n' + systemPrompt;
    } else if (baseRules) {
        personality.system = baseRules;
    } else if (systemPrompt) {
        personality.system = systemPrompt;
    }

    // 5. Load mode prompts
    const modesDir = path.join(personalityPath, 'modes');
    if (fs.existsSync(modesDir)) {
        const modeFiles = fs.readdirSync(modesDir);
        for (const file of modeFiles) {
            if (file.endsWith('.txt') || file.endsWith('.md')) {
                const modeName = path.basename(file, path.extname(file));
                personality.modes[modeName] = readTextFile(path.join(modesDir, file));
            }
        }
    }

    // 6. Check for assets folder
    const assetsDir = path.join(personalityPath, 'assets');
    personality.hasAssets = fs.existsSync(assetsDir);
    personality.assetsPath = personality.hasAssets ? assetsDir : null;

    // 7. Check for templates folder
    const templatesDir = path.join(personalityPath, 'templates');
    personality.hasTemplates = fs.existsSync(templatesDir);
    personality.templatesPath = personality.hasTemplates ? templatesDir : null;

    return personality;
}

/**
 * Get a baseline profile
 */
function getBaselineProfile(name) {
    return BASELINE_PROFILES[name] || null;
}

/**
 * Get just the tools config
 */
function getToolsConfig() {
    const personality = loadPersonality();
    return personality.tools;
}

/**
 * Get just the UI config
 */
function getUIConfig() {
    const personality = loadPersonality();
    return personality.ui;
}

/**
 * Get the system prompt
 */
function getSystemPrompt() {
    const personality = loadPersonality();
    return personality.system || 'You are a helpful AI assistant.';
}

/**
 * Get a mode prompt
 */
function getModePrompt(modeName) {
    const personality = loadPersonality();
    return personality.modes[modeName] || null;
}

/**
 * Check if a tool is enabled
 */
function isToolEnabled(toolName) {
    const personality = loadPersonality();
    return personality.tools[toolName]?.enabled ?? false;
}

/**
 * Get terminal allowlist
 */
function getTerminalAllowlist() {
    const personality = loadPersonality();
    return personality.tools.terminal?.allowlist || [];
}

/**
 * Get personality info for API
 */
function getPersonalityInfo() {
    const personality = loadPersonality();
    const personalityPath = resolvePersonalityPath();

    return {
        name: personality.manifest.name,
        version: personality.manifest.version,
        description: personality.manifest.description,
        author: personality.manifest.author,
        extends: personality.manifest.extends,
        path: personalityPath,
        hasAssets: personality.hasAssets,
        hasTemplates: personality.hasTemplates,
        tools: personality.tools,
        ui: personality.ui,
        ai: personality.ai
    };
}

// Cache personality in memory (reload on demand)
let cachedPersonality = null;

function getPersonality(forceReload = false) {
    if (!cachedPersonality || forceReload) {
        cachedPersonality = loadPersonality();
    }
    return cachedPersonality;
}

function reloadPersonality() {
    cachedPersonality = null;
    return getPersonality(true);
}

module.exports = {
    DEFAULT_PERSONALITY,
    BASELINE_PROFILES,
    resolvePersonalityPath,
    loadPersonality,
    getPersonality,
    reloadPersonality,
    getBaselineProfile,
    getToolsConfig,
    getUIConfig,
    getSystemPrompt,
    getModePrompt,
    isToolEnabled,
    getTerminalAllowlist,
    getPersonalityInfo
};
