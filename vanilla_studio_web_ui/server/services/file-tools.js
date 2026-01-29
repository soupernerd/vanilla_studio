/**
 * File Tools - Structured Tool Definitions for AI File Operations
 * 
 * VAN-0034: Option C Implementation - Structured Tool Calling
 * 
 * This module defines the tools available to AI assistants for file operations.
 * Tools are executed synchronously and results are returned to the AI for
 * continuation or error handling.
 * 
 * Architecture:
 * 1. Tool schemas defined here (Anthropic format)
 * 2. Tool execution handlers process each tool call
 * 3. Results returned to AI in conversation flow
 * 4. AI can retry/adjust based on results
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const diff = require('diff');
const config = require('../config');

// Import existing security functions from ai-edits
const aiEdits = require('./ai-edits');

// MS-0027: Import pending changes manager for accept/reject workflow
const pendingChanges = require('./pending-changes');

// ============================================================
// TOOL DEFINITIONS (Anthropic Format)
// ============================================================

const FILE_TOOLS = [
    {
        name: 'read_file',
        description: 'Read the contents of a file. Use this before editing to understand current content. Returns file content or error if file does not exist.',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'File path relative to project root (e.g., "src/index.html", "styles/main.css")'
                }
            },
            required: ['path']
        }
    },
    {
        name: 'create_file',
        description: 'Create a new file with the specified content. Fails if file already exists (use write_file to overwrite).',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'File path relative to project root'
                },
                content: {
                    type: 'string',
                    description: 'Complete file content'
                }
            },
            required: ['path', 'content']
        }
    },
    {
        name: 'write_file',
        description: 'Write content to an existing file, replacing its entire contents. Use this for significant changes. Fails if file does not exist (use create_file for new files).',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'File path relative to project root'
                },
                content: {
                    type: 'string',
                    description: 'Complete new file content'
                }
            },
            required: ['path', 'content']
        }
    },
    {
        name: 'edit_file',
        description: 'Make a targeted edit to an existing file by replacing specific text. Best for small, precise changes. The old_text must match exactly (including whitespace).',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'File path relative to project root'
                },
                old_text: {
                    type: 'string',
                    description: 'Exact text to find and replace (must match exactly, including whitespace)'
                },
                new_text: {
                    type: 'string',
                    description: 'Replacement text'
                }
            },
            required: ['path', 'old_text', 'new_text']
        }
    },
    {
        name: 'delete_file',
        description: 'Delete a file. Use with caution.',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'File path relative to project root'
                }
            },
            required: ['path']
        }
    },
    {
        name: 'rename_file',
        description: 'Rename or move a file to a new path.',
        input_schema: {
            type: 'object',
            properties: {
                old_path: {
                    type: 'string',
                    description: 'Current file path relative to project root'
                },
                new_path: {
                    type: 'string',
                    description: 'New file path relative to project root'
                }
            },
            required: ['old_path', 'new_path']
        }
    },
    {
        name: 'create_folder',
        description: 'Create a new folder (directory). Parent directories are created automatically if needed.',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'Folder path relative to project root'
                }
            },
            required: ['path']
        }
    },
    {
        name: 'list_files',
        description: 'List files and folders in a directory. Useful for understanding project structure. Supports pagination and pattern filtering.',
        input_schema: {
            type: 'object',
            properties: {
                path: {
                    type: 'string',
                    description: 'Folder path relative to project root. Use "" or "." for project root.'
                },
                recursive: {
                    type: 'boolean',
                    description: 'If true, list all files recursively. Default false.'
                },
                // MS-0023: Pagination and filtering parameters
                limit: {
                    type: 'integer',
                    description: 'Maximum number of entries to return per type (files/folders). Default 100.'
                },
                offset: {
                    type: 'integer',
                    description: 'Number of entries to skip. Use with limit for pagination. Default 0.'
                },
                pattern: {
                    type: 'string',
                    description: 'Glob-like pattern to filter results (e.g., "*.js" for JS files, "src/*" for src folder contents).'
                }
            },
            required: ['path']
        }
    }
];

// ============================================================
// HELPER FUNCTIONS
// ============================================================

function getProjectRoot(projectName) {
    return path.join(config.PROJECTS_ROOT, projectName);
}

/**
 * Validate and sanitize path - reuse security from ai-edits
 */
function ensureSafePath(projectRoot, relPath) {
    if (!relPath || typeof relPath !== 'string') {
        throw new Error('Path must be a non-empty string');
    }

    const normalized = path.normalize(relPath).replace(/\\/g, '/');

    if (path.isAbsolute(normalized)) {
        throw new Error('Absolute paths not allowed');
    }

    if (normalized.includes('..')) {
        throw new Error('Parent directory traversal not allowed');
    }

    const segments = normalized.split('/');
    const blockedPatterns = [
        /^\./,  // Hidden files (except .studio)
        /^node_modules$/i,
        /^\.git$/i,
        /^\.env/i,
        /^\.vscode$/i
    ];

    for (const segment of segments) {
        if (segment === '.studio') continue;
        if (blockedPatterns.some(pattern => pattern.test(segment))) {
            throw new Error(`Access to '${segment}' not allowed`);
        }
    }

    const fullPath = path.join(projectRoot, normalized);

    if (!fullPath.startsWith(projectRoot)) {
        throw new Error('Path escapes project root');
    }

    return fullPath;
}

// Binary file extensions
const BINARY_EXTENSIONS = new Set([
    'jpg', 'jpeg', 'png', 'gif', 'bmp', 'ico', 'webp', 'svg',
    'mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv',
    'mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a',
    'zip', 'rar', '7z', 'tar', 'gz', 'bz2',
    'exe', 'dll', 'so', 'dylib', 'bin',
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
    'ttf', 'otf', 'woff', 'woff2', 'eot',
    'db', 'sqlite', 'sqlite3', 'mdb'
]);

function isBinaryFile(filePath) {
    const ext = path.extname(filePath).slice(1).toLowerCase();
    return BINARY_EXTENSIONS.has(ext);
}

// Max file size (5MB)
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

// ============================================================
// MS-0022: Tool Operation Tracking
// Enables state management and provides abort capability
// ============================================================

// Track in-flight operations by connection ID
const activeOperations = new Map();

/**
 * Start tracking a tool operation
 * @returns {string} operationId
 */
function startOperation(connectionId, toolName, input) {
    const operationId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    if (!activeOperations.has(connectionId)) {
        activeOperations.set(connectionId, new Map());
    }

    activeOperations.get(connectionId).set(operationId, {
        toolName,
        input: { ...input, path: input.path }, // Minimal input copy
        startedAt: Date.now(),
        aborted: false
    });

    return operationId;
}

/**
 * Complete a tracked operation
 */
function completeOperation(connectionId, operationId, success) {
    const connOps = activeOperations.get(connectionId);
    if (connOps) {
        connOps.delete(operationId);
        if (connOps.size === 0) {
            activeOperations.delete(connectionId);
        }
    }
}

/**
 * Abort all operations for a connection
 */
function abortAllOperations(connectionId) {
    const connOps = activeOperations.get(connectionId);
    if (connOps) {
        for (const [opId, op] of connOps) {
            op.aborted = true;
        }
        console.log(`[MS-0022] Aborted ${connOps.size} operations for connection`);
    }
}

/**
 * Check if an operation was aborted
 */
function isOperationAborted(connectionId, operationId) {
    const connOps = activeOperations.get(connectionId);
    return connOps?.get(operationId)?.aborted ?? false;
}

/**
 * Get count of active operations for a connection
 */
function getActiveOperationCount(connectionId) {
    return activeOperations.get(connectionId)?.size ?? 0;
}

// ============================================================
// TOOL EXECUTION HANDLERS
// ============================================================

/**
 * Execute a tool call and return the result
 * 
 * @param {string} toolName - Name of the tool to execute
 * @param {object} input - Tool input parameters
 * @param {string} projectName - Current project name
 * @returns {object} - { success: boolean, result?: any, error?: string }
 */
async function executeTool(toolName, input, projectName) {
    if (!projectName) {
        return { success: false, error: 'No project selected' };
    }

    const projectRoot = getProjectRoot(projectName);

    if (!fs.existsSync(projectRoot)) {
        return { success: false, error: `Project '${projectName}' not found` };
    }

    try {
        switch (toolName) {
            case 'read_file':
                return executeReadFile(projectRoot, input);
            case 'create_file':
                return await executeCreateFile(projectRoot, input, projectName);
            case 'write_file':
                return await executeWriteFile(projectRoot, input, projectName);
            case 'edit_file':
                return await executeEditFile(projectRoot, input, projectName);
            case 'delete_file':
                return await executeDeleteFile(projectRoot, input, projectName);
            case 'rename_file':
                return executeRenameFile(projectRoot, input);
            case 'create_folder':
                return executeCreateFolder(projectRoot, input);
            case 'list_files':
                return executeListFiles(projectRoot, input);
            default:
                return { success: false, error: `Unknown tool: ${toolName}` };
        }
    } catch (err) {
        return { success: false, error: err.message };
    }
}

function executeReadFile(projectRoot, input) {
    const { path: relPath } = input;
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (!fs.existsSync(fullPath)) {
        return { success: false, error: `File not found: ${relPath}` };
    }

    if (isBinaryFile(relPath)) {
        return { success: false, error: `Cannot read binary file: ${relPath}` };
    }

    const stats = fs.statSync(fullPath);
    if (stats.isDirectory()) {
        return { success: false, error: `Path is a directory, not a file: ${relPath}` };
    }

    if (stats.size > MAX_FILE_SIZE_BYTES) {
        return { success: false, error: `File too large (${Math.round(stats.size / 1024)}KB). Max: ${MAX_FILE_SIZE_BYTES / 1024}KB` };
    }

    const content = fs.readFileSync(fullPath, 'utf8');

    // MS-0015: Limit character count to prevent context overflow
    const MAX_CHARS = 50000;
    const lineCount = content.split('\n').length;

    if (content.length > MAX_CHARS) {
        return {
            success: true,
            result: {
                path: relPath,
                content: content.substring(0, MAX_CHARS),
                size: stats.size,
                lines: lineCount,
                truncated: true,
                warning: `File truncated at ${MAX_CHARS} characters. Total size: ${content.length} chars, ${lineCount} lines. To read specific sections, you can use edit_file or write_file with targeted changes instead of reading the entire file.`
            }
        };
    }

    return {
        success: true,
        result: {
            path: relPath,
            content: content,
            size: stats.size,
            lines: lineCount
        }
    };
}

async function executeCreateFile(projectRoot, input, projectName) {
    const { path: relPath, content } = input || {};
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (isBinaryFile(relPath)) {
        return { success: false, error: `Cannot create binary files: ${relPath}` };
    }

    if (typeof content !== 'string') {
        return { success: false, error: 'Content must be a string for create_file.' };
    }

    if (fs.existsSync(fullPath)) {
        return { success: false, error: `File already exists: ${relPath}. Use write_file to overwrite.` };
    }

    const contentSize = Buffer.byteLength(content, 'utf8');
    if (contentSize > MAX_FILE_SIZE_BYTES) {
        return { success: false, error: `Content too large (${Math.round(contentSize / 1024)}KB). Max: ${MAX_FILE_SIZE_BYTES / 1024}KB` };
    }

    // MS-0027: Record pending change BEFORE writing (for new file, records null original)
    let pendingRecord = null;
    const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
    if (pendingManager) {
        try {
            pendingRecord = await pendingManager.recordChange(projectName, relPath, {
                source: 'ai',
                metadata: { tool: 'create_file' }
            });
        } catch (err) {
            console.warn('[file-tools] Failed to record pending change:', err.message);
        }
    }

    // Create parent directories if needed
    const dir = path.dirname(fullPath);
    fs.mkdirSync(dir, { recursive: true });

    fs.writeFileSync(fullPath, content, 'utf8');

    return {
        success: true,
        result: {
            path: relPath,
            action: 'created',
            size: contentSize,
            lines: content.split('\n').length,
            changeId: pendingRecord?.changeId || null,
            pending: !!pendingRecord
        }
    };
}

async function executeWriteFile(projectRoot, input, projectName) {
    const { path: relPath, content } = input || {};
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (isBinaryFile(relPath)) {
        return { success: false, error: `Cannot write to binary files: ${relPath}` };
    }

    if (typeof content !== 'string') {
        return { success: false, error: 'Content must be a string for write_file.' };
    }

    if (!fs.existsSync(fullPath)) {
        return { success: false, error: `File not found: ${relPath}. Use create_file for new files.` };
    }

    const stats = fs.statSync(fullPath);
    if (stats.isDirectory()) {
        return { success: false, error: `Path is a directory: ${relPath}` };
    }

    const contentSize = Buffer.byteLength(content, 'utf8');
    if (contentSize > MAX_FILE_SIZE_BYTES) {
        return { success: false, error: `Content too large (${Math.round(contentSize / 1024)}KB). Max: ${MAX_FILE_SIZE_BYTES / 1024}KB` };
    }

    // MS-0027: Record pending change BEFORE writing (captures original content)
    let pendingRecord = null;
    const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
    if (pendingManager) {
        try {
            pendingRecord = await pendingManager.recordChange(projectName, relPath, {
                source: 'ai',
                metadata: { tool: 'write_file' }
            });
        } catch (err) {
            console.warn('[file-tools] Failed to record pending change:', err.message);
        }
    }

    // Read old content for diff
    const oldContent = fs.readFileSync(fullPath, 'utf8');

    // Write new content
    fs.writeFileSync(fullPath, content, 'utf8');

    // Generate diff for context
    const diffText = diff.createTwoFilesPatch(relPath, relPath, oldContent, content);

    return {
        success: true,
        result: {
            path: relPath,
            action: 'updated',
            oldSize: Buffer.byteLength(oldContent, 'utf8'),
            newSize: contentSize,
            diff: diffText.slice(0, 2000), // Truncate diff for AI context
            changeId: pendingRecord?.changeId || null,
            pending: !!pendingRecord
        }
    };
}

async function executeEditFile(projectRoot, input, projectName) {
    const { path: relPath, old_text, new_text } = input || {};
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (isBinaryFile(relPath)) {
        return { success: false, error: `Cannot edit binary files: ${relPath}` };
    }

    if (typeof old_text !== 'string' || typeof new_text !== 'string') {
        return { success: false, error: 'old_text and new_text must be strings for edit_file.' };
    }

    if (!fs.existsSync(fullPath)) {
        return { success: false, error: `File not found: ${relPath}` };
    }

    const content = fs.readFileSync(fullPath, 'utf8');

    // Try exact match first
    let idx = content.indexOf(old_text);

    // If exact match fails, try with normalized whitespace
    if (idx === -1) {
        const normalizedContent = content.replace(/[ \t]+/g, ' ').replace(/^ +| +$/gm, '');
        const normalizedOldText = old_text.replace(/[ \t]+/g, ' ').replace(/^ +| +$/gm, '');

        if (normalizedContent.includes(normalizedOldText)) {
            return {
                success: false,
                error: `Text found with different whitespace. Please ensure old_text matches exactly, including spaces and indentation.`
            };
        }

        return { success: false, error: `Text not found in file: "${old_text.slice(0, 100)}..."` };
    }

    // Check for multiple occurrences
    const secondIdx = content.indexOf(old_text, idx + 1);
    if (secondIdx !== -1) {
        return {
            success: false,
            error: `Text appears multiple times in file. Include more context to make it unique.`
        };
    }

    // MS-0027: Record pending change BEFORE writing (captures original content)
    let pendingRecord = null;
    const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
    if (pendingManager) {
        try {
            pendingRecord = await pendingManager.recordChange(projectName, relPath, {
                source: 'ai',
                metadata: { tool: 'edit_file' }
            });
        } catch (err) {
            console.warn('[file-tools] Failed to record pending change:', err.message);
        }
    }

    // Apply the edit
    const newContent = content.slice(0, idx) + new_text + content.slice(idx + old_text.length);
    fs.writeFileSync(fullPath, newContent, 'utf8');

    return {
        success: true,
        result: {
            path: relPath,
            action: 'edited',
            replacedChars: old_text.length,
            newChars: new_text.length,
            changeId: pendingRecord?.changeId || null,
            pending: !!pendingRecord
        }
    };
}

async function executeDeleteFile(projectRoot, input, projectName) {
    const { path: relPath } = input;
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (!fs.existsSync(fullPath)) {
        return { success: false, error: `File not found: ${relPath}` };
    }

    const stats = fs.statSync(fullPath);
    if (stats.isDirectory()) {
        return { success: false, error: `Cannot delete directory with delete_file. Path: ${relPath}` };
    }

    // MS-0027: Record pending change BEFORE deleting (captures original content)
    let pendingRecord = null;
    const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
    if (pendingManager) {
        try {
            pendingRecord = await pendingManager.recordChange(projectName, relPath, {
                source: 'ai',
                metadata: { tool: 'delete_file' }
            });
        } catch (err) {
            console.warn('[file-tools] Failed to record pending change:', err.message);
        }
    }

    fs.unlinkSync(fullPath);

    return {
        success: true,
        result: {
            path: relPath,
            action: 'deleted',
            changeId: pendingRecord?.changeId || null,
            pending: !!pendingRecord
        }
    };
}

function executeRenameFile(projectRoot, input) {
    const { old_path, new_path } = input;
    const fullOldPath = ensureSafePath(projectRoot, old_path);
    const fullNewPath = ensureSafePath(projectRoot, new_path);

    if (!fs.existsSync(fullOldPath)) {
        return { success: false, error: `Source not found: ${old_path}` };
    }

    if (fs.existsSync(fullNewPath)) {
        return { success: false, error: `Destination already exists: ${new_path}` };
    }

    // Create parent directories if needed
    const dir = path.dirname(fullNewPath);
    fs.mkdirSync(dir, { recursive: true });

    fs.renameSync(fullOldPath, fullNewPath);

    return {
        success: true,
        result: {
            old_path: old_path,
            new_path: new_path,
            action: 'renamed'
        }
    };
}

function executeCreateFolder(projectRoot, input) {
    const { path: relPath } = input;
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (fs.existsSync(fullPath)) {
        const stats = fs.statSync(fullPath);
        if (stats.isDirectory()) {
            return { success: true, result: { path: relPath, action: 'exists' } };
        }
        return { success: false, error: `Path exists and is a file: ${relPath}` };
    }

    fs.mkdirSync(fullPath, { recursive: true });

    return {
        success: true,
        result: {
            path: relPath,
            action: 'created'
        }
    };
}

function executeListFiles(projectRoot, input) {
    // MS-0023: Extract pagination and filtering parameters
    const { path: relPath, recursive, limit, offset, pattern } = input;
    const maxLimit = Math.min(limit || 100, 500); // Cap at 500 to prevent context overflow
    const skipOffset = Math.max(offset || 0, 0);

    // Handle empty path for root
    const targetPath = (!relPath || relPath === '.' || relPath === '')
        ? projectRoot
        : ensureSafePath(projectRoot, relPath);

    if (!fs.existsSync(targetPath)) {
        return { success: false, error: `Directory not found: ${relPath || '.'}` };
    }

    const stats = fs.statSync(targetPath);
    if (!stats.isDirectory()) {
        return { success: false, error: `Not a directory: ${relPath}` };
    }

    const files = [];
    const folders = [];

    // MS-0023: Simple glob pattern matching (supports * wildcard)
    const matchesPattern = (pathStr) => {
        if (!pattern) return true;
        // Convert glob pattern to regex
        const regexPattern = pattern
            .replace(/\./g, '\\.')  // Escape dots
            .replace(/\*/g, '.*')   // * matches anything
            .replace(/\?/g, '.');   // ? matches single char
        try {
            const regex = new RegExp(`^${regexPattern}$`, 'i');
            const filename = path.basename(pathStr);
            return regex.test(filename) || regex.test(pathStr);
        } catch {
            return true; // If pattern is invalid, include everything
        }
    };

    function listDir(dir, prefix = '') {
        const entries = fs.readdirSync(dir, { withFileTypes: true });

        for (const entry of entries) {
            // Skip hidden files and special directories
            if (entry.name.startsWith('.')) continue;
            if (entry.name === 'node_modules') continue;

            const entryPath = prefix ? `${prefix}/${entry.name}` : entry.name;

            if (entry.isDirectory()) {
                if (matchesPattern(entryPath)) {
                    folders.push(entryPath);
                }
                if (recursive) {
                    listDir(path.join(dir, entry.name), entryPath);
                }
            } else {
                if (matchesPattern(entryPath)) {
                    files.push(entryPath);
                }
            }
        }
    }

    listDir(targetPath);

    // MS-0023: Apply pagination
    const paginatedFolders = folders.slice(skipOffset, skipOffset + maxLimit);
    const paginatedFiles = files.slice(skipOffset, skipOffset + maxLimit);

    const hasMoreFolders = skipOffset + maxLimit < folders.length;
    const hasMoreFiles = skipOffset + maxLimit < files.length;

    return {
        success: true,
        result: {
            path: relPath || '.',
            folders: paginatedFolders,
            files: paginatedFiles,
            totalFolders: folders.length,
            totalFiles: files.length,
            // MS-0023: Pagination metadata
            pagination: {
                limit: maxLimit,
                offset: skipOffset,
                hasMoreFolders,
                hasMoreFiles,
                nextOffset: hasMoreFolders || hasMoreFiles ? skipOffset + maxLimit : null
            },
            ...(pattern ? { pattern } : {})
        }
    };
}

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
    FILE_TOOLS,
    executeTool,
    // Export individual handlers for testing
    executeReadFile,
    executeCreateFile,
    executeWriteFile,
    executeEditFile,
    executeDeleteFile,
    executeRenameFile,
    executeCreateFolder,
    executeListFiles,
    // MS-0022: Operation tracking exports
    startOperation,
    completeOperation,
    abortAllOperations,
    isOperationAborted,
    getActiveOperationCount
};
