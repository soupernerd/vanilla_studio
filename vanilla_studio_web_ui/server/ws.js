/**
 * WebSocket Handler - Vanilla Chat
 * 
 * Stripped down to essentials:
 * - Connect to AI provider
 * - Stream responses
 * - Manage conversations
 */

const { WebSocketServer } = require('ws');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const projects = require('./services/projects');
const aiProvider = require('./services/ai-provider');
const conversations = require('./services/conversations');
// MS-0028: Import pending changes for WebSocket events
const pendingChanges = require('./services/pending-changes');

function getProviderConversation() {
    return aiProvider.getProvider();
}

function parseDataUrl(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) return null;
    return { mediaType: match[1], data: match[2] };
}

function buildContentWithImages(text, images = []) {
    const blocks = [];
    const trimmedText = typeof text === 'string' ? text.trim() : '';

    if (trimmedText) {
        blocks.push({ type: 'text', text: trimmedText });
    }

    images.forEach(img => {
        const parsed = parseDataUrl(img?.dataUrl);
        if (!parsed) return;
        blocks.push({
            type: 'image',
            source: {
                type: 'base64',
                media_type: parsed.mediaType,
                data: parsed.data
            }
        });
    });

    return blocks.length > 0 ? blocks : text;
}

function setupWebSocket() {
    const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
    const watchers = new Map();

    const stopWatcher = (ws) => {
        const watcher = watchers.get(ws);
        if (watcher) {
            try {
                watcher.close();
            } catch (err) {
                console.warn('Failed to close watcher:', err.message);
            }
            watchers.delete(ws);
        }
    };

    const startWatcher = (ws, projectName) => {
        if (!projectName) return;
        const projectPath = path.join(config.PROJECTS_ROOT, projectName);
        if (!fs.existsSync(projectPath)) return;
        stopWatcher(ws);
        try {
            const watcher = fs.watch(projectPath, { recursive: true }, (eventType, filename) => {
                if (ws.readyState !== 1) return;
                ws.send(JSON.stringify({
                    type: 'files_changed',
                    project: projectName,
                    path: filename || ''
                }));
            });
            watchers.set(ws, watcher);
        } catch (err) {
            console.warn('Watcher error:', err.message);
        }
    };

    wss.on('connection', (ws) => {
        console.log('WebSocket client connected');

        ws.currentProject = null;

        ws.on('error', (err) => {
            console.error('WebSocket client error:', err.message);
        });

        ws.on('message', async (data) => {
            try {
                const message = JSON.parse(data);
                console.log('Received:', message.type);

                switch (message.type) {
                    case 'ping':
                        ws.send(JSON.stringify({ type: 'pong' }));
                        break;

                    case 'chat':
                        await handleChatMessage(ws, message);
                        break;

                    case 'clear_history':
                        const newConv = conversations.createConversation(message.project);
                        getProviderConversation().setActiveConversation(ws, newConv);
                        ws.send(JSON.stringify({
                            type: 'history_cleared',
                            message: 'Started new conversation'
                        }));
                        break;

                    case 'new_conversation':
                        const brandNewConv = conversations.createConversation(message.project);
                        getProviderConversation().setActiveConversation(ws, brandNewConv);
                        ws.send(JSON.stringify({
                            type: 'new_conversation_created',
                            payload: brandNewConv
                        }));
                        break;

                    case 'get_history':
                        if (message.project) {
                            const list = conversations.listConversations(message.project);
                            ws.send(JSON.stringify({
                                type: 'history_list',
                                payload: list
                            }));
                        }
                        break;

                    case 'load_conversation':
                        if (message.project && message.id) {
                            const conv = conversations.loadConversation(message.project, message.id);
                            if (conv) {
                                getProviderConversation().setActiveConversation(ws, conv);
                                ws.send(JSON.stringify({
                                    type: 'conversation_loaded',
                                    payload: conv
                                }));
                            }
                        }
                        break;

                    case 'delete_conversation':
                        if (message.project && message.id) {
                            const deleted = conversations.deleteConversation(message.project, message.id);

                            // VAN-0035: Clear in-memory state but DON'T create new conversation
                            // Let user start typing to create one organically
                            const activeConv = getProviderConversation().getActiveConversation?.(ws, message.project);
                            if (activeConv && activeConv.id === message.id) {
                                getProviderConversation().setActiveConversation(ws, null);
                                console.log(`Cleared in-memory state for deleted conversation ${message.id}`);
                            }

                            ws.send(JSON.stringify({
                                type: 'conversation_deleted',
                                id: message.id,
                                success: deleted
                            }));
                        }
                        break;

                    case 'watch_project':
                        if (message.project) {
                            startWatcher(ws, message.project);
                        }
                        break;

                    // VAN-0034: Tool approval responses are handled by anthropic-tools.js listener
                    case 'tool_approval_response':
                        // Handled by waitForApproval() listener in anthropic-tools.js
                        console.log(`[Tool Approval] Received: approved=${message.approved}`);
                        break;

                    // ============================================================
                    // MS-0028: Pending Changes WebSocket Events
                    // ============================================================

                    case 'get_pending_changes':
                        if (message.project) {
                            try {
                                const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
                                const pending = await pendingManager.getPending(message.project);
                                ws.send(JSON.stringify({
                                    type: 'pending_changes_list',
                                    project: message.project,
                                    count: pending.length,
                                    changes: pending.map(p => ({
                                        changeId: p.changeId,
                                        filePath: p.filePath,
                                        changedAt: p.changedAt,
                                        source: p.source,
                                        isNewFile: p.isNewFile
                                    }))
                                }));
                            } catch (err) {
                                ws.send(JSON.stringify({
                                    type: 'error',
                                    message: `Failed to get pending changes: ${err.message}`
                                }));
                            }
                        }
                        break;

                    case 'accept_change':
                        if (message.project && (message.filePath || message.changeId)) {
                            try {
                                const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
                                let result;

                                if (message.changeId) {
                                    result = await pendingManager.acceptByChangeId(message.changeId);
                                } else {
                                    result = await pendingManager.accept(message.project, message.filePath);
                                }

                                ws.send(JSON.stringify({
                                    type: 'change_accepted',
                                    project: message.project,
                                    filePath: result?.filePath,
                                    changeId: result?.changeId,
                                    success: !!result
                                }));
                            } catch (err) {
                                ws.send(JSON.stringify({
                                    type: 'error',
                                    message: `Failed to accept change: ${err.message}`
                                }));
                            }
                        }
                        break;

                    case 'reject_change':
                        if (message.project && (message.filePath || message.changeId)) {
                            try {
                                const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
                                let result;

                                if (message.changeId) {
                                    result = await pendingManager.rejectByChangeId(message.changeId);
                                } else {
                                    result = await pendingManager.reject(message.project, message.filePath);
                                }

                                ws.send(JSON.stringify({
                                    type: 'change_rejected',
                                    project: message.project,
                                    filePath: result?.filePath,
                                    changeId: result?.changeId,
                                    success: !!result
                                }));

                                // Also notify about file change since content was reverted
                                if (result) {
                                    ws.send(JSON.stringify({
                                        type: 'files_changed',
                                        project: message.project,
                                        path: result.filePath
                                    }));
                                }
                            } catch (err) {
                                ws.send(JSON.stringify({
                                    type: 'error',
                                    message: `Failed to reject change: ${err.message}`
                                }));
                            }
                        }
                        break;

                    case 'accept_all_changes':
                        if (message.project) {
                            try {
                                const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
                                const results = await pendingManager.acceptAll(message.project);

                                ws.send(JSON.stringify({
                                    type: 'all_changes_accepted',
                                    project: message.project,
                                    count: results.length,
                                    files: results.map(r => r.filePath)
                                }));
                            } catch (err) {
                                ws.send(JSON.stringify({
                                    type: 'error',
                                    message: `Failed to accept all changes: ${err.message}`
                                }));
                            }
                        }
                        break;

                    case 'reject_all_changes':
                        if (message.project) {
                            try {
                                const pendingManager = pendingChanges.getInstance(config.PROJECTS_ROOT);
                                const results = await pendingManager.rejectAll(message.project);

                                ws.send(JSON.stringify({
                                    type: 'all_changes_rejected',
                                    project: message.project,
                                    count: results.length,
                                    files: results.map(r => r.filePath)
                                }));

                                // Notify about file changes
                                for (const result of results) {
                                    ws.send(JSON.stringify({
                                        type: 'files_changed',
                                        project: message.project,
                                        path: result.filePath
                                    }));
                                }
                            } catch (err) {
                                ws.send(JSON.stringify({
                                    type: 'error',
                                    message: `Failed to reject all changes: ${err.message}`
                                }));
                            }
                        }
                        break;

                    default:
                        ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
                }
            } catch (err) {
                console.error('WebSocket error:', err);
                ws.send(JSON.stringify({ type: 'error', message: err.message }));
            }
        });

        ws.on('close', (code, reason) => {
            console.log('WebSocket client disconnected', code, reason ? reason.toString() : '');
            stopWatcher(ws);
        });
    });
    return wss;
}

/**
 * Handle chat messages - VANILLA VERSION
 * Just sends to AI and streams response back
 */
async function handleChatMessage(ws, message) {
    const { project, message: userMessage, newChat, contextFiles, images, autoContinue, turnId } = message;
    const providerName = aiProvider.getCurrentProvider();
    const hasImages = Array.isArray(images) && images.length > 0;

    // Validate project name
    if (project === 'undefined' || project === 'null') {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid project context' }));
        return;
    }

    // Handle auto-continue duplicate prevention
    if (autoContinue && turnId) {
        const prevTurnId = ws._lastTurnId;
        if (prevTurnId === turnId) {
            console.log(`Duplicate auto-continue detected for turn ${turnId}, ignoring`);
            return;
        }
        ws._lastTurnId = turnId;
        console.log(`[Auto-continue] Turn ID: ${turnId}`);
    }

    if (hasImages && providerName !== 'anthropic') {
        ws.send(JSON.stringify({
            type: 'chat_error',
            content: 'Image input is currently supported only for Anthropic.'
        }));
        return;
    }

    // Handle new chat request
    if (newChat && project) {
        console.log(`New chat requested for ${project}`);
        const freshConv = conversations.createConversation(project);
        getProviderConversation().setActiveConversation(ws, freshConv);
        ws.currentProject = project;
        // Send conversation ID to client so it can track current conversation
        ws.send(JSON.stringify({
            type: 'conversation_started',
            conversationId: freshConv.id
        }));
    } else if (project !== ws.currentProject) {
        // Project switched
        if (ws.currentProject !== null) {
            console.log(`Project switched from ${ws.currentProject} to ${project}`);
            // VAN-0025: Clear history WITH the NEW project name so we create a proper conversation
            getProviderConversation().clearHistory(ws, project);
        }
        ws.currentProject = project;
        // VAN-0003: Also send conversation ID for resumed conversations
        // so client can track which conversation is active
        const activeConv = getProviderConversation().getActiveConversation
            ? getProviderConversation().getActiveConversation(ws, project)
            : null;
        if (activeConv?.id) {
            ws.send(JSON.stringify({
                type: 'conversation_started',
                conversationId: activeConv.id
            }));
        }
    } else if (project && !ws._sentConversationId) {
        // VAN-0003: First message in session - ensure client has conversation ID
        const activeConv = getProviderConversation().getActiveConversation
            ? getProviderConversation().getActiveConversation(ws, project)
            : null;
        if (activeConv?.id) {
            ws.send(JSON.stringify({
                type: 'conversation_started',
                conversationId: activeConv.id
            }));
            ws._sentConversationId = true;
        }
    }

    // Get project context if project selected
    let projectContext = '';
    if (project) {
        const contextResult = projects.getProjectContext(project);
        projectContext = contextResult.text || '';
    }

    // Include open file context when provided
    if (Array.isArray(contextFiles) && contextFiles.length > 0) {
        const openFilesBlock = contextFiles.map(file => {
            const header = `--- ${file.path || 'unknown'} ---`;
            const content = file.content || '';
            return `${header}\n${content}`;
        }).join('\n\n');
        projectContext += `\n\n=== OPEN FILES ===\n${openFilesBlock}\n=== END OPEN FILES ===`;
    }

    let userContent = hasImages
        ? buildContentWithImages(userMessage, images)
        : userMessage;
    if (autoContinue) {
        const autoNote = 'System: The requested file was already loaded. Do not ask for confirmation; provide the audit based on the provided file content.';
        userContent = `${autoNote}\n\n${userMessage}`;
    }

    // Stream response from AI provider
    await aiProvider.streamResponse(
        userContent,
        ws,
        {
            projectContext: projectContext,
            projectName: project
        }
    );
}

module.exports = setupWebSocket;
