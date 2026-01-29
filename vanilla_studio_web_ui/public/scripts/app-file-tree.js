// ============================================================
// FILE TREE - Rendering and State Management
// ============================================================

// ============================================================
// DRAG-DROP STATE
// ============================================================
let dragState = {
    dragging: null,        // Path being dragged
    dragType: null,        // 'file' or 'folder'
    dropTarget: null,      // Current drop target element
    scrollInterval: null   // Auto-scroll interval
};

// Auto-scroll settings
const SCROLL_ZONE_SIZE = 50; // pixels from edge to trigger scroll
const SCROLL_SPEED = 8;      // pixels per frame

function handleDragStart(e, path, type) {
    dragState.dragging = path;
    dragState.dragType = type;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', path);
    e.target.closest('.file-row').classList.add('dragging');

    // Show root drop zones when dragging starts
    document.querySelectorAll('.root-drop-zone').forEach(zone => {
        zone.classList.add('visible');
    });
}

function handleDragEnd(e) {
    const row = e.target.closest('.file-row');
    if (row) row.classList.remove('dragging');
    clearDropTargets();
    stopAutoScroll();

    // Hide root drop zones
    document.querySelectorAll('.root-drop-zone').forEach(zone => {
        zone.classList.remove('visible');
    });

    dragState = { dragging: null, dragType: null, dropTarget: null, scrollInterval: null };
}

function startAutoScroll(container, direction) {
    if (dragState.scrollInterval) return;
    dragState.scrollInterval = setInterval(() => {
        container.scrollTop += direction * SCROLL_SPEED;
    }, 16); // ~60fps
}

function stopAutoScroll() {
    if (dragState.scrollInterval) {
        clearInterval(dragState.scrollInterval);
        dragState.scrollInterval = null;
    }
}

function handleTreeDragOver(e) {
    if (!dragState.dragging) return;

    const fileTree = elements.fileTree;
    if (!fileTree) return;

    const rect = fileTree.getBoundingClientRect();
    const y = e.clientY;

    // Check if near top or bottom edge for auto-scroll
    if (y - rect.top < SCROLL_ZONE_SIZE) {
        startAutoScroll(fileTree, -1); // Scroll up
    } else if (rect.bottom - y < SCROLL_ZONE_SIZE) {
        startAutoScroll(fileTree, 1); // Scroll down
    } else {
        stopAutoScroll();
    }
}

function handleDragOver(e, targetPath, targetType) {
    e.preventDefault();
    if (!dragState.dragging) return;
    // Can't drop onto self or into own subtree
    if (dragState.dragging === targetPath) return;
    if (targetPath.startsWith(dragState.dragging + '/')) return;

    e.dataTransfer.dropEffect = 'move';
    const row = e.target.closest('.file-row');
    if (row && !row.classList.contains('drop-target')) {
        clearDropTargets();
        row.classList.add('drop-target');
        dragState.dropTarget = row;
    }
}

function handleDragLeave(e) {
    const row = e.target.closest('.file-row');
    if (row && !row.contains(e.relatedTarget)) {
        row.classList.remove('drop-target');
    }
}

function clearDropTargets() {
    document.querySelectorAll('.file-row.drop-target').forEach(el => {
        el.classList.remove('drop-target');
    });
}

function selectFolder(folderPath, rowElement) {
    // Clear previous selection
    document.querySelectorAll('.file-row.selected').forEach(el => {
        el.classList.remove('selected');
    });
    // Set new selection
    state.selectedFolder = folderPath;
    if (rowElement) {
        rowElement.classList.add('selected');
    }
}

function clearFolderSelection() {
    state.selectedFolder = null;
    document.querySelectorAll('.file-row.selected').forEach(el => {
        el.classList.remove('selected');
    });
}

async function handleDrop(e, targetPath, targetType) {
    e.preventDefault();
    e.stopPropagation();
    clearDropTargets();

    if (!dragState.dragging || !state.currentProject) return;

    const sourcePath = dragState.dragging;
    const sourceName = sourcePath.split('/').pop();

    // Determine destination folder
    let destFolder = targetType === 'directory' ? targetPath : targetPath.split('/').slice(0, -1).join('/');

    // Build new path
    const newPath = destFolder ? `${destFolder}/${sourceName}` : sourceName;

    // Can't move to same location
    if (newPath === sourcePath) return;

    // Perform the move via rename API
    const result = await renameEntry(state.currentProject.name, sourcePath, newPath);
    if (result.error) {
        console.error('Move failed:', result.error);
    } else {
        await refreshFileTreeIfChanged();
    }

    dragState = { dragging: null, dragType: null, dropTarget: null };
}

function handleRootDrop(e) {
    e.preventDefault();
    if (!dragState.dragging || !state.currentProject) return;

    const sourcePath = dragState.dragging;
    const sourceName = sourcePath.split('/').pop();

    // Moving to root
    if (sourceName === sourcePath) return; // Already at root

    renameEntry(state.currentProject.name, sourcePath, sourceName).then(result => {
        if (!result.error) refreshFileTreeIfChanged();
    });

    clearDropTargets();
    dragState = { dragging: null, dragType: null, dropTarget: null };
}

function getTreeStateKey(projectName) {
    if (!projectName) return null;
    return `vanilla_tree_state_${projectName}`;
}

function loadTreeState(projectName) {
    const key = getTreeStateKey(projectName);
    if (!key) return { set: new Set(), isDefault: true };
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return { set: new Set(), isDefault: true }; // No saved state - will collapse all by default
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { set: new Set(), isDefault: true };
        return { set: new Set(parsed), isDefault: false };
    } catch (err) {
        console.warn('Failed to load tree state:', err);
        return { set: new Set(), isDefault: true };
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
    if (ext === 'pdf') return { className: 'file-type-pdf', iconId: 'icon-file-pdf' };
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

function isPdfFile(name) {
    return /\.pdf$/i.test(name || '');
}

function isPreviewableFile(name) {
    return isHtmlFile(name) || isMarkdownFile(name) || isImageFile(name) || isPdfFile(name);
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

function renderFileTree(files, container = elements.fileTree, depth = 0, parentPath = '') {
    if (!container) return;
    container.innerHTML = '';

    // Add root-level drop zone for moving items to project root (only on main container)
    if (container === elements.fileTree) {
        container.addEventListener('dragover', (e) => {
            if (!dragState.dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            handleTreeDragOver(e); // Auto-scroll
        });
        container.addEventListener('drop', handleRootDrop);
        container.addEventListener('dragleave', stopAutoScroll);
    }

    if (!files || files.length === 0) {
        if (container === elements.fileTree) {
            container.innerHTML = '<p class="muted">No files found</p>';
        }
        return;
    }

    // Add TOP root drop zone (only on main container)
    if (container === elements.fileTree) {
        const topDropZone = document.createElement('div');
        topDropZone.className = 'root-drop-zone root-drop-zone-top';
        topDropZone.innerHTML = '<span class="muted">↑ Drop here for project root</span>';
        topDropZone.addEventListener('dragover', (e) => {
            if (!dragState.dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            topDropZone.classList.add('drop-target');
        });
        topDropZone.addEventListener('dragleave', () => {
            topDropZone.classList.remove('drop-target');
        });
        topDropZone.addEventListener('drop', (e) => {
            topDropZone.classList.remove('drop-target');
            handleRootDrop(e);
        });
        container.appendChild(topDropZone);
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
                // Select this folder for new file/folder buttons
                selectFolder(currentPath, row);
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
            // Folder drag-drop
            row.setAttribute('draggable', 'true');
            row.addEventListener('dragstart', (e) => handleDragStart(e, currentPath, 'directory'));
            row.addEventListener('dragend', handleDragEnd);
            row.addEventListener('dragover', (e) => handleDragOver(e, currentPath, 'directory'));
            row.addEventListener('dragleave', handleDragLeave);
            row.addEventListener('drop', (e) => handleDrop(e, currentPath, 'directory'));
        } else {
            const filePath = file.path || currentPath;
            const typeInfo = getFileTypeInfo(file.name);
            // Files use same base indent as folders - the 16px file icon occupies the space of the folder toggle
            const fileIndent = depth * 14;
            node.innerHTML = `
                <div class="file-row file" data-path="${filePath}" style="padding-left:${fileIndent}px">
                    <span class="file-type-icon ${typeInfo.className}">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <use href="#${typeInfo.iconId}"></use>
                        </svg>
                    </span>
                    <span class="file-name">${file.name}</span>
                </div>
            `;
            node.querySelector('.file-row.file').addEventListener('click', () => {
                clearFolderSelection(); // Deselect any selected folder when clicking a file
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
                        label: 'Copy as /file Command',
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
            // File drag-drop
            const fileRow = node.querySelector('.file-row.file');
            fileRow.setAttribute('draggable', 'true');
            fileRow.addEventListener('dragstart', (e) => handleDragStart(e, filePath, 'file'));
            fileRow.addEventListener('dragend', handleDragEnd);
            fileRow.addEventListener('dragover', (e) => handleDragOver(e, filePath, 'file'));
            fileRow.addEventListener('dragleave', handleDragLeave);
            fileRow.addEventListener('drop', (e) => handleDrop(e, filePath, 'file'));
        }

        container.appendChild(node);
    });

    // Add visible root drop zone at bottom (only on main container)
    if (container === elements.fileTree && files.length > 0) {
        const rootDropZone = document.createElement('div');
        rootDropZone.className = 'root-drop-zone root-drop-zone-bottom';
        rootDropZone.innerHTML = '<span class="muted">↓ Drop here for project root</span>';
        rootDropZone.addEventListener('dragover', (e) => {
            if (!dragState.dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            rootDropZone.classList.add('drop-target');
        });
        rootDropZone.addEventListener('dragleave', () => {
            rootDropZone.classList.remove('drop-target');
        });
        rootDropZone.addEventListener('drop', (e) => {
            rootDropZone.classList.remove('drop-target');
            handleRootDrop(e);
        });
        container.appendChild(rootDropZone);
    }
}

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
