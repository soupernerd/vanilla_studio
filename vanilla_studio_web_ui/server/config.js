const path = require('path');
require('dotenv').config();

const WEBUI_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(WEBUI_ROOT, '..');
const PROJECTS_ROOT = path.join(WORKSPACE_ROOT, 'vanilla_studio_web_ui_projects');
const PERSONALITIES_ROOT = path.join(WORKSPACE_ROOT, 'vanilla_studio_web_ui/personalities');
const PERSONALITY_NAME = process.env.PERSONALITY || '';
const PERSONALITY_PATH = process.env.PERSONALITY_PATH || '';

module.exports = {
    PORT: process.env.PORT || 3456,
    WEBUI_ROOT,
    WORKSPACE_ROOT,
    PROJECTS_ROOT,
    PERSONALITIES_ROOT,
    PERSONALITY_NAME,
    PERSONALITY_PATH,

    // Ollama (Local)
    OLLAMA_URL: process.env.OLLAMA_URL || 'http://localhost:11434',
    OLLAMA_MODEL: process.env.OLLAMA_MODEL || '',

    // AI Provider Settings
    AI_PROVIDER: process.env.AI_PROVIDER || 'ollama',
    AI_MODEL: process.env.AI_MODEL || process.env.OLLAMA_MODEL || '',

    // API Keys
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY || ''
};

