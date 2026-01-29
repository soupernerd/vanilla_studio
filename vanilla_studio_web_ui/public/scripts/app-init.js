// ============================================================
// EVENT LISTENERS
// ============================================================

elements.sendBtn.addEventListener('click', sendMessage);

elements.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

elements.chatInput.addEventListener('paste', handleChatPaste);

elements.chatInput.addEventListener('dragover', (e) => {
    e.preventDefault();
});

elements.chatInput.addEventListener('drop', (e) => {
    e.preventDefault();
    const text = e.dataTransfer.getData('text/plain');
    if (!text) return;
    // Check if this looks like a file path (contains . or /) - prefix with /file
    const isFilePath = /[./]/.test(text) && !text.startsWith('/file') && !text.startsWith('http');
    const insertText = isFilePath ? `/file ${text}` : text;
    const existing = elements.chatInput.value.trim();
    elements.chatInput.value = existing ? `${existing}\n${insertText}` : insertText;
    elements.chatInput.focus();
    if (typeof adjustChatInputHeight === 'function') adjustChatInputHeight();
});

if (elements.newProjectBtn) {
    elements.newProjectBtn.addEventListener('click', showCreateProjectModal);
}

// File search
if (elements.fileSearchInput) {
    const debouncedSearch = debounce((value) => performFileSearch(value), 250);
    elements.fileSearchInput.addEventListener('input', (e) => {
        debouncedSearch(e.target.value.trim());
    });
}

if (elements.fileSearchClear) {
    elements.fileSearchClear.addEventListener('click', () => {
        if (elements.fileSearchInput) elements.fileSearchInput.value = '';
        if (elements.fileSearchResults) {
            elements.fileSearchResults.classList.add('hidden');
            elements.fileSearchResults.innerHTML = '';
        }
    });
}

if (elements.fileSearchBtn) {
    // When search button is clicked, toggle search bar visibility
    elements.fileSearchBtn.addEventListener('click', () => {
        const searchBar = document.getElementById('fileSearchBar');
        if (searchBar) {
            const isHidden = searchBar.classList.toggle('hidden');
            if (!isHidden && elements.fileSearchInput) {
                elements.fileSearchInput.focus();
            }
        }
    });
}

if (elements.collapseAllBtn) {
    elements.collapseAllBtn.addEventListener('click', () => setAllFoldersCollapsed(true));
}

// Helper: get target folder for new file/folder
// Priority: 1) Selected folder in tree, 2) Active tab's parent folder
// Returns '' for root, or the folder path
function getTargetFolder() {
    // Priority 1: Check if a folder is selected in the tree
    if (state.selectedFolder) {
        return state.selectedFolder;
    }
    // Priority 2: Use active tab's parent folder
    const activeTab = getActiveFileTab();
    if (!activeTab?.path) return '';
    // If user has a .studio file open, don't use that as parent
    if (activeTab.path.startsWith('.studio')) return '';
    const parts = activeTab.path.split('/');
    parts.pop(); // remove filename
    return parts.join('/');
}

if (elements.newFileBtn) {
    elements.newFileBtn.addEventListener('click', () => promptCreateFile(getTargetFolder()));
}

if (elements.newFolderBtn) {
    elements.newFolderBtn.addEventListener('click', () => promptCreateFolder(getTargetFolder()));
}

if (elements.refreshFilesBtn) {
    elements.refreshFilesBtn.addEventListener('click', async () => {
        if (!state.currentProject) return;
        const files = await fetchFiles(state.currentProject.name);
        state.currentFiles = files;
        renderFileTree(state.currentFiles);
    });
}

if (elements.editFileBtn) {
    elements.editFileBtn.addEventListener('click', () => {
        const activeTab = getActiveFileTab();
        if (activeTab?.path) {
            state.tabViewModes[getTabId(activeTab.path)] = 'edit';
            loadTabContent(activeTab.path, { forceViewMode: 'edit' });
        }
    });
}

if (elements.saveFileBtn) {
    elements.saveFileBtn.addEventListener('click', saveActiveFileEdits);
}

if (elements.cancelEditBtn) {
    elements.cancelEditBtn.addEventListener('click', () => {
        const activeTab = getActiveFileTab();
        // MS-0025: Pass preserveMode:true to prevent switching to preview mode
        setEditMode(false, { skipReload: true, preserveView: true, preserveMode: true });
        if (activeTab?.path) {
            loadTabContent(activeTab.path);
        }
    });
}

if (elements.renameFileBtn) {
    elements.renameFileBtn.addEventListener('click', () => {
        const activeTab = getActiveFileTab();
        if (activeTab?.path) {
            promptRenameEntry(activeTab.path);
        }
    });
}

document.addEventListener('click', (e) => {
    if (elements.fileContextMenu && !elements.fileContextMenu.contains(e.target)) {
        hideFileContextMenu();
    }
});

window.addEventListener('scroll', () => hideFileContextMenu(), true);

// VAN-0007: Single device button that cycles through modes
const deviceCycleBtn = document.getElementById('deviceCycleBtn');
const deviceIconUse = document.getElementById('deviceIconUse');
const deviceModes = ['desktop', 'tablet', 'mobile'];
const deviceTitles = { desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' };

if (deviceCycleBtn && deviceIconUse) {
    deviceCycleBtn.addEventListener('click', () => {
        const currentDevice = deviceCycleBtn.dataset.device;
        const currentIndex = deviceModes.indexOf(currentDevice);
        const nextIndex = (currentIndex + 1) % deviceModes.length;
        const nextDevice = deviceModes[nextIndex];

        // Update button state
        deviceCycleBtn.dataset.device = nextDevice;
        deviceCycleBtn.title = `${deviceTitles[nextDevice]} (click to cycle)`;
        deviceIconUse.setAttribute('href', `#icon-device-${nextDevice}`);

        setPreviewDevice(nextDevice);
    });
    // Initialize to desktop
    setPreviewDevice('desktop');
}

const previewRefreshBtn = document.getElementById('previewRefreshBtn');
if (previewRefreshBtn) {
    previewRefreshBtn.addEventListener('click', () => {
        if (typeof refreshActivePreview === 'function') {
            refreshActivePreview();
        }
    });
}

const previewOpenBtn = document.getElementById('previewOpenBtn');
if (previewOpenBtn) {
    previewOpenBtn.addEventListener('click', () => {
        if (typeof openActivePreviewInNewTab === 'function') {
            openActivePreviewInNewTab();
        }
    });
}

const collapseChatView = (options = {}) => {
    const chatSection = document.getElementById('chatSection');
    if (!chatSection || !chatSection.classList.contains('expanded')) return false;

    chatSection.classList.remove('expanded');
    chatSection.style.width = '';
    chatSection.style.height = state.ui.chatHeight || '';
    setExpandButtonState(false);

    if (!options.preservePreference) {
        state.ui.wasExpanded = false;
        saveUISettings();
    }

    return true;
};

const collapseChatIfExpanded = () => {
    collapseChatView({ preservePreference: true });
};

const appPreviewFrame = document.getElementById('appPreview');
if (appPreviewFrame) {
    appPreviewFrame.addEventListener('pointerdown', collapseChatIfExpanded);
}

const filePreviewFrame = document.getElementById('filePreviewFrame');
if (filePreviewFrame) {
    filePreviewFrame.addEventListener('pointerdown', collapseChatIfExpanded);
}

// MS-0031: Collapse chat when clicking anywhere in right pane (for PDF/iframe content)
// Since iframes capture events, we listen on the container
const rightPane = document.querySelector('.right-pane');
if (rightPane) {
    rightPane.addEventListener('click', (e) => {
        // Only collapse if clicking within the preview area (not on controls)
        if (e.target.closest('.file-tabs-bar') || e.target.closest('.preview-header')) return;
        collapseChatIfExpanded();
    });
}

// Also collapse when window loses focus to iframe (PDF viewer takes focus)
window.addEventListener('blur', () => {
    // Check if focus went to an iframe
    setTimeout(() => {
        if (document.activeElement?.tagName === 'IFRAME') {
            collapseChatIfExpanded();
        }
    }, 0);
});

window.addEventListener('message', (event) => {
    if (event?.data?.type === 'PREVIEW_POINTER_DOWN') {
        collapseChatIfExpanded();
    }
});

// Terminal panel
if (elements.toggleTerminalBtn && elements.terminalPanel) {
    elements.toggleTerminalBtn.addEventListener('click', () => {
        elements.terminalPanel.classList.toggle('hidden');
        if (!elements.terminalPanel.classList.contains('hidden')) {
            connectTerminalWebSocket();
        }
    });
}

if (elements.terminalCloseBtn && elements.terminalPanel) {
    elements.terminalCloseBtn.addEventListener('click', () => {
        elements.terminalPanel.classList.add('hidden');
    });
}

if (elements.terminalClearBtn) {
    elements.terminalClearBtn.addEventListener('click', () => {
        if (elements.terminalOutput) elements.terminalOutput.innerHTML = '';
    });
}

if (elements.terminalRunBtn) {
    elements.terminalRunBtn.addEventListener('click', runTerminalCommand);
}

if (elements.terminalCommand) {
    elements.terminalCommand.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            runTerminalCommand();
        }
    });
}

// Auto-grow input
function adjustChatInputHeight() {
    const input = elements.chatInput;
    if (!input) return;

    // Reset to auto to correctly calculate scrollHeight
    input.style.height = 'auto';

    // Calculate new height (capped at 200px)
    const maxHeight = 200;
    const newHeight = Math.min(input.scrollHeight, maxHeight);

    input.style.height = `${newHeight}px`;

    // Manage scrollbar
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
}

elements.chatInput.addEventListener('input', adjustChatInputHeight);

elements.fileEditor?.addEventListener('input', () => {
    if (typeof updateEditorDirtyState === 'function') {
        updateEditorDirtyState();
    }
});
// Initial adjustment
adjustChatInputHeight();

// elements.closeFileViewer is undefined (handled by inline onclick)
// elements.newProjectBtn is handled by inline or generic logic?
// The newProjectBtn logic (message) is useful. Let's keep it but check element existence.
// newProjectBtn click behavior removed (no chat injection).


// ============================================================
// INITIALIZATION
// ============================================================

async function init() {
    debugLog('Vanilla Studio WebUI initializing...');

    // Init Resizer
    initResizer();

    // Load UI Settings
    loadUISettings();

    // Fetch config
    state.config = await fetchConfig();
    debugLog('Config:', state.config);

    // Fetch personality
    state.personality = await fetchPersonality();
    if (state.personality) {
        applyPersonalityConfig(state.personality);
    }

    // Fetch projects
    state.projects = await fetchProjects();
    renderProjects(state.projects);

    // Connect WebSocket
    connectWebSocket();
    startAutoRefresh();

    // Bind Design Toggle
    const toggleDesignBtn = document.getElementById('toggleDesignBtn');
    if (toggleDesignBtn) {
        toggleDesignBtn.addEventListener('click', window.toggleDesignMode);
    }

    // Bind New Chat / History Button
    if (elements.newChatBtn) {
        elements.newChatBtn.addEventListener('click', () => toggleHistoryView());
    }

    if (elements.closeHistoryBtn) {
        elements.closeHistoryBtn.addEventListener('click', () => toggleHistoryView(false));
    }

    const clearChatBtn = document.getElementById('clearChatBtn');
    if (clearChatBtn) {
        clearChatBtn.addEventListener('click', () => {
            // Decommissioned in UI, keeping logic just in case or removing if desired.
            // User requested removal, so this block is now effectively dead code unless button re-added.
        });
    }

    // Bind Property Panel Controls
    const closePropPanel = document.getElementById('closePropPanel');
    if (closePropPanel) {
        closePropPanel.addEventListener('click', () => {
            document.getElementById('propertyPanel').classList.add('hidden');
        });
    }

    const propBgColor = document.getElementById('propBgColor');
    const propBgTransparent = document.getElementById('propBgTransparent');
    const propTextColor = document.getElementById('propTextColor');
    const propTextTransparent = document.getElementById('propTextTransparent');
    if (propBgColor) {
        propBgColor.addEventListener('input', (e) => {
            if (propBgTransparent) {
                propBgTransparent.checked = false;
                propBgColor.disabled = false;
            }
            applyStyle('backgroundColor', e.target.value);
        });
    }
    if (propBgTransparent) {
        propBgTransparent.addEventListener('change', (e) => {
            if (propBgColor) {
                propBgColor.disabled = e.target.checked;
            }
            applyStyle('backgroundColor', e.target.checked ? 'transparent' : propBgColor?.value);
        });
    }
    if (propTextColor) {
        propTextColor.addEventListener('input', (e) => {
            if (propTextTransparent) {
                propTextTransparent.checked = false;
                propTextColor.disabled = false;
            }
            applyStyle('color', e.target.value);
        });
    }
    if (propTextTransparent) {
        propTextTransparent.addEventListener('change', (e) => {
            if (propTextColor) {
                propTextColor.disabled = e.target.checked;
            }
            applyStyle('color', e.target.checked ? 'transparent' : propTextColor?.value);
        });
    }

    const propFontSize = document.getElementById('propFontSize');
    const propFontSizeValue = document.getElementById('propFontSizeValue');
    if (propFontSize) {
        propFontSize.addEventListener('input', (e) => {
            const value = e.target.value + 'px';
            if (propFontSizeValue) propFontSizeValue.textContent = value;
            applyStyle('fontSize', value);
        });
    }

    const propPadding = document.getElementById('propPadding');
    if (propPadding) {
        propPadding.addEventListener('input', (e) => {
            applyStyle('padding', e.target.value + 'px');
        });
    }

    const propBorderRadius = document.getElementById('propBorderRadius');
    if (propBorderRadius) {
        propBorderRadius.addEventListener('input', (e) => {
            applyStyle('borderRadius', e.target.value + 'px');
        });
    }

    // Save to File Button
    const propSaveBtn = document.getElementById('propSaveBtn');
    if (propSaveBtn) {
        propSaveBtn.addEventListener('click', saveStylesToFile);
    }

    const propApplyTextBtn = document.getElementById('propApplyTextBtn');
    if (propApplyTextBtn) {
        propApplyTextBtn.addEventListener('click', () => {
            const textEl = document.getElementById('propTextContent');
            const textValue = textEl?.value ?? '';
            const iframe = document.getElementById('appPreview');
            if (iframe?.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'SET_TEXT', payload: textValue }, '*');
            }
        });
    }

    const propUndoBtn = document.getElementById('propUndoBtn');
    if (propUndoBtn) {
        propUndoBtn.addEventListener('click', () => {
            const iframe = document.getElementById('appPreview');
            if (iframe?.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'UNDO' }, '*');
            }
        });
    }

    const propRedoBtn = document.getElementById('propRedoBtn');
    if (propRedoBtn) {
        propRedoBtn.addEventListener('click', () => {
            const iframe = document.getElementById('appPreview');
            if (iframe?.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'REDO' }, '*');
            }
        });
    }

    const propDeleteBtn = document.getElementById('propDeleteBtn');
    if (propDeleteBtn) {
        propDeleteBtn.addEventListener('click', async () => {
            const confirmed = await confirmModal('Delete selected element?', 'Delete');
            if (!confirmed) return;
            const iframe = document.getElementById('appPreview');
            if (iframe?.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'DELETE_ELEMENT' }, '*');
            }
        });
    }

    const propCancelBtn = document.getElementById('propCancelBtn');
    if (propCancelBtn) {
        propCancelBtn.addEventListener('click', () => {
            const panel = document.getElementById('propertyPanel');
            if (panel) panel.classList.add('hidden');
            const iframe = document.getElementById('appPreview');
            if (iframe?.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'CLEAR_SELECTION' }, '*');
            }
        });
    }

    const propPanelHeader = document.querySelector('.property-panel-header');
    const propPanelResizer = document.getElementById('propPanelResizer');
    const propPanelResizerLeft = document.getElementById('propPanelResizerLeft');
    const propPanel = document.getElementById('propertyPanel');
    const previewFrame = document.getElementById('appPreview');
    if (propPanelHeader && propPanel) {
        let pointerId = null;
        let dragOffsetX = 0;
        let dragOffsetY = 0;
        let parentRect = null;
        const getBoundsRect = () => {
            const isFixed = window.getComputedStyle(propPanel).position === 'fixed';
            if (isFixed) {
                return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
            }
            const parent = propPanel.offsetParent || document.body;
            const rect = parent.getBoundingClientRect();
            return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        };

        propPanelHeader.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            pointerId = e.pointerId;
            propPanelHeader.setPointerCapture(pointerId);
            const rect = propPanel.getBoundingClientRect();
            parentRect = getBoundsRect();
            dragOffsetX = e.clientX - rect.left;
            dragOffsetY = e.clientY - rect.top;
            propPanel.style.right = 'auto';
            propPanel.style.bottom = 'auto';
            propPanel.style.left = `${rect.left - parentRect.left}px`;
            propPanel.style.top = `${rect.top - parentRect.top}px`;
            document.body.style.cursor = 'move';
            if (previewFrame) previewFrame.style.pointerEvents = 'none';
        });

        propPanelHeader.addEventListener('pointermove', (e) => {
            if (pointerId !== e.pointerId) return;
            if (!parentRect) return;
            const panelRect = propPanel.getBoundingClientRect();
            const panelWidth = panelRect.width;
            const panelHeight = panelRect.height;
            const minLeft = 10;
            const minTop = 10;
            const maxLeft = Math.max(minLeft, parentRect.width - panelWidth - 10);
            const maxTop = Math.max(minTop, parentRect.height - panelHeight - 10);
            const left = Math.max(minLeft, Math.min(e.clientX - parentRect.left - dragOffsetX, maxLeft));
            const top = Math.max(minTop, Math.min(e.clientY - parentRect.top - dragOffsetY, maxTop));
            propPanel.style.left = `${left}px`;
            propPanel.style.top = `${top}px`;
        });

        const stopDrag = (e) => {
            if (pointerId !== e.pointerId) return;
            propPanelHeader.releasePointerCapture(pointerId);
            pointerId = null;
            parentRect = null;
            document.body.style.cursor = 'default';
            if (previewFrame) previewFrame.style.pointerEvents = '';
        };

        propPanelHeader.addEventListener('pointerup', stopDrag);
        propPanelHeader.addEventListener('pointercancel', stopDrag);
    }

    if (propPanelResizer && propPanel) {
        let resizePointerId = null;
        let startX = 0;
        let startY = 0;
        let startWidth = 0;
        let startHeight = 0;
        let resizeParentRect = null;
        let resizeLeft = 0;
        let resizeTop = 0;
        let resizeStartLeft = 0;
        let resizeFromLeft = false;
        const getBoundsRect = () => {
            const isFixed = window.getComputedStyle(propPanel).position === 'fixed';
            if (isFixed) {
                return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
            }
            const parent = propPanel.offsetParent || document.body;
            const rect = parent.getBoundingClientRect();
            return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        };

        const startResize = (e, fromLeft) => {
            e.preventDefault();
            resizePointerId = e.pointerId;
            (fromLeft ? propPanelResizerLeft : propPanelResizer).setPointerCapture(resizePointerId);
            const rect = propPanel.getBoundingClientRect();
            resizeParentRect = getBoundsRect();
            resizeLeft = rect.left - resizeParentRect.left;
            resizeTop = rect.top - resizeParentRect.top;
            resizeStartLeft = resizeLeft;
            resizeFromLeft = fromLeft;
            startX = e.clientX;
            startY = e.clientY;
            startWidth = rect.width;
            startHeight = rect.height;
            propPanel.style.right = 'auto';
            propPanel.style.bottom = 'auto';
            propPanel.style.left = `${resizeLeft}px`;
            propPanel.style.top = `${resizeTop}px`;
            document.body.style.cursor = 'se-resize';
            if (previewFrame) previewFrame.style.pointerEvents = 'none';
        };

        propPanelResizer.addEventListener('pointerdown', (e) => startResize(e, false));
        if (propPanelResizerLeft) {
            propPanelResizerLeft.addEventListener('pointerdown', (e) => startResize(e, true));
        }

        const handleResize = (e) => {
            if (resizePointerId !== e.pointerId) return;
            const minWidth = 240;
            const minHeight = 240;
            let width = startWidth + (e.clientX - startX);
            let height = startHeight + (e.clientY - startY);
            if (resizeParentRect) {
                const pointerX = e.clientX - resizeParentRect.left;
                const pointerY = e.clientY - resizeParentRect.top;
                width = resizeFromLeft ? (resizeStartLeft + startWidth - pointerX) : (pointerX - resizeLeft);
                height = pointerY - resizeTop;
                if (resizeFromLeft) {
                    const nextLeft = pointerX;
                    const minLeft = 10;
                    const maxLeft = resizeStartLeft + startWidth - minWidth;
                    const clampedLeft = Math.max(minLeft, Math.min(nextLeft, maxLeft));
                    width = resizeStartLeft + startWidth - clampedLeft;
                    propPanel.style.left = `${clampedLeft}px`;
                }
                width = Math.min(width, resizeParentRect.width - resizeLeft - 10);
                height = Math.min(height, resizeParentRect.height - resizeTop - 10);
            }
            width = Math.max(minWidth, width);
            height = Math.max(minHeight, height);
            propPanel.style.width = `${width}px`;
            propPanel.style.height = `${height}px`;
        };

        propPanelResizer.addEventListener('pointermove', handleResize);
        if (propPanelResizerLeft) {
            propPanelResizerLeft.addEventListener('pointermove', handleResize);
        }

        const stopResize = (e) => {
            if (resizePointerId !== e.pointerId) return;
            if (propPanelResizer.hasPointerCapture(resizePointerId)) {
                propPanelResizer.releasePointerCapture(resizePointerId);
            }
            if (propPanelResizerLeft?.hasPointerCapture(resizePointerId)) {
                propPanelResizerLeft.releasePointerCapture(resizePointerId);
            }
            resizePointerId = null;
            resizeParentRect = null;
            resizeFromLeft = false;
            document.body.style.cursor = 'default';
            if (previewFrame) previewFrame.style.pointerEvents = '';
        };

        propPanelResizer.addEventListener('pointerup', stopResize);
        propPanelResizer.addEventListener('pointercancel', stopResize);
        if (propPanelResizerLeft) {
            propPanelResizerLeft.addEventListener('pointerup', stopResize);
            propPanelResizerLeft.addEventListener('pointercancel', stopResize);
        }
    }

    // Bind Chat Expand
    const expandChatBtn = document.getElementById('expandChatBtn');
    if (expandChatBtn) {
        const chatSection = document.getElementById('chatSection');
        setExpandButtonState(!!chatSection?.classList.contains('expanded'));
        expandChatBtn.addEventListener('click', () => {
            const chatSection = document.getElementById('chatSection');
            if (chatSection) {
                chatSection.classList.toggle('expanded');
                const isExpanded = chatSection.classList.contains('expanded');

                // Apply Dims
                if (isExpanded) {
                    if (state.ui.expandedWidth) chatSection.style.width = state.ui.expandedWidth;
                    if (state.ui.expandedHeight) chatSection.style.height = state.ui.expandedHeight;
                } else {
                    // Revert
                    chatSection.style.width = '';
                    chatSection.style.height = state.ui.chatHeight || '';
                }

                // Update icon/label
                setExpandButtonState(isExpanded);

                // Save State
                state.ui.wasExpanded = isExpanded;
                saveUISettings();
            }
        });
    }

    // Smart Features: Auto-Collapse (Click Outside)
    document.addEventListener('click', (e) => {
        const chatSection = document.getElementById('chatSection');
        const expandBtn = document.getElementById('expandChatBtn');

        if (chatSection && chatSection.classList.contains('expanded')) {
            // If click is outside chat AND outside button
            if (!chatSection.contains(e.target) && (!expandBtn || !expandBtn.contains(e.target))) {
                collapseChatView({ preservePreference: true });
            }
        }
    });

    // Smart Features: Auto-Collapse (Iframe Click)
    // When clicking iframe (cross-origin), window blurs and activeElement becomes iframe
    window.addEventListener('blur', () => {
        setTimeout(() => { // Small timeout to ensure activeElement is set
            const active = document.activeElement;
            const appPreview = document.getElementById('appPreview');

            if (active && active === appPreview) {
                const chatSection = document.getElementById('chatSection');
                const expandBtn = document.getElementById('expandChatBtn');

                if (chatSection && chatSection.classList.contains('expanded')) {
                    collapseChatView({ preservePreference: true });
                }
            }
        }, 0);
    });

    // Smart Features: Auto-Expand on focus
    const chatInput = document.getElementById('chatInput');
    if (chatInput) {
        chatInput.addEventListener('focus', () => {
            const chatSection = document.getElementById('chatSection');
            const expandBtn = document.getElementById('expandChatBtn');

            // Only expand if user previously wanted it expanded
            if (state.ui.wasExpanded && chatSection && !chatSection.classList.contains('expanded')) {
                chatSection.classList.add('expanded');

                // Apply Dims
                if (state.ui.expandedWidth) chatSection.style.width = state.ui.expandedWidth;
                if (state.ui.expandedHeight) chatSection.style.height = state.ui.expandedHeight;

                setExpandButtonState(true);
            }
        });
    }

    // Auto-select first project if exists
    if (state.projects.length > 0) {
        const savedProject = localStorage.getItem('vanilla_last_project');
        const availableNames = state.projects.map(p => (typeof p === 'string' ? p : p?.name)).filter(Boolean);
        const projectToSelect = savedProject && availableNames.includes(savedProject)
            ? savedProject
            : availableNames[0];
        if (projectToSelect) selectProject(projectToSelect);
    }

    // Save Chat Button
    const saveChatBtn = document.getElementById('saveChatBtn');
    if (saveChatBtn) {
        saveChatBtn.addEventListener('click', async () => {
            const messages = Array.from(document.querySelectorAll('#chatMessages .message')).map(msg => {
                const role = msg.classList.contains('user') ? 'User' : 'Assistant';
                const text = msg.querySelector('.message-content').innerText;
                return `**${role}**: ${text}\n\n---\n\n`;
            }).join('');

            try {
                const res = await fetch('/api/debug/save_chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ content: messages })
                });
                const data = await res.json();
                if (data.success) {
                    addMessage(`Chat saved to: ${data.path}`, 'system');
                } else {
                    await confirmModal(`Error saving chat: ${data.error}`, 'OK');
                }
            } catch (e) {
                console.error(e);
                await confirmModal('Failed to save chat', 'OK');
            }
        });
    }

    // Note: New Chat Button handlers are in app-init.js lines 334-340 using toggleHistoryView()
    // Do NOT add duplicate handlers here - it causes pendingNewChat state issues

    // Smart Features: Click to Focus
    // Click anywhere in chat to focus input (unless selecting text or clicking interactive elements)
    const chatSection = document.getElementById('chatSection');
    if (chatSection && chatInput) {
        chatSection.addEventListener('click', (e) => {
            // Ignore if selecting text
            if (window.getSelection().toString().length > 0) return;

            // Ignore interactive elements
            if (e.target.closest('a, button, input, textarea, .chat-resize-handle')) return;

            chatInput.focus();
        });
    }

    // ============================================================
    // SCROLLBAR VISIBILITY (JS-based hover detection)
    // ============================================================
    // CSS can't reliably style scrollbar pseudo-elements based on parent hover
    // So we use JS to add/remove a .scrollbar-visible class
    const scrollableContainers = document.querySelectorAll(
        '#chatMessages, .file-tree, .left-pane, .right-pane, .code-view, .history-list, #markdownContent, .pane-section, .tab-content, .file-search-results, #terminalOutput'
    );

    scrollableContainers.forEach(container => {
        if (!container) return;

        container.addEventListener('mouseenter', () => {
            container.classList.add('scrollbar-visible');
        });

        container.addEventListener('mouseleave', () => {
            container.classList.remove('scrollbar-visible');
        });

        // Fix: Also remove on blur to handle the "stuck" scrollbar issue
        container.addEventListener('blur', () => {
            container.classList.remove('scrollbar-visible');
        }, true);
    });


    // 4. Load Saved Settings (Apply localStorage -> Server)
    state.aiSettingsReadyPromise = loadSavedSettings();
    await state.aiSettingsReadyPromise;

    // 5. Sync Header with Server State (get names)
    try {
        const aiRes = await fetch('/api/ai/settings');
        const aiSettings = await aiRes.json();

        if (aiSettings.provider) {
            // Fetch models to get the names for the header
            const mRes = await fetch(`/api/ai/models?provider=${aiSettings.provider}`);
            const mData = await mRes.json();
            state.availableModels = mData.models || [];
        }

        // Now update header (will use state.availableModels to find name)
        updateAiHeader(aiSettings.model);

    } catch (e) {
        console.warn('Failed to sync AI header:', e);
    }

    // 6. Initialize file tabs
    renderFileTabs();

    debugLog('Vanilla Studio WebUI initialized');
}

init();
