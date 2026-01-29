const express = require('express');
const router = express.Router();
const projects = require('../services/projects');
const prompts = require('../services/prompts');
const personality = require('../services/personality');
// session.js removed - vanilla mode
const config = require('../config');
const fs = require('fs');
const path = require('path');
const search = require('../services/search');
const aiProvider = require('../services/ai-provider');
const aiEdits = require('../services/ai-edits');

// GET /api/projects
router.get('/projects', (req, res) => {
    res.json({ projects: projects.listProjects() });
});

// GET /api/projects/:name/files
router.get('/projects/:name/files', (req, res) => {
    try {
        const tree = projects.getProjectFiles(req.params.name);
        res.json({ files: tree });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/projects/:name/search?q=...
router.get('/projects/:name/search', async (req, res) => {
    const query = req.query.q || '';
    const limit = Number(req.query.limit || 200);
    try {
        const results = await search.searchProject(req.params.name, query, limit);
        res.json({ results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/projects/:name/file
router.get('/projects/:name/file', (req, res) => {
    const { path: filePath, raw } = req.query;
    if (!filePath) {
        return res.status(400).json({ error: 'path query parameter required' });
    }

    // MS-0004: Validate project name first
    const projectName = req.params.name;
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    // MS-0004: Resolve path to get canonical absolute path
    const projectRoot = path.resolve(config.PROJECTS_ROOT, projectName);
    const fullPath = path.resolve(projectRoot, filePath);

    // MS-0004: Verify the resolved path is within the project root
    if (!fullPath.startsWith(projectRoot + path.sep) && fullPath !== projectRoot) {
        return res.status(403).json({ error: 'Access denied' });
    }

    if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'File not found' });
    }

    try {
        const ext = path.extname(fullPath).toLowerCase();

        // MS-0031: Raw mode for binary files (PDF, images, etc.)
        if (raw === 'true') {
            const mimeTypes = {
                '.pdf': 'application/pdf',
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.gif': 'image/gif',
                '.webp': 'image/webp',
                '.svg': 'image/svg+xml',
                '.ico': 'image/x-icon'
            };
            const contentType = mimeTypes[ext] || 'application/octet-stream';
            res.setHeader('Content-Type', contentType);
            res.setHeader('Content-Disposition', `inline; filename="${path.basename(fullPath)}"`);
            return fs.createReadStream(fullPath).pipe(res);
        }

        // Default: read as text and return JSON
        const content = fs.readFileSync(fullPath, 'utf-8');
        res.json({ content, extension: ext });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/config
router.get('/config', (req, res) => {
    const hasRuntimeKey = !!(aiProvider.getApiKey('anthropic')
        || aiProvider.getApiKey('openai')
        || aiProvider.getApiKey('google'));
    res.json({
        hasApiKey: hasRuntimeKey
            || !!process.env.ANTHROPIC_API_KEY
            || !!process.env.OPENAI_API_KEY
            || !!process.env.GOOGLE_API_KEY,
        workspaceRoot: config.WORKSPACE_ROOT
    });
});

// POST /api/projects/:name/ai-edits (propose/apply)
router.post('/projects/:name/ai-edits', (req, res) => {
    const projectName = req.params.name;
    const payload = req.body || {};
    const mode = payload.mode || 'propose';
    try {
        if (mode === 'apply') {
            const result = aiEdits.applyEdits(projectName, payload.apply_token, payload.transaction_id);
            return res.json(result);
        }
        const proposed = aiEdits.proposeEdits(projectName, payload);
        return res.json(proposed);
    } catch (err) {
        return res.status(400).json({ error: err.message });
    }
});

// POST /api/projects/:name/ai-edits/rollback
router.post('/projects/:name/ai-edits/rollback', (req, res) => {
    const projectName = req.params.name;
    const { backup_id: backupId } = req.body || {};
    try {
        const result = aiEdits.rollbackBackup(projectName, backupId);
        return res.json({ success: true, ...result });
    } catch (err) {
        return res.status(400).json({ error: err.message });
    }
});

// GET /api/personality
router.get('/personality', (req, res) => {
    const forceReload = req.query.reload === 'true';
    res.json(personality.getPersonalityInfo(forceReload));
});

// POST /api/personality/reload - Force reload personality from disk
router.post('/personality/reload', (req, res) => {
    const info = personality.reloadPersonality();
    res.json({ success: true, personality: personality.getPersonalityInfo() });
});

// GET /api/personality/profiles - Get available baseline profiles
router.get('/personality/profiles', (req, res) => {
    res.json({ profiles: Object.keys(personality.BASELINE_PROFILES) });
});

// ============================================================
// AI PROVIDER SETTINGS API
// ============================================================

// GET /api/ai/providers - List available providers
router.get('/ai/providers', (req, res) => {
    res.json({ providers: aiProvider.getAvailableProviders() });
});

// GET /api/ai/models - Get models for current or specified provider
router.get('/ai/models', async (req, res) => {
    try {
        const provider = req.query.provider || aiProvider.getCurrentProvider();
        const models = await aiProvider.getModels(provider);
        res.json({ provider, models });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/ai/settings - Get current AI settings
router.get('/ai/settings', (req, res) => {
    res.json(aiProvider.getSettings());
});

// POST /api/ai/settings - Update AI settings
router.post('/ai/settings', (req, res) => {
    try {
        const { provider, model, apiKeys } = req.body;

        if (provider) {
            aiProvider.setProvider(provider);
        }

        if (model) {
            aiProvider.setModel(model);
        }

        if (apiKeys) {
            if (apiKeys.anthropic) aiProvider.setApiKey('anthropic', apiKeys.anthropic);
            if (apiKeys.openai) aiProvider.setApiKey('openai', apiKeys.openai);
            if (apiKeys.google) aiProvider.setApiKey('google', apiKeys.google);
        }

        res.json({ success: true, settings: aiProvider.getSettings() });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/ai/keys/clear - Clear a provider key from runtime settings
router.post('/ai/keys/clear', (req, res) => {
    try {
        const { provider } = req.body || {};
        if (!provider) {
            return res.status(400).json({ error: 'provider is required' });
        }
        aiProvider.clearApiKey(provider);
        return res.json({ success: true, settings: aiProvider.getSettings() });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

// POST /api/ai/test - Test API key for a provider
router.post('/ai/test', async (req, res) => {
    try {
        const { provider, apiKey } = req.body;

        // Simple test - try to get models
        const providerModule = aiProvider.getProvider(provider);
        if (providerModule.getModels) {
            const models = await providerModule.getModels(apiKey);
            res.json({ success: true, modelsCount: models.length });
        } else {
            res.json({ success: true, message: 'Provider does not support model listing' });
        }
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/projects
router.post('/projects', (req, res) => {
    try {
        const result = projects.createProject(req.body.name);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/projects/:name
// MS-0001: Added project name validation to prevent path traversal
router.delete('/projects/:name', (req, res) => {
    try {
        const projectName = req.params.name;

        // MS-0001: Validate project name to prevent path traversal
        if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
            return res.status(400).json({ error: 'Invalid project name' });
        }

        const projectFolder = path.join(config.PROJECTS_ROOT, projectName);

        if (!fs.existsSync(projectFolder)) {
            return res.status(404).json({ error: 'Project not found' });
        }

        fs.rmSync(projectFolder, { recursive: true, force: true });
        res.json({ success: true, deleted: [projectName] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/projects/:name/download
// MS-0002: Added project name validation to prevent path traversal
router.get('/projects/:name/download', async (req, res) => {
    try {
        const archiver = require('archiver');
        const projectName = req.params.name;

        // MS-0002: Validate project name to prevent path traversal
        if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
            return res.status(400).json({ error: 'Invalid project name' });
        }

        const projectFolder = path.join(config.PROJECTS_ROOT, projectName);

        if (!fs.existsSync(projectFolder)) {
            return res.status(404).json({ error: 'Project not found' });
        }

        // Set up zip response
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${projectName}.zip"`);

        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(res);

        archive.directory(projectFolder, projectName);

        await archive.finalize();
    } catch (err) {
        console.error('Download error:', err);
        res.status(500).json({ error: err.message });
    }
});

// POST /api/projects/:name/file
router.post('/projects/:name/file', (req, res) => {
    try {
        const result = projects.createFile(req.params.name, req.body.path, req.body.content);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/projects/:name/folder
router.post('/projects/:name/folder', (req, res) => {
    try {
        const result = projects.createFolder(req.params.name, req.body.path);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/projects/:name/file
router.delete('/projects/:name/file', (req, res) => {
    try {
        const result = projects.deleteFile(req.params.name, req.query.path);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH /api/projects/:name/rename
router.patch('/projects/:name/rename', (req, res) => {
    try {
        const { from, to } = req.body;
        if (!from || !to) {
            return res.status(400).json({ error: 'from and to are required' });
        }
        const result = projects.renameEntry(req.params.name, from, to);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH /api/projects/:name/styles - CSS Persistence for WYSIWYG
const styles = require('../services/styles');

router.patch('/projects/:name/styles', (req, res) => {
    try {
        const { file, selector, properties } = req.body;

        if (!file || !selector || !properties) {
            return res.status(400).json({
                error: 'Required: file, selector, properties'
            });
        }

        const result = styles.patchCSS(
            req.params.name,
            file,
            selector,
            properties
        );

        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// SESSION STATE API - REMOVED (Vanilla Mode)
// Session endpoints can be re-added by a personality
// ============================================================

// POST /api/debug/save_chat
// MS-0003: Added filename sanitization to prevent path traversal
router.post('/debug/save_chat', (req, res) => {
    try {
        const { content, filename } = req.body;
        if (!content) return res.status(400).json({ error: 'Content required' });

        const targetDir = path.join(config.WORKSPACE_ROOT, 'chat_test_responses');
        if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
        }

        // MS-0003: Sanitize filename to prevent path traversal
        let name = filename || `chat_${Date.now()}.md`;
        // Extract only the basename (removes any directory components)
        name = path.basename(name);
        // Reject if basename is empty, '.', '..', or contains null bytes
        if (!name || name === '.' || name === '..' || name.includes('\0')) {
            return res.status(400).json({ error: 'Invalid filename' });
        }

        const targetPath = path.join(targetDir, name);

        // Double-check the resolved path is within targetDir
        const resolvedPath = path.resolve(targetPath);
        const resolvedDir = path.resolve(targetDir);
        if (!resolvedPath.startsWith(resolvedDir + path.sep)) {
            return res.status(400).json({ error: 'Invalid filename' });
        }

        fs.writeFileSync(targetPath, content, 'utf-8');
        res.json({ success: true, path: targetPath });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// PENDING CHANGES API (MS-0027)
// Accept/reject AI-initiated file changes
// ============================================================

const pendingChanges = require('../services/pending-changes');

// Initialize pending changes manager
const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);

// GET /api/projects/:name/pending - List all pending changes
router.get('/projects/:name/pending', async (req, res) => {
    const projectName = req.params.name;

    // Validate project name
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    try {
        const pending = await pendingManager.getPending(projectName);
        res.json({
            projectName,
            count: pending.length,
            pending: pending.map(p => ({
                changeId: p.changeId,
                filePath: p.filePath,
                changedAt: p.changedAt,
                source: p.source,
                isNewFile: p.isNewFile,
                hasOriginal: p.originalContent !== null
            }))
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/projects/:name/pending/:filePath - Get specific pending change details
router.get('/projects/:name/pending/*', async (req, res) => {
    const projectName = req.params.name;
    const filePath = req.params[0]; // Capture everything after /pending/

    // Validate project name
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    if (!filePath) {
        return res.status(400).json({ error: 'filePath required' });
    }

    try {
        const change = await pendingManager.get(projectName, filePath);
        if (!change) {
            return res.status(404).json({ error: 'No pending change for this file' });
        }

        // Read current content for diff comparison
        let currentContent = null;
        const absolutePath = path.join(config.PROJECTS_ROOT, projectName, filePath);
        try {
            currentContent = fs.readFileSync(absolutePath, 'utf8');
        } catch (e) {
            // File may have been deleted
        }

        res.json({
            ...change,
            currentContent
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/projects/:name/pending/accept - Accept a pending change
router.post('/projects/:name/pending/accept', async (req, res) => {
    const projectName = req.params.name;
    const { filePath, changeId } = req.body || {};

    // Validate project name
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    try {
        let result;
        if (changeId) {
            result = await pendingManager.acceptByChangeId(changeId);
        } else if (filePath) {
            result = await pendingManager.accept(projectName, filePath);
        } else {
            return res.status(400).json({ error: 'filePath or changeId required' });
        }

        if (!result) {
            return res.status(404).json({ error: 'No pending change found' });
        }

        res.json({ success: true, accepted: result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/projects/:name/pending/reject - Reject a pending change (revert)
router.post('/projects/:name/pending/reject', async (req, res) => {
    const projectName = req.params.name;
    const { filePath, changeId } = req.body || {};

    // Validate project name
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    try {
        let result;
        if (changeId) {
            result = await pendingManager.rejectByChangeId(changeId);
        } else if (filePath) {
            result = await pendingManager.reject(projectName, filePath);
        } else {
            return res.status(400).json({ error: 'filePath or changeId required' });
        }

        if (!result) {
            return res.status(404).json({ error: 'No pending change found' });
        }

        res.json({ success: true, rejected: result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/projects/:name/pending/accept-all - Accept all pending changes
router.post('/projects/:name/pending/accept-all', async (req, res) => {
    const projectName = req.params.name;

    // Validate project name
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    try {
        const accepted = await pendingManager.acceptAll(projectName);
        res.json({ success: true, count: accepted.length, accepted });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/projects/:name/pending/reject-all - Reject all pending changes (revert all)
router.post('/projects/:name/pending/reject-all', async (req, res) => {
    const projectName = req.params.name;

    // Validate project name
    if (!projectName || !/^[a-zA-Z0-9_\-]+$/.test(projectName)) {
        return res.status(400).json({ error: 'Invalid project name' });
    }

    try {
        const rejected = await pendingManager.rejectAll(projectName);
        res.json({ success: true, count: rejected.length, rejected });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
