const { spawn } = require('child_process');
const path = require('path');
const config = require('../config');
const fs = require('fs');

function resolveProjectDir(projectName) {
    const root = path.resolve(config.PROJECTS_ROOT);
    const projectRoot = path.resolve(root, projectName);
    if (!projectRoot.startsWith(root + path.sep)) return null;
    if (!fs.existsSync(projectRoot)) return null;
    return projectRoot;
}

function parseRipgrepLine(line, projectRoot) {
    const match = line.match(/^(.*?):(\d+):(\d+):(.*)$/);
    if (!match) return null;
    const absPath = match[1];
    const relPath = path.relative(projectRoot, absPath).replace(/\\/g, '/');
    return {
        path: relPath,
        line: Number(match[2]),
        column: Number(match[3]),
        text: match[4]
    };
}

function searchProject(projectName, query, limit = 200) {
    return new Promise((resolve, reject) => {
        const projectRoot = resolveProjectDir(projectName);
        if (!projectRoot) {
            reject(new Error('Project not found'));
            return;
        }

        if (!query || !query.trim()) {
            resolve([]);
            return;
        }

        const args = [
            '--vimgrep',
            '--no-heading',
            '--column',
            '--line-number',
            '--max-count',
            String(limit),
            '--glob',
            '!node_modules/**',
            '--glob',
            '!.git/**',
            '--glob',
            '!.studio/**',
            '--glob',
            '!.ai-backups/**',
            '--',
            query,
            projectRoot
        ];

        const results = [];
        const rg = spawn('rg', args, { windowsHide: true });

        rg.stdout.on('data', (data) => {
            const lines = data.toString('utf-8').split(/\r?\n/);
            lines.forEach((line) => {
                if (!line) return;
                const parsed = parseRipgrepLine(line, projectRoot);
                if (parsed) results.push(parsed);
            });
        });

        rg.stderr.on('data', (data) => {
            // Ignore ripgrep "no matches" noise; wait for close.
        });

        rg.on('error', (err) => {
            if (err.code === 'ENOENT') {
                try {
                    const fallbackResults = simpleSearchProject(projectRoot, query, limit);
                    resolve(fallbackResults);
                } catch (fallbackErr) {
                    reject(fallbackErr);
                }
            } else {
                reject(err);
            }
        });

        rg.on('close', () => resolve(results));
    });
}

function simpleSearchProject(projectRoot, query, limit) {
    const results = [];
    const normalizedQuery = query.toLowerCase();
    const maxFileSize = 1024 * 1024;

    const walk = (dir) => {
        if (results.length >= limit) return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (results.length >= limit) break;
            if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.studio' || entry.name === '.ai-backups') continue;
            const fullPath = path.join(dir, entry.name);
            const relPath = path.relative(projectRoot, fullPath).replace(/\\/g, '/');
            
            // Check if filename itself matches the query
            if (entry.name.toLowerCase().includes(normalizedQuery)) {
                results.push({
                    path: relPath,
                    line: 0,
                    column: 0,
                    text: `[Filename match] ${entry.name}`,
                    isFilenameMatch: true
                });
            }
            
            if (entry.isDirectory()) {
                walk(fullPath);
                continue;
            }
            if (!entry.isFile()) continue;
            const stats = fs.statSync(fullPath);
            if (stats.size > maxFileSize) continue;
            let content;
            try {
                content = fs.readFileSync(fullPath, 'utf-8');
            } catch {
                continue;
            }
            const lines = content.split(/\r?\n/);
            for (let i = 0; i < lines.length; i += 1) {
                if (results.length >= limit) break;
                const lineText = lines[i];
                const index = lineText.toLowerCase().indexOf(normalizedQuery);
                if (index === -1) continue;
                results.push({
                    path: relPath,
                    line: i + 1,
                    column: index + 1,
                    text: lineText.trim()
                });
            }
        }
    };

    walk(projectRoot);
    
    // Sort results: filename matches first, then by path
    results.sort((a, b) => {
        if (a.isFilenameMatch && !b.isFilenameMatch) return -1;
        if (!a.isFilenameMatch && b.isFilenameMatch) return 1;
        return a.path.localeCompare(b.path);
    });
    
    return results;
}

module.exports = {
    searchProject
};
