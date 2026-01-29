/**
 * app-db.js - IndexedDB Foundation for Change Tracking System
 * 
 * Provides persistent client-side storage for:
 * - editorHistory: Per-file undo/redo stacks (survives page refresh)
 * - fileSnapshots: AI change snapshots for accept/reject workflow
 * - operationLog: Audit trail of all file operations
 * 
 * Part of MS-0026: Change Tracking System - IndexedDB Foundation
 */

const VanillaDB = (function() {
    'use strict';

    const DB_NAME = 'vanilla_studio';
    const DB_VERSION = 1;
    
    let db = null;
    let initPromise = null;

    // Store definitions
    const STORES = {
        EDITOR_HISTORY: 'editorHistory',
        FILE_SNAPSHOTS: 'fileSnapshots',
        OPERATION_LOG: 'operationLog'
    };

    /**
     * Initialize the database connection
     * @returns {Promise<IDBDatabase>}
     */
    function init() {
        if (initPromise) return initPromise;

        initPromise = new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                console.warn('[VanillaDB] IndexedDB not supported, falling back to memory-only mode');
                resolve(null);
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = (event) => {
                console.error('[VanillaDB] Failed to open database:', event.target.error);
                reject(event.target.error);
            };

            request.onsuccess = (event) => {
                db = event.target.result;
                console.log('[VanillaDB] Database opened successfully');
                
                // Handle connection errors
                db.onerror = (event) => {
                    console.error('[VanillaDB] Database error:', event.target.error);
                };

                resolve(db);
            };

            request.onupgradeneeded = (event) => {
                const database = event.target.result;
                console.log('[VanillaDB] Upgrading database schema...');

                // editorHistory: Per-file undo/redo state
                // Key: filePath (unique per project+file combination)
                if (!database.objectStoreNames.contains(STORES.EDITOR_HISTORY)) {
                    const editorStore = database.createObjectStore(STORES.EDITOR_HISTORY, { 
                        keyPath: 'id' 
                    });
                    editorStore.createIndex('projectFile', ['projectName', 'filePath'], { unique: true });
                    editorStore.createIndex('lastSaved', 'lastSaved', { unique: false });
                }

                // fileSnapshots: AI change snapshots for accept/reject
                // Auto-incrementing ID, indexed by changeId and filePath
                if (!database.objectStoreNames.contains(STORES.FILE_SNAPSHOTS)) {
                    const snapshotStore = database.createObjectStore(STORES.FILE_SNAPSHOTS, { 
                        keyPath: 'id', 
                        autoIncrement: true 
                    });
                    snapshotStore.createIndex('changeId', 'changeId', { unique: true });
                    snapshotStore.createIndex('projectFile', ['projectName', 'filePath'], { unique: false });
                    snapshotStore.createIndex('status', 'status', { unique: false });
                    snapshotStore.createIndex('timestamp', 'timestamp', { unique: false });
                }

                // operationLog: Audit trail of all operations
                if (!database.objectStoreNames.contains(STORES.OPERATION_LOG)) {
                    const logStore = database.createObjectStore(STORES.OPERATION_LOG, { 
                        keyPath: 'id', 
                        autoIncrement: true 
                    });
                    logStore.createIndex('timestamp', 'timestamp', { unique: false });
                    logStore.createIndex('projectFile', ['projectName', 'filePath'], { unique: false });
                    logStore.createIndex('source', 'source', { unique: false });
                    logStore.createIndex('type', 'type', { unique: false });
                }

                console.log('[VanillaDB] Schema upgrade complete');
            };
        });

        return initPromise;
    }

    /**
     * Get a transaction for the specified stores
     * @param {string|string[]} storeNames - Store name(s)
     * @param {string} mode - 'readonly' or 'readwrite'
     * @returns {IDBTransaction}
     */
    function getTransaction(storeNames, mode = 'readonly') {
        if (!db) throw new Error('Database not initialized');
        return db.transaction(storeNames, mode);
    }

    // ============================================================
    // EDITOR HISTORY (for undo/redo persistence)
    // ============================================================

    const editorHistory = {
        /**
         * Save editor history for a file
         * @param {string} projectName 
         * @param {string} filePath 
         * @param {object} historyData - { undoStack, redoStack, cursorPosition }
         */
        async save(projectName, filePath, historyData) {
            if (!db) return null;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.EDITOR_HISTORY, 'readwrite');
                const store = tx.objectStore(STORES.EDITOR_HISTORY);
                
                const record = {
                    id: `${projectName}:${filePath}`,
                    projectName,
                    filePath,
                    undoStack: historyData.undoStack || [],
                    redoStack: historyData.redoStack || [],
                    cursorPosition: historyData.cursorPosition || null,
                    content: historyData.content || '',
                    lastSaved: Date.now()
                };

                const request = store.put(record);
                request.onsuccess = () => resolve(record);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Load editor history for a file
         * @param {string} projectName 
         * @param {string} filePath 
         * @returns {Promise<object|null>}
         */
        async load(projectName, filePath) {
            if (!db) return null;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.EDITOR_HISTORY, 'readonly');
                const store = tx.objectStore(STORES.EDITOR_HISTORY);
                const request = store.get(`${projectName}:${filePath}`);
                
                request.onsuccess = () => resolve(request.result || null);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Delete editor history for a file
         * @param {string} projectName 
         * @param {string} filePath 
         */
        async delete(projectName, filePath) {
            if (!db) return;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.EDITOR_HISTORY, 'readwrite');
                const store = tx.objectStore(STORES.EDITOR_HISTORY);
                const request = store.delete(`${projectName}:${filePath}`);
                
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Clear all history older than specified age
         * @param {number} maxAgeMs - Maximum age in milliseconds
         */
        async prune(maxAgeMs = 24 * 60 * 60 * 1000) {
            if (!db) return;
            
            const cutoff = Date.now() - maxAgeMs;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.EDITOR_HISTORY, 'readwrite');
                const store = tx.objectStore(STORES.EDITOR_HISTORY);
                const index = store.index('lastSaved');
                const range = IDBKeyRange.upperBound(cutoff);
                
                const request = index.openCursor(range);
                let deleted = 0;
                
                request.onsuccess = (event) => {
                    const cursor = event.target.result;
                    if (cursor) {
                        cursor.delete();
                        deleted++;
                        cursor.continue();
                    } else {
                        console.log(`[VanillaDB] Pruned ${deleted} old editor history entries`);
                        resolve(deleted);
                    }
                };
                request.onerror = () => reject(request.error);
            });
        }
    };

    // ============================================================
    // FILE SNAPSHOTS (for AI accept/reject)
    // ============================================================

    const fileSnapshots = {
        /**
         * Record a new file snapshot (AI change pending)
         * @param {object} snapshot
         * @returns {Promise<number>} - The generated ID
         */
        async add(snapshot) {
            if (!db) return null;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.FILE_SNAPSHOTS, 'readwrite');
                const store = tx.objectStore(STORES.FILE_SNAPSHOTS);
                
                const record = {
                    changeId: snapshot.changeId,
                    projectName: snapshot.projectName,
                    filePath: snapshot.filePath,
                    originalContent: snapshot.originalContent,
                    newContent: snapshot.newContent || null,
                    timestamp: snapshot.timestamp || Date.now(),
                    source: snapshot.source || 'ai',
                    status: snapshot.status || 'pending',
                    metadata: snapshot.metadata || {}
                };

                const request = store.add(record);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Get a snapshot by changeId
         * @param {string} changeId 
         * @returns {Promise<object|null>}
         */
        async getByChangeId(changeId) {
            if (!db) return null;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.FILE_SNAPSHOTS, 'readonly');
                const store = tx.objectStore(STORES.FILE_SNAPSHOTS);
                const index = store.index('changeId');
                const request = index.get(changeId);
                
                request.onsuccess = () => resolve(request.result || null);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Get all pending snapshots for a project
         * @param {string} projectName 
         * @returns {Promise<object[]>}
         */
        async getPending(projectName) {
            if (!db) return [];
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.FILE_SNAPSHOTS, 'readonly');
                const store = tx.objectStore(STORES.FILE_SNAPSHOTS);
                const index = store.index('status');
                const request = index.getAll('pending');
                
                request.onsuccess = () => {
                    const results = (request.result || [])
                        .filter(r => r.projectName === projectName);
                    resolve(results);
                };
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Get all snapshots for a specific file
         * @param {string} projectName 
         * @param {string} filePath 
         * @returns {Promise<object[]>}
         */
        async getByFile(projectName, filePath) {
            if (!db) return [];
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.FILE_SNAPSHOTS, 'readonly');
                const store = tx.objectStore(STORES.FILE_SNAPSHOTS);
                const index = store.index('projectFile');
                const request = index.getAll([projectName, filePath]);
                
                request.onsuccess = () => resolve(request.result || []);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Update snapshot status
         * @param {string} changeId 
         * @param {string} status - 'pending' | 'accepted' | 'rejected'
         */
        async updateStatus(changeId, status) {
            if (!db) return;
            
            const snapshot = await this.getByChangeId(changeId);
            if (!snapshot) return null;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.FILE_SNAPSHOTS, 'readwrite');
                const store = tx.objectStore(STORES.FILE_SNAPSHOTS);
                
                snapshot.status = status;
                snapshot.resolvedAt = Date.now();
                
                const request = store.put(snapshot);
                request.onsuccess = () => resolve(snapshot);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Delete old resolved snapshots
         * @param {number} maxAgeMs - Maximum age in milliseconds
         */
        async prune(maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
            if (!db) return;
            
            const cutoff = Date.now() - maxAgeMs;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.FILE_SNAPSHOTS, 'readwrite');
                const store = tx.objectStore(STORES.FILE_SNAPSHOTS);
                
                const request = store.openCursor();
                let deleted = 0;
                
                request.onsuccess = (event) => {
                    const cursor = event.target.result;
                    if (cursor) {
                        const record = cursor.value;
                        // Only prune resolved (non-pending) snapshots older than cutoff
                        if (record.status !== 'pending' && record.timestamp < cutoff) {
                            cursor.delete();
                            deleted++;
                        }
                        cursor.continue();
                    } else {
                        console.log(`[VanillaDB] Pruned ${deleted} old file snapshots`);
                        resolve(deleted);
                    }
                };
                request.onerror = () => reject(request.error);
            });
        }
    };

    // ============================================================
    // OPERATION LOG (audit trail)
    // ============================================================

    const operationLog = {
        /**
         * Log an operation
         * @param {object} operation
         */
        async log(operation) {
            if (!db) return null;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.OPERATION_LOG, 'readwrite');
                const store = tx.objectStore(STORES.OPERATION_LOG);
                
                const record = {
                    timestamp: Date.now(),
                    type: operation.type, // 'edit' | 'create' | 'delete' | 'rename' | 'ai_write' | 'ai_edit'
                    projectName: operation.projectName,
                    filePath: operation.filePath,
                    source: operation.source || 'user', // 'user' | 'ai'
                    details: operation.details || {}
                };

                const request = store.add(record);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Get operations for a file
         * @param {string} projectName 
         * @param {string} filePath 
         * @param {number} limit 
         * @returns {Promise<object[]>}
         */
        async getByFile(projectName, filePath, limit = 100) {
            if (!db) return [];
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.OPERATION_LOG, 'readonly');
                const store = tx.objectStore(STORES.OPERATION_LOG);
                const index = store.index('projectFile');
                const request = index.getAll([projectName, filePath]);
                
                request.onsuccess = () => {
                    const results = (request.result || [])
                        .sort((a, b) => b.timestamp - a.timestamp)
                        .slice(0, limit);
                    resolve(results);
                };
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Get recent operations for a project
         * @param {string} projectName 
         * @param {number} limit 
         * @returns {Promise<object[]>}
         */
        async getRecent(projectName, limit = 50) {
            if (!db) return [];
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.OPERATION_LOG, 'readonly');
                const store = tx.objectStore(STORES.OPERATION_LOG);
                const index = store.index('timestamp');
                
                const results = [];
                const request = index.openCursor(null, 'prev');
                
                request.onsuccess = (event) => {
                    const cursor = event.target.result;
                    if (cursor && results.length < limit) {
                        if (cursor.value.projectName === projectName) {
                            results.push(cursor.value);
                        }
                        cursor.continue();
                    } else {
                        resolve(results);
                    }
                };
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Get operations by source (user vs ai)
         * @param {string} projectName 
         * @param {string} source 
         * @param {number} limit 
         * @returns {Promise<object[]>}
         */
        async getBySource(projectName, source, limit = 50) {
            if (!db) return [];
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.OPERATION_LOG, 'readonly');
                const store = tx.objectStore(STORES.OPERATION_LOG);
                const index = store.index('source');
                const request = index.getAll(source);
                
                request.onsuccess = () => {
                    const results = (request.result || [])
                        .filter(r => r.projectName === projectName)
                        .sort((a, b) => b.timestamp - a.timestamp)
                        .slice(0, limit);
                    resolve(results);
                };
                request.onerror = () => reject(request.error);
            });
        },

        /**
         * Prune old log entries
         * @param {number} maxEntries - Maximum entries to keep
         */
        async prune(maxEntries = 1000) {
            if (!db) return;
            
            return new Promise((resolve, reject) => {
                const tx = getTransaction(STORES.OPERATION_LOG, 'readwrite');
                const store = tx.objectStore(STORES.OPERATION_LOG);
                const countRequest = store.count();
                
                countRequest.onsuccess = () => {
                    const count = countRequest.result;
                    if (count <= maxEntries) {
                        resolve(0);
                        return;
                    }
                    
                    const deleteCount = count - maxEntries;
                    const index = store.index('timestamp');
                    const request = index.openCursor();
                    let deleted = 0;
                    
                    request.onsuccess = (event) => {
                        const cursor = event.target.result;
                        if (cursor && deleted < deleteCount) {
                            cursor.delete();
                            deleted++;
                            cursor.continue();
                        } else {
                            console.log(`[VanillaDB] Pruned ${deleted} old operation log entries`);
                            resolve(deleted);
                        }
                    };
                    request.onerror = () => reject(request.error);
                };
                countRequest.onerror = () => reject(countRequest.error);
            });
        }
    };

    // ============================================================
    // UTILITY FUNCTIONS
    // ============================================================

    /**
     * Clear all data (for debugging/testing)
     */
    async function clearAll() {
        if (!db) return;
        
        const stores = [STORES.EDITOR_HISTORY, STORES.FILE_SNAPSHOTS, STORES.OPERATION_LOG];
        
        for (const storeName of stores) {
            await new Promise((resolve, reject) => {
                const tx = getTransaction(storeName, 'readwrite');
                const store = tx.objectStore(storeName);
                const request = store.clear();
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            });
        }
        
        console.log('[VanillaDB] All stores cleared');
    }

    /**
     * Run maintenance (prune old data)
     */
    async function runMaintenance() {
        try {
            await editorHistory.prune();
            await fileSnapshots.prune();
            await operationLog.prune();
            console.log('[VanillaDB] Maintenance complete');
        } catch (err) {
            console.error('[VanillaDB] Maintenance error:', err);
        }
    }

    /**
     * Check if database is available
     * @returns {boolean}
     */
    function isAvailable() {
        return db !== null;
    }

    // Public API
    return {
        init,
        isAvailable,
        clearAll,
        runMaintenance,
        editorHistory,
        fileSnapshots,
        operationLog,
        STORES
    };
})();

// Export for module systems if available
if (typeof module !== 'undefined' && module.exports) {
    module.exports = VanillaDB;
}
