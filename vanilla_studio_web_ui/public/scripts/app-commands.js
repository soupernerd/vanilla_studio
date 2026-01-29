// ============================================================
// COMMAND PALETTE SYSTEM
// ============================================================

const commandPaletteCommands = [
    { id: 'open-settings', title: 'Open Settings', description: 'Configure AI providers and API keys', shortcut: 'Ctrl+,', icon: 'settings', action: () => openSettingsModal() },
    { id: 'new-project', title: 'New Project', description: 'Create a new project', shortcut: '', icon: 'folder', action: () => elements.newProjectBtn?.click() },
    { id: 'toggle-design', title: 'Toggle Design Mode', description: 'Enable/disable WYSIWYG design mode', shortcut: '', icon: 'design', action: () => window.toggleDesignMode() },
    { id: 'new-chat', title: 'New Chat', description: 'Start a new conversation', shortcut: '', icon: 'send', action: () => elements.newChatBtn?.click() },
    { id: 'expand-chat', title: 'Toggle Chat Expand', description: 'Expand or collapse chat panel', shortcut: '', icon: 'expand', action: () => document.getElementById('expandChatBtn')?.click() },
    { id: 'refresh-preview', title: 'Refresh Preview', description: 'Reload the active preview', shortcut: '', icon: 'refresh', action: () => (typeof refreshActivePreview === 'function' ? refreshActivePreview() : null) },
    { id: 'close-tab', title: 'Close Current Tab', description: 'Close the active file tab', shortcut: 'Ctrl+W', icon: 'close', action: () => { if (state.activeTabId) closeTab(state.activeTabId); } },
    { id: 'save-chat', title: 'Save Chat', description: 'Save current chat log', shortcut: '', icon: 'save', action: () => document.getElementById('saveChatBtn')?.click() },
];

let commandPaletteState = {
    isOpen: false,
    selectedIndex: 0,
    filteredCommands: []
};

function openCommandPalette() {
    const overlay = document.getElementById('commandPalette');
    const input = document.getElementById('commandPaletteInput');
    if (!overlay || !input) return;
    
    overlay.classList.remove('hidden');
    input.value = '';
    input.focus();
    commandPaletteState.isOpen = true;
    commandPaletteState.selectedIndex = 0;
    commandPaletteState.filteredCommands = [...commandPaletteCommands];
    renderCommandPaletteResults();
}

function getOpenFileContext() {
    const maxFiles = state.personality?.ai?.contextFiles ?? 0;
    if (!maxFiles || !Array.isArray(state.openTabs) || state.openTabs.length === 0) return [];

    const maxCharsPerFile = 4000;
    const activeFirst = [];
    const activeTab = state.openTabs.find(t => t.id === state.activeTabId);
    if (activeTab) activeFirst.push(activeTab);
    state.openTabs.forEach(tab => {
        if (!activeFirst.includes(tab)) activeFirst.push(tab);
    });

    return activeFirst
        .filter(tab => tab.type === 'file')
        .slice(0, maxFiles)
        .map(tab => ({
            path: tab.path,
            content: (tab.content || '').slice(0, maxCharsPerFile)
        }));
}

function flattenFileTree(nodes, list = []) {
    if (!Array.isArray(nodes)) return list;
    nodes.forEach((node) => {
        if (!node) return;
        if (node.type === 'file' && node.path) {
            list.push(node.path);
        } else if (node.type === 'directory' && Array.isArray(node.children)) {
            flattenFileTree(node.children, list);
        }
    });
    return list;
}

function resolveRequestedPaths(requests, allPaths) {
    if (!Array.isArray(requests) || !Array.isArray(allPaths) || allPaths.length === 0) {
        return { paths: [], ambiguous: [] };
    }
    const lowerPaths = allPaths.map(p => p.toLowerCase());
    const matched = new Set();
    const ambiguous = [];

    requests.forEach((token) => {
        const lowerToken = token.toLowerCase();
        const directIndex = lowerPaths.indexOf(lowerToken);
        if (directIndex !== -1) {
            matched.add(allPaths[directIndex]);
            return;
        }

        const byNameMatches = [];
        lowerPaths.forEach((path, idx) => {
            if (path.endsWith(`/${lowerToken}`) || path.endsWith(`\\${lowerToken}`)) {
                byNameMatches.push(allPaths[idx]);
            }
        });
        if (byNameMatches.length === 1) {
            matched.add(byNameMatches[0]);
        } else if (byNameMatches.length > 1) {
            ambiguous.push({ token, matches: byNameMatches });
        }
    });

    return { paths: Array.from(matched), ambiguous };
}

function getMentionedFilePaths(message) {
    if (!message) return [];
    return (message.match(/[\\w./-]+\\.[a-zA-Z0-9]{1,6}/g) || [])
        .map(token => token.replace(/^["'`]/, '').replace(/["'`.,;:!?)]$/, ''))
        .filter(Boolean);
}

function getExplicitFileRequests(message) {
    if (!message) return [];
    const requests = [];
    const lines = message.split(/\r?\n/);
    lines.forEach((line) => {
        const match = line.match(/^\s*\/(?:file|context)\s+(.+)\s*$/i);
        if (match && match[1]) {
            const cleaned = match[1].trim().replace(/^["'`]/, '').replace(/["'`]$/, '');
            if (cleaned) requests.push(cleaned);
            return;
        }
        const shorthand = line.match(/^\s*\/([^\s]+)\s*$/);
        if (shorthand && shorthand[1]) {
            const cleaned = shorthand[1].trim().replace(/^["'`]/, '').replace(/["'`]$/, '');
            if (cleaned) requests.push(cleaned);
        }
    });
    return requests;
}

async function getOnDemandFileContext(message) {
    const maxFiles = state.personality?.ai?.contextFilesOnDemand ?? 0;
    if (!maxFiles || !state.currentProject || !state.currentFiles) return [];

    const allPaths = flattenFileTree(state.currentFiles, []);
    const explicitRequests = getExplicitFileRequests(message);
    const explicitResolved = resolveRequestedPaths(explicitRequests, allPaths);
    const combined = explicitResolved.paths.slice(0, maxFiles);

    const mentioned = getMentionedFilePaths(message);
    const ambiguous = [...explicitResolved.ambiguous];
    if (ambiguous.length && typeof addMessage === 'function') {
        ambiguous.forEach(({ token, matches }) => {
            const sample = matches.slice(0, 5).join(', ');
            const suffix = matches.length > 5 ? '…' : '';
            addMessage(`Multiple files named "${token}": ${sample}${suffix}. Please specify the full path.`, 'system');
        });
    }
    if (!explicitRequests.length && mentioned.length && typeof addMessage === 'function') {
        addMessage('Tip: use /file path/to/file to include file contents. Mentioned files are not sent automatically.', 'system');
    }
    if (combined.length === 0) return [];

    const maxCharsPerFile = 4000;
    const results = [];
    for (const filePath of combined) {
        try {
            const res = await fetch(`/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}`);
            const data = await res.json();
            if (data?.content) {
                results.push({
                    path: filePath,
                    content: String(data.content).slice(0, maxCharsPerFile)
                });
            }
        } catch (err) {
            console.warn('Failed to fetch file for context:', filePath, err);
        }
        if (results.length >= maxFiles) break;
    }
    return results;
}

async function buildContextFiles(message) {
    const openFiles = getOpenFileContext();
    const onDemand = await getOnDemandFileContext(message);
    const requested = Array.isArray(state.requestedContextFiles) ? state.requestedContextFiles : [];
    const seen = new Set(openFiles.map(f => f.path));
    onDemand.forEach((file) => {
        if (!seen.has(file.path)) openFiles.push(file);
    });
    if (requested.length) {
        requested.forEach((file) => {
            if (file?.path && !seen.has(file.path)) {
                openFiles.push(file);
                seen.add(file.path);
            }
        });
        state.requestedContextFiles = [];
    }
    if (!onDemand.length && !requested.length) return openFiles;
    return openFiles;
}

function closeCommandPalette() {
    const overlay = document.getElementById('commandPalette');
    if (overlay) overlay.classList.add('hidden');
    commandPaletteState.isOpen = false;
}

function filterCommands(query) {
    if (!query) {
        commandPaletteState.filteredCommands = [...commandPaletteCommands];
    } else {
        const lowerQuery = query.toLowerCase();
        commandPaletteState.filteredCommands = commandPaletteCommands.filter(cmd => 
            cmd.title.toLowerCase().includes(lowerQuery) || 
            cmd.description.toLowerCase().includes(lowerQuery)
        );
    }
    commandPaletteState.selectedIndex = 0;
    renderCommandPaletteResults();
}

function renderCommandPaletteResults() {
    const container = document.getElementById('commandPaletteResults');
    if (!container) return;
    
    if (commandPaletteState.filteredCommands.length === 0) {
        container.innerHTML = '<div class="command-palette-empty">No commands found</div>';
        return;
    }
    
    container.innerHTML = commandPaletteState.filteredCommands.map((cmd, index) => `
        <div class="command-item ${index === commandPaletteState.selectedIndex ? 'selected' : ''}" data-index="${index}">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                <use href="#icon-${cmd.icon}"></use>
            </svg>
            <div class="command-item-content">
                <div class="command-item-title">${cmd.title}</div>
                <div class="command-item-description">${cmd.description}</div>
            </div>
            ${cmd.shortcut ? `<span class="command-item-shortcut">${cmd.shortcut}</span>` : ''}
        </div>
    `).join('');
    
    container.querySelectorAll('.command-item').forEach(item => {
        item.addEventListener('click', () => {
            const index = parseInt(item.dataset.index);
            executeCommand(index);
        });
        item.addEventListener('mouseenter', () => {
            commandPaletteState.selectedIndex = parseInt(item.dataset.index);
            updateSelectedItem();
        });
    });
}

function updateSelectedItem() {
    const items = document.querySelectorAll('.command-item');
    items.forEach((item, index) => {
        item.classList.toggle('selected', index === commandPaletteState.selectedIndex);
    });
    const selectedItem = items[commandPaletteState.selectedIndex];
    if (selectedItem) selectedItem.scrollIntoView({ block: 'nearest' });
}

function executeCommand(index) {
    const cmd = commandPaletteState.filteredCommands[index];
    if (cmd && cmd.action) {
        closeCommandPalette();
        cmd.action();
    }
}

function handleCommandPaletteKeydown(e) {
    if (!commandPaletteState.isOpen) return;
    
    switch (e.key) {
        case 'ArrowDown':
            e.preventDefault();
            commandPaletteState.selectedIndex = Math.min(
                commandPaletteState.selectedIndex + 1,
                commandPaletteState.filteredCommands.length - 1
            );
            updateSelectedItem();
            break;
        case 'ArrowUp':
            e.preventDefault();
            commandPaletteState.selectedIndex = Math.max(commandPaletteState.selectedIndex - 1, 0);
            updateSelectedItem();
            break;
        case 'Enter':
            e.preventDefault();
            executeCommand(commandPaletteState.selectedIndex);
            break;
        case 'Escape':
            e.preventDefault();
            closeCommandPalette();
            break;
    }
}

// Global keyboard shortcut for command palette
document.addEventListener('keydown', (e) => {
    // Ctrl+Shift+P or Ctrl+P to open command palette
    if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        if (commandPaletteState.isOpen) {
            closeCommandPalette();
        } else {
            openCommandPalette();
        }
    }
    // Ctrl+, for settings
    if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        openSettingsModal();
    }
});

// Setup command palette input listener
document.getElementById('commandPaletteInput')?.addEventListener('input', (e) => {
    filterCommands(e.target.value);
});

document.getElementById('commandPaletteInput')?.addEventListener('keydown', handleCommandPaletteKeydown);

// Close on overlay click
document.getElementById('commandPalette')?.addEventListener('click', (e) => {
    if (e.target.id === 'commandPalette') closeCommandPalette();
});


// init() lives in app-init.js

