/**
 * app-pending.js - Client-side Pending Changes Manager
 * 
 * Handles UI for AI-initiated file changes that can be accepted/rejected.
 * Works with IndexedDB (app-db.js) and server API.
 * 
 * Part of MS-0028: Change Tracking System - WebSocket Events & UI Integration
 */

const VanillaPending = (function () {
    'use strict';

    // In-memory cache of pending changes (synced from server)
    const pendingFiles = new Map(); // filePath -> changeInfo

    /**
     * Initialize the pending changes system
     */
    async function init() {
        // Initialize IndexedDB first
        if (typeof VanillaDB !== 'undefined') {
            await VanillaDB.init();
        }

        // Load pending changes from server for current project
        const project = window.VanillaApp?.state?.currentProject;
        if (project) {
            await loadPendingFromServer(project);
        }

        console.log('[VanillaPending] Initialized');
    }

    /**
     * Load pending changes from server
     * @param {string} projectName 
     */
    async function loadPendingFromServer(projectName) {
        try {
            const response = await fetch(`/api/projects/${projectName}/pending`);
            if (!response.ok) return;

            const data = await response.json();
            pendingFiles.clear();

            for (const change of data.pending || []) {
                pendingFiles.set(change.filePath, change);
            }

            updateUI();
            console.log(`[VanillaPending] Loaded ${pendingFiles.size} pending changes`);
        } catch (err) {
            console.warn('[VanillaPending] Failed to load pending changes:', err.message);
        }
    }

    /**
     * Handle WebSocket file_pending event
     * @param {object} data - { changeId, filePath, action, projectName }
     */
    function handleFilePending(data) {
        console.log(`[VanillaPending] File pending: ${data.filePath} (${data.action})`);

        pendingFiles.set(data.filePath, {
            changeId: data.changeId,
            filePath: data.filePath,
            action: data.action,
            changedAt: Date.now()
        });

        // Store in IndexedDB for persistence
        if (typeof VanillaDB !== 'undefined' && VanillaDB.isAvailable()) {
            VanillaDB.fileSnapshots.add({
                changeId: data.changeId,
                projectName: data.projectName,
                filePath: data.filePath,
                timestamp: Date.now(),
                source: 'ai',
                status: 'pending'
            }).catch(err => console.warn('[VanillaPending] IndexedDB error:', err));
        }

        updateUI();
        showPendingNotification(data);
    }

    /**
     * Accept a pending change
     * @param {string} filePath 
     */
    async function acceptChange(filePath) {
        const project = window.VanillaApp?.state?.currentProject;
        if (!project?.name) return false;

        try {
            const response = await fetch(`/api/projects/${project.name}/pending/accept`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filePath })
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to accept change');
            }

            const data = await response.json();

            // Remove from local cache
            const change = pendingFiles.get(filePath);
            pendingFiles.delete(filePath);

            // Update IndexedDB
            if (change?.changeId && typeof VanillaDB !== 'undefined' && VanillaDB.isAvailable()) {
                VanillaDB.fileSnapshots.updateStatus(change.changeId, 'accepted')
                    .catch(err => console.warn('[VanillaPending] IndexedDB error:', err));
            }

            updateUI();
            showNotification(`Accepted: ${filePath}`, 'success');

            return true;
        } catch (err) {
            console.error('[VanillaPending] Accept error:', err);
            showNotification(`Error: ${err.message}`, 'error');
            return false;
        }
    }

    /**
     * Reject a pending change (revert to original)
     * @param {string} filePath 
     */
    async function rejectChange(filePath) {
        const project = window.VanillaApp?.state?.currentProject;
        if (!project?.name) return false;

        try {
            const response = await fetch(`/api/projects/${project.name}/pending/reject`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filePath })
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to reject change');
            }

            const data = await response.json();

            // Remove from local cache
            const change = pendingFiles.get(filePath);
            pendingFiles.delete(filePath);

            // Update IndexedDB
            if (change?.changeId && typeof VanillaDB !== 'undefined' && VanillaDB.isAvailable()) {
                VanillaDB.fileSnapshots.updateStatus(change.changeId, 'rejected')
                    .catch(err => console.warn('[VanillaPending] IndexedDB error:', err));
            }

            updateUI();
            showNotification(`Reverted: ${filePath}`, 'info');

            // Reload the file in editor if it's open
            if (typeof window.VanillaFiles !== 'undefined') {
                window.VanillaFiles.reloadFile(filePath);
            }

            return true;
        } catch (err) {
            console.error('[VanillaPending] Reject error:', err);
            showNotification(`Error: ${err.message}`, 'error');
            return false;
        }
    }

    /**
     * Accept all pending changes
     */
    async function acceptAll() {
        const project = window.VanillaApp?.state?.currentProject;
        if (!project?.name) return false;

        try {
            const response = await fetch(`/api/projects/${project.name}/pending/accept-all`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to accept changes');
            }

            const data = await response.json();
            pendingFiles.clear();
            updateUI();
            showNotification(`Accepted ${data.count} changes`, 'success');

            return true;
        } catch (err) {
            console.error('[VanillaPending] Accept all error:', err);
            showNotification(`Error: ${err.message}`, 'error');
            return false;
        }
    }

    /**
     * Reject all pending changes (revert all)
     */
    async function rejectAll() {
        const project = window.VanillaApp?.state?.currentProject;
        if (!project?.name) return false;

        // Confirm before rejecting all
        if (!confirm('Revert all AI changes? This will restore original file contents.')) {
            return false;
        }

        try {
            const response = await fetch(`/api/projects/${project.name}/pending/reject-all`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to reject changes');
            }

            const data = await response.json();
            const count = data.count;
            pendingFiles.clear();
            updateUI();
            showNotification(`Reverted ${count} changes`, 'info');

            // Reload file tree
            if (typeof window.VanillaFiles !== 'undefined') {
                window.VanillaFiles.loadProjectFiles(project.name);
            }

            return true;
        } catch (err) {
            console.error('[VanillaPending] Reject all error:', err);
            showNotification(`Error: ${err.message}`, 'error');
            return false;
        }
    }

    /**
     * Check if a file has pending changes
     * @param {string} filePath 
     * @returns {boolean}
     */
    function hasPending(filePath) {
        return pendingFiles.has(filePath);
    }

    /**
     * Get pending change info for a file
     * @param {string} filePath 
     * @returns {object|null}
     */
    function getPending(filePath) {
        return pendingFiles.get(filePath) || null;
    }

    /**
     * Get count of pending changes
     * @returns {number}
     */
    function getCount() {
        return pendingFiles.size;
    }

    /**
     * Get all pending files
     * @returns {Array}
     */
    function getAllPending() {
        return Array.from(pendingFiles.values());
    }

    /**
     * Update UI elements to reflect pending state
     */
    function updateUI() {
        // Update file tree badges
        updateFileTreeBadges();

        // Update file tabs badges
        updateFileTabsBadges();

        // Update pending changes panel
        updatePendingPanel();

        // MS-0030: Update pending changes bar above chat input
        updatePendingBar();
    }

    /**
     * Update file tree with pending badges
     */
    function updateFileTreeBadges() {
        const fileTree = document.getElementById('file-list');
        if (!fileTree) return;

        // Remove existing badges
        fileTree.querySelectorAll('.pending-badge').forEach(b => b.remove());

        // Add badges for pending files
        for (const [filePath, change] of pendingFiles) {
            const fileItem = fileTree.querySelector(`[data-path="${filePath}"]`);
            if (fileItem) {
                const badge = document.createElement('span');
                badge.className = 'pending-badge';
                badge.title = `AI change pending (${change.action})`;
                badge.textContent = '●';
                fileItem.querySelector('.file-name')?.appendChild(badge);
            }
        }
    }

    /**
     * Update file tabs with pending badges
     */
    function updateFileTabsBadges() {
        const tabContainer = document.getElementById('file-tabs');
        if (!tabContainer) return;

        // Remove existing badges
        tabContainer.querySelectorAll('.pending-badge').forEach(b => b.remove());

        // Add badges for pending files
        for (const [filePath] of pendingFiles) {
            const tab = tabContainer.querySelector(`[data-path="${filePath}"]`);
            if (tab) {
                const badge = document.createElement('span');
                badge.className = 'pending-badge tab-pending';
                badge.title = 'AI change pending - Click to accept/reject';
                badge.textContent = '●';
                tab.insertBefore(badge, tab.querySelector('.tab-close'));
            }
        }
    }

    /**
     * Update the pending changes panel (if it exists)
     */
    function updatePendingPanel() {
        const panel = document.getElementById('pending-panel');
        if (!panel) return;

        const count = pendingFiles.size;
        const header = panel.querySelector('.pending-header-count');
        if (header) {
            header.textContent = count;
        }

        const list = panel.querySelector('.pending-list');
        if (!list) return;

        list.innerHTML = '';

        if (count === 0) {
            list.innerHTML = '<div class="pending-empty">No pending changes</div>';
            return;
        }

        for (const [filePath, change] of pendingFiles) {
            const item = document.createElement('div');
            item.className = 'pending-item';
            item.innerHTML = `
                <span class="pending-file">${filePath}</span>
                <span class="pending-action">${change.action}</span>
                <div class="pending-buttons">
                    <button class="pending-accept" data-path="${filePath}" title="Accept">✓</button>
                    <button class="pending-reject" data-path="${filePath}" title="Reject">✗</button>
                </div>
            `;
            list.appendChild(item);
        }

        // Add click handlers
        list.querySelectorAll('.pending-accept').forEach(btn => {
            btn.onclick = () => acceptChange(btn.dataset.path);
        });
        list.querySelectorAll('.pending-reject').forEach(btn => {
            btn.onclick = () => rejectChange(btn.dataset.path);
        });
    }

    /**
     * MS-0030: Update the pending changes bar (above chat input)
     */
    function updatePendingBar() {
        const bar = document.getElementById('pendingChangesBar');
        const countEl = document.getElementById('pendingFileCount');
        const statsEl = document.getElementById('pendingStats');
        const fileList = document.getElementById('pendingFileList');

        if (!bar) return;

        const count = pendingFiles.size;

        if (count === 0) {
            bar.classList.add('hidden');
            bar.classList.remove('expanded');
            return;
        }

        // Show the bar
        bar.classList.remove('hidden');

        // Update count
        if (countEl) {
            countEl.textContent = count;
        }

        // Calculate line stats (placeholder - would need real diff data)
        if (statsEl) {
            // For now, just leave stats empty - would need API support for line counts
            statsEl.innerHTML = '';
        }

        // Update file list
        if (fileList) {
            fileList.innerHTML = '';

            for (const [filePath, change] of pendingFiles) {
                const item = document.createElement('div');
                item.className = 'pending-file-item';
                item.innerHTML = `
                    <span class="pending-file-name" data-path="${filePath}" title="${filePath}">${filePath}</span>
                    <span class="pending-file-badge ${change.isNewFile ? 'new' : ''}">${change.isNewFile ? 'NEW' : 'MODIFIED'}</span>
                    <div class="pending-file-actions">
                        <button class="btn-file-undo" data-path="${filePath}" title="Undo">↩</button>
                        <button class="btn-file-open" data-path="${filePath}" title="Open">→</button>
                    </div>
                `;
                fileList.appendChild(item);
            }

            // Add click handlers
            fileList.querySelectorAll('.pending-file-name').forEach(el => {
                el.onclick = () => openPendingFile(el.dataset.path);
            });
            fileList.querySelectorAll('.btn-file-undo').forEach(btn => {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    rejectChange(btn.dataset.path);
                };
            });
            fileList.querySelectorAll('.btn-file-open').forEach(btn => {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    openPendingFile(btn.dataset.path);
                };
            });
        }
    }

    /**
     * MS-0030: Open a pending file for review
     */
    function openPendingFile(filePath) {
        // Use existing file open mechanism
        if (typeof openFileTab === 'function') {
            openFileTab(filePath, filePath.split('/').pop(), { mode: 'edit' });
        }
    }

    /**
     * MS-0030: Initialize pending bar UI event handlers
     */
    function initPendingBarUI() {
        const bar = document.getElementById('pendingChangesBar');
        const header = document.getElementById('pendingBarHeader');
        const toggleBtn = document.getElementById('pendingToggleBtn');
        const undoAllBtn = document.getElementById('pendingUndoAllBtn');
        const reviewBtn = document.getElementById('pendingReviewBtn');
        const fileList = document.getElementById('pendingFileList');

        // Toggle file list on header click
        if (header && fileList && bar) {
            toggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                fileList.classList.toggle('hidden');
                bar.classList.toggle('expanded', !fileList.classList.contains('hidden'));
            });

            header.addEventListener('click', () => {
                fileList.classList.toggle('hidden');
                bar.classList.toggle('expanded', !fileList.classList.contains('hidden'));
            });
        }

        // Undo all button
        if (undoAllBtn) {
            undoAllBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                rejectAll();
            });
        }

        // Review button - open first pending file
        if (reviewBtn) {
            reviewBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const firstFile = pendingFiles.keys().next().value;
                if (firstFile) {
                    openPendingFile(firstFile);
                }
            });
        }
    }

    /**
     * Show a notification for a new pending change
     * @param {object} data 
     */
    function showPendingNotification(data) {
        // Use existing notification system if available
        if (typeof window.VanillaApp?.showNotification === 'function') {
            window.VanillaApp.showNotification(
                `AI ${data.action} file: ${data.filePath}`,
                'info'
            );
        }
    }

    /**
     * Show a notification
     * @param {string} message 
     * @param {string} type 
     */
    function showNotification(message, type = 'info') {
        if (typeof window.VanillaApp?.showNotification === 'function') {
            window.VanillaApp.showNotification(message, type);
        } else {
            console.log(`[${type}] ${message}`);
        }
    }

    // Public API
    return {
        init,
        loadPendingFromServer,
        handleFilePending,
        acceptChange,
        rejectChange,
        acceptAll,
        rejectAll,
        hasPending,
        getPending,
        getCount,
        getAllPending,
        updateUI,
        initPendingBarUI  // MS-0030
    };
})();

// Export for global access
window.VanillaPending = VanillaPending;

// MS-0030: Initialize pending bar UI when DOM ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => VanillaPending.initPendingBarUI());
} else {
    VanillaPending.initPendingBarUI();
}
