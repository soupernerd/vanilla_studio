/**
 * Vanilla Studio WebUI - Main Application
 */

// ============================================================
// STATE
// ============================================================

const debugLog = (...args) => {
    if (localStorage.getItem('vanilla_debug') === 'true') {
        console.log(...args);
    }
};

const state = {
    projects: [],
    currentProject: null,
    ws: null,
    terminalWs: null,
    terminalQueue: [],
    terminalRequestId: 0,
    config: null,
    personality: null,
    ui: {
        wasExpanded: false,
        leftPaneWidth: null,
        chatHeight: null,
        expandedWidth: '60vw',
        expandedHeight: '70vh',
        defaultTab: 'file',
        showCommandBlocks: true
    },
    // Token usage tracking for current session
    sessionTokens: {
        totalInput: 0,
        totalOutput: 0,
        totalCached: 0,
        totalCost: 0,
        totalSavings: 0,
        messageCount: 0
    },
    availableModels: [], // Cache for model names
    aiSettingsReady: false,
    aiSettingsReadyPromise: null,
    // File tabs system
    openTabs: [], // Array of { id: string, path: string, name: string, type: 'file'|'preview', dirty: boolean, content: string|null }
    activeTabId: 'preview', // Currently active tab ID
    currentFiles: [],
    selectedFolder: null, // Currently selected folder in file tree (for new file/folder buttons)
    treeState: {
        collapsed: new Set()
    },
    editingFile: null,
    editingOriginal: null,
    tabViewModes: {},
    lastFileTreeHash: '',
    autoRefreshTimer: null,
    pendingImages: [],
    pendingGoTo: null, // MS-0012: { tabId, line, column, highlightText } for search result navigation
    requestedContextFiles: [],
    readContextPaths: {},
    lastUserMessage: '',
    lastUserMessageId: 0,
    lastAutoContinueId: null,
    // Enhanced auto-continue tracking
    autoContinue: {
        lastMessageId: null,
        lastTriggerTime: null,
        conversationTurnId: null,
        pendingReads: new Set()
    },
    // MS-0018: Request queue to serialize concurrent messages
    requestQueue: [],
    isProcessingRequest: false
};

function saveUISettings() {
    const leftPane = document.querySelector('.left-pane');
    const chatSection = document.getElementById('chatSection');

    if (leftPane) state.ui.leftPaneWidth = leftPane.style.width;

    if (chatSection) {
        if (chatSection.classList.contains('expanded')) {
            state.ui.expandedWidth = chatSection.style.width;
            state.ui.expandedHeight = chatSection.style.height;
        } else {
            state.ui.chatHeight = chatSection.style.height;
        }
    }

    localStorage.setItem('vanilla_ui_settings', JSON.stringify(state.ui));
}

function loadUISettings() {
    try {
        const saved = JSON.parse(localStorage.getItem('vanilla_ui_settings'));
        if (saved) {
            state.ui = { ...state.ui, ...saved };

            // Apply widths immediately
            if (state.ui.leftPaneWidth) {
                const leftPane = document.querySelector('.left-pane');
                if (leftPane) leftPane.style.width = state.ui.leftPaneWidth;
            }
            if (state.ui.chatHeight) {
                const chatSection = document.getElementById('chatSection');
                if (chatSection) chatSection.style.height = state.ui.chatHeight;
            }
        }
    } catch (e) {
        console.warn('Failed to load UI settings', e);
    }
}

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

async function copyToClipboard(text) {
    if (!text) return;
    try {
        await navigator.clipboard.writeText(text);
        addMessage('Copied to clipboard.', 'system');
    } catch (err) {
        console.error('Clipboard write failed:', err);
        addMessage('Failed to copy to clipboard.', 'system');
    }
}

function sendWsPayload(payloadObj) {
    const payload = JSON.stringify(payloadObj);
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(payload);
    } else {
        if (!state.messageQueue) state.messageQueue = [];
        state.messageQueue.push(payload);
        if (!state.ws || state.ws.readyState === WebSocket.CLOSED) {
            connectWebSocket();
        }
    }
}

// ============================================================
// LOCAL ENCRYPTION (API KEYS)
// ============================================================

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const cryptoState = { keyPromise: null };
const CRYPTO_KEY_STORAGE = 'vanilla_crypto_key';

function toBase64(bytes) {
    let binary = '';
    bytes.forEach((b) => {
        binary += String.fromCharCode(b);
    });
    return btoa(binary);
}

function fromBase64(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function getCryptoKey() {
    if (!window.crypto?.subtle) return null;
    if (cryptoState.keyPromise) return cryptoState.keyPromise;

    cryptoState.keyPromise = (async () => {
        let rawKey = localStorage.getItem(CRYPTO_KEY_STORAGE);
        if (!rawKey) {
            const bytes = new Uint8Array(32);
            crypto.getRandomValues(bytes);
            rawKey = toBase64(bytes);
            localStorage.setItem(CRYPTO_KEY_STORAGE, rawKey);
        }
        const keyBytes = fromBase64(rawKey);
        return crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    })();

    return cryptoState.keyPromise;
}

async function encryptValue(value) {
    if (!value) return '';
    const key = await getCryptoKey();
    if (!key) return value;
    try {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encoded = textEncoder.encode(value);
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
        const combined = new Uint8Array(iv.byteLength + cipher.byteLength);
        combined.set(iv, 0);
        combined.set(new Uint8Array(cipher), iv.byteLength);
        return `enc:${toBase64(combined)}`;
    } catch (err) {
        console.warn('Failed to encrypt value:', err);
        return value;
    }
}

async function decryptValue(value) {
    if (!value) return '';
    if (!value.startsWith('enc:')) return value;
    const key = await getCryptoKey();
    if (!key) return '';
    try {
        const payload = fromBase64(value.slice(4));
        const iv = payload.slice(0, 12);
        const data = payload.slice(12);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
        return textDecoder.decode(plain);
    } catch (err) {
        console.warn('Failed to decrypt value:', err);
        return '';
    }
}

async function readStoredKey(storageKey) {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return '';
    if (raw.startsWith('enc:')) {
        return decryptValue(raw);
    }
    const encrypted = await encryptValue(raw);
    if (encrypted && encrypted !== raw && encrypted.startsWith('enc:')) {
        localStorage.setItem(storageKey, encrypted);
    }
    return raw;
}

// ============================================================
// DOM ELEMENTS
// ============================================================

const elements = {
    projectList: document.getElementById('projectList'),
    chatMessages: document.getElementById('chatMessages'),
    chatInput: document.getElementById('chatInput'),
    chatAttachmentPreview: document.getElementById('chatAttachmentPreview'),
    sendBtn: document.getElementById('sendBtn'),
    fileTree: document.getElementById('fileTree'),
    newProjectBtn: document.getElementById('newProjectBtn'),
    appPreview: document.getElementById('appPreview'),
    placeholderPreview: document.querySelector('.placeholder-preview'),
    tabs: document.querySelectorAll('.tab'),
    tabContents: document.querySelectorAll('.tab-content'),
    currentProjectName: document.getElementById('currentProjectName'),
    newChatBtn: document.getElementById('newChatBtn'),
    closeHistoryBtn: document.getElementById('closeHistoryBtn'),
    historyView: document.getElementById('historyView'),
    historyList: document.getElementById('historyList'),
    // File preview elements
    filePreview: document.getElementById('filePreview'),
    filePath: document.getElementById('filePath'),
    fileContent: document.getElementById('fileContent'),
    markdownContent: document.getElementById('markdownContent'),
    toggleDesignBtn: document.getElementById('toggleDesignBtn'),
    propertyPanel: document.getElementById('propertyPanel'),
    fileSearchInput: document.getElementById('fileSearchInput'),
    fileSearchClear: document.getElementById('fileSearchClear'),
    fileSearchResults: document.getElementById('fileSearchResults'),
    fileSearchBtn: document.getElementById('fileSearchBtn'),
    collapseAllBtn: document.getElementById('collapseAllBtn'),
    newFileBtn: document.getElementById('newFileBtn'),
    newFolderBtn: document.getElementById('newFolderBtn'),
    refreshFilesBtn: document.getElementById('refreshFilesBtn'),
    // fileOpsSettingRow removed (MS-0010) - tool calling has built-in approval gates
    renameFileBtn: document.getElementById('renameFileBtn'),
    editFileBtn: document.getElementById('editFileBtn'),
    saveFileBtn: document.getElementById('saveFileBtn'),
    cancelEditBtn: document.getElementById('cancelEditBtn'),
    fileEditor: document.getElementById('fileEditor'),
    fileContentWrapper: document.getElementById('fileContentWrapper'),
    fileContextMenu: document.getElementById('fileContextMenu'),
    previewDeviceSelect: document.getElementById('previewDeviceSelect'),
    toggleTerminalBtn: document.getElementById('toggleTerminalBtn'),
    terminalPanel: document.getElementById('terminalPanel'),
    terminalOutput: document.getElementById('terminalOutput'),
    terminalCommand: document.getElementById('terminalCommand'),
    terminalRunBtn: document.getElementById('terminalRunBtn'),
    terminalClearBtn: document.getElementById('terminalClearBtn'),
    terminalCloseBtn: document.getElementById('terminalCloseBtn'),
    aiModelHeader: document.getElementById('aiModelHeader'),
    aiStatus: document.getElementById('aiStatus')
};

// ============================================================
// UI HELPERS
// ============================================================

function switchTab(tabId) {
    // Update tabs
    elements.tabs.forEach(t => {
        if (t.dataset.tab === tabId) t.classList.add('active');
        else t.classList.remove('active');
    });

    // Update content
    elements.tabContents.forEach(c => {
        if (c.id === `tab-${tabId}`) c.classList.remove('hidden');
        else c.classList.add('hidden');
    });
}

function setPreviewDevice(device) {
    const previewContainer = document.querySelector('.preview-container');
    if (!previewContainer) return;
    const targetFrame = (typeof getActivePreviewFrame === 'function' ? getActivePreviewFrame() : null) || elements.appPreview;
    if (!targetFrame) return;

    targetFrame.classList.remove('device-desktop', 'device-tablet', 'device-mobile');
    previewContainer.classList.remove('device-mode');

    if (device === 'tablet') {
        targetFrame.classList.add('device-tablet');
        previewContainer.classList.add('device-mode');
    } else if (device === 'mobile') {
        targetFrame.classList.add('device-mobile');
        previewContainer.classList.add('device-mode');
    } else {
        targetFrame.classList.add('device-desktop');
    }
}

function applyPersonalityConfig(personality) {
    if (!personality || !personality.tools) return;

    const tools = personality.tools;
    const fileSearch = document.querySelector('.file-search');
    const defaultTab = personality.ui?.layout?.defaultTab;
    if (defaultTab === 'file' || defaultTab === 'preview') {
        state.ui.defaultTab = defaultTab;
    }

    // Show/hide file search BUTTON based on personality trait
    // Note: The search BAR stays hidden until user clicks the search button
    if (tools.search && tools.search.enabled === false) {
        if (fileSearch) fileSearch.classList.add('hidden');
        if (elements.fileSearchResults) elements.fileSearchResults.classList.add('hidden');
        if (elements.fileSearchBtn) elements.fileSearchBtn.classList.add('hidden');
    } else if (tools.search && tools.search.enabled === true) {
        // Only show the search BUTTON - bar stays hidden until clicked
        if (elements.fileSearchBtn) elements.fileSearchBtn.classList.remove('hidden');
    }

    if (tools.terminal && tools.terminal.enabled === false) {
        if (elements.toggleTerminalBtn) elements.toggleTerminalBtn.classList.add('hidden');
        if (elements.terminalPanel) elements.terminalPanel.classList.add('hidden');
    } else if (tools.terminal && tools.terminal.enabled === true) {
        if (elements.toggleTerminalBtn) elements.toggleTerminalBtn.classList.remove('hidden');
    }

    if (personality.ui && personality.ui.layout && personality.ui.layout.showTerminal) {
        if (elements.terminalPanel) {
            elements.terminalPanel.classList.remove('hidden');
            connectTerminalWebSocket();
        }
    }

    // File ops setting removed - tool calling has built-in approval gates
}

function setExpandButtonState(expanded) {
    const expandBtn = document.getElementById('expandChatBtn');
    if (!expandBtn) return;

    const iconExpand = expandBtn.querySelector('.icon-expand');
    const iconCollapse = expandBtn.querySelector('.icon-collapse');
    const label = expandBtn.querySelector('.sr-only');

    expandBtn.dataset.expanded = expanded ? 'true' : 'false';
    if (iconExpand) iconExpand.classList.toggle('hidden', expanded);
    if (iconCollapse) iconCollapse.classList.toggle('hidden', !expanded);
    if (label) label.textContent = expanded ? 'Collapse' : 'Expand';
    expandBtn.setAttribute('aria-label', expanded ? 'Collapse Chat' : 'Expand Chat');
}

function isFileOpsAllowed() {
    // Always enabled - tool calling has built-in approval gates (MS-0010)
    return true;
}

// Kept for backwards compatibility but does nothing
function updateFileOpsSettingUI() {
    // File ops setting removed - tool calling has built-in approval gates
    return;
}

// Initialize tabs
elements.tabs.forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

// ============================================================
// API FUNCTIONS
// ============================================================

async function fetchProjects() {
    try {
        const res = await fetch('/api/projects');
        const data = await res.json();
        return data.projects || [];
    } catch (err) {
        console.error('Failed to fetch projects:', err);
        return [];
    }
}

async function fetchConfig() {
    try {
        const res = await fetch('/api/config');
        return await res.json();
    } catch (err) {
        console.error('Failed to fetch config:', err);
        return null;
    }
}

async function fetchPersonality() {
    try {
        const res = await fetch('/api/personality');
        return await res.json();
    } catch (err) {
        console.error('Failed to fetch personality:', err);
        return null;
    }
}

async function fetchFiles(projectName) {
    try {
        const res = await fetch(`/api/projects/${projectName}/files`);
        const data = await res.json();
        return data.files || [];
    } catch (err) {
        console.error('Failed to fetch files:', err);
        return [];
    }
}

async function fetchFileContent(projectName, filePath) {
    try {
        const res = await fetch(`/api/projects/${projectName}/file?path=${encodeURIComponent(filePath)}`);
        return await res.json();
    } catch (err) {
        console.error('Failed to fetch file:', err);
        return null;
    }
}

async function createProject(name) {
    try {
        const res = await fetch('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });
        return await res.json();
    } catch (err) {
        console.error('Failed to create project:', err);
        return { error: err.message };
    }
}

async function createFile(projectName, filePath, content) {
    try {
        const res = await fetch(`/api/projects/${projectName}/file`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: filePath, content })
        });
        return await res.json();
    } catch (err) {
        console.error('Failed to create file:', err);
        return { error: err.message };
    }
}

async function createFolder(projectName, folderPath) {
    try {
        const res = await fetch(`/api/projects/${projectName}/folder`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: folderPath })
        });
        return await res.json();
    } catch (err) {
        console.error('Failed to create folder:', err);
        return { error: err.message };
    }
}

async function deleteProject(projectName) {
    try {
        const res = await fetch(`/api/projects/${projectName}`, {
            method: 'DELETE'
        });
        return await res.json();
    } catch (err) {
        console.error('Failed to delete project:', err);
        return { error: err.message };
    }
}

function downloadProject(projectName) {
    // Trigger download via hidden iframe to avoid opening a new tab
    let downloadFrame = document.getElementById('downloadFrame');
    if (!downloadFrame) {
        downloadFrame = document.createElement('iframe');
        downloadFrame.id = 'downloadFrame';
        downloadFrame.style.display = 'none';
        document.body.appendChild(downloadFrame);
    }
    downloadFrame.src = `/api/projects/${projectName}/download`;
    addMessage(`Downloading ${projectName}...`, 'system');
}


function showDeleteConfirmation(projectName) {
    // Create modal
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'deleteModal';
    modal.innerHTML = `
        <div class="modal">
            <h3>Delete Project</h3>
            <p>This will permanently delete <strong>${projectName}</strong> and all its files.</p>
            <p>Type the project name to confirm:</p>
            <input type="text" id="deleteConfirmInput" placeholder="${projectName}" autocomplete="off">
            <div class="modal-actions">
                <button class="btn btn-secondary" id="cancelDeleteBtn">Cancel</button>
                <button class="btn btn-danger" id="confirmDeleteBtn" disabled>Delete</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const input = modal.querySelector('#deleteConfirmInput');
    const confirmBtn = modal.querySelector('#confirmDeleteBtn');
    const cancelBtn = modal.querySelector('#cancelDeleteBtn');

    // Enable button only when name matches
    input.addEventListener('input', () => {
        confirmBtn.disabled = input.value !== projectName;
    });

    // Cancel
    cancelBtn.addEventListener('click', () => {
        modal.remove();
    });

    // Confirm delete
    confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Deleting...';

        const result = await deleteProject(projectName);
        modal.remove();

        if (result.success) {
            addMessage(`Deleted project: ${projectName}`, 'system');
            // Refresh projects
            state.projects = await fetchProjects();
            renderProjects(state.projects);
            // Clear current if deleted
            if (state.currentProject?.name === projectName) {
                state.currentProject = null;
            }
        } else {
            addMessage(`Failed to delete: ${result.error}`, 'system');
        }
    });

    // Close on overlay click
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });

    // Focus input
    setTimeout(() => input.focus(), 100);
}



// ============================================================
// UTILITIES
// ============================================================

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function debounce(fn, delay) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
}
