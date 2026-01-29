// ============================================================
// COMMAND PARSER - REMOVED (Vanilla Mode)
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

function promptModal({ title, label, placeholder = '', defaultValue = '', confirmLabel = 'OK', validate = null }) {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'promptModal';
        modal.innerHTML = `
            <div class="modal">
                <h3>${escapeHtml(title)}</h3>
                <p>${escapeHtml(label)}</p>
                <input type="text" id="promptModalInput" placeholder="${escapeHtml(placeholder)}" autocomplete="off" value="${escapeHtml(defaultValue)}">
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="promptCancelBtn">Cancel</button>
                    <button class="btn btn-primary" id="promptConfirmBtn">${escapeHtml(confirmLabel)}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const input = modal.querySelector('#promptModalInput');
        const confirmBtn = modal.querySelector('#promptConfirmBtn');
        const cancelBtn = modal.querySelector('#promptCancelBtn');

        const updateState = () => {
            if (typeof validate === 'function') {
                confirmBtn.disabled = !validate(input.value.trim());
            }
        };

        updateState();

        input.addEventListener('input', updateState);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !confirmBtn.disabled) {
                confirmBtn.click();
            }
        });

        const close = (value) => {
            modal.remove();
            resolve(value);
        };

        cancelBtn.addEventListener('click', () => close(null));
        confirmBtn.addEventListener('click', () => close(input.value.trim()));

        modal.addEventListener('click', (e) => {
            if (e.target === modal) close(null);
        });

        setTimeout(() => input.focus(), 50);
    });
}

function showCreateProjectModal() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'createProjectModal';
    modal.innerHTML = `
        <div class="modal">
            <h3>New Project</h3>
            <p>Project names can include letters, numbers, dashes, and underscores.</p>
            <input type="text" id="newProjectName" placeholder="my_project" autocomplete="off">
            <div class="modal-actions">
                <button class="btn btn-secondary" id="cancelCreateProjectBtn">Cancel</button>
                <button class="btn btn-primary" id="confirmCreateProjectBtn" disabled>Create</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const input = modal.querySelector('#newProjectName');
    const confirmBtn = modal.querySelector('#confirmCreateProjectBtn');
    const cancelBtn = modal.querySelector('#cancelCreateProjectBtn');

    const isValidName = (value) => /^[a-zA-Z0-9_-]+$/.test(value);

    input.addEventListener('input', () => {
        confirmBtn.disabled = !isValidName(input.value.trim());
    });

    cancelBtn.addEventListener('click', () => {
        modal.remove();
    });

    confirmBtn.addEventListener('click', async () => {
        const name = input.value.trim();
        if (!isValidName(name)) return;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Creating...';

        const result = await createProject(name);
        modal.remove();

        if (result.error) {
            addMessage(`Failed to create project: ${result.error}`, 'system');
            return;
        }

        addMessage(`Created project: ${name}`, 'system');
        state.projects = await fetchProjects();
        renderProjects(state.projects);
        selectProject(name);
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });

    setTimeout(() => input.focus(), 100);
}

function confirmModal(message, confirmLabel = 'Confirm') {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal">
                <h3>Confirm</h3>
                <p>${escapeHtml(message)}</p>
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="confirmCancelBtn">Cancel</button>
                    <button class="btn btn-primary" id="confirmOkBtn">${escapeHtml(confirmLabel)}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const cleanup = (value) => {
            modal.remove();
            resolve(value);
        };

        modal.querySelector('#confirmCancelBtn')?.addEventListener('click', () => cleanup(false));
        modal.querySelector('#confirmOkBtn')?.addEventListener('click', () => cleanup(true));
        modal.addEventListener('click', (e) => {
            if (e.target === modal) cleanup(false);
        });
    });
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

function isMeaningfulAssistantText(text) {
    if (!text) return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (trimmed.length <= 20) return false;
    if (/^(ok|okay|sure|understood|got it|reading|loading)\b/i.test(trimmed)) return false;
    return true;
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

function confirmFileOps(actions, preview = []) {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        const previewHtml = Array.isArray(preview) && preview.length
            ? `<div class="file-ops-preview">
                    ${preview.map(item => `
                        <div class="file-ops-preview-item">
                            <div class="file-ops-preview-path">${escapeHtml(item.path)}</div>
                            <pre class="file-ops-diff">${escapeHtml(item.diff || '')}</pre>
                        </div>
                    `).join('')}
               </div>`
            : '';
        modal.innerHTML = `
            <div class="modal">
                <h3>Apply file changes?</h3>
                <p>The assistant proposed the following actions:</p>
                <ul class="file-ops-list">
                    ${actions.map(a => `<li>${escapeHtml(describeAction(a))}</li>`).join('')}
                </ul>
                ${previewHtml}
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="cancelFileOpsBtn">Cancel</button>
                    <button class="btn btn-primary" id="applyFileOpsBtn">Apply</button>
                    <button class="btn btn-secondary" id="applyTrustSessionBtn">Apply + Trust Session</button>
                    <button class="btn btn-secondary" id="applyTrustAlwaysBtn">Apply + Always Trust</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const cleanup = (value) => {
            modal.remove();
            resolve(value);
        };

        modal.querySelector('#cancelFileOpsBtn')?.addEventListener('click', () => cleanup({ apply: false }));
        modal.querySelector('#applyFileOpsBtn')?.addEventListener('click', () => cleanup({ apply: true, trust: 'none' }));
        modal.querySelector('#applyTrustSessionBtn')?.addEventListener('click', () => cleanup({ apply: true, trust: 'session' }));
        modal.querySelector('#applyTrustAlwaysBtn')?.addEventListener('click', () => cleanup({ apply: true, trust: 'always' }));
        modal.addEventListener('click', (e) => {
            if (e.target === modal) cleanup({ apply: false });
        });
    });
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
        return { op: 'write', path, content: action.content || '' };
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

async function refreshTabsForPaths(paths) {
    if (!Array.isArray(paths) || paths.length === 0) return;
    const unique = Array.from(new Set(paths));
    const activeTab = getActiveFileTab();

    for (const tab of state.openTabs) {
        if (!tab?.path || !unique.includes(tab.path)) continue;
        const data = await fetchFileContent(state.currentProject.name, tab.path);
        if (data?.content != null) {
            tab.content = data.content;
            tab.dirty = false;
        }
    }

    if (activeTab?.path && unique.includes(activeTab.path)) {
        const viewMode = state.tabViewModes[getTabId(activeTab.path)] || 'edit';
        await loadTabContent(activeTab.path, { forceViewMode: viewMode });
    }
    renderFileTabs();
}

async function parseAndExecuteCommands(fullText) {
    if (!isFileOpsAllowed()) {
        addMessage('File operations are disabled. Enable them in Settings and use a supporting personality.', 'system');
        return { readOps: 0, writeOps: 0 };
    }
    const blocks = extractCommandBlocks(fullText);
    if (blocks.length === 0) return { readOps: 0, writeOps: 0 };
    const actions = [];
    blocks.forEach((block) => {
        try {
            const payload = JSON.parse(block.trim());
            actions.push(...normalizeActions(payload));
        } catch (err) {
            addMessage(`Failed to parse file ops: ${err.message}`, 'system');
        }
    });
    if (actions.length === 0) return { readOps: 0, writeOps: 0 };
    const readOps = actions.filter(isReadOp);
    const writeOps = actions.filter(action => !isReadOp(action));
    if (readOps.length) {
        await handleReadOps(readOps);
    }
    if (writeOps.length) {
        const missingReads = getMissingReadTargets(writeOps);
        if (missingReads.length) {
            addMessage(`File ops blocked. Read required for: ${missingReads.join(', ')}. Use /file path or a file-ops read action first.`, 'system');
            return { readOps: readOps.length, writeOps: 0 };
        }
        await executeFileOps(writeOps);
    } else if (readOps.length && typeof triggerAutoContinueAfterRead === 'function') {
        const remainingText = stripCommandBlocks(fullText);
        if (!isMeaningfulAssistantText(remainingText)) {
            triggerAutoContinueAfterRead();
        } else {
            addMessage('Read completed. Ask a follow-up if you want a detailed audit.', 'system');
        }
    }
    return { readOps: readOps.length, writeOps: writeOps.length };
}

// ============================================================
// RENDER FUNCTIONS
// ============================================================

function renderProjects(projects) {
    if (projects.length === 0) {
        elements.projectList.innerHTML = '<li class="muted">No projects found</li>';
        return;
    }

    elements.projectList.innerHTML = projects.map(project => {
        const projectName = typeof project === 'string' ? project : project?.name;
        const isActive = state.currentProject?.name === projectName;

        return `
      <li class="${isActive ? 'active' : ''}" data-project="${projectName}">
        <div class="project-info">
          <div class="project-name">${projectName}</div>
        </div>
        <div class="project-actions">
          <button class="btn-icon project-download" data-project="${projectName}" title="Download Project" aria-label="Download Project">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#icon-download"></use>
            </svg>
            <span class="sr-only">Download</span>
          </button>
          <button class="btn-icon project-delete" data-project="${projectName}" title="Delete Project" aria-label="Delete Project">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <use href="#icon-delete"></use>
            </svg>
            <span class="sr-only">Delete</span>
          </button>
        </div>
      </li>
    `;
    }).join('');

    // Add click handlers for project selection
    elements.projectList.querySelectorAll('li[data-project]').forEach(li => {
        li.addEventListener('click', (e) => {
            // Don't select if clicking action buttons
            if (e.target.closest('.project-actions')) return;
            selectProject(li.dataset.project);
        });
    });

    // Add delete button handlers
    elements.projectList.querySelectorAll('.project-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            showDeleteConfirmation(btn.dataset.project);
        });
    });

    // Add download button handlers
    elements.projectList.querySelectorAll('.project-download').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            downloadProject(btn.dataset.project);
        });
    });
}




function getTreeStateKey(projectName) {
    if (!projectName) return null;
    return `vanilla_tree_state_${projectName}`;
}

async function deleteFileEntry(projectName, filePath) {
    try {
        const res = await fetch(`/api/projects/${projectName}/file?path=${encodeURIComponent(filePath)}`, {
            method: 'DELETE'
        });
        return await res.json();
    } catch (err) {
        console.error('Failed to delete file:', err);
        return { error: err.message };
    }
}

async function renameEntry(projectName, fromPath, toPath) {
    try {
        const res = await fetch(`/api/projects/${projectName}/rename`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: fromPath, to: toPath })
        });
        return await res.json();
    } catch (err) {
        console.error('Failed to rename entry:', err);
        return { error: err.message };
    }
}

function loadTreeState(projectName) {
    const key = getTreeStateKey(projectName);
    if (!key) return new Set();
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return new Set();
        return new Set(parsed);
    } catch (err) {
        console.warn('Failed to load tree state:', err);
        return new Set();
    }
}

function saveTreeState(projectName) {
    const key = getTreeStateKey(projectName);
    if (!key || !state.treeState) return;
    localStorage.setItem(key, JSON.stringify(Array.from(state.treeState.collapsed)));
}

function collectFolderPaths(files, parentPath = '') {
    const paths = [];
    if (!Array.isArray(files)) return paths;
    files.forEach((file) => {
        const currentPath = parentPath ? `${parentPath}/${file.name}` : file.name;
        if (file.type === 'directory') {
            paths.push(currentPath);
            if (file.children) {
                paths.push(...collectFolderPaths(file.children, currentPath));
            }
        }
    });
    return paths;
}

function getFileTypeInfo(fileName) {
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (ext === 'js' || ext === 'jsx') return { className: 'file-type-js', iconId: 'icon-file-js' };
    if (ext === 'ts' || ext === 'tsx') return { className: 'file-type-ts', iconId: 'icon-file-ts' };
    if (ext === 'html' || ext === 'htm') return { className: 'file-type-html', iconId: 'icon-file-html' };
    if (ext === 'css') return { className: 'file-type-css', iconId: 'icon-file-css' };
    if (ext === 'md') return { className: 'file-type-md', iconId: 'icon-file-md' };
    if (ext === 'json') return { className: 'file-type-json', iconId: 'icon-file-json' };
    if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)) {
        return { className: 'file-type-image', iconId: 'icon-file-img' };
    }
    return { className: 'file-type-text', iconId: 'icon-file-txt' };
}

function setAllFoldersCollapsed(collapsed) {
    if (!state.currentProject) return;
    const folders = collapsed ? collectFolderPaths(state.currentFiles) : [];
    state.treeState = { collapsed: new Set(folders) };
    saveTreeState(state.currentProject.name);
    renderFileTree(state.currentFiles);
}

function toggleFolder(path, childrenContainer, toggleBtn) {
    if (!path || !childrenContainer || !toggleBtn) return;
    if (!state.treeState) state.treeState = { collapsed: new Set() };
    const isCollapsed = state.treeState.collapsed.has(path);
    if (isCollapsed) {
        state.treeState.collapsed.delete(path);
    } else {
        state.treeState.collapsed.add(path);
    }
    childrenContainer.classList.toggle('collapsed', !isCollapsed);
    const icon = toggleBtn.querySelector('use');
    if (icon) icon.setAttribute('href', `#${isCollapsed ? 'icon-caret-down' : 'icon-caret-right'}`);
    toggleBtn.setAttribute('aria-label', isCollapsed ? 'Collapse folder' : 'Expand folder');
    saveTreeState(state.currentProject?.name);
}

function updateTreeStateAfterRename(fromPath, toPath) {
    if (!state.treeState?.collapsed) return;
    const updated = new Set();
    state.treeState.collapsed.forEach(path => {
        if (path === fromPath || path.startsWith(`${fromPath}/`)) {
            updated.add(path.replace(fromPath, toPath));
        } else {
            updated.add(path);
        }
    });
    state.treeState.collapsed = updated;
}

function expandPathInTree(filePath) {
    if (!filePath || !state.treeState?.collapsed) return;
    const segments = filePath.split('/');
    const parents = [];
    for (let i = 0; i < segments.length - 1; i += 1) {
        parents.push(segments.slice(0, i + 1).join('/'));
    }
    parents.forEach(path => state.treeState.collapsed.delete(path));
    saveTreeState(state.currentProject?.name);
}

function filePathExists(files, targetPath, parentPath = '') {
    if (!files) return false;
    for (const file of files) {
        const currentPath = parentPath ? `${parentPath}/${file.name}` : file.name;
        if (currentPath === targetPath || file.path === targetPath) return true;
        if (file.type === 'directory' && file.children) {
            if (filePathExists(file.children, targetPath, currentPath)) return true;
        }
    }
    return false;
}

function findFirstFilePath(files, parentPath = '') {
    if (!files) return null;
    for (const file of files) {
        const currentPath = parentPath ? `${parentPath}/${file.name}` : file.name;
        if (file.type === 'directory' && file.children) {
            const childPath = findFirstFilePath(file.children, currentPath);
            if (childPath) return childPath;
        } else if (file.type !== 'directory') {
            return currentPath;
        }
    }
    return null;
}

function isHtmlFile(name) {
    return /\.html?$/i.test(name || '');
}

function isMarkdownFile(name) {
    return /\.md$/i.test(name || '');
}

function isImageFile(name) {
    return /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(name || '');
}

function isPreviewableFile(name) {
    return isHtmlFile(name) || isMarkdownFile(name) || isImageFile(name);
}


function hideFileContextMenu() {
    if (!elements.fileContextMenu) return;
    elements.fileContextMenu.classList.add('hidden');
    elements.fileContextMenu.innerHTML = '';
}

function showFileContextMenu(x, y, options) {
    if (!elements.fileContextMenu) return;
    const menu = elements.fileContextMenu;
    menu.innerHTML = options.map(opt => `
        <button class="${opt.danger ? 'context-danger' : ''}" data-action="${opt.action}">
            ${escapeHtml(opt.label)}
        </button>
    `).join('');
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.classList.remove('hidden');
    menu.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', () => {
            const action = btn.dataset.action;
            hideFileContextMenu();
            const opt = options.find(o => o.action === action);
            if (opt && typeof opt.onSelect === 'function') opt.onSelect();
        });
    });
}

async function copyToClipboard(text) {
    if (!text) return;
    try {
        await navigator.clipboard.writeText(text);
        addMessage('Copied to clipboard.', 'system');
    } catch (err) {
        addMessage('Failed to copy to clipboard.', 'system');
    }
}

function startInlineRename(rowEl, currentPath) {
    if (!state.currentProject || !rowEl || !currentPath) return;
    const nameEl = rowEl.querySelector('.file-name');
    if (!nameEl) return;
    const currentName = nameEl.textContent;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = currentName;
    input.className = 'inline-rename-input';
    nameEl.replaceWith(input);
    input.focus();
    input.select();

    const finish = async (apply) => {
        const newName = input.value.trim();
        const parent = currentPath.includes('/') ? currentPath.slice(0, currentPath.lastIndexOf('/')) : '';
        const newPath = parent ? `${parent}/${newName}` : newName;
        if (!apply || !newName || newName === currentName) {
            input.replaceWith(nameEl);
            return;
        }
        const result = await renameEntry(state.currentProject.name, currentPath, newPath);
        if (result.error) {
            addMessage(`Rename failed: ${result.error}`, 'system');
            input.replaceWith(nameEl);
            return;
        }
        updateOpenTabsAfterRename(currentPath, newPath);
        updateTreeStateAfterRename(currentPath, newPath);
        const files = await fetchFiles(state.currentProject.name);
        state.currentFiles = files;
        renderFileTree(state.currentFiles);
        addMessage(`Renamed "${currentName}" to "${newName}".`, 'system');
    };

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            finish(true);
        } else if (e.key === 'Escape') {
            finish(false);
        }
    });
    input.addEventListener('blur', () => finish(true));
}

function renderFileTree(files, container = elements.fileTree, depth = 0, parentPath = '') {
    if (!container) return;
    container.innerHTML = '';

    if (!files || files.length === 0) {
        if (container === elements.fileTree) {
            container.innerHTML = '<p class="muted">No files found</p>';
        }
        return;
    }

    files.forEach(file => {
        const node = document.createElement('div');
        node.className = 'file-node';

        const currentPath = parentPath ? `${parentPath}/${file.name}` : file.name;

        if (file.type === 'directory') {
            const isCollapsed = state.treeState?.collapsed?.has(currentPath);
            node.innerHTML = `
                <div class="file-row folder" data-path="${currentPath}" style="padding-left:${depth * 14}px">
                    <button class="folder-toggle" type="button" aria-label="${isCollapsed ? 'Expand' : 'Collapse'} folder" data-path="${currentPath}">
                        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                            <use href="#${isCollapsed ? 'icon-caret-right' : 'icon-caret-down'}"></use>
                        </svg>
                    </button>
                    <span class="file-name">${file.name}</span>
                </div>
            `;
            const childrenContainer = document.createElement('div');
            childrenContainer.className = `file-children${isCollapsed ? ' collapsed' : ''}`;
            node.appendChild(childrenContainer);
            if (file.children) {
                renderFileTree(file.children, childrenContainer, depth + 1, currentPath);
            }
            const toggleBtn = node.querySelector('.folder-toggle');
            const row = node.querySelector('.file-row.folder');
            const handleToggle = () => toggleFolder(currentPath, childrenContainer, toggleBtn);
            toggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                handleToggle();
            });
            row.addEventListener('click', (e) => {
                if (e.target.closest('.folder-toggle')) return;
                handleToggle();
            });
            row.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                showFileContextMenu(e.clientX, e.clientY, [
                    {
                        label: 'New File',
                        action: 'new-file',
                        onSelect: () => promptCreateFile(currentPath)
                    },
                    {
                        label: 'New Folder',
                        action: 'new-folder',
                        onSelect: () => promptCreateFolder(currentPath)
                    },
                    {
                        label: 'Rename',
                        action: 'rename',
                        onSelect: () => startInlineRename(row, currentPath)
                    },
                    {
                        label: 'Delete',
                        action: 'delete',
                        danger: true,
                        onSelect: () => deleteEntry(currentPath)
                    }
                ]);
            });
        } else {
            const filePath = file.path || currentPath;
            const typeInfo = getFileTypeInfo(file.name);
            node.innerHTML = `
                <div class="file-row file" data-path="${filePath}" style="padding-left:${(depth * 14) + 16}px">
                    <span class="file-type-icon ${typeInfo.className}">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <use href="#${typeInfo.iconId}"></use>
                        </svg>
                    </span>
                    <span class="file-name">${file.name}</span>
                </div>
            `;
            node.querySelector('.file-row.file').addEventListener('click', () => {
                openFileTab(filePath, file.name);
            });
            node.querySelector('.file-row.file').addEventListener('contextmenu', (e) => {
                e.preventDefault();
                const options = [
                    ...(isPreviewableFile(file.name)
                        ? [{
                            label: 'Preview',
                            action: 'preview',
                            onSelect: () => openFileTab(filePath, file.name, { mode: 'preview' })
                        }]
                        : []),
                    {
                        label: 'Copy Path',
                        action: 'copy-path',
                        onSelect: () => copyToClipboard(filePath)
                    },
                    {
                        label: 'Copy /file Command',
                        action: 'copy-file-command',
                        onSelect: () => copyToClipboard(`/file ${filePath}`)
                    },
                    {
                        label: 'Rename',
                        action: 'rename',
                        onSelect: () => startInlineRename(node.querySelector('.file-row.file'), filePath)
                    },
                    {
                        label: 'Delete',
                        action: 'delete',
                        danger: true,
                        onSelect: () => deleteEntry(filePath)
                    }
                ];
                showFileContextMenu(e.clientX, e.clientY, options);
            });
            node.querySelector('.file-row.file').setAttribute('draggable', 'true');
            node.querySelector('.file-row.file').addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', `/file ${filePath}`);
            });
        }

        container.appendChild(node);
    });
}

function hashFileTree(files) {
    try {
        return JSON.stringify(files || []);
    } catch (err) {
        return '';
    }
}

async function refreshFileTreeIfChanged() {
    if (!state.currentProject) return;
    if (elements.fileSearchInput && elements.fileSearchInput.value.trim()) return;
    if (elements.fileSearchResults && !elements.fileSearchResults.classList.contains('hidden')) return;
    const files = await fetchFiles(state.currentProject.name);
    const nextHash = hashFileTree(files);
    if (nextHash && nextHash !== state.lastFileTreeHash) {
        state.currentFiles = files;
        state.lastFileTreeHash = nextHash;
        renderFileTree(state.currentFiles);
    }
}

function startAutoRefresh() {
    if (state.autoRefreshTimer) return;
    state.autoRefreshTimer = setInterval(async () => {
        await refreshFileTreeIfChanged();
        if (elements.historyView && !elements.historyView.classList.contains('hidden')) {
            loadHistoryList();
        }
    }, 5000);
}

function updateOpenTabsAfterRename(fromPath, toPath) {
    const updatedTabs = [];
    let activeTabId = state.activeTabId;
    state.openTabs.forEach(tab => {
        if (!tab.path) {
            updatedTabs.push(tab);
            return;
        }
        if (tab.path === fromPath || tab.path.startsWith(`${fromPath}/`)) {
            const newPath = tab.path.replace(fromPath, toPath);
            const newId = getTabId(newPath);
            const oldId = tab.id;
            tab.path = newPath;
            tab.name = newPath.split('/').pop();
            tab.id = newId;
            if (activeTabId === oldId) activeTabId = newId;
        }
        updatedTabs.push(tab);
    });
    state.openTabs = updatedTabs;
    state.activeTabId = activeTabId;
    renderFileTabs();
}

async function promptRenameEntry(currentPath) {
    if (!state.currentProject) return;
    const currentName = currentPath.split('/').pop();
    const newName = await promptModal({
        title: `Rename "${currentName}"`,
        label: 'New name:',
        defaultValue: currentName,
        confirmLabel: 'Rename',
        validate: (value) => value.length > 0 && value !== currentName
    });
    if (!newName || newName === currentName) return;
    const parent = currentPath.includes('/') ? currentPath.slice(0, currentPath.lastIndexOf('/')) : '';
    const newPath = parent ? `${parent}/${newName}` : newName;
    const result = await renameEntry(state.currentProject.name, currentPath, newPath);
    if (result.error) {
        addMessage(`Rename failed: ${result.error}`, 'system');
        return;
    }
    updateOpenTabsAfterRename(currentPath, newPath);
    updateTreeStateAfterRename(currentPath, newPath);
    const files = await fetchFiles(state.currentProject.name);
    state.currentFiles = files;
    renderFileTree(state.currentFiles);
    addMessage(`Renamed "${currentName}" to "${newName}".`, 'system');
}

async function promptCreateFile(folderPath = '') {
    if (!state.currentProject) return;
    const name = await promptModal({
        title: 'New File',
        label: 'New file name:',
        placeholder: 'example.txt',
        confirmLabel: 'Create',
        validate: (value) => value.length > 0
    });
    if (!name) return;
    const path = folderPath ? `${folderPath}/${name}` : name;
    const result = await createFile(state.currentProject.name, path, '');
    if (result.error) {
        addMessage(`Create file failed: ${result.error}`, 'system');
        return;
    }
    const files = await fetchFiles(state.currentProject.name);
    state.currentFiles = files;
    renderFileTree(state.currentFiles);
    addMessage(`Created ${path}.`, 'system');
    openFileTab(path, name);
}

async function promptCreateFolder(folderPath = '') {
    if (!state.currentProject) return;
    const name = await promptModal({
        title: 'New Folder',
        label: 'New folder name:',
        placeholder: 'new-folder',
        confirmLabel: 'Create',
        validate: (value) => value.length > 0
    });
    if (!name) return;
    const path = folderPath ? `${folderPath}/${name}` : name;
    const result = await createFolder(state.currentProject.name, path);
    if (result.error) {
        addMessage(`Create folder failed: ${result.error}`, 'system');
        return;
    }
    const files = await fetchFiles(state.currentProject.name);
    state.currentFiles = files;
    renderFileTree(state.currentFiles);
    addMessage(`Created folder ${path}.`, 'system');
}

async function deleteEntry(entryPath) {
    if (!state.currentProject) return;
    const confirmed = await confirmModal(`Delete "${entryPath}"?`, 'Delete');
    if (!confirmed) return;
    const result = await deleteFileEntry(state.currentProject.name, entryPath);
    if (result.error) {
        addMessage(`Delete failed: ${result.error}`, 'system');
        return;
    }
    const files = await fetchFiles(state.currentProject.name);
    state.currentFiles = files;
    renderFileTree(state.currentFiles);
    addMessage(`Deleted ${entryPath}.`, 'system');
}

async function loadFilePreview(filePath) {
    if (!state.currentProject) return;

    const result = await fetchFileContent(state.currentProject.name, filePath);
    const codeView = document.getElementById('filePreview');
    const appPreview = document.getElementById('appPreview');
    const contentEl = document.getElementById('fileContent');
    const pathEl = document.getElementById('filePath');

    // Load File Preview
    if (filePath.endsWith('.png') || filePath.endsWith('.jpg')) {
        // Image handling (simple)
        elements.filePreview.classList.remove('hidden');
        elements.appPreview.classList.add('hidden');
        elements.fileTree.classList.add('hidden'); // Optional: hide tree if needed, or keep

        const contentEl = document.getElementById('fileContent');
        contentEl.innerHTML = `<img src="/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}" style="max-width:100%">`;
    } else {
        // Text/Code handling
        try {
            const res = await fetch(`/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}`);
            const data = await res.json();

            elements.filePreview.classList.remove('hidden');
            elements.appPreview.classList.add('hidden');

            const pathEl = document.getElementById('filePath');
            pathEl.textContent = filePath;

            const fileContentEl = document.getElementById('fileContent');
            const markdownContentEl = document.getElementById('markdownContent');

            if (filePath.endsWith('.md')) {
                // MARKDOWN MODE
                if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.add('hidden');
                if (markdownContentEl) {
                    markdownContentEl.classList.remove('hidden');
                    if (typeof marked !== 'undefined') {
                        markdownContentEl.innerHTML = marked.parse(data.content);
                    } else {
                        markdownContentEl.textContent = data.content;
                    }
                }
            } else {
                // CODE MODE
                if (markdownContentEl) markdownContentEl.classList.add('hidden');
                if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.remove('hidden');
                if (fileContentEl) fileContentEl.textContent = data.content;
            }

        } catch (e) {
            console.error('Error loading file:', e);
        }
    }
}

// ============================================================
// SEARCH
// ============================================================

async function performFileSearch(query) {
    if (!state.currentProject || !elements.fileSearchResults) return;

    if (!query) {
        elements.fileSearchResults.classList.add('hidden');
        elements.fileSearchResults.innerHTML = '';
        return;
    }

    try {
        const res = await fetch(`/api/projects/${state.currentProject.name}/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (data.error) {
            renderSearchResults([{ error: data.error }]);
            return;
        }
        renderSearchResults(data.results || []);
    } catch (err) {
        renderSearchResults([{ error: err.message }]);
    }
}

function renderSearchResults(results) {
    if (!elements.fileSearchResults) return;
    elements.fileSearchResults.classList.remove('hidden');

    if (!results || results.length === 0) {
        elements.fileSearchResults.innerHTML = '<div class="muted">No matches.</div>';
        return;
    }

    if (results[0].error) {
        elements.fileSearchResults.innerHTML = `<div class="muted">${escapeHtml(results[0].error)}</div>`;
        return;
    }

    elements.fileSearchResults.innerHTML = results.map(r => `
        <div class="search-result" data-path="${encodeURIComponent(r.path)}">
            <span class="search-path">${escapeHtml(r.path)}</span>
            <span class="search-line">Line ${r.line}, Col ${r.column}: ${escapeHtml(r.text)}</span>
        </div>
    `).join('');

    elements.fileSearchResults.querySelectorAll('.search-result').forEach(item => {
        item.addEventListener('click', () => {
            const path = decodeURIComponent(item.dataset.path || '');
            if (!path) return;
            if (typeof openFileTab === 'function') {
                const name = path.split('/').pop();
                openFileTab(path, name);
            } else {
                loadFilePreview(path);
            }
        });
    });
}

// ============================================================
// FILE TABS SYSTEM
// ============================================================

function getTabId(filePath) {
    return 'tab-' + filePath.replace(/[^a-zA-Z0-9]/g, '-');
}

function getTabsStorageKey(projectName) {
    return projectName ? `vanilla_open_tabs_${projectName}` : null;
}

function getActiveTabStorageKey(projectName) {
    return projectName ? `vanilla_active_tab_${projectName}` : null;
}

function saveTabState() {
    if (!state.currentProject) return;
    const projectName = state.currentProject.name;
    const tabsKey = getTabsStorageKey(projectName);
    const activeKey = getActiveTabStorageKey(projectName);
    if (!tabsKey || !activeKey) return;

    const paths = state.openTabs.map(tab => tab.path).filter(Boolean);
    localStorage.setItem(tabsKey, JSON.stringify(paths));

    let activePath = '';
    const activeTab = state.openTabs.find(t => t.id === state.activeTabId);
    if (activeTab?.path) activePath = activeTab.path;
    localStorage.setItem(activeKey, activePath);
}

function loadTabState(projectName) {
    const tabsKey = getTabsStorageKey(projectName);
    const activeKey = getActiveTabStorageKey(projectName);
    if (!tabsKey || !activeKey) return { paths: [], activePath: '' };

    let paths = [];
    try {
        const raw = localStorage.getItem(tabsKey);
        if (raw) paths = JSON.parse(raw) || [];
    } catch (err) {
        console.warn('Failed to load tab state:', err);
    }

    const activePath = localStorage.getItem(activeKey) || '';
    return { paths, activePath };
}

function openFileTab(filePath, fileName = null, options = {}) {
    const tabId = getTabId(filePath);
    const existingTab = state.openTabs.find(t => t.id === tabId);
    if (existingTab) {
        if (options.mode) {
            state.tabViewModes[tabId] = options.mode;
        }
        switchToTab(tabId);
        return;
    }
    const newTab = {
        id: tabId,
        path: filePath,
        name: fileName || filePath.split('/').pop(),
        type: 'file',
        dirty: false,
        content: null
    };
    state.openTabs.push(newTab);
    state.tabViewModes[tabId] = options.mode || state.tabViewModes[tabId] || 'edit';
    renderFileTabs();
    switchToTab(tabId);
}

function getActiveFileTab() {
    return state.openTabs.find(t => t.id === state.activeTabId) || null;
}

function getActivePreviewFrame() {
    const activeTab = getActiveFileTab();
    if (!activeTab?.path) return null;
    const viewMode = state.tabViewModes[getTabId(activeTab.path)] || 'edit';
    if (viewMode === 'preview' && isHtmlFile(activeTab.path)) {
        return document.getElementById('filePreviewFrame');
    }
    return null;
}

function updatePreviewHeader(overrideUrl = '') {
    const previewHeader = document.querySelector('.preview-header');
    if (!previewHeader) return;
    const urlInput = previewHeader.querySelector('.url-input');
    const activeFrame = getActivePreviewFrame();
    const shouldShow = !!activeFrame;
    previewHeader.classList.toggle('hidden', !shouldShow);
    if (!shouldShow || !urlInput) return;
    if (overrideUrl) {
        urlInput.value = overrideUrl;
        return;
    }
    if (activeFrame?.src) {
        urlInput.value = activeFrame.src.replace(/^https?:\/\//, '');
    }
}

function refreshActivePreview() {
    const frame = getActivePreviewFrame();
    if (frame?.contentWindow) {
        frame.contentWindow.location.reload();
    }
}

function openActivePreviewInNewTab() {
    const frame = getActivePreviewFrame();
    if (frame?.src) {
        window.open(frame.src, '_blank');
    }
}

function attachEditorRuntime(frame) {
    if (!frame) return;
    frame.onload = () => {
        try {
            const doc = frame.contentDocument;
            if (!doc) return;
            if (doc.getElementById('vanilla-editor-runtime')) {
                if (window.designModeActive) {
                    frame.contentWindow.postMessage({ type: 'TOGGLE_DESIGN_MODE', payload: true }, '*');
                }
                return;
            }
            const script = doc.createElement('script');
            script.id = 'vanilla-editor-runtime';
            script.src = '/scripts/editor-runtime.js';
            script.onload = () => {
                if (window.designModeActive) {
                    frame.contentWindow.postMessage({ type: 'TOGGLE_DESIGN_MODE', payload: true }, '*');
                }
            };
            doc.body.appendChild(script);
        } catch (e) {
            console.warn('Cannot inject editor runtime (likely cross-origin restriction or 404):', e);
        }
    };
}

function setEditMode(enabled, options = {}) {
    const { skipReload = false, preserveView = false, preserveMode = false } = options;
    const editor = elements.fileEditor;
    const contentWrapper = elements.fileContentWrapper;
    const markdownContent = elements.markdownContent;
    if (!editor || !contentWrapper || !elements.editFileBtn || !elements.saveFileBtn || !elements.cancelEditBtn) {
        return;
    }

    if (!enabled) {
        const activeTab = getActiveFileTab();
        if (activeTab?.path && !preserveMode) {
            state.tabViewModes[getTabId(activeTab.path)] = 'preview';
        }
        editor.classList.add('hidden');
        elements.saveFileBtn.classList.add('hidden');
        elements.cancelEditBtn.classList.add('hidden');
        elements.editFileBtn.classList.remove('hidden');
        state.editingOriginal = null;
        updateEditorDirtyState();
        if (!preserveView) {
            if (activeTab?.path) {
                if (activeTab.path.endsWith('.md')) {
                    if (markdownContent) markdownContent.classList.remove('hidden');
                    contentWrapper.classList.add('hidden');
                } else {
                    contentWrapper.classList.remove('hidden');
                    if (markdownContent) markdownContent.classList.add('hidden');
                }
            } else {
                contentWrapper.classList.remove('hidden');
                if (markdownContent) markdownContent.classList.add('hidden');
            }
        }
        state.editingFile = null;
        if (activeTab?.path && !skipReload) {
            loadTabContent(activeTab.path);
        }
        return;
    }

    const activeTab = getActiveFileTab();
    if (!activeTab || !activeTab.path) return;
    state.tabViewModes[getTabId(activeTab.path)] = 'edit';
    editor.value = activeTab.content || '';
    state.editingOriginal = editor.value;
    editor.classList.remove('hidden');
    elements.saveFileBtn.classList.remove('hidden');
    elements.cancelEditBtn.classList.remove('hidden');
    elements.editFileBtn.classList.add('hidden');
    contentWrapper.classList.add('hidden');
    if (markdownContent) markdownContent.classList.add('hidden');
    state.editingFile = activeTab.path;
    updateEditorDirtyState();
}

function updateEditorDirtyState() {
    if (!elements.saveFileBtn || !elements.cancelEditBtn || !elements.fileEditor) return;
    if (!state.editingFile) {
        elements.saveFileBtn.disabled = true;
        elements.cancelEditBtn.disabled = true;
        return;
    }
    const current = elements.fileEditor.value;
    const original = state.editingOriginal ?? '';
    const hasChanges = current !== original;
    elements.saveFileBtn.disabled = !hasChanges;
    elements.cancelEditBtn.disabled = !hasChanges;
}

function resetEditorIfActiveFileChanged(filePath) {
    if (state.editingFile && state.editingFile !== filePath) {
        setEditMode(false, { skipReload: true, preserveView: true, preserveMode: true });
    }
}

function switchToTab(tabId) {
    if (state.editingFile && tabId !== state.activeTabId) {
        setEditMode(false, { skipReload: true, preserveView: true, preserveMode: true });
    }
    state.activeTabId = tabId;
    const allTabs = document.querySelectorAll('.file-tab');
    allTabs.forEach(tab => {
        tab.classList.toggle('active', tab.dataset.tabId === tabId);
    });
    const filePreview = document.getElementById('filePreview');
    const placeholderPreview = document.querySelector('.placeholder-preview');
    const tab = state.openTabs.find(t => t.id === tabId);
    if (tab) {
        loadTabContent(tab.path);
        if (placeholderPreview) placeholderPreview.classList.add('hidden');
    } else {
        if (filePreview) filePreview.classList.add('hidden');
        if (placeholderPreview) placeholderPreview.classList.remove('hidden');
    }
    updatePreviewHeader();
    saveTabState();
}

function closeTab(tabId) {
    const tabIndex = state.openTabs.findIndex(t => t.id === tabId);
    if (tabIndex === -1) return;
    delete state.tabViewModes[tabId];
    state.openTabs.splice(tabIndex, 1);
    if (state.activeTabId === tabId) {
        if (state.openTabs.length > 0) {
            switchToTab(state.openTabs[state.openTabs.length - 1].id);
        } else {
            switchToTab('');
        }
    }
    renderFileTabs();
    saveTabState();
}

async function loadTabContent(filePath, options = {}) {
    if (!state.currentProject) return;
    const filePreview = document.getElementById('filePreview');
    const appPreview = document.getElementById('appPreview');
    const placeholderPreview = document.querySelector('.placeholder-preview');
    const filePreviewFrame = document.getElementById('filePreviewFrame');
    const tabId = getTabId(filePath);
    const getViewMode = () => options.forceViewMode || state.tabViewModes[tabId] || 'edit';
    if (filePreview) filePreview.classList.remove('hidden');
    if (appPreview) appPreview.classList.add('hidden');
    if (placeholderPreview) placeholderPreview.classList.add('hidden');
    if (filePreviewFrame) {
        filePreviewFrame.classList.add('hidden');
        filePreviewFrame.removeAttribute('src');
    }
    updatePreviewHeader();

    if (isImageFile(filePath)) {
        state.tabViewModes[tabId] = 'preview';
        setEditMode(false, { skipReload: true });
        if (elements.editFileBtn) elements.editFileBtn.classList.add('hidden');
        if (elements.renameFileBtn) elements.renameFileBtn.classList.remove('hidden');
        const contentEl = document.getElementById('fileContent');
        const markdownEl = document.getElementById('markdownContent');
        const pathEl = document.getElementById('filePath');
        if (pathEl) pathEl.textContent = filePath;
        if (markdownEl) markdownEl.classList.add('hidden');
        if (contentEl && contentEl.parentElement) {
            contentEl.parentElement.classList.remove('hidden');
            contentEl.innerHTML = `<img src="/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}" style="max-width:100%">`;
        }
    } else {
        try {
            const res = await fetch(`/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}`);
            const data = await res.json();
            const pathEl = document.getElementById('filePath');
            const fileContentEl = document.getElementById('fileContent');
            const markdownContentEl = document.getElementById('markdownContent');
            if (data?.content != null) {
                noteReadPath(filePath);
            }
            if (pathEl) pathEl.textContent = filePath;
            if (isHtmlFile(filePath) && getViewMode() === 'preview') {
                resetEditorIfActiveFileChanged(filePath);
                if (elements.editFileBtn) elements.editFileBtn.classList.remove('hidden');
                if (elements.renameFileBtn) elements.renameFileBtn.classList.remove('hidden');
                if (markdownContentEl) markdownContentEl.classList.add('hidden');
                if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.add('hidden');
                if (filePreviewFrame) {
                    filePreviewFrame.classList.remove('hidden');
                    filePreviewFrame.src = `/projects/${state.currentProject.name}/${filePath}`;
                    attachEditorRuntime(filePreviewFrame);
                }
                setEditMode(false, { skipReload: true, preserveView: true });
                const tab = state.openTabs.find(t => t.id === tabId);
                if (tab) tab.content = data.content;
                updatePreviewHeader(`localhost:3456/projects/${state.currentProject.name}/${filePath}`);
                return;
            }
            if (isMarkdownFile(filePath)) {
                resetEditorIfActiveFileChanged(filePath);
                if (elements.editFileBtn) elements.editFileBtn.classList.remove('hidden');
                if (elements.renameFileBtn) elements.renameFileBtn.classList.remove('hidden');
                if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.add('hidden');
                if (markdownContentEl) {
                    markdownContentEl.classList.remove('hidden');
                    markdownContentEl.innerHTML = typeof marked !== 'undefined' ? marked.parse(data.content) : data.content;
                }
            } else {
                resetEditorIfActiveFileChanged(filePath);
                if (elements.editFileBtn) elements.editFileBtn.classList.remove('hidden');
                if (elements.renameFileBtn) elements.renameFileBtn.classList.remove('hidden');
                if (markdownContentEl) markdownContentEl.classList.add('hidden');
                if (fileContentEl && fileContentEl.parentElement) {
                    fileContentEl.parentElement.classList.remove('hidden');
                    fileContentEl.textContent = data.content;
                }
            }
            const tab = state.openTabs.find(t => t.id === tabId);
            if (tab) tab.content = data.content;
            if (getViewMode() === 'preview') {
                setEditMode(false, { skipReload: true, preserveView: true });
            } else {
                setEditMode(true);
            }
            updatePreviewHeader();
        } catch (e) {
            console.error('Error loading file:', e);
        }
    }
}

async function saveActiveFileEdits() {
    if (!state.currentProject || !state.editingFile || !elements.fileEditor) return;
    const filePath = state.editingFile;
    const content = elements.fileEditor.value;
    const result = await createFile(state.currentProject.name, filePath, content);
    if (result.error) {
        addMessage(`Save failed: ${result.error}`, 'system');
        return;
    }
    const tabId = getTabId(filePath);
    const tab = state.openTabs.find(t => t.id === tabId);
    if (tab) tab.content = content;
    state.editingOriginal = content;
    setEditMode(false, { skipReload: true, preserveView: true });
    await loadTabContent(filePath);
    addMessage(`Saved ${filePath}.`, 'system');
}

function renderFileTabs() {
    const container = document.getElementById('fileTabsContainer');
    if (!container) return;
    let html = '';
    state.openTabs.forEach(tab => {
        const isActive = state.activeTabId === tab.id;
        html += `<div class="file-tab ${isActive ? 'active' : ''} ${tab.dirty ? 'dirty' : ''}" data-tab-id="${tab.id}" data-type="file"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-file"></use></svg><span class="file-tab-name">${tab.name}</span><span class="file-tab-close" data-tab-id="${tab.id}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-close"></use></svg></span></div>`;
    });
    container.innerHTML = html;
    container.querySelectorAll('.file-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            if (e.target.closest('.file-tab-close')) return;
            switchToTab(tab.dataset.tabId);
        });
    });
    container.querySelectorAll('.file-tab[data-type="file"]').forEach(tabEl => {
        tabEl.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const tabId = tabEl.dataset.tabId;
            const tab = state.openTabs.find(t => t.id === tabId);
            if (!tab) return;
            const name = tab.name || tab.path || '';
            if (!isPreviewableFile(name)) return;
            const viewMode = state.tabViewModes[tabId] || 'edit';
            const options = [];
            if (viewMode === 'preview') {
                options.push({
                    label: 'Edit',
                    action: 'edit',
                    onSelect: () => {
                        state.tabViewModes[tabId] = 'edit';
                        loadTabContent(tab.path, { forceViewMode: 'edit' });
                    }
                });
            } else {
                options.push({
                    label: 'Preview',
                    action: 'preview',
                    onSelect: () => {
                        state.tabViewModes[tabId] = 'preview';
                        loadTabContent(tab.path);
                    }
                });
            }
            showFileContextMenu(e.clientX, e.clientY, options);
        });
    });
    container.querySelectorAll('.file-tab-close').forEach(closeBtn => {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeTab(closeBtn.dataset.tabId);
        });
    });
}


// ============================================================
// ACTIONS
// ============================================================

async function selectProject(projectName) {
    const project = state.projects.find(p => (typeof p === 'string' ? p : p?.name) === projectName);
    if (!project) return;

    state.currentProject = { name: projectName };
    localStorage.setItem('vanilla_last_project', projectName);

    // Clear open tabs when switching projects
    state.openTabs = [];
    state.tabViewModes = {};
    state.activeTabId = '';
    renderFileTabs();

    // Update UI
    renderProjects(state.projects);
    // Update Badge
    if (elements.currentProjectName) {
        elements.currentProjectName.textContent = projectName;
    }

    // Switch to files tab
    switchTab('files');

    // Load files
    const files = await fetchFiles(projectName);
    state.currentFiles = files;
    state.lastFileTreeHash = hashFileTree(state.currentFiles);
    state.treeState = { collapsed: loadTreeState(projectName) };
    const { paths: savedTabs, activePath } = loadTabState(projectName);
    const validTabs = savedTabs.filter(path => filePathExists(state.currentFiles, path));
    state.openTabs = validTabs.map(path => ({
        id: getTabId(path),
        path,
        name: path.split('/').pop(),
        type: 'file',
        dirty: false,
        content: null
    }));
    let restoredActiveId = '';
    if (activePath && filePathExists(state.currentFiles, activePath)) {
        restoredActiveId = getTabId(activePath);
        expandPathInTree(activePath);
    }
    // No auto-open: respect "all tabs closed" on refresh.
    if (!restoredActiveId) {
        if (state.openTabs.length > 0) {
            restoredActiveId = state.openTabs[0].id;
        }
    }
    state.activeTabId = restoredActiveId;
    renderFileTree(state.currentFiles);
    renderFileTabs();

    if (elements.fileSearchInput) elements.fileSearchInput.value = '';
    if (elements.fileSearchResults) {
        elements.fileSearchResults.classList.add('hidden');
        elements.fileSearchResults.innerHTML = '';
    }

    switchToTab(state.activeTabId || '');

    // Add system message
    addMessage(`Switched to project: ${projectName}.`, 'system');

    saveTabState();
    startAutoRefresh();
    sendWsPayload({ type: 'watch_project', project: projectName });
}

// Preview tab support is intentionally removed from vanilla runtime.

