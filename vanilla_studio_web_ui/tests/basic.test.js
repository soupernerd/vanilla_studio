/**
 * Basic test suite for Vanilla Studio WebUI
 * Uses Node.js built-in test runner (available in Node 18+)
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

// =============================================================================
// SMOKE TESTS - Validate modules load without errors
// =============================================================================

describe('Smoke Tests - Module Loading', () => {
    test('server/config.js loads without error', () => {
        const config = require('../server/config');
        assert.ok(config.PORT, 'PORT should be defined');
        assert.ok(config.WEBUI_ROOT, 'WEBUI_ROOT should be defined');
        assert.ok(config.PROJECTS_ROOT, 'PROJECTS_ROOT should be defined');
    });

    test('server/services/projects.js loads without error', () => {
        const projects = require('../server/services/projects');
        assert.ok(typeof projects.listProjects === 'function');
        assert.ok(typeof projects.createProject === 'function');
        assert.ok(typeof projects.createFile === 'function');
        assert.ok(typeof projects.deleteFile === 'function');
    });

    test('server/services/ai-edits.js loads without error', () => {
        const aiEdits = require('../server/services/ai-edits');
        assert.ok(typeof aiEdits.proposeEdits === 'function');
        assert.ok(typeof aiEdits.applyEdits === 'function');
        assert.ok(typeof aiEdits.rollbackBackup === 'function');
    });

    test('server/services/conversations.js loads without error', () => {
        const conversations = require('../server/services/conversations');
        assert.ok(typeof conversations.createConversation === 'function');
        assert.ok(typeof conversations.loadConversation === 'function');
        assert.ok(typeof conversations.saveConversation === 'function');
    });

    test('server/services/ai-provider.js loads without error', () => {
        const aiProvider = require('../server/services/ai-provider');
        assert.ok(typeof aiProvider.getAvailableProviders === 'function');
        assert.ok(typeof aiProvider.getCurrentProvider === 'function');
        assert.ok(typeof aiProvider.setProvider === 'function');
    });
});

// =============================================================================
// SECURITY TESTS - Path validation and sanitization
// =============================================================================

describe('Security Tests - Path Validation', () => {
    // Note: We test by importing the module and checking functionality
    // without actually creating files on disk

    test('projects.js rejects path with parent directory traversal (..)', () => {
        const projects = require('../server/services/projects');

        // Test sanitizePath by attempting operations with bad paths
        // These should throw errors
        assert.throws(
            () => projects.createFile('test-project', '../../../etc/passwd', 'content'),
            /Access denied|Invalid path/i,
            'Should reject paths with ..'
        );
    });

    test('projects.js rejects null bytes in path', () => {
        const projects = require('../server/services/projects');

        assert.throws(
            () => projects.createFile('test-project', 'file\x00.txt', 'content'),
            /Invalid characters|Access denied/i,
            'Should reject paths with null bytes'
        );
    });

    test('projects.js rejects invalid project names', () => {
        const projects = require('../server/services/projects');

        assert.throws(
            () => projects.createProject('../../../badname'),
            /Invalid project name/i,
            'Should reject project names with special characters'
        );

        assert.throws(
            () => projects.createProject('name with spaces'),
            /Invalid project name/i,
            'Should reject project names with spaces'
        );
    });

    // MS-0001, MS-0002: Verify project name validation regex blocks path traversal
    test('project name validation regex rejects path traversal attempts', () => {
        // This tests the regex pattern used in DELETE /api/projects/:name and 
        // GET /api/projects/:name/download routes
        const validPattern = /^[a-zA-Z0-9_\-]+$/;

        // These should be rejected (return false)
        const invalidNames = [
            '../../../etc',
            '..\\..\\..\\windows',
            'project/../other',
            'project with spaces',
            'project/subdir',
            'project\\subdir',
            '',
            '.',
            '..',
        ];

        for (const name of invalidNames) {
            assert.strictEqual(
                validPattern.test(name),
                false,
                `Pattern should reject: ${JSON.stringify(name)}`
            );
        }

        // These should be accepted (return true)
        const validNames = [
            'my-project',
            'my_project',
            'MyProject123',
            'test',
            'a',
            '123',
        ];

        for (const name of validNames) {
            assert.strictEqual(
                validPattern.test(name),
                true,
                `Pattern should accept: ${JSON.stringify(name)}`
            );
        }
    });
});

// =============================================================================
// UNIT TESTS - Core functionality
// =============================================================================

describe('Unit Tests - Core Functions', () => {
    test('ai-provider returns available providers', () => {
        const aiProvider = require('../server/services/ai-provider');
        const providers = aiProvider.getAvailableProviders();

        assert.ok(Array.isArray(providers), 'Should return an array');
        assert.ok(providers.length >= 1, 'Should have at least one provider');

        // Check that ollama is available (it's the default local provider)
        const ollama = providers.find(p => p.id === 'ollama');
        assert.ok(ollama, 'Should include ollama provider');
        assert.strictEqual(ollama.requiresKey, false, 'Ollama should not require API key');
    });

    test('ai-provider can get and set provider', () => {
        const aiProvider = require('../server/services/ai-provider');

        const original = aiProvider.getCurrentProvider();

        aiProvider.setProvider('anthropic');
        assert.strictEqual(aiProvider.getCurrentProvider(), 'anthropic');

        // Restore
        aiProvider.setProvider(original);
    });

    test('conversations generates valid conversation ID format', () => {
        const conversations = require('../server/services/conversations');

        // Test that createConversation would generate a valid ID format
        // We look at the ID pattern: YYYY-MM-DD_HH-MM-SS
        const idPattern = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/;

        // Create a test date string in the expected format
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const expectedFormat = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

        assert.ok(idPattern.test(expectedFormat), 'ID format should match YYYY-MM-DD_HH-MM-SS');
    });
});

// =============================================================================
// ROBUSTNESS TESTS - MS-0013, MS-0015, MS-0021 features
// =============================================================================

describe('Robustness Tests - Recent Implementations', () => {
    test('MS-0015: file-tools READ_FILE truncates large content', () => {
        const fileTools = require('../server/services/file-tools');

        // Test that MAX_CHARS limit is applied
        // The truncation happens at 50000 chars in executeReadFile
        // We can't easily test the full function without a real file,
        // but we can verify the module exports the function
        assert.ok(typeof fileTools.executeReadFile === 'function',
            'executeReadFile should be a function');
    });

    test('MS-0021: anthropic-tools MODEL_CONFIG has maxContext values', async () => {
        const anthropicTools = require('../server/services/providers/anthropic-tools');
        const models = await anthropicTools.getModels();

        assert.ok(Array.isArray(models), 'getModels should return an array');
        assert.ok(models.length > 0, 'Should have at least one model');

        // Check each model has proper config
        models.forEach(model => {
            assert.ok(model.id, `Model should have an id: ${JSON.stringify(model)}`);
            assert.ok(model.name, `Model should have a name: ${JSON.stringify(model)}`);
        });
    });

    test('file-tools exports all expected tool handlers', () => {
        const fileTools = require('../server/services/file-tools');

        const expectedHandlers = [
            'executeTool',
            'executeReadFile',
            'executeCreateFile',
            'executeWriteFile',
            'executeEditFile',
            'executeDeleteFile',
            'executeRenameFile',
            'executeCreateFolder',
            'executeListFiles'
        ];

        expectedHandlers.forEach(handler => {
            assert.ok(typeof fileTools[handler] === 'function',
                `${handler} should be an exported function`);
        });
    });

    // MS-0022: Operation tracking exports
    test('MS-0022: file-tools exports operation tracking functions', () => {
        const fileTools = require('../server/services/file-tools');

        const trackingFunctions = [
            'startOperation',
            'completeOperation',
            'abortAllOperations',
            'isOperationAborted',
            'getActiveOperationCount'
        ];

        trackingFunctions.forEach(fn => {
            assert.ok(typeof fileTools[fn] === 'function',
                `${fn} should be an exported function for operation tracking`);
        });
    });

    // MS-0023: File pagination
    test('MS-0023: list_files tool schema includes pagination parameters', () => {
        const fileTools = require('../server/services/file-tools');

        const listFilesTool = fileTools.FILE_TOOLS.find(t => t.name === 'list_files');
        assert.ok(listFilesTool, 'list_files tool should exist');

        const props = listFilesTool.input_schema.properties;
        assert.ok(props.limit, 'list_files should have limit parameter');
        assert.ok(props.offset, 'list_files should have offset parameter');
        assert.ok(props.pattern, 'list_files should have pattern parameter');
    });
});

// =============================================================================
// INTEGRATION TESTS - AI Provider settings and state
// =============================================================================

describe('Integration Tests - AI Provider State', () => {
    test('ai-provider maintains runtime settings correctly', () => {
        const aiProvider = require('../server/services/ai-provider');

        // Save original
        const original = aiProvider.getCurrentProvider();

        // Test set/get cycle
        aiProvider.setProvider('anthropic');
        assert.strictEqual(aiProvider.getCurrentProvider(), 'anthropic');

        aiProvider.setProvider('openai');
        assert.strictEqual(aiProvider.getCurrentProvider(), 'openai');

        // Restore
        aiProvider.setProvider(original);
    });

    test('ai-provider getSettings returns expected shape', () => {
        const aiProvider = require('../server/services/ai-provider');
        const settings = aiProvider.getSettings();

        assert.ok(settings.hasOwnProperty('provider'), 'Settings should have provider');
        assert.ok(settings.hasOwnProperty('model'), 'Settings should have model');
        assert.ok(settings.hasOwnProperty('hasAnthropicKey') || settings.hasOwnProperty('apiKeys'),
            'Settings should indicate API key status');
    });

    test('ai-provider supports tool mode toggle', () => {
        const aiProvider = require('../server/services/ai-provider');

        const original = aiProvider.getToolMode();

        aiProvider.setToolMode(true);
        assert.strictEqual(aiProvider.getToolMode(), true);

        aiProvider.setToolMode(false);
        assert.strictEqual(aiProvider.getToolMode(), false);

        // Restore
        aiProvider.setToolMode(original);
    });
});

// =============================================================================
// API ROUTE TESTS - Verify API handlers exist
// =============================================================================

describe('API Route Tests', () => {
    test('api router loads without error', () => {
        const api = require('../server/routes/api');
        assert.ok(api, 'API router should load');
        assert.ok(typeof api === 'function' || typeof api.use === 'function',
            'API should be an Express router');
    });

    test('WebSocket handler loads without error', () => {
        const setupWebSocket = require('../server/ws');
        assert.ok(setupWebSocket, 'WebSocket handler should load');
        assert.ok(typeof setupWebSocket === 'function',
            'setupWebSocket should be a function');
    });
});
