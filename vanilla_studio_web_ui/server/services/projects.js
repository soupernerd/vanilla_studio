const fs = require('fs');
const path = require('path');
const config = require('../config');

// Security: Blocked file patterns
const BLOCKED_PATTERNS = [
    /^\.\./, // Parent directory
    /\.\.$/, // Parent directory at end
    /\.\.\//, // Parent directory traversal
    /\/\.\./, // Parent directory traversal
];

// Security: Dangerous file extensions
const DANGEROUS_EXTENSIONS = new Set([
    'exe', 'bat', 'cmd', 'com', 'msi', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse',
    'ws', 'wsf', 'wsc', 'wsh', 'ps1', 'ps1xml', 'ps2', 'ps2xml', 'psc1', 'psc2',
    'msc', 'lnk', 'inf', 'reg', 'dll', 'cpl', 'hta', 'jar', 'sh', 'bash'
]);

/**
 * Validate and sanitize a path
 */
function sanitizePath(userPath) {
    if (!userPath || typeof userPath !== 'string') {
        throw new Error('Invalid path');
    }
    
    // Normalize slashes and remove leading/trailing slashes
    let cleaned = userPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    
    // Check for blocked patterns
    for (const pattern of BLOCKED_PATTERNS) {
        if (pattern.test(cleaned)) {
            throw new Error('Access denied: Invalid path pattern');
        }
    }
    
    // Block null bytes (null byte injection)
    if (cleaned.includes('\0')) {
        throw new Error('Access denied: Invalid characters in path');
    }
    
    return cleaned;
}

/**
 * Validate project name
 */
function validateProjectName(name) {
    if (!name || typeof name !== 'string') {
        throw new Error('Invalid project name');
    }
    if (!/^[a-zA-Z0-9_\-]+$/.test(name)) {
        throw new Error('Invalid project name: Only alphanumeric, underscore, and hyphen allowed');
    }
    if (name.length > 100) {
        throw new Error('Project name too long');
    }
    return name;
}

// Ensure projects root exists
if (!fs.existsSync(config.PROJECTS_ROOT)) {
    try {
        fs.mkdirSync(config.PROJECTS_ROOT, { recursive: true });
    } catch (err) {
        console.error('Failed to create projects root:', err);
    }
}

function listProjects() {
    try {
        if (!fs.existsSync(config.PROJECTS_ROOT)) return [];
        return fs.readdirSync(config.PROJECTS_ROOT)
            .filter(file => {
                const fullPath = path.join(config.PROJECTS_ROOT, file);
                return fs.statSync(fullPath).isDirectory();
            });
    } catch (err) {
        console.error('Error listing projects:', err);
        return [];
    }
}

function getProjectFiles(projectName) {
    const projectPath = path.join(config.PROJECTS_ROOT, projectName);
    if (!fs.existsSync(projectPath)) {
        throw new Error('Project not found');
    }

    const tree = [];

    function walk(dir, list) {
        const files = fs.readdirSync(dir);
        // Sort: directories first (alphabetically), then files (alphabetically)
        const entries = files.map(file => {
            const fullPath = path.join(dir, file);
            const stats = fs.statSync(fullPath);
            return { file, fullPath, stats, isDir: stats.isDirectory() };
        }).sort((a, b) => {
            if (a.isDir && !b.isDir) return -1;
            if (!a.isDir && b.isDir) return 1;
            return a.file.localeCompare(b.file);
        });
        
        entries.forEach(({ file, fullPath, stats, isDir }) => {
            const relPath = path.relative(projectPath, fullPath).replace(/\\/g, '/');

            if (isDir) {
                // VAN-0015: Filter out system/backup directories
                if (file === 'node_modules' || file === '.git' || file === '.studio' || file === '.ai-backups') return;
                const node = {
                    name: file,
                    path: relPath,
                    type: 'directory',
                    children: []
                };
                list.push(node);
                walk(fullPath, node.children);
            } else {
                list.push({
                    name: file,
                    path: relPath,
                    type: 'file',
                    size: stats.size
                });
            }
        });
    }

    walk(projectPath, tree);
    return tree;
}

function createProject(name) {
    // Validate name
    if (!/^[a-zA-Z0-9_\-]+$/.test(name)) {
        throw new Error('Invalid project name');
    }

    const projectPath = path.join(config.PROJECTS_ROOT, name);
    if (fs.existsSync(projectPath)) {
        throw new Error('Project already exists');
    }

    fs.mkdirSync(projectPath, { recursive: true });
    return { name, path: projectPath };
}

function createFile(projectName, filePath, content) {
    validateProjectName(projectName);
    const sanitizedPath = sanitizePath(filePath);
    
    const projectPath = path.join(config.PROJECTS_ROOT, projectName);
    const fullPath = path.join(projectPath, sanitizedPath);

    // Double-check path doesn't escape project root
    const resolvedPath = path.resolve(fullPath);
    const resolvedProject = path.resolve(projectPath);
    if (!resolvedPath.startsWith(resolvedProject + path.sep) && resolvedPath !== resolvedProject) {
        throw new Error('Access denied');
    }

    // Check file size (max 10MB for text content)
    if (content && content.length > 10 * 1024 * 1024) {
        throw new Error('File too large');
    }

    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(fullPath, content, 'utf-8');
    return { path: sanitizedPath };
}

function createFolder(projectName, folderPath) {
    validateProjectName(projectName);
    const sanitizedPath = sanitizePath(folderPath);
    
    const projectPath = path.join(config.PROJECTS_ROOT, projectName);
    const fullPath = path.join(projectPath, sanitizedPath);

    // Double-check path doesn't escape project root
    const resolvedPath = path.resolve(fullPath);
    const resolvedProject = path.resolve(projectPath);
    if (!resolvedPath.startsWith(resolvedProject + path.sep) && resolvedPath !== resolvedProject) {
        throw new Error('Access denied');
    }

    if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
    }

    return { path: sanitizedPath };
}

function deleteFile(projectName, filePath) {
    validateProjectName(projectName);
    const sanitizedPath = sanitizePath(filePath);
    
    const projectPath = path.join(config.PROJECTS_ROOT, projectName);
    const fullPath = path.join(projectPath, sanitizedPath);

    // Double-check path doesn't escape project root
    const resolvedPath = path.resolve(fullPath);
    const resolvedProject = path.resolve(projectPath);
    if (!resolvedPath.startsWith(resolvedProject + path.sep)) {
        throw new Error('Access denied');
    }

    if (!fs.existsSync(fullPath)) {
        throw new Error('File not found');
    }

    const stats = fs.statSync(fullPath);
    if (stats.isDirectory()) {
        fs.rmSync(fullPath, { recursive: true, force: true });
    } else {
        fs.unlinkSync(fullPath);
    }

    return { deleted: sanitizedPath };
}

function renameEntry(projectName, fromPath, toPath) {
    validateProjectName(projectName);
    const sanitizedFrom = sanitizePath(fromPath);
    const sanitizedTo = sanitizePath(toPath);
    
    const projectPath = path.join(config.PROJECTS_ROOT, projectName);
    const fullFrom = path.join(projectPath, sanitizedFrom);
    const fullTo = path.join(projectPath, sanitizedTo);

    // Double-check paths don't escape project root
    const resolvedFrom = path.resolve(fullFrom);
    const resolvedTo = path.resolve(fullTo);
    const resolvedProject = path.resolve(projectPath);
    
    if (!resolvedFrom.startsWith(resolvedProject + path.sep) || 
        !resolvedTo.startsWith(resolvedProject + path.sep)) {
        throw new Error('Access denied');
    }

    if (!fs.existsSync(fullFrom)) {
        throw new Error('Source not found');
    }

    if (fs.existsSync(fullTo)) {
        throw new Error('Destination already exists');
    }

    const destDir = path.dirname(fullTo);
    if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
    }

    fs.renameSync(fullFrom, fullTo);
    return { from: sanitizedFrom, to: sanitizedTo };
}

function getProjectContext(projectName) {
    const projectPath = path.join(config.PROJECTS_ROOT, projectName);
    if (!fs.existsSync(projectPath)) {
        throw new Error('Project not found');
    }

    const files = [];
    const maxFiles = 200;

    function walk(dir) {
        if (files.length >= maxFiles) return;
        const entries = fs.readdirSync(dir);
        entries.forEach(entry => {
            if (files.length >= maxFiles) return;
            // VAN-0021: Filter system/backup folders from AI context
            if (entry === 'node_modules' || entry === '.git' || entry === '.studio' || entry === '.ai-backups') return;
            const fullPath = path.join(dir, entry);
            const stats = fs.statSync(fullPath);
            const relPath = path.relative(projectPath, fullPath).replace(/\\/g, '/');
            if (stats.isDirectory()) {
                walk(fullPath);
            } else {
                files.push(relPath);
            }
        });
    }

    walk(projectPath);

    return { text: files.join('\n') };
}

module.exports = {
    listProjects,
    getProjectFiles,
    getProjectContext,
    createProject,
    createFile,
    createFolder,
    deleteFile,
    renameEntry
};
