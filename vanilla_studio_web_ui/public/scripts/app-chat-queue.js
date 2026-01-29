/**
 * MS-0018: Request Queue for Chat Messages
 * 
 * This module provides request queuing to serialize concurrent chat messages
 * and prevent race conditions in tool execution.
 * 
 * Usage:
 * 1. In sendMessage(), replace state.ws.send(payload) with queueChatMessage(payload)
 * 2. In chat_end handler, call processNextChatRequest() after cleanup
 */

/**
 * Queue a chat message to be sent when ready
 * @param {string} payload - JSON stringified message payload
 */
function queueChatMessage(payload) {
    if (!state.requestQueue) state.requestQueue = [];
    state.requestQueue.push(payload);
    debugLog(`[Request Queue] Added request. Queue length: ${state.requestQueue.length}`);
    processNextChatRequest();
}

/**
 * Process the next queued request if not already processing
 */
function processNextChatRequest() {
    // If already processing or queue empty, do nothing
    if (state.isProcessingRequest || !state.requestQueue || state.requestQueue.length === 0) {
        debugLog('[Request Queue] Skipping - already processing or queue empty');
        return;
    }

    // If WebSocket not ready, move requests to messageQueue
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
        debugLog('[Request Queue] WebSocket not ready, moving to messageQueue...');
        if (!state.messageQueue) state.messageQueue = [];
        while (state.requestQueue.length > 0) {
            state.messageQueue.push(state.requestQueue.shift());
        }
        if (!state.ws || state.ws.readyState === WebSocket.CLOSED) {
            connectWebSocket();
        }
        return;
    }

    // Mark as processing and send next request
    state.isProcessingRequest = true;
    const payload = state.requestQueue.shift();
    debugLog(`[Request Queue] Processing request. Remaining in queue: ${state.requestQueue.length}`);
    state.ws.send(payload);
}

/**
 * Mark current request as complete and process next in queue
 * Call this in the chat_end handler after response is finalized
 */
function markRequestComplete() {
    debugLog('[Request Queue] Request complete');
    state.isProcessingRequest = false;
    processNextChatRequest();
}

// INTEGRATION INSTRUCTIONS:
//
// 1. In app-chat.js sendMessage() function (around line 544):
//    REPLACE:
//      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
//          state.ws.send(payload);
//      }
//    WITH:
//      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
//          queueChatMessage(payload);
//      }
//
// 2. In app-chat.js chat_end handler (around line 930):
//    ADD after hideThinking():
//      markRequestComplete();
