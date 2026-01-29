/**
 * AI Provider Factory
 * Abstracts different AI providers (Ollama, Anthropic, OpenAI, Google)
 */

const config = require('../config');

// Provider cache
let activeProvider = null;
let currentProviderName = null;

// VAN-0034: Flag to enable tool-calling mode for Anthropic
// Set to true to use the new tool-calling architecture
let useToolMode = true;

// Runtime settings (can override config)
let runtimeSettings = {
    provider: null,
    model: null,
    apiKeys: {}
};

/**
 * VAN-0034: Enable/disable tool calling mode
 */
function setToolMode(enabled) {
    useToolMode = enabled;
    activeProvider = null; // Force reload
    currentProviderName = null;
    console.log(`Tool calling mode: ${enabled ? 'ENABLED' : 'DISABLED'}`);
}

function getToolMode() {
    return useToolMode;
}

/**
 * Get list of available providers
 */
function getAvailableProviders() {
    const providers = [
        { id: 'ollama', name: 'Ollama (Local)', requiresKey: false },
        { id: 'anthropic', name: 'Anthropic (Claude)', requiresKey: true },
        { id: 'openai', name: 'OpenAI (ChatGPT)', requiresKey: true },
        { id: 'google', name: 'Google (Gemini)', requiresKey: true }
    ];

    return providers;
}

/**
 * Get current provider name
 */
function getCurrentProvider() {
    return runtimeSettings.provider || config.AI_PROVIDER || 'ollama';
}

/**
 * Get current model
 */
function getCurrentModel() {
    return runtimeSettings.model || config.AI_MODEL || config.OLLAMA_MODEL;
}

/**
 * Set runtime provider
 */
function setProvider(providerName) {
    runtimeSettings.provider = providerName;
    activeProvider = null; // Force reload
    currentProviderName = null;
    console.log(`AI Provider set to: ${providerName}`);
}

/**
 * Set runtime model
 */
function setModel(modelName) {
    runtimeSettings.model = modelName;
    console.log(`AI Model set to: ${modelName}`);
}

/**
 * Set API key for a provider
 */
function setApiKey(providerName, apiKey) {
    runtimeSettings.apiKeys[providerName] = apiKey;
    console.log(`API key set for: ${providerName}`);
}

function clearApiKey(providerName) {
    if (!providerName) return;
    delete runtimeSettings.apiKeys[providerName];
    console.log(`API key cleared for: ${providerName}`);
}

/**
 * Get API key for a provider
 */
function getApiKey(providerName) {
    // Runtime key takes precedence
    if (runtimeSettings.apiKeys[providerName]) {
        return runtimeSettings.apiKeys[providerName];
    }

    // Fall back to config
    switch (providerName) {
        case 'anthropic':
            return config.ANTHROPIC_API_KEY;
        case 'openai':
            return config.OPENAI_API_KEY;
        case 'google':
            return config.GOOGLE_API_KEY;
        default:
            return null;
    }
}

/**
 * Get provider instance
 */
function getProvider(providerName = null) {
    const name = providerName || getCurrentProvider();

    // Return cached if same provider (and same tool mode for anthropic)
    if (activeProvider && currentProviderName === name) {
        return activeProvider;
    }

    // Load provider module
    let provider;
    switch (name) {
        case 'ollama':
            provider = require('./providers/ollama');
            break;
        case 'anthropic':
            // VAN-0034: Use tool-calling provider if enabled
            if (useToolMode) {
                console.log('[AI Provider] Loading Anthropic with TOOL CALLING');
                provider = require('./providers/anthropic-tools');
            } else {
                console.log('[AI Provider] Loading Anthropic (legacy mode)');
                provider = require('./providers/anthropic');
            }
            break;
        case 'openai':
            provider = require('./providers/openai');
            break;
        case 'google':
            provider = require('./providers/google');
            break;
        default:
            throw new Error(`Unknown provider: ${name}`);
    }

    activeProvider = provider;
    currentProviderName = name;
    return provider;
}

/**
 * Stream response using current provider
 */
async function streamResponse(userMessage, ws, options = {}) {
    const provider = getProvider();
    return provider.streamResponse(userMessage, ws, {
        ...options,
        model: getCurrentModel(),
        apiKey: getApiKey(getCurrentProvider())
    });
}

/**
 * Get available models for a provider
 */
async function getModels(providerName = null) {
    const name = providerName || getCurrentProvider();
    const provider = getProvider(name);

    if (provider.getModels) {
        return provider.getModels(getApiKey(name));
    }

    return [];
}

/**
 * Get current settings (with masked keys)
 */
function getSettings() {
    const maskKey = (key) => {
        if (!key) return null;
        if (key.length < 8) return '****';
        return key.substring(0, 4) + '...' + key.substring(key.length - 4);
    };

    return {
        provider: getCurrentProvider(),
        model: getCurrentModel(),
        apiKeys: {
            anthropic: maskKey(getApiKey('anthropic')),
            openai: maskKey(getApiKey('openai')),
            google: maskKey(getApiKey('google'))
        }
    };
}

module.exports = {
    getAvailableProviders,
    getCurrentProvider,
    getCurrentModel,
    setProvider,
    setModel,
    setApiKey,
    clearApiKey,
    getApiKey,
    getProvider,
    streamResponse,
    getModels,
    getSettings,
    // VAN-0034: Tool mode control
    setToolMode,
    getToolMode
};
