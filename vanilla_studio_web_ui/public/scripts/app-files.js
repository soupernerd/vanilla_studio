// ============================================================
// APP-FILES.JS - Main File Operations Coordinator
// ============================================================
// This file now serves as the coordinator for file-related functionality.
// Most code has been modularized into:
//   - app-file-modals.js (promptModal, confirmModal, showCreateProjectModal, confirmFileOps)
//   - app-file-ops.js (extractCommandBlocks, parseAndExecuteCommands, executeFileOps, etc.)
//   - app-file-tree.js (renderFileTree, renderProjects, tree state management)
//   - app-file-tabs.js (tab system, loadTabContent, editor modes)
//   - app-file-search.js (performFileSearch, renderSearchResults)
// ============================================================

// ============================================================
// CONTEXT MENU
// ============================================================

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

// ============================================================
// FILE CRUD OPERATIONS (API Calls)
// ============================================================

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

// ============================================================
// FILE TREE REFRESH
// ============================================================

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

// ============================================================
// INLINE RENAME
// ============================================================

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

// ============================================================
// PROMPT-BASED FILE/FOLDER OPERATIONS
// ============================================================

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

// ============================================================
// PROJECT SELECTION
// ============================================================

async function selectProject(projectName) {
    const project = state.projects.find(p => (typeof p === 'string' ? p : p?.name) === projectName);
    if (!project) return;

    state.currentProject = { name: projectName };
    localStorage.setItem('vanilla_last_project', projectName);

    // Reset session-based auto-approve when switching projects
    state.fileOpsTrustSession = false;
    if (typeof resetAutoApprove === 'function') {
        resetAutoApprove();
    }

    // VAN-0027: Clear stale read context from previous project
    if (typeof clearReadContext === 'function') {
        clearReadContext();
    }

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
    
    // Load tree state - collapse all folders by default for new projects
    const treeStateResult = loadTreeState(projectName);
    if (treeStateResult.isDefault) {
        // First time opening project - collapse all folders
        state.treeState = { collapsed: new Set(collectFolderPaths(state.currentFiles)) };
        saveTreeState(projectName);
    } else {
        state.treeState = { collapsed: treeStateResult.set };
    }
    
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

// ============================================================
// TABS REFRESH HELPER
// ============================================================

async function refreshTabsForPaths(paths) {
    if (!Array.isArray(paths) || paths.length === 0) return;
    // Normalize paths for comparison (handle slashes and trim)
    const normalizePath = (p) => (p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const unique = Array.from(new Set(paths.map(normalizePath)));
    const activeTab = getActiveFileTab();

    for (const tab of state.openTabs) {
        if (!tab?.path) continue;
        const normalizedTabPath = normalizePath(tab.path);
        if (!unique.includes(normalizedTabPath)) continue;
        const data = await fetchFileContent(state.currentProject.name, tab.path);
        if (data?.content != null) {
            tab.content = data.content;
            tab.dirty = false;
        }
    }

    if (activeTab?.path && unique.includes(normalizePath(activeTab.path))) {
        const viewMode = state.tabViewModes[getTabId(activeTab.path)] || 'edit';
        await loadTabContent(activeTab.path, { forceViewMode: viewMode });
    }
    renderFileTabs();
}
