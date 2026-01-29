function addMessage(content, type = 'assistant') {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;

    // Clean content before rendering
    let cleanContent = cleanChatContent(content);

    // Render markdown for assistant messages, escape HTML for others
    let renderedContent;
    if (type === 'assistant' && typeof marked !== 'undefined') {
        // Use marked.js to render markdown
        renderedContent = marked.parse(cleanContent);
        // Post-process to linkify file paths
        renderedContent = linkifyFilePaths(renderedContent);
    } else {
        renderedContent = `<p>${escapeHtml(cleanContent)}</p>`;
    }

    messageDiv.innerHTML = `<div class="message-content">${renderedContent}</div>`;
    insertChatMessage(messageDiv);
}

function insertChatMessage(messageDiv) {
    const statusEl = document.getElementById('aiStatusInline');
    if (typeof streamingMessageEl !== 'undefined' && streamingMessageEl && streamingMessageEl.parentNode) {
        elements.chatMessages.insertBefore(messageDiv, streamingMessageEl);
    } else if (statusEl && statusEl.parentNode) {
        elements.chatMessages.insertBefore(messageDiv, statusEl);
    } else {
        elements.chatMessages.appendChild(messageDiv);
    }
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

/**
 * Convert file/folder paths in rendered HTML into clickable links.
 * Matches paths inside <code> tags and standalone path patterns.
 * Links open the file in the editor when clicked.
 */
function linkifyFilePaths(html) {
    if (!html || !state.currentFiles) return html;

    // Build set of valid paths from current project
    const validPaths = new Set();
    function collectPaths(files, parentPath = '') {
        if (!Array.isArray(files)) return;
        files.forEach(f => {
            const fullPath = parentPath ? `${parentPath}/${f.name}` : f.name;
            validPaths.add(fullPath);
            if (f.type === 'directory' && f.children) {
                collectPaths(f.children, fullPath);
            }
        });
    }
    collectPaths(state.currentFiles);

    // Sort by length descending to match longer paths first
    const sortedPaths = Array.from(validPaths).sort((a, b) => b.length - a.length);

    // Replace paths - match inside <code> tags and plain text
    // Use a marker approach to avoid double-linking
    const LINK_MARKER = '\x00FILELINK\x00';

    sortedPaths.forEach(path => {
        // Skip if already processed (contains our marker)
        if (html.includes(`data-path="${path}"`)) return;

        // Escape special regex chars in path
        const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        // Match path inside <code> tags
        const codeRegex = new RegExp(`(<code>[^<]*)(${escapedPath})([^<]*</code>)`, 'gi');
        html = html.replace(codeRegex, (match, before, foundPath, after) => {
            // Skip if already linked
            if (before.includes('file-link') || before.includes('href=')) return match;
            return `${before}<a href="#" class="file-link" data-path="${foundPath}" onclick="openFileFromChat(event, '${foundPath}')">${foundPath}</a>${after}`;
        });

        // Match path in plain text - simpler approach:
        // Just look for the exact path surrounded by whitespace, punctuation, or HTML boundaries
        // Use string replacement instead of complex regex
        const linkHtml = `<a href="#" class="file-link" data-path="${path}" onclick="openFileFromChat(event, '${path}')">${path}</a>`;

        // Replace path when it appears as standalone text (not already in a tag attribute)
        // Split by HTML tags to only process text nodes
        html = html.replace(new RegExp(`(^|[\\s>])${escapedPath}([\\s<.,;:!?)]|$)`, 'g'), (match, before, after) => {
            return `${before}${linkHtml}${after}`;
        });
    });

    return html;
}

/**
 * Handler for clicking file links in chat messages
 */
function openFileFromChat(event, filePath) {
    event.preventDefault();
    if (!state.currentProject || !filePath) return;
    const fileName = filePath.split('/').pop();
    openFileTab(filePath, fileName);
}

/**
 * Clean chat content by removing:
 * - Escaped JSON blocks that leaked into text
 * - Malformed command blocks
 * - Excessive backslash escapes
 */
// Clean content - vanilla mode (just return as-is)
function cleanChatContent(content) {
    if (!content || typeof content !== 'string') return content;
    return content;
}

/**
 * MS-0019: Show AI status - inline element at end of chat
 */
function showThinking(text = 'AI is thinking...') {
    // Remove any existing status element
    hideThinking();

    // Create inline status element
    const statusEl = document.createElement('div');
    statusEl.id = 'aiStatusInline';
    statusEl.className = 'ai-status-inline';
    statusEl.innerHTML = `
        <span class="ai-status-dots">...</span>
        <span class="ai-status-text">${text}</span>
    `;
    elements.chatMessages.appendChild(statusEl);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

/**
 * MS-0019: Update AI status text
 */
function updateThinking(text) {
    let statusEl = document.getElementById('aiStatusInline');
    if (statusEl) {
        const textSpan = statusEl.querySelector('.ai-status-text');
        if (textSpan) {
            textSpan.textContent = text;
        }
    } else {
        showThinking(text);
    }
}

/**
 * MS-0019: Hide AI status
 */
function hideThinking() {
    const statusEl = document.getElementById('aiStatusInline');
    if (statusEl) {
        statusEl.remove();
    }
}

/**
 * VAN-0034: Send message to WebSocket server
 */
function sendWsMessage(data) {
    const payload = JSON.stringify(data);
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(payload);
    } else {
        console.warn('[Tool Approval] WebSocket not ready, cannot send:', data.type);
    }
}

// VAN-0035: Session-level auto-approval state
let autoApproveSession = false;

/**
 * VAN-0035: Reset auto-approve state (called when switching projects)
 */
function resetAutoApprove() {
    autoApproveSession = false;
    hideAutoApproveBadge();
}

/**
 * VAN-0034: Show tool approval dialog for destructive operations
 * VAN-0035: Added "Approve All This Session" option
 */
function showToolApprovalDialog(approvalId, tools) {
    // VAN-0035: If auto-approve is enabled, skip dialog
    if (autoApproveSession) {
        console.log('[Tool Approval] Auto-approving (session mode enabled)');
        showThinking('Auto-executing operations...');
        sendWsMessage({
            type: 'tool_approval_response',
            approvalId,
            approved: true
        });
        return;
    }

    // Build list of operations
    const opsList = tools.map(t => {
        const name = t.name.replace(/_/g, ' ');
        const path = t.input?.path || t.input?.old_path || '';
        const content = t.input?.content;

        let preview = '';
        if (content && typeof content === 'string') {
            // Show first 100 chars of content
            preview = content.length > 100
                ? content.slice(0, 100) + '...'
                : content;
            preview = `<pre class="tool-preview">${escapeHtml(preview)}</pre>`;
        }

        return `<li><strong>${escapeHtml(name)}</strong>: <code>${escapeHtml(path)}</code>${preview}</li>`;
    }).join('');

    // Create modal
    const modal = document.createElement('div');
    modal.className = 'modal-overlay tool-approval-modal';
    modal.id = 'toolApprovalModal';
    modal.innerHTML = `
        <div class="modal tool-approval-dialog">
            <h3>⚠️ AI wants to modify files</h3>
            <p>The AI is requesting to perform these operations:</p>
            <ul class="tool-ops-list">${opsList}</ul>
            <div class="modal-actions">
                <button class="btn btn-secondary" id="rejectToolsBtn">Cancel</button>
                <button class="btn btn-success" id="approveAllSessionBtn" title="Auto-approve all operations for this session">Approve All (Session)</button>
                <button class="btn btn-primary" id="approveToolsBtn">Approve</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    // Focus approve button
    setTimeout(() => modal.querySelector('#approveToolsBtn')?.focus(), 50);

    const cleanup = () => {
        modal.remove();
        document.removeEventListener('keydown', handleKeydown);
    };

    // Approve button
    modal.querySelector('#approveToolsBtn').addEventListener('click', () => {
        cleanup();
        showThinking('Executing approved operations...');
        sendWsMessage({
            type: 'tool_approval_response',
            approvalId,
            approved: true
        });
    });

    // VAN-0035: Approve All Session button
    modal.querySelector('#approveAllSessionBtn').addEventListener('click', () => {
        autoApproveSession = true;
        cleanup();
        showAutoApproveBadge();
        showThinking('Auto-approve enabled. Executing operations...');
        addMessage('✅ Auto-approve enabled for this session. All AI file operations will be executed without prompts. Click the green badge to disable.', 'system');
        sendWsMessage({
            type: 'tool_approval_response',
            approvalId,
            approved: true
        });
    });

    // Reject button
    modal.querySelector('#rejectToolsBtn').addEventListener('click', () => {
        cleanup();
        sendWsMessage({
            type: 'tool_approval_response',
            approvalId,
            approved: false
        });
    });

    // ESC to reject
    const handleKeydown = (e) => {
        if (e.key === 'Escape') {
            cleanup();
            sendWsMessage({
                type: 'tool_approval_response',
                approvalId,
                approved: false
            });
        }
    };
    document.addEventListener('keydown', handleKeydown);
}

/**
 * VAN-0035: Show badge indicating auto-approve is active
 */
function showAutoApproveBadge() {
    // Remove existing badge if any
    hideAutoApproveBadge();

    const header = document.querySelector('.chat-header');
    if (!header) return;

    const badge = document.createElement('span');
    badge.id = 'autoApproveBadge';
    badge.className = 'auto-approve-badge';
    badge.title = 'Click to disable auto-approve';
    badge.innerHTML = '🤖 Auto-Approve ON <span class="dismiss">×</span>';

    badge.addEventListener('click', () => {
        autoApproveSession = false;
        hideAutoApproveBadge();
        addMessage('🛑 Auto-approve disabled. AI operations will require approval again.', 'system');
    });

    header.appendChild(badge);
}

/**
 * VAN-0035: Remove auto-approve badge
 */
function hideAutoApproveBadge() {
    const existing = document.getElementById('autoApproveBadge');
    if (existing) existing.remove();
}

/**
 * Update session token display in the header
 */
function updateSessionTokenDisplay() {
    let tokenDisplay = document.getElementById('sessionTokenDisplay');
    if (!tokenDisplay) {
        // Create the display element if it doesn't exist
        const header = document.querySelector('.chat-header');
        if (header) {
            tokenDisplay = document.createElement('div');
            tokenDisplay.id = 'sessionTokenDisplay';
            tokenDisplay.className = 'session-tokens';
            header.appendChild(tokenDisplay);
        } else {
            return;
        }
    }

    const s = state.sessionTokens;
    const avgCost = s.messageCount > 0 ? (s.totalCost / s.messageCount) : 0;

    tokenDisplay.innerHTML = `
        <span title="Session total cost">Cost $${s.totalCost.toFixed(4)}</span>
        <span title="Saved from caching">Saved -$${s.totalSavings.toFixed(4)}</span>
        <span title="Messages this session">Msgs ${s.messageCount}</span>
        <span title="Average cost per message">~$${avgCost.toFixed(5)}/msg</span>
    `;
}


const MAX_PASTED_IMAGE_BYTES = 5 * 1024 * 1024;

function insertTextAtCursor(textarea, text) {
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const value = textarea.value || '';
    textarea.value = value.slice(0, start) + text + value.slice(end);
    const cursor = start + text.length;
    textarea.selectionStart = cursor;
    textarea.selectionEnd = cursor;
}

function renderAttachmentPreview() {
    const preview = elements.chatAttachmentPreview;
    if (!preview) return;

    if (!state.pendingImages.length) {
        preview.classList.add('hidden');
        preview.innerHTML = '';
        return;
    }

    preview.classList.remove('hidden');
    preview.innerHTML = '';

    state.pendingImages.forEach((img, index) => {
        const item = document.createElement('div');
        item.className = 'chat-attachment';

        const imageEl = document.createElement('img');
        imageEl.src = img.dataUrl;
        imageEl.alt = img.name || 'pasted image';

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', () => {
            state.pendingImages.splice(index, 1);
            renderAttachmentPreview();
        });

        item.appendChild(imageEl);
        item.appendChild(removeBtn);
        preview.appendChild(item);
    });
}

function addPastedImage(file) {
    if (!file) return;
    if (file.size > MAX_PASTED_IMAGE_BYTES) {
        addMessage('Image too large (max 5MB).', 'system');
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        state.pendingImages.push({
            name: file.name || 'pasted-image',
            type: file.type || 'image/png',
            size: file.size,
            dataUrl: reader.result
        });
        renderAttachmentPreview();
    };
    reader.readAsDataURL(file);
}

function handleChatPaste(event) {
    if (!event.clipboardData) return;
    const items = Array.from(event.clipboardData.items || []);
    const imageItems = items.filter(item => item.kind === 'file' && item.type.startsWith('image/'));
    if (imageItems.length === 0) return;

    event.preventDefault();

    const text = event.clipboardData.getData('text');
    if (text && elements.chatInput) {
        insertTextAtCursor(elements.chatInput, text);
    }

    imageItems.forEach(item => {
        const file = item.getAsFile();
        if (file) addPastedImage(file);
    });
}

async function sendMessage() {
    const text = elements.chatInput.value.trim();
    const hasImages = state.pendingImages.length > 0;
    if (!text && !hasImages) return;

    if (typeof ensureAiSettingsReady === 'function') {
        await ensureAiSettingsReady();
    }

    if (text) {
        state.lastUserMessage = text;
        state.lastUserMessageId = (state.lastUserMessageId || 0) + 1;
        state.lastAutoContinueId = null;
    }

    const contextFiles = (typeof buildContextFiles === 'function')
        ? await buildContextFiles(text)
        : getOpenFileContext();
    if (localStorage.getItem('vanilla_context_audit') === 'true') {
        const paths = (contextFiles || []).map(file => file.path).filter(Boolean);
        const summary = paths.length ? paths.join(', ') : 'none';
        addMessage(`Context audit: ${paths.length} file(s) sent: ${summary}`, 'system');
    }

    // Check if we're starting a fresh conversation (from "+" button)
    // Defensive: Only honor pendingNewChat if history view is actually visible
    // This prevents stale flag state from accidentally triggering a new conversation
    const historyViewVisible = elements.historyView && !elements.historyView.classList.contains('hidden');
    const isNewChat = state.pendingNewChat === true && historyViewVisible;

    // Debug log to help trace unexpected new chat triggers
    if (state.pendingNewChat && !historyViewVisible) {
        console.warn('[Chat] pendingNewChat was true but history view not visible - ignoring stale flag');
        state.pendingNewChat = false;
    }

    // If starting new chat, clear UI first
    if (isNewChat) {
        elements.chatMessages.innerHTML = `
            <div class="message system">
                <div class="message-content">
                    <p><strong>Welcome to Vanilla Studio!</strong></p>
                </div>
            </div>
        `;
        // Hide history view if visible
        if (!elements.historyView.classList.contains('hidden')) {
            toggleHistoryView(false);
        }
    }

    // Add user message (with optional images)
    const imagesForPayload = hasImages ? [...state.pendingImages] : [];
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message user';
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';

    if (text) {
        const p = document.createElement('p');
        p.textContent = text;
        contentDiv.appendChild(p);
    }

    if (hasImages) {
        const imagesWrap = document.createElement('div');
        imagesWrap.className = 'message-images';
        state.pendingImages.forEach(img => {
            const imageEl = document.createElement('img');
            imageEl.src = img.dataUrl;
            imageEl.alt = img.name || 'pasted image';
            imagesWrap.appendChild(imageEl);
        });
        contentDiv.appendChild(imagesWrap);
    }

    messageDiv.appendChild(contentDiv);
    elements.chatMessages.appendChild(messageDiv);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    elements.chatInput.value = '';
    state.pendingImages = [];
    renderAttachmentPreview();

    // Reset height
    if (typeof adjustChatInputHeight === 'function') {
        adjustChatInputHeight();
    }

    // Include newChat flag in payload - server will clear history if true
    const payload = JSON.stringify({
        type: 'chat',
        message: text,
        images: imagesForPayload,
        project: state.currentProject?.name,
        newChat: isNewChat,  // Tell server to start fresh
        contextFiles
    });

    // Reset the flag
    state.pendingNewChat = false;

    // Send via WebSocket or Queue
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        // MS-0018: Use queue if available, fallback to direct send
        if (typeof queueChatMessage === 'function') {
            queueChatMessage(payload);
        } else {
            state.ws.send(payload);
        }
    } else {
        debugLog('WebSocket not ready, queuing message...');
        if (!state.messageQueue) state.messageQueue = [];
        state.messageQueue.push(payload);

        // Visual feedback
        const lastMsg = elements.chatMessages.lastElementChild;
        if (lastMsg) lastMsg.style.opacity = '0.7'; // Indicate pending

        if (!state.ws || state.ws.readyState === WebSocket.CLOSED) {
            connectWebSocket();
        }
    }
}

/**
 * Improved auto-continue with turn tracking
 * Only triggers when actual requested file reads complete
 */
async function triggerAutoContinueAfterRead(readPaths = []) {
    const message = state.lastUserMessage || '';
    if (!message) {
        debugLog('Auto-continue skipped: no user message');
        return;
    }

    const messageId = state.lastUserMessageId || 0;
    const conversationTurn = `${state.currentProject?.name}_${messageId}_${Date.now()}`;

    // Check if already triggered for this message in this turn
    if (state.autoContinue.lastMessageId === messageId &&
        state.autoContinue.conversationTurnId === conversationTurn) {
        debugLog('Auto-continue already triggered for this turn');
        return;
    }

    // Check if reads were actually requested (not just acknowledgments)
    const requestedPaths = state.requestedContextFiles || [];
    const hasRequestedReads = requestedPaths.some(p =>
        readPaths.some(rp => typeof rp === 'string' && rp.includes(p))
    );

    if (!hasRequestedReads && readPaths.length > 0) {
        debugLog('Auto-continue skipped: reads completed but not explicitly requested');
        // Still allow if /file command was used
        const hasExplicitFileCommand = /^\s*\/file\s+/i.test(message);
        if (!hasExplicitFileCommand) {
            return;
        }
    }

    // Check user preference
    if (localStorage.getItem('vanilla_auto_continue_disabled') === 'true') {
        addMessage('File(s) loaded. Auto-continue disabled - send message again to use context.', 'system');
        return;
    }

    // Update tracking
    state.autoContinue.lastMessageId = messageId;
    state.autoContinue.lastTriggerTime = Date.now();
    state.autoContinue.conversationTurnId = conversationTurn;

    // Visual indicator
    addMessage('🔄 Auto-continue: Re-sending with loaded file context...', 'system');

    const contextFiles = (typeof buildContextFiles === 'function')
        ? await buildContextFiles(message)
        : getOpenFileContext();

    const payload = JSON.stringify({
        type: 'chat',
        message,
        images: [],
        project: state.currentProject?.name,
        newChat: false,
        contextFiles,
        autoContinue: true,
        turnId: conversationTurn
    });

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

/**
 * Check if assistant response has meaningful content
 * (Not just acknowledgment of file load)
 */
function isMeaningfulAssistantText(text) {
    if (!text || text.trim().length < 20) return false;

    // Skip if just acknowledgments
    const ackPatterns = [
        /^(okay|ok|sure|understood|got it|alright)[,.]?\s*$/i,
        /^let me (take a look|review|check|examine)/i,
        /^(loading|loaded|fetching|reading)/i,
        /^I('ll| will) (take a look|review|check|examine)/i
    ];

    const trimmed = text.trim();
    return !ackPatterns.some(pattern => pattern.test(trimmed));
}


// ============================================================
// HISTORY UI & NEW CHAT
// ============================================================

function toggleHistoryView(show) {
    if (show === undefined) {
        show = elements.historyView.classList.contains('hidden');
    }

    if (show) {
        // Show Dashboard
        elements.historyView.classList.remove('hidden');
        elements.chatMessages.classList.add('hidden');
        if (elements.newChatBtn) elements.newChatBtn.classList.add('active');

        // Set flag - next message will start fresh
        state.pendingNewChat = true;

        loadHistoryList();
        elements.chatInput.focus();
    } else {
        // Hide Dashboard
        elements.historyView.classList.add('hidden');
        elements.chatMessages.classList.remove('hidden');
        if (elements.newChatBtn) elements.newChatBtn.classList.remove('active');
    }
}

/**
 * Start a fresh new conversation - sets flag for next message
 * Called when "+" button is clicked
 */
function startNewChat() {
    state.pendingNewChat = true;
    debugLog('New chat flagged - next message will start fresh');
}

function loadHistoryList() {
    if (state.currentProject) {
        sendWsPayload({
            type: 'get_history',
            project: state.currentProject.name
        });
    }
}

function renderHistoryList(history) {
    if (!history || history.length === 0) {
        elements.historyList.innerHTML = '<div class="muted">No recent conversations.</div>';
        return;
    }

    elements.historyList.innerHTML = history.map(item => `
        <div class="history-item" data-id="${item.id}">
            <div class="history-item-content">
                <span class="history-date">${new Date(item.startedAt).toLocaleString()}</span>
                <span class="history-meta">${item.messageCount} messages - Last active: ${new Date(item.lastActivity).toLocaleTimeString()}</span>
            </div>
            <button class="history-delete-btn" title="Delete" data-id="${item.id}" aria-label="Delete">
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="#icon-delete"></use>
                </svg>
                <span class="sr-only">Delete</span>
            </button>
        </div>
    `).join('');

    // Bind events
    elements.historyList.querySelectorAll('.history-item').forEach(el => {
        el.addEventListener('click', (e) => {
            if (e.target.closest('.history-delete-btn')) return;

            const id = el.dataset.id;
            loadConversation(id);
        });
    });

    elements.historyList.querySelectorAll('.history-delete-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.dataset.id;

            // VAN-0035: Inline confirmation instead of modal to avoid collapsing chat
            // Check if already showing confirm state
            if (btn.classList.contains('confirm-state')) {
                // User clicked confirm - delete it
                deleteConversation(id);
                return;
            }

            // Show inline confirm state
            btn.classList.add('confirm-state');
            btn.innerHTML = '<span class="confirm-text">Confirm</span>';
            btn.title = 'Click again to confirm delete';

            // Auto-revert after 3 seconds if not clicked
            setTimeout(() => {
                if (btn.classList.contains('confirm-state')) {
                    btn.classList.remove('confirm-state');
                    btn.innerHTML = `
                        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                            <use href="#icon-delete"></use>
                        </svg>
                        <span class="sr-only">Delete</span>
                    `;
                    btn.title = 'Delete';
                }
            }, 3000);
        });
    });
}

function loadConversation(id) {
    if (state.currentProject) {
        sendWsPayload({
            type: 'load_conversation',
            project: state.currentProject.name,
            id: id
        });
    }
}

function deleteConversation(id) {
    if (state.currentProject && state.ws) {
        sendWsPayload({
            type: 'delete_conversation',
            project: state.currentProject.name,
            id: id
        });
    }
}



// ============================================================
// WEBSOCKET
// ============================================================

// Track the current streaming message element
let streamingMessageEl = null;

function connectWebSocket() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    state.ws = new WebSocket(`${protocol}//${location.host}/ws`);

    state.ws.onopen = async () => {
        debugLog('WebSocket connected');

        // MS-0025: Re-sync settings with server on every connection/reconnection
        // This fixes the issue where server restart resets provider to default 'ollama'
        const savedProvider = localStorage.getItem('vanilla_provider');
        const savedModel = localStorage.getItem('vanilla_model');

        if (savedProvider) {
            try {
                const savedAnthropicKey = typeof readStoredKey === 'function'
                    ? await readStoredKey('vanilla_key_anthropic') : null;
                const savedOpenaiKey = typeof readStoredKey === 'function'
                    ? await readStoredKey('vanilla_key_openai') : null;
                const savedGoogleKey = typeof readStoredKey === 'function'
                    ? await readStoredKey('vanilla_key_google') : null;

                const apiKeys = {};
                if (savedAnthropicKey) apiKeys.anthropic = savedAnthropicKey;
                if (savedOpenaiKey) apiKeys.openai = savedOpenaiKey;
                if (savedGoogleKey) apiKeys.google = savedGoogleKey;

                await fetch('/api/ai/settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        provider: savedProvider,
                        model: savedModel || '',
                        apiKeys
                    })
                });
                debugLog(`MS-0025: Re-synced settings with server (${savedProvider}/${savedModel || 'default'})`);
            } catch (err) {
                console.error('MS-0025: Failed to re-sync settings:', err);
            }
        }

        // Update status indicator with current provider info
        const statusEl = document.getElementById('aiStatus');
        if (statusEl) {
            statusEl.classList.add('online');
            statusEl.title = `Connected to ${savedProvider || 'default provider'}`;
        }

        // Flush Queue
        if (state.messageQueue && state.messageQueue.length > 0) {
            debugLog(`Flushing ${state.messageQueue.length} queued messages`);
            state.messageQueue.forEach(payload => state.ws.send(payload));
            state.messageQueue = [];

            // Restore opacity of pending messages
            const pending = elements.chatMessages.querySelectorAll('.message.user');
            pending.forEach(el => el.style.opacity = '1');
        }

        if (state.currentProject?.name) {
            sendWsPayload({ type: 'watch_project', project: state.currentProject.name });
        }
    };

    state.ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);

            switch (data.type) {
                case 'chat_start':
                    if (elements.aiStatus) elements.aiStatus.classList.add('busy');
                    showThinking('Assistant is responding...');
                    // Create a new message element for streaming
                    streamingMessageEl = document.createElement('div');
                    streamingMessageEl.className = 'message assistant';
                    streamingMessageEl.innerHTML = '<div class="message-content"><p></p></div>';
                    streamingMessageEl._rawText = ''; // Accumulate raw text
                    // Insert streaming message BEFORE the status indicator
                    const statusIndicator = document.getElementById('aiStatusInline');
                    if (statusIndicator) {
                        elements.chatMessages.insertBefore(streamingMessageEl, statusIndicator);
                    } else {
                        elements.chatMessages.appendChild(streamingMessageEl);
                    }
                    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
                    break;

                case 'chat_chunk':
                    // Append chunk to the streaming message
                    if (streamingMessageEl) {
                        streamingMessageEl._rawText += data.content;
                        // Render markdown on the fly
                        if (typeof marked !== 'undefined') {
                            streamingMessageEl.querySelector('.message-content').innerHTML = marked.parse(streamingMessageEl._rawText);
                        } else {
                            const p = streamingMessageEl.querySelector('p') || document.createElement('p');
                            if (!streamingMessageEl.querySelector('p')) streamingMessageEl.querySelector('.message-content').appendChild(p);
                            p.textContent = streamingMessageEl._rawText;
                        }
                        // MS-0020: Simple scroll to bottom (no bouncing)
                        elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
                    }
                    break;

                case 'chat_end':
                    // Finalize streaming message
                    if (elements.aiStatus) elements.aiStatus.classList.remove('busy');

                    // Store token usage to display after all processing
                    const tokenUsageData = data.tokenUsage;

                    // Function to display token usage (called after message is finalized)
                    const displayTokenUsage = () => {
                        if (tokenUsageData) {
                            const t = tokenUsageData;
                            state.sessionTokens.totalInput += t.input_tokens || 0;
                            state.sessionTokens.totalOutput += t.output_tokens || 0;
                            state.sessionTokens.totalCached += t.cache_read_input_tokens || 0;
                            state.sessionTokens.totalCost += t.cost || 0;
                            state.sessionTokens.totalSavings += t.savings || 0;
                            state.sessionTokens.messageCount++;

                            const tokenInfoEl = document.createElement('div');
                            tokenInfoEl.className = 'token-usage';
                            const cachePercent = t.input_tokens > 0
                                ? Math.min(100, Math.round((t.cache_read_input_tokens / t.input_tokens) * 100))
                                : 0;
                            tokenInfoEl.innerHTML = `
                                <span class="token-stat" title="Input Tokens (Sent)">In ${t.input_tokens?.toLocaleString() || 0}</span>
                                <span class="token-stat" title="Output Tokens (Received)">Out ${t.output_tokens?.toLocaleString() || 0}</span>
                                <span class="token-stat ${cachePercent > 0 ? 'cached' : ''}" title="Context Cached">Cache ${cachePercent}%</span>
                                <span class="token-stat cost" title="Cost">$${t.cost?.toFixed(5) || '0.00000'}</span>
                                ${t.savings > 0 ? `<span class="token-stat savings" title="Savings">-$${t.savings.toFixed(5)}</span>` : ''}
                            `;
                            elements.chatMessages.appendChild(tokenInfoEl);
                            elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
                            updateSessionTokenDisplay();
                        }
                    };

                    if (streamingMessageEl) {
                        const fullText = streamingMessageEl._rawText || '';

                        // MS-0001: Legacy file-ops parsing disabled. Tool calling now handles all file operations
                        // via WebSocket events (tool_use, tool_approval_request). The legacy JSON parsing
                        // (extractCommandBlocks/parseAndExecuteCommands) is no longer used.
                        const hasCommands = false; // Legacy disabled - tool calling is the new standard

                        if (hasCommands) {
                            // IMPORTANT: Execute commands FIRST (before showing the text)
                            // This ensures system messages appear BEFORE the AI's question

                            // Remove the streaming message temporarily
                            streamingMessageEl.remove();

                            // Execute commands (this adds system messages to the chat)
                            (typeof parseAndExecuteCommands === "function" ? parseAndExecuteCommands(fullText) : Promise.resolve({ readOps: 0, writeOps: 0 })).then((commandResult) => {
                                // Strip command blocks from the display text
                                const keepCommandBlocks = state?.ui?.showCommandBlocks === true;
                                let cleanText = fullText.replace(/```(\w+)?\s*([\s\S]*?)```/g, (match, lang, body) => {
                                    const lowered = (lang || '').toLowerCase();
                                    const looksLikeFileOps = /"(op|action|actions)"/i.test(body) && /"(path|from|newPath)"/i.test(body);
                                    if (!keepCommandBlocks) {
                                        if (lowered === 'studio-command' || lowered === 'file-ops' || lowered === 'fileops') return '';
                                        if (lowered === 'json' && looksLikeFileOps) return '';
                                    }
                                    return match;
                                });
                                if (!keepCommandBlocks) {
                                    cleanText = cleanText.replace(/\{[\s\S]*"actions"\s*:\s*\[[\s\S]*?\]\s*\}/gi, '').trim();
                                }

                                // Now add the conversational text AFTER the command messages
                                const hasMeaningfulText = (typeof isMeaningfulAssistantText === 'function')
                                    ? isMeaningfulAssistantText(cleanText)
                                    : !!cleanText;
                                if (cleanText && hasMeaningfulText) {
                                    const writeOps = commandResult?.writeOps || 0;
                                    if (writeOps === 0 && /(created|saved|updated|wrote|renamed|deleted|applied changes)/i.test(cleanText)) {
                                        addMessage('No file changes were applied (no file-ops detected).', 'system');
                                    }
                                    const finalMessageEl = document.createElement('div');
                                    finalMessageEl.className = 'message assistant';
                                    if (typeof marked !== 'undefined') {
                                        finalMessageEl.innerHTML = `<div class="message-content">${marked.parse(cleanText)}</div>`;
                                    } else {
                                        finalMessageEl.innerHTML = `<div class="message-content"><p>${cleanText}</p></div>`;
                                    }
                                    elements.chatMessages.appendChild(finalMessageEl);
                                    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
                                }
                                hideThinking();
                                // Display token usage AFTER the message is added
                                displayTokenUsage();
                            });
                        } else {
                            // No commands, just render the text normally
                            if (typeof marked !== 'undefined') {
                                streamingMessageEl.querySelector('.message-content').innerHTML = marked.parse(fullText);
                            }
                            hideThinking();
                            // Display token usage after the message
                            displayTokenUsage();
                        }
                    } else {
                        hideThinking();
                        displayTokenUsage();
                    }
                    streamingMessageEl = null;
                    // MS-0018: Mark request complete and process next in queue
                    if (typeof markRequestComplete === 'function') markRequestComplete();
                    break;

                case 'chat_error':
                    if (elements.aiStatus) elements.aiStatus.classList.remove('busy');
                    hideThinking();
                    // Show error message
                    addMessage(data.content, 'system');
                    streamingMessageEl = null;
                    // MS-0018: Mark request complete on error too
                    if (typeof markRequestComplete === 'function') markRequestComplete();
                    break;

                // VAN-0034: Tool approval request
                case 'tool_approval_request':
                    hideThinking();
                    showToolApprovalDialog(data.approvalId, data.tools);
                    break;

                case 'tool_rejected':
                    addMessage(`⚠ Operations cancelled by user`, 'system');
                    break;

                // VAN-0034: Tool calling events
                case 'tool_executing':
                    // Show what tool is being executed
                    const toolName = data.tool || 'unknown';
                    const toolInput = data.input || {};
                    const toolPath = toolInput.path || toolInput.old_path || '';
                    updateThinking(`Executing: ${toolName}${toolPath ? ` on ${toolPath}` : ''}...`);
                    break;

                case 'tool_result':
                    // Show tool execution result - insert BEFORE streaming message if active
                    if (data.success) {
                        const result = data.result || {};
                        const action = result.action || 'completed';
                        const path = result.path || result.old_path || '';

                        // Create tool result message
                        const toolMsg = document.createElement('div');
                        toolMsg.className = 'message system';
                        toolMsg.innerHTML = `<div class="message-content">✓ ${data.tool}: ${action}${path ? ` ${path}` : ''}</div>`;

                        insertChatMessage(toolMsg);

                        // Refresh file tree if files changed
                        if (['create_file', 'write_file', 'edit_file', 'delete_file', 'rename_file', 'create_folder'].includes(data.tool)) {
                            refreshFileTreeIfChanged();
                        }
                    } else {
                        addMessage(`✗ ${data.tool} failed: ${data.error}`, 'system');
                    }
                    break;

                // MS-0028: Pending file change notification
                case 'file_pending':
                    // Handle pending change event from AI tool execution
                    if (typeof window.VanillaPending !== 'undefined') {
                        window.VanillaPending.handleFilePending(data);
                    }
                    debugLog('File pending:', data.filePath, data.action);
                    break;

                case 'chat_response':
                    if (elements.aiStatus) elements.aiStatus.classList.remove('busy');
                    hideThinking();
                    // Legacy non-streaming response
                    addMessage(data.content, 'assistant');
                    break;

                case 'error':
                    hideThinking();
                    addMessage(`Error: ${data.message}`, 'system');
                    break;

                case 'history_list':
                    renderHistoryList(data.payload);
                    break;

                case 'conversation_started':
                    // Track current conversation ID when a new chat begins
                    if (data.conversationId) {
                        state.currentConversationId = data.conversationId;
                        debugLog('Conversation started with ID:', data.conversationId);
                    }
                    break;

                case 'conversation_loaded':
                    // Clear UI and populate with loaded messages
                    elements.chatMessages.innerHTML = '';
                    // Track loaded conversation ID
                    if (data.payload?.id) {
                        state.currentConversationId = data.payload.id;
                    }
                    if (data.payload.messages) {
                        data.payload.messages.forEach(msg => {
                            addMessage(msg.content, msg.role);
                        });
                        addMessage(`Loaded conversation from ${new Date(data.payload.startedAt).toLocaleString()}`, 'system');
                    }
                    toggleHistoryView(false); // Switch back to chat
                    break;

                case 'history_cleared':
                case 'new_conversation_created':
                    // Clear UI
                    state.currentConversationId = data.payload?.id || null;
                    elements.chatMessages.innerHTML = `
                        <div class="message system">
                            <div class="message-content">
                                <p><strong>Chat cleared.</strong> Start fresh!</p>
                            </div>
                        </div>
                    `;
                    toggleHistoryView(false);
                    if (data.type === 'new_conversation_created') {
                        addMessage('Started a new conversation.', 'system');
                    }
                    // Refresh list if open
                    loadHistoryList();
                    break;

                case 'conversation_deleted':
                    if (data.success) {
                        // If we deleted the current conversation, clear the chat view
                        // MS-0030: Don't auto-close history view - let user see deletion completed
                        if (state.currentConversationId === data.id) {
                            state.currentConversationId = null;
                            elements.chatMessages.innerHTML = '';
                            addMessage('Conversation deleted. Start a new chat.', 'system');
                        }
                        // MS-0029: Remove from UI immediately, don't reload list (which can show stale/new empty convos)
                        const item = document.querySelector(`.history-item[data-id="${data.id}"]`);
                        if (item) item.remove();
                        // Update the list display if now empty
                        if (elements.historyList && elements.historyList.children.length === 0) {
                            elements.historyList.innerHTML = '<div class="muted">No recent conversations.</div>';
                        }
                    }
                    break;

                case 'protocol_warning':
                    // Display protocol violation warning
                    addMessage(`⚠️ ${data.message || 'Protocol violation detected'}`, 'system');
                    if (data.details) {
                        debugLog('Protocol violation details:', data.details);
                    }
                    break;

                case 'files_changed':
                    if (data.project && state.currentProject?.name === data.project) {
                        refreshFileTreeIfChanged();
                        if (data.path && data.path.includes('.studio\\conversations')) {
                            if (elements.historyView && !elements.historyView.classList.contains('hidden')) {
                                loadHistoryList();
                            }
                        }
                    }
                    break;

                case 'pong':
                    debugLog('Pong received');
                    break;
            }
        } catch (err) {
            console.error('Failed to parse message:', err);
        }
    };

    state.ws.onclose = (event) => {
        const savedProvider = localStorage.getItem('vanilla_provider') || 'default';
        const reason = event.wasClean ? 'clean close' : 'connection lost';
        debugLog(`WebSocket disconnected (${reason}, code: ${event.code})`);

        // Update status indicator with disconnect info
        const statusEl = document.getElementById('aiStatus');
        if (statusEl) {
            statusEl.classList.remove('online');
            statusEl.classList.remove('busy');
            statusEl.title = `Disconnected from ${savedProvider} - reconnecting...`;
        }

        // MS-0018: Reset queue state to prevent stuck queue after disconnect
        state.isProcessingRequest = false;

        // Reconnect after delay - server may have restarted
        console.log(`[MS-0025] Will reconnect to ${savedProvider} in 3 seconds...`);
        setTimeout(connectWebSocket, 3000);
    };

    state.ws.onerror = (err) => {
        console.error('WebSocket error:', err);
        const statusEl = document.getElementById('aiStatus');
        if (statusEl) {
            statusEl.title = 'Connection error - check console for details';
        }
    };
}

