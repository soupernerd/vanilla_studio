const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const diff = require('diff');
const config = require('../config');

const transactions = new Map();
const projectRevisions = new Map();

// Apply token time-to-live (5 minutes)
const APPLY_TOKEN_TTL_MS = 5 * 60 * 1000;

// VAN-0024: Max pending transactions and cleanup interval
const MAX_PENDING_TRANSACTIONS = 100;
const CLEANUP_INTERVAL_MS = 60 * 1000; // 1 minute

// VAN-0024: Periodic cleanup of expired transactions
setInterval(() => {
    const now = Date.now();
    let cleaned = 0;
    for (const [token, record] of transactions.entries()) {
        if (record.expiresAt && now > record.expiresAt) {
            transactions.delete(token);
            cleaned++;
        }
    }
    if (cleaned > 0) {
        console.log(`[ai-edits] Cleaned up ${cleaned} expired transaction(s)`);
    }
}, CLEANUP_INTERVAL_MS);

// Binary file extensions (should not be edited by AI)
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

// Max file size (5MB)
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

function getProjectRoot(projectName) {
    return path.join(config.PROJECTS_ROOT, projectName);
}

function ensureSafePath(projectRoot, relPath) {
    // Type check
    if (!relPath || typeof relPath !== 'string') {
        throw new Error('INVALID_PATH: Path must be a non-empty string');
    }
    
    // Normalize and clean
    const normalized = path.normalize(relPath).replace(/\\/g, '/');
    
    // Block absolute paths
    if (path.isAbsolute(normalized)) {
        throw new Error('PATH_DENIED: Absolute paths not allowed');
    }
    
    // Block parent directory traversal
    if (normalized.includes('..')) {
        throw new Error('PATH_DENIED: Parent directory traversal not allowed');
    }
    
    // Block hidden system files/folders and sensitive directories
    const segments = normalized.split('/');
    const blockedPatterns = [
        /^\./,  // Hidden files (except .studio)
        /^node_modules$/i,
        /^\.git$/i,
        /^\.env/i,
        /^\.vscode$/i
    ];
    
    for (const segment of segments) {
        if (segment === '.studio') continue; // Allow .studio directory
        if (blockedPatterns.some(pattern => pattern.test(segment))) {
            throw new Error(`PATH_DENIED: Access to '${segment}' not allowed`);
        }
    }
    
    // Build full path
    const fullPath = path.join(projectRoot, normalized);
    
    // Final safety check - ensure path is within project root
    if (!fullPath.startsWith(projectRoot)) {
        throw new Error('PATH_DENIED: Path escapes project root');
    }
    
    // Check path length (Windows MAX_PATH = 260, leave buffer)
    if (fullPath.length > 240) {
        throw new Error('PATH_TOO_LONG: Path exceeds maximum length');
    }
    
    return fullPath;
}

/**
 * Check if file is binary based on extension
 */
function isBinaryFile(filePath) {
    const ext = path.extname(filePath).slice(1).toLowerCase();
    return BINARY_EXTENSIONS.has(ext);
}

function hashContent(content) {
    return `sha256:${crypto.createHash('sha256').update(content, 'utf8').digest('hex')}`;
}

function readFileText(fullPath) {
    return fs.readFileSync(fullPath, 'utf8');
}

function writeFileText(fullPath, content) {
    const dir = path.dirname(fullPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
}

function getProjectRevision(projectName) {
    return projectRevisions.get(projectName) || 0;
}

function bumpProjectRevision(projectName) {
    const next = getProjectRevision(projectName) + 1;
    projectRevisions.set(projectName, next);
    return next;
}

function normalizePolicy(policy = {}) {
    return {
        allow_create: policy.allow_create !== false,
        allow_update: policy.allow_update !== false,
        allow_rename: policy.allow_rename !== false,
        allow_delete: policy.allow_delete === true,
        max_files_touched: policy.max_files_touched || 10,
        max_total_bytes_written: policy.max_total_bytes_written || 200000,
        require_backups: policy.require_backups !== false,
        reject_on_stale: policy.reject_on_stale !== false
    };
}

function normalizeOps(ops) {
    if (!Array.isArray(ops)) return [];
    return ops.map((op) => ({
        ...op,
        op: (op.op || op.action || op.type || '').toLowerCase()
    }));
}

/**
 * VAN-0028: Helper to normalize whitespace for fuzzy matching
 * Collapses multiple spaces/tabs to single space, trims lines
 */
function normalizeWhitespace(str) {
    return str.replace(/[ \t]+/g, ' ').replace(/^ +| +$/gm, '');
}

/**
 * VAN-0028: Find text with fuzzy whitespace matching
 * First tries exact match, then tries normalized whitespace match
 */
function fuzzyIndexOf(content, needle, startFrom = 0) {
    // Try exact match first
    const exactIdx = content.indexOf(needle, startFrom);
    if (exactIdx !== -1) return { idx: exactIdx, matchLen: needle.length };
    
    // Try normalized match
    const normalizedNeedle = normalizeWhitespace(needle);
    if (normalizedNeedle === needle) return { idx: -1, matchLen: 0 }; // No change, already failed
    
    // Scan through content looking for normalized match
    const lines = content.slice(startFrom).split('\n');
    let pos = startFrom;
    for (let i = 0; i < lines.length; i++) {
        const lineStart = pos;
        const lineContent = lines.slice(i).join('\n');
        const normalizedContent = normalizeWhitespace(lineContent);
        
        const normalizedIdx = normalizedContent.indexOf(normalizedNeedle);
        if (normalizedIdx !== -1) {
            // Found in normalized - now find the actual extent in original
            // Use a simple heuristic: search for the first line of the needle
            const firstNeedleLine = needle.split('\n')[0].trim();
            const searchFrom = pos;
            for (let j = i; j < lines.length; j++) {
                if (lines[j].trim().includes(firstNeedleLine.trim())) {
                    // Found approximate start
                    let actualStart = content.indexOf(lines[j], searchFrom);
                    if (actualStart === -1) actualStart = searchFrom;
                    
                    // Estimate match length by counting lines in needle
                    const needleLines = needle.split('\n').length;
                    let actualEnd = actualStart;
                    for (let k = 0; k < needleLines && (j + k) < lines.length; k++) {
                        actualEnd = content.indexOf('\n', actualEnd + 1);
                        if (actualEnd === -1) actualEnd = content.length;
                    }
                    return { idx: actualStart, matchLen: actualEnd - actualStart };
                }
            }
        }
        pos += lines[i].length + 1; // +1 for newline
    }
    
    return { idx: -1, matchLen: 0 };
}

function applyAnchoredReplace(content, op) {
    const anchors = op.anchors || {};
    const before = anchors.before || '';
    const after = anchors.after || '';
    const occurrence = anchors.occurrence || 1;
    const oldBlock = op.old_block;
    const newBlock = op.new_block ?? '';

    if (!before) throw new Error('replace_anchored requires anchors.before');
    if (!oldBlock) throw new Error('replace_anchored requires old_block');

    // VAN-0028: Use fuzzy matching for anchor
    let searchResult = { idx: -1, matchLen: 0 };
    let count = 0;
    let searchFrom = 0;
    while (count < occurrence) {
        searchResult = fuzzyIndexOf(content, before, searchFrom);
        if (searchResult.idx === -1) break;
        count += 1;
        searchFrom = searchResult.idx + searchResult.matchLen;
    }
    if (searchResult.idx === -1) throw new Error(`Anchor not found: "${before.slice(0, 50)}..."`);

    const sliceStart = searchResult.idx + searchResult.matchLen;
    let sliceEnd = content.length;
    if (after) {
        const afterResult = fuzzyIndexOf(content, after, sliceStart);
        if (afterResult.idx === -1) throw new Error(`Anchor after not found: "${after.slice(0, 50)}..."`);
        sliceEnd = afterResult.idx;
    }

    const targetSlice = content.slice(sliceStart, sliceEnd);
    
    // VAN-0028: Use fuzzy matching for old_block too
    const oldResult = fuzzyIndexOf(targetSlice, oldBlock, 0);
    if (oldResult.idx === -1) throw new Error(`Old block not found in anchor range: "${oldBlock.slice(0, 50)}..."`);

    // Replace the matched portion
    const updatedSlice = targetSlice.slice(0, oldResult.idx) + newBlock + targetSlice.slice(oldResult.idx + oldResult.matchLen);
    return content.slice(0, sliceStart) + updatedSlice + content.slice(sliceEnd);
}

function simulateOp(projectRoot, op) {
    const relPath = op.path || op.from;
    if (!relPath) throw new Error('Operation missing path');
    
    // Binary file protection (unless explicitly allowed)
    if (isBinaryFile(relPath) && !op.allowBinary) {
        throw new Error(`BINARY_DENIED: Cannot modify binary file '${relPath}'. If intentional, set allowBinary=true`);
    }
    
    const fullPath = ensureSafePath(projectRoot, relPath);

    if (op.op === 'create_folder' || op.op === 'mkdir') {
        return { path: relPath, before: '', after: '', diff: `+ create folder ${relPath}` };
    }

    if (op.op === 'rename_path' || op.op === 'rename') {
        if (!op.to) throw new Error('Rename requires "to"');
        const fullTo = ensureSafePath(projectRoot, op.to);
        const before = fs.existsSync(fullPath) ? readFileText(fullPath) : '';
        return {
            path: relPath,
            before,
            after: before,
            diff: `rename ${relPath} -> ${op.to}`,
            _renameTo: fullTo
        };
    }

    if (op.op === 'delete_file' || op.op === 'delete' || op.op === 'remove') {
        if (!fs.existsSync(fullPath)) throw new Error('File not found');
        const before = readFileText(fullPath);
        return { path: relPath, before, after: '', diff: diff.createTwoFilesPatch(relPath, relPath, before, '') };
    }

    if (op.op === 'apply_patch') {
        if (!fs.existsSync(fullPath)) throw new Error('File not found');
        const before = readFileText(fullPath);
        const patched = diff.applyPatch(before, op.patch || '');
        if (patched === false) throw new Error('Patch failed to apply');
        return { path: relPath, before, after: patched, diff: diff.createTwoFilesPatch(relPath, relPath, before, patched) };
    }

    if (op.op === 'replace_anchored') {
        if (!fs.existsSync(fullPath)) throw new Error('File not found');
        const before = readFileText(fullPath);
        const after = applyAnchoredReplace(before, op);
        return { path: relPath, before, after, diff: diff.createTwoFilesPatch(relPath, relPath, before, after) };
    }

    if (op.op === 'write' || op.op === 'create_file') {
        const exists = fs.existsSync(fullPath);
        if (exists && !op.replace_entire) {
            throw new Error('Write requires replace_entire=true for existing files');
        }
        const before = exists ? readFileText(fullPath) : '';
        const after = op.content ?? '';
        return { path: relPath, before, after, diff: diff.createTwoFilesPatch(relPath, relPath, before, after) };
    }

    throw new Error(`Unsupported op: ${op.op}`);
}

function buildBackup(projectRoot, ops) {
    const backupId = `bak_${new Date().toISOString().replace(/[:.]/g, '-')}_${Math.random().toString(36).slice(2, 8)}`;
    const backupRoot = path.join(projectRoot, '.ai-backups', backupId);
    const manifest = { touched: [], created: [] };
    fs.mkdirSync(backupRoot, { recursive: true });

    ops.forEach((op) => {
        const relPath = op.path || op.from;
        if (!relPath) return;
        const fullPath = ensureSafePath(projectRoot, relPath);
        if (op.op === 'create_folder') return;
        if ((op.op === 'write' || op.op === 'create_file') && !fs.existsSync(fullPath)) {
            manifest.created.push(relPath);
            return;
        }
        if (!fs.existsSync(fullPath)) return;

        const backupPath = path.join(backupRoot, relPath);
        fs.mkdirSync(path.dirname(backupPath), { recursive: true });
        fs.copyFileSync(fullPath, backupPath);
        manifest.touched.push(relPath);

        if (op.op === 'rename_path' && op.to) {
            manifest.created.push(op.to);
        }
    });

    fs.writeFileSync(path.join(backupRoot, 'manifest.json'), JSON.stringify(manifest, null, 2));
    return { backupId, backupRoot, manifest };
}

function rollbackBackup(projectName, backupId) {
    const projectRoot = getProjectRoot(projectName);
    const backupRoot = path.join(projectRoot, '.ai-backups', backupId);
    const manifestPath = path.join(backupRoot, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
        throw new Error('Backup not found');
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    (manifest.created || []).forEach((relPath) => {
        const fullPath = ensureSafePath(projectRoot, relPath);
        if (fs.existsSync(fullPath)) fs.rmSync(fullPath, { recursive: true, force: true });
    });
    (manifest.touched || []).forEach((relPath) => {
        const backupPath = path.join(backupRoot, relPath);
        if (!fs.existsSync(backupPath)) return;
        const fullPath = ensureSafePath(projectRoot, relPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.copyFileSync(backupPath, fullPath);
    });
    bumpProjectRevision(projectName);
    return { restored: (manifest.touched || []).length, removed: (manifest.created || []).length };
}

function proposeEdits(projectName, transaction) {
    const projectRoot = getProjectRoot(projectName);
    const policy = normalizePolicy(transaction.policy || {});
    const ops = normalizeOps(transaction.ops || transaction.actions || []);
    if (ops.length === 0) throw new Error('No operations provided');
    if (ops.length > policy.max_files_touched) {
        throw new Error('Too many files touched');
    }

    const preview = [];
    const checks = [];
    const normalizedOps = [];
    let totalBytes = 0;

    ops.forEach((op, idx) => {
        const relPath = op.path || op.from || '(unknown)';
        
        // VAN-0021: Wrap simulateOp to provide better error context
        let sim;
        try {
            sim = simulateOp(projectRoot, op);
        } catch (err) {
            // Re-throw with operation context for better debugging
            throw new Error(`[Op ${idx + 1}: ${op.op} "${relPath}"] ${err.message}`);
        }
        
        const fullPath = ensureSafePath(projectRoot, relPath);
        const exists = fs.existsSync(fullPath);

        if (op.op === 'create_file' || op.op === 'write') {
            if (!policy.allow_create && !exists) throw new Error('Create not allowed');
            if (!policy.allow_update && exists) throw new Error('Update not allowed');
        }
        if ((op.op === 'apply_patch' || op.op === 'replace_anchored') && !policy.allow_update) {
            throw new Error('Update not allowed');
        }
        if ((op.op === 'delete_file' || op.op === 'delete') && !policy.allow_delete) {
            throw new Error('Delete not allowed');
        }
        if (op.op === 'rename_path' && !policy.allow_rename) {
            throw new Error('Rename not allowed');
        }

        const preconditions = op.preconditions ? [...op.preconditions] : [];
        if (exists) {
            const hash = hashContent(readFileText(fullPath));
            preconditions.push({ type: 'file_hash', algo: 'sha256', expected: hash });
            checks.push({ op_index: idx, path: relPath, stale: false, hash_actual: hash });
        } else {
            preconditions.push({ type: 'path_absent', path: relPath });
            checks.push({ op_index: idx, path: relPath, exists: false });
        }

        // Check file size
        if (sim.after) {
            const sizeBytes = Buffer.byteLength(sim.after, 'utf8');
            if (sizeBytes > MAX_FILE_SIZE_BYTES) {
                throw new Error(`FILE_TOO_LARGE: Resulting file '${relPath}' exceeds ${Math.floor(MAX_FILE_SIZE_BYTES / 1024 / 1024)}MB limit`);
            }
        }

        totalBytes += Buffer.byteLength(sim.after || '', 'utf8');
        preview.push({ path: relPath, diff: sim.diff });
        normalizedOps.push({ ...op, preconditions });
    });

    if (totalBytes > policy.max_total_bytes_written) {
        throw new Error('Write limit exceeded');
    }

    const transactionId = transaction.transaction_id || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const applyToken = `apply_${crypto.randomBytes(8).toString('hex')}`;
    const projectRevision = getProjectRevision(projectName);
    const expiresAt = Date.now() + APPLY_TOKEN_TTL_MS;

    transactions.set(applyToken, {
        transaction_id: transactionId,
        project: projectName,
        policy,
        ops: normalizedOps,
        projectRevision,
        createdAt: Date.now(),
        expiresAt: expiresAt
    });
    
    // Schedule automatic cleanup
    setTimeout(() => {
        if (transactions.has(applyToken)) {
            console.log(`Apply token expired and removed: ${applyToken}`);
            transactions.delete(applyToken);
        }
    }, APPLY_TOKEN_TTL_MS);

    return {
        schema_version: '1.0',
        transaction_id: transactionId,
        status: 'proposed',
        checks,
        preview,
        requires_approval: true,
        apply_token: applyToken,
        project_revision: projectRevision,
        expires_at: new Date(expiresAt).toISOString(),
        ttl_seconds: Math.floor(APPLY_TOKEN_TTL_MS / 1000)
    };
}

function validatePreconditions(projectRoot, op) {
    const relPath = op.path || op.from;
    const fullPath = ensureSafePath(projectRoot, relPath);
    const preconditions = op.preconditions || [];

    for (const pre of preconditions) {
        if (pre.type === 'file_hash') {
            if (!fs.existsSync(fullPath)) return { ok: false, reason: 'missing' };
            const actual = hashContent(readFileText(fullPath));
            if (actual !== pre.expected) return { ok: false, reason: 'stale', actual };
        }
        if (pre.type === 'path_absent') {
            if (fs.existsSync(fullPath)) return { ok: false, reason: 'exists' };
        }
        if (pre.type === 'path_exists') {
            if (!fs.existsSync(fullPath)) return { ok: false, reason: 'missing' };
        }
    }
    return { ok: true };
}

function applyEdits(projectName, applyToken, transactionId) {
    const record = transactions.get(applyToken);
    
    if (!record || record.transaction_id !== transactionId) {
        throw new Error('INVALID_TOKEN: Token not found or transaction mismatch');
    }
    
    // Check expiration
    if (record.expiresAt && Date.now() > record.expiresAt) {
        transactions.delete(applyToken);
        throw new Error('TOKEN_EXPIRED: Apply token has expired. Please regenerate the changes.');
    }

    const projectRoot = getProjectRoot(projectName);
    if (record.project !== projectName) {
        throw new Error('Project mismatch');
    }

    if (record.policy.reject_on_stale && record.projectRevision !== getProjectRevision(projectName)) {
        throw new Error('Project changed since proposal');
    }

    for (const op of record.ops) {
        const check = validatePreconditions(projectRoot, op);
        if (!check.ok) {
            throw new Error(`Precondition failed for ${op.path || op.from}: ${check.reason}`);
        }
    }

    const backup = record.policy.require_backups ? buildBackup(projectRoot, record.ops) : null;
    const filesWritten = [];

    try {
        record.ops.forEach((op) => {
            const relPath = op.path || op.from;
            const fullPath = ensureSafePath(projectRoot, relPath);
            if (op.op === 'create_folder' || op.op === 'mkdir') {
                fs.mkdirSync(fullPath, { recursive: true });
                return;
            }
            if (op.op === 'rename_path' || op.op === 'rename') {
                const fullTo = ensureSafePath(projectRoot, op.to);
                fs.mkdirSync(path.dirname(fullTo), { recursive: true });
                fs.renameSync(fullPath, fullTo);
                filesWritten.push(op.to);
                return;
            }
            if (op.op === 'delete_file' || op.op === 'delete' || op.op === 'remove') {
                fs.rmSync(fullPath, { recursive: true, force: true });
                filesWritten.push(relPath);
                return;
            }
            if (op.op === 'apply_patch') {
                const before = readFileText(fullPath);
                const patched = diff.applyPatch(before, op.patch || '');
                if (patched === false) throw new Error('Patch failed to apply');
                writeFileText(fullPath, patched);
                filesWritten.push(relPath);
                return;
            }
            if (op.op === 'replace_anchored') {
                const before = readFileText(fullPath);
                const after = applyAnchoredReplace(before, op);
                writeFileText(fullPath, after);
                filesWritten.push(relPath);
                return;
            }
            if (op.op === 'write' || op.op === 'create_file') {
                writeFileText(fullPath, op.content ?? '');
                filesWritten.push(relPath);
                return;
            }
            throw new Error(`Unsupported op: ${op.op}`);
        });
    } catch (err) {
        if (backup) rollbackBackup(projectName, backup.backupId);
        throw err;
    }

    bumpProjectRevision(projectName);
    transactions.delete(applyToken);

    return {
        transaction_id: transactionId,
        status: 'applied',
        backup: backup
            ? { created: true, backup_id: backup.backupId, location_hint: `.ai-backups/${backup.backupId}/` }
            : { created: false },
        files_written: filesWritten
    };
}

module.exports = {
    proposeEdits,
    applyEdits,
    rollbackBackup
};
