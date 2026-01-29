// ============================================================
// FILE TABS - Tab Management System
// ============================================================

function getTabId(filePath) {
    return 'tab-' + filePath.replace(/[^a-zA-Z0-9]/g, '-');
}

// MS-0012/MS-0016: Scroll editor to specific line and highlight search text
// Now supports both CodeMirror and fallback textarea
function applyPendingGoTo() {
    if (!state.pendingGoTo) return;
    const { tabId, line, column, highlightText } = state.pendingGoTo;

    // Only apply if still on the same tab
    if (state.activeTabId !== tabId) {
        state.pendingGoTo = null;
        return;
    }

    // Try CodeMirror first (MS-0016)
    if (window.codeMirrorGoToLine && window.vanillaCodeEditor?.isReady()) {
        window.codeMirrorGoToLine(line, highlightText);
        state.pendingGoTo = null;
        return;
    }

    // Fallback to textarea
    const editor = elements.fileEditor;
    if (!editor || editor.classList.contains('hidden')) {
        // Try again after a short delay (editor may still be opening)
        setTimeout(() => applyPendingGoTo(), 100);
        return;
    }

    const content = editor.value || '';
    const lines = content.split('\n');

    // Calculate character position of the start of target line
    let lineStartPos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) {
        lineStartPos += lines[i].length + 1; // +1 for newline
    }

    // Focus editor first
    editor.focus();

    // Calculate selection range
    let selStart = lineStartPos;
    let selEnd = lineStartPos;

    if (highlightText && highlightText.length > 0) {
        const lineContent = lines[line - 1] || '';
        const matchStart = lineContent.toLowerCase().indexOf(highlightText.toLowerCase());
        if (matchStart >= 0) {
            selStart = lineStartPos + matchStart;
            selEnd = selStart + highlightText.length;
        }
    }

    // Set selection to highlight the match
    editor.setSelectionRange(selStart, selEnd);

    // MS-0014: Properly scroll selection into view
    // Calculate approximate scroll position based on line number
    const lineHeight = 19.5; // ~13px font * 1.5 line-height
    const targetScroll = Math.max(0, (line - 5) * lineHeight); // Show 5 lines above
    editor.scrollTop = targetScroll;

    // Re-apply selection after scroll (some browsers clear it)
    setTimeout(() => {
        editor.focus();
        editor.setSelectionRange(selStart, selEnd);
    }, 10);

    // Clear pending state
    state.pendingGoTo = null;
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

    // MS-0012: Store pending go-to position for after content loads
    if (options.goToLine && options.goToLine > 0) {
        state.pendingGoTo = {
            tabId: tabId,
            line: options.goToLine,
            column: options.goToColumn || 0,
            highlightText: options.highlightText || ''
        };
    }

    if (existingTab) {
        if (options.mode) {
            state.tabViewModes[tabId] = options.mode;
        }
        switchToTab(tabId);
        // VAN-0011: Ensure tab UI is synced when switching to existing tab
        renderFileTabs();
        // MS-0012: If tab already loaded and we have goToLine, apply it now
        if (state.pendingGoTo && existingTab.content != null) {
            setTimeout(() => applyPendingGoTo(), 100);
        }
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
    if (viewMode === 'preview' && (isHtmlFile(activeTab.path) || isPdfFile(activeTab.path))) {
        return document.getElementById('filePreviewFrame');
    }
    return null;
}

// Debounce preview header updates to prevent blink
let previewHeaderUpdateTimer = null;
function updatePreviewHeader(overrideUrl = '') {
    const previewHeader = document.querySelector('.preview-header');
    if (!previewHeader) return;

    // Clear pending update
    if (previewHeaderUpdateTimer) {
        clearTimeout(previewHeaderUpdateTimer);
    }

    // Debounce the visibility toggle to prevent rapid show/hide flicker
    previewHeaderUpdateTimer = setTimeout(() => {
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
    }, 50);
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

    const injectRuntime = () => {
        try {
            const doc = frame.contentDocument;
            if (!doc || !doc.body) return;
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

    frame.onload = injectRuntime;

    // Also try immediately in case iframe already loaded (race condition fix)
    // Check readyState to see if document is available
    try {
        if (frame.contentDocument && frame.contentDocument.readyState === 'complete') {
            injectRuntime();
        }
    } catch (e) {
        // Cross-origin, ignore - onload will handle it
    }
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

function setEditMode(enabled, options = {}) {
    const { skipReload = false, preserveView = false, preserveMode = false } = options;
    const editor = elements.fileEditor;
    const cmContainer = document.getElementById('codemirrorContainer');
    const editorWrapper = document.getElementById('editorWrapper');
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
        // Hide both CodeMirror and textarea, and wrapper
        editor.classList.add('hidden');
        if (cmContainer) cmContainer.classList.add('hidden');
        if (editorWrapper) editorWrapper.classList.remove('active');
        if (window.hideCodeMirrorEditor) window.hideCodeMirrorEditor();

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

    const content = activeTab.content || '';
    state.editingOriginal = content;

    // Show the editor wrapper
    if (editorWrapper) editorWrapper.classList.add('active');

    // MS-0016/MS-0026: Try CodeMirror first, with retry for module loading
    // Don't show textarea immediately - wait for CodeMirror to potentially load
    const tryInitEditor = (retries = 5) => {
        const useCodeMirror = window.showCodeMirrorEditor && window.codemirrorReady !== false;
        if (useCodeMirror) {
            const cmLoaded = window.showCodeMirrorEditor(content, activeTab.path, () => {
                updateEditorDirtyState();
            });
            if (cmLoaded) {
                editor.classList.add('hidden');
                // MS-0022: Refresh search panel when file changes
                if (window.editorSearchPanel?.refresh) {
                    setTimeout(() => window.editorSearchPanel.refresh(), 100);
                }
                return true;
            }
        }

        // CodeMirror not ready yet - retry after delay
        if (retries > 0) {
            setTimeout(() => tryInitEditor(retries - 1), 100);
            return false;
        }

        // Final fallback to textarea after all retries
        console.warn('[Editor] CodeMirror unavailable after retries, using textarea fallback');
        editor.value = content;
        editor.classList.remove('hidden');
        if (cmContainer) cmContainer.classList.add('hidden');
        return false;
    };

    tryInitEditor();

    elements.saveFileBtn.classList.remove('hidden');
    elements.cancelEditBtn.classList.remove('hidden');
    elements.editFileBtn.classList.add('hidden');
    contentWrapper.classList.add('hidden');
    if (markdownContent) markdownContent.classList.add('hidden');
    state.editingFile = activeTab.path;
    updateEditorDirtyState();
}

function updateEditorDirtyState() {
    if (!elements.saveFileBtn || !elements.cancelEditBtn) return;
    if (!state.editingFile) {
        elements.saveFileBtn.disabled = true;
        elements.cancelEditBtn.disabled = true;
        return;
    }
    // MS-0016: Get content from CodeMirror or fallback textarea
    const current = window.getCodeMirrorContent
        ? window.getCodeMirrorContent()
        : (elements.fileEditor?.value || '');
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

function closeOtherTabs(keepTabId) {
    const keepTab = state.openTabs.find(t => t.id === keepTabId);
    if (!keepTab) return;
    // Clear view modes for all tabs except the one we're keeping
    Object.keys(state.tabViewModes).forEach(id => {
        if (id !== keepTabId) delete state.tabViewModes[id];
    });
    state.openTabs = [keepTab];
    if (state.activeTabId !== keepTabId) {
        switchToTab(keepTabId);
    }
    renderFileTabs();
    saveTabState();
}

function closeAllTabs() {
    state.openTabs = [];
    state.tabViewModes = {};
    state.activeTabId = '';
    switchToTab('');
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
        return;
    }

    // PDF files - render in iframe
    if (isPdfFile(filePath)) {
        state.tabViewModes[tabId] = 'preview';
        setEditMode(false, { skipReload: true, preserveView: true });
        if (elements.editFileBtn) elements.editFileBtn.classList.add('hidden');
        if (elements.renameFileBtn) elements.renameFileBtn.classList.remove('hidden');
        const pathEl = document.getElementById('filePath');
        const fileContentEl = document.getElementById('fileContent');
        const markdownContentEl = document.getElementById('markdownContent');
        if (pathEl) pathEl.textContent = filePath;
        if (markdownContentEl) markdownContentEl.classList.add('hidden');
        if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.add('hidden');
        if (filePreviewFrame) {
            filePreviewFrame.classList.remove('hidden');
            // Serve PDF directly - the browser's built-in PDF viewer will handle it
            filePreviewFrame.src = `/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}&raw=true`;
        }
        updatePreviewHeader(`PDF: ${filePath}`);
        const tab = state.openTabs.find(t => t.id === tabId);
        if (tab) tab.content = '';  // PDFs don't have editable content
        return;
    }

    // Text-based files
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
            // MS-0012: Apply pending go-to after editor is ready
            if (state.pendingGoTo && state.pendingGoTo.tabId === tabId) {
                setTimeout(() => applyPendingGoTo(), 50);
            }
        }
        updatePreviewHeader();
    } catch (e) {
        console.error('Error loading file:', e);
    }
}

async function saveActiveFileEdits() {
    if (!state.currentProject || !state.editingFile) return;
    const filePath = state.editingFile;
    // MS-0016: Get content from CodeMirror or fallback textarea
    const content = window.getCodeMirrorContent
        ? window.getCodeMirrorContent()
        : (elements.fileEditor?.value || '');
    const result = await createFile(state.currentProject.name, filePath, content);
    if (result.error) {
        addMessage(`Save failed: ${result.error}`, 'system');
        return;
    }
    const tabId = getTabId(filePath);
    const tab = state.openTabs.find(t => t.id === tabId);
    if (tab) tab.content = content;
    state.editingOriginal = content;
    // Preserve the current view mode (stay in edit mode after save)
    const currentViewMode = state.tabViewModes[tabId] || 'edit';
    setEditMode(false, { skipReload: true, preserveView: true });
    await loadTabContent(filePath, { forceViewMode: currentViewMode });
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
            const viewMode = state.tabViewModes[tabId] || 'edit';
            const options = [];

            // Preview/Edit toggle for previewable files
            if (isPreviewableFile(name)) {
                if (viewMode === 'preview') {
                    options.push({
                        label: 'Edit',
                        action: 'edit',
                        onSelect: () => {
                            // VAN-0011: Switch to tab first, then change mode
                            switchToTab(tabId);
                            state.tabViewModes[tabId] = 'edit';
                            loadTabContent(tab.path, { forceViewMode: 'edit' });
                            renderFileTabs();
                        }
                    });
                } else {
                    options.push({
                        label: 'Preview',
                        action: 'preview',
                        onSelect: () => {
                            // VAN-0011: Switch to tab first, then change mode
                            switchToTab(tabId);
                            state.tabViewModes[tabId] = 'preview';
                            loadTabContent(tab.path);
                            renderFileTabs();
                        }
                    });
                }
            }

            // Close options
            options.push({
                label: 'Close',
                action: 'close',
                onSelect: () => closeTab(tabId)
            });
            options.push({
                label: 'Close Others',
                action: 'close-others',
                onSelect: () => closeOtherTabs(tabId)
            });
            options.push({
                label: 'Close All',
                action: 'close-all',
                onSelect: () => closeAllTabs()
            });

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
