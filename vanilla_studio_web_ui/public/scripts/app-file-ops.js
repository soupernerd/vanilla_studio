// ============================================================
// FILE OPERATIONS - Command Parsing & Execution
// ============================================================

function extractCommandBlocks(text) {
    if (!text) return [];
    const blocks = [];
    const regex = /```(\w+)?\s*([\s\S]*?)```/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
        const lang = (match[1] || '').toLowerCase();
        const body = match[2] || '';
        const isExplicit = lang === 'studio-command' || lang === 'file-ops' || lang === 'fileops';
        const looksLikeFileOps = /"(op|action|actions)"/i.test(body) && /"(path|from|newPath)"/i.test(body);
        if (isExplicit || (lang === 'json' && looksLikeFileOps)) {
            blocks.push(body);
        }
    }
    if (blocks.length === 0) {
        const inlineMatch = text.match(/\{[\s\S]*"actions"\s*:\s*\[[\s\S]*?\]\s*\}/i);
        if (inlineMatch && inlineMatch[0]) {
            blocks.push(inlineMatch[0]);
        }
    }
    return blocks;
}

function normalizeActions(payload) {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload.ops)) return payload.ops;
    if (Array.isArray(payload.actions)) return payload.actions;
    if (payload.action || payload.op || payload.type) return [payload];
    return [];
}

function describeAction(action) {
    const op = action.op || action.action || action.type;
    const path = action.path || action.from || '';
    const to = action.to || action.newPath || '';
    if (op === 'rename' || op === 'rename_path') return `Rename ${path} -> ${to}`;
    if (op === 'delete' || op === 'remove' || op === 'delete_file') return `Delete ${path}`;
    if (op === 'mkdir' || op === 'create_folder') return `Create folder ${path}`;
    if (op === 'write' || op === 'create' || op === 'create_file') return `Write ${path}`;
    if (op === 'apply_patch') return `Patch ${path}`;
    if (op === 'replace_anchored') return `Edit ${path}`;
    return `${op} ${path}`;
}

function isReadOp(action) {
    const op = (action.op || action.action || action.type || '').toLowerCase();
    return op === 'read' || op === 'get' || op === 'open' || op === 'show' || op === 'cat';
}

function noteReadPath(filePath) {
    if (!filePath) return;
    if (!state.readContextPaths) state.readContextPaths = {};
    state.readContextPaths[filePath] = Date.now();
}

/**
 * VAN-0027: Clear read context when switching projects
 * Call this when project changes to prevent stale context
 */
function clearReadContext() {
    state.readContextPaths = {};
    state.requestedContextFiles = [];
    console.log('[File Ops] Cleared read context for project switch');
}

function shouldSkipRead(filePath) {
    const lastRead = state.readContextPaths?.[filePath];
    if (!lastRead) return false;
    return (Date.now() - lastRead) < 5000;
}

function stripCommandBlocks(text) {
    if (!text) return '';
    let cleaned = text.replace(/```(\w+)?\s*([\s\S]*?)```/g, (match, lang, body) => {
        const lowered = (lang || '').toLowerCase();
        const looksLikeFileOps = /"(op|action|actions)"/i.test(body) && /"(path|from|newPath)"/i.test(body);
        if (lowered === 'studio-command' || lowered === 'file-ops' || lowered === 'fileops') return '';
        if (lowered === 'json' && looksLikeFileOps) return '';
        return match;
    });
    cleaned = cleaned.replace(/\{[\s\S]*"actions"\s*:\s*\[[\s\S]*?\]\s*\}/gi, '');
    return cleaned.trim();
}

function getReadablePathsForFileOps() {
    const readable = new Set();
    (state.openTabs || []).forEach((tab) => {
        if (tab?.path && tab.content != null) {
            readable.add(tab.path);
        }
    });
    const fromReads = state.readContextPaths || {};
    Object.keys(fromReads).forEach((path) => readable.add(path));
    return readable;
}

function actionRequiresRead(action) {
    const op = (action.op || action.action || action.type || '').toLowerCase();
    const path = action.path || action.from;
    if (!path) return false;
    if (op === 'apply_patch' || op === 'replace_anchored') return true;
    if (op === 'write' || op === 'create' || op === 'create_file') {
        const exists = filePathExists(state.currentFiles, path);
        return exists;
    }
    return false;
}

function getMissingReadTargets(actions) {
    const readable = getReadablePathsForFileOps();
    const missing = new Set();
    actions.forEach((action) => {
        if (!actionRequiresRead(action)) return;
        const path = action.path || action.from;
        if (!path) return;
        if (!readable.has(path)) missing.add(path);
    });
    return Array.from(missing);
}

async function handleReadOps(actions) {
    if (!state.currentProject || !actions.length) return;
    const maxCharsPerFile = 4000;
    const loaded = [];

    for (const action of actions) {
        const path = action.path || action.from;
        if (!path) continue;
        if (shouldSkipRead(path)) {
            addMessage(`Already loaded ${path} for context (skipping re-read).`, 'system');
            continue;
        }
        const data = await fetchFileContent(state.currentProject.name, path);
        if (data?.content != null) {
            loaded.push({ path, content: String(data.content).slice(0, maxCharsPerFile) });
            noteReadPath(path);
            addMessage(`Loaded ${path} for assistant context.`, 'system');
        } else {
            addMessage(`Failed to read ${path}.`, 'system');
        }
    }

    if (loaded.length) {
        if (!Array.isArray(state.requestedContextFiles)) {
            state.requestedContextFiles = [];
        }
        loaded.forEach((file) => {
            const existing = state.requestedContextFiles.find(f => f.path === file.path);
            if (existing) {
                existing.content = file.content;
            } else {
                state.requestedContextFiles.push(file);
            }
        });
    }
}

function getFileOpsTrustMode() {
    if (state.fileOpsTrustSession) return 'session';
    return localStorage.getItem('vanilla_file_ops_trust') === 'always' ? 'always' : 'none';
}

function setFileOpsTrustMode(mode) {
    if (mode === 'always') {
        localStorage.setItem('vanilla_file_ops_trust', 'always');
        state.fileOpsTrustSession = false;
        return;
    }
    if (mode === 'session') {
        state.fileOpsTrustSession = true;
        return;
    }
    localStorage.removeItem('vanilla_file_ops_trust');
    state.fileOpsTrustSession = false;
}

function mapActionToOp(action) {
    const op = (action.op || action.action || action.type || '').toLowerCase();
    const path = action.path || action.from;
    const to = action.to || action.newPath;
    if (op === 'write' || op === 'create') {
        return { op: 'write', path, content: action.content || '', replace_entire: !!action.replace_entire };
    }
    if (op === 'apply_patch') {
        return { op: 'apply_patch', path, patch: action.patch || '' };
    }
    if (op === 'replace_anchored') {
        return { op: 'replace_anchored', path, anchors: action.anchors, old_block: action.old_block, new_block: action.new_block };
    }
    if (op === 'delete' || op === 'remove') {
        return { op: 'delete_file', path };
    }
    if (op === 'rename') {
        return { op: 'rename_path', from: path, to };
    }
    if (op === 'mkdir' || op === 'create_folder') {
        return { op: 'create_folder', path };
    }
    if (op === 'create_file') {
        // VAN-0021: Pass through replace_entire flag
        return { op: 'write', path, content: action.content || '', replace_entire: !!action.replace_entire };
    }
    return { op, path, ...action };
}

async function executeFileOps(actions) {
    if (!state.currentProject) {
        addMessage('Select a project before applying file operations.', 'system');
        return;
    }
    const ops = actions.map(mapActionToOp).filter(op => op.op);
    if (!ops.length) return;

    const transaction = {
        schema_version: '1.0',
        transaction_id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        project: state.currentProject.name,
        mode: 'propose',
        approval: { required: true, scope: 'transaction', trust: 'none' },
        policy: {
            allow_create: true,
            allow_update: true,
            allow_rename: true,
            allow_delete: true,
            max_files_touched: 10,
            max_total_bytes_written: 200000,
            require_backups: true,
            reject_on_stale: true
        },
        ops
    };

    let proposed;
    try {
        const res = await fetch(`/api/projects/${state.currentProject.name}/ai-edits`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(transaction)
        });
        proposed = await res.json();
        if (proposed.error) {
            addMessage(`File ops failed: ${proposed.error}`, 'system');
            return;
        }
    } catch (err) {
        addMessage(`File ops failed: ${err.message}`, 'system');
        return;
    }

    const trustMode = getFileOpsTrustMode();
    let decision = { apply: true, trust: trustMode };
    if (trustMode === 'none') {
        decision = await confirmFileOps(actions, proposed.preview || []);
    }
    if (!decision?.apply) {
        addMessage('File operations cancelled.', 'system');
        return;
    }
    if (decision.trust && decision.trust !== 'none') {
        setFileOpsTrustMode(decision.trust);
    }

    try {
        const res = await fetch(`/api/projects/${state.currentProject.name}/ai-edits`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                schema_version: '1.0',
                transaction_id: proposed.transaction_id,
                project: state.currentProject.name,
                mode: 'apply',
                apply_token: proposed.apply_token
            })
        });
        const applied = await res.json();
        if (applied.error) {
            addMessage(`File ops apply failed: ${applied.error}`, 'system');
            return;
        }
        addMessage(`Applied changes to: ${(applied.files_written || []).join(', ')}`, 'system');
        const files = await fetchFiles(state.currentProject.name);
        state.currentFiles = files;
        renderFileTree(state.currentFiles);
        await refreshTabsForPaths(applied.files_written || []);
    } catch (err) {
        addMessage(`File ops apply failed: ${err.message}`, 'system');
    }
}

function isMeaningfulAssistantText(text) {
    if (!text) return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (trimmed.length <= 20) return false;
    if (/^(ok|okay|sure|understood|got it|reading|loading)\b/i.test(trimmed)) return false;
    return true;
}

/**
 * VAN-0021: Fix malformed JSON from AI models.
 * AI often outputs literal newlines inside JSON strings instead of \n.
 * This attempts to repair the JSON by escaping unescaped control characters.
 */
function repairMalformedJson(jsonStr) {
    if (!jsonStr) return jsonStr;
    
    // Strategy: Find string values and escape control characters within them
    // We look for patterns like "content":"..." and fix newlines inside
    let result = '';
    let inString = false;
    let escaped = false;
    
    for (let i = 0; i < jsonStr.length; i++) {
        const char = jsonStr[i];
        const code = char.charCodeAt(0);
        
        if (escaped) {
            result += char;
            escaped = false;
            continue;
        }
        
        if (char === '\\') {
            result += char;
            escaped = true;
            continue;
        }
        
        if (char === '"') {
            result += char;
            inString = !inString;
            continue;
        }
        
        // If we're inside a string, escape control characters
        if (inString) {
            if (char === '\n') {
                result += '\\n';
            } else if (char === '\r') {
                result += '\\r';
            } else if (char === '\t') {
                result += '\\t';
            } else if (code < 32) {
                // Other control characters - escape as unicode
                result += '\\u' + code.toString(16).padStart(4, '0');
            } else {
                result += char;
            }
        } else {
            result += char;
        }
    }
    
    return result;
}

/**
 * @deprecated MS-0001 - Legacy file-ops parsing disabled as of 2026-01-15
 * Tool calling now handles all file operations via WebSocket events.
 * This function remains for backwards compatibility but is no longer called from app-chat.js.
 * The utility functions (noteReadPath, clearReadContext, etc.) are still used by the new system.
 */
async function parseAndExecuteCommands(fullText) {
    // MS-0001: This function is deprecated - tool calling handles file ops now
    console.warn('[DEPRECATED] parseAndExecuteCommands called - legacy file-ops disabled');
    return { readOps: 0, writeOps: 0 };
}
