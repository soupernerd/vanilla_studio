/**
 * pending-changes.js - Server-side Pending Changes Manager
 * 
 * Tracks AI-initiated file changes before they are accepted/rejected.
 * Stores original file content to enable revert functionality.
 * 
 * Part of MS-0027: Change Tracking System - Server Pending Changes Manager
 * 
 * Design notes:
 * - In-memory Map for fast access + JSON file persistence for crash recovery
 * - Designed for future Git integration (changeId maps to commit SHA concept)
 * - Source field distinguishes AI vs batch operations
 */

const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');

class PendingChangesManager {
    /**
     * @param {string} projectsRoot - Base path for all projects
     */
    constructor(projectsRoot) {
        this.projectsRoot = projectsRoot;
        
        // In-memory store: Map<projectName, Map<filePath, PendingChange>>
        this.pending = new Map();
        
        // Persistence file path pattern: <projectRoot>/.vanilla-pending.json
        this.persistenceFileName = '.vanilla-pending.json';
        
        // Configuration
        this.config = {
            maxPendingPerProject: 100,      // Prevent unbounded growth
            autoExpireMs: 24 * 60 * 60 * 1000, // Auto-expire after 24h
            persistOnEveryChange: true      // Write to disk on every change
        };
    }

    /**
     * Generate a unique change ID
     * @returns {string}
     */
    generateChangeId() {
        return `chg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    }

    /**
     * Get the persistence file path for a project
     * @param {string} projectName 
     * @returns {string}
     */
    getPersistencePath(projectName) {
        return path.join(this.projectsRoot, projectName, this.persistenceFileName);
    }

    /**
     * Load persisted pending changes for a project
     * @param {string} projectName 
     */
    async loadFromDisk(projectName) {
        const filePath = this.getPersistencePath(projectName);
        
        try {
            const data = await fs.readFile(filePath, 'utf8');
            const parsed = JSON.parse(data);
            
            // Convert array back to Map
            const projectPending = new Map();
            for (const entry of parsed.pending || []) {
                // Skip expired entries
                if (Date.now() - entry.changedAt > this.config.autoExpireMs) {
                    console.log(`[PendingChanges] Skipping expired entry: ${entry.filePath}`);
                    continue;
                }
                projectPending.set(entry.filePath, entry);
            }
            
            this.pending.set(projectName, projectPending);
            console.log(`[PendingChanges] Loaded ${projectPending.size} pending changes for ${projectName}`);
            
        } catch (err) {
            if (err.code !== 'ENOENT') {
                console.error(`[PendingChanges] Error loading persistence file:`, err.message);
            }
            // Initialize empty map for this project
            this.pending.set(projectName, new Map());
        }
    }

    /**
     * Persist pending changes for a project to disk
     * @param {string} projectName 
     */
    async saveToDisk(projectName) {
        const projectPending = this.pending.get(projectName);
        if (!projectPending) return;

        const filePath = this.getPersistencePath(projectName);
        
        try {
            const data = {
                version: 1,
                savedAt: Date.now(),
                pending: Array.from(projectPending.values())
            };
            
            await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
            
        } catch (err) {
            console.error(`[PendingChanges] Error saving persistence file:`, err.message);
        }
    }

    /**
     * Ensure project is loaded into memory
     * @param {string} projectName 
     */
    async ensureLoaded(projectName) {
        if (!this.pending.has(projectName)) {
            await this.loadFromDisk(projectName);
        }
    }

    /**
     * Record a file change (called BEFORE writing to disk)
     * This captures the original content so it can be reverted.
     * 
     * @param {string} projectName 
     * @param {string} filePath - Relative path within project
     * @param {object} options
     * @param {string} options.source - 'ai' | 'batch' | 'import'
     * @param {object} options.metadata - Additional context (model, tool, etc.)
     * @returns {Promise<object>} - The pending change record with changeId
     */
    async recordChange(projectName, filePath, options = {}) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        const absolutePath = path.join(this.projectsRoot, projectName, filePath);
        
        // Check if we already have a pending change for this file
        // If so, DON'T overwrite the original - keep the first snapshot
        if (projectPending.has(filePath)) {
            const existing = projectPending.get(filePath);
            console.log(`[PendingChanges] File ${filePath} already has pending change ${existing.changeId}`);
            return existing;
        }

        // Enforce max pending limit
        if (projectPending.size >= this.config.maxPendingPerProject) {
            // Expire oldest entry
            const oldest = Array.from(projectPending.entries())
                .sort((a, b) => a[1].changedAt - b[1].changedAt)[0];
            if (oldest) {
                console.log(`[PendingChanges] Evicting oldest pending: ${oldest[0]}`);
                projectPending.delete(oldest[0]);
            }
        }

        // Read the original content (if file exists)
        let originalContent = null;
        let originalStat = null;
        let isNewFile = false;

        try {
            originalContent = await fs.readFile(absolutePath, 'utf8');
            const stat = await fs.stat(absolutePath);
            originalStat = {
                mtime: stat.mtime.getTime(),
                size: stat.size
            };
        } catch (err) {
            if (err.code === 'ENOENT') {
                // File doesn't exist yet - this is a new file creation
                isNewFile = true;
            } else {
                throw err;
            }
        }

        const changeId = this.generateChangeId();
        const pendingChange = {
            changeId,
            projectName,
            filePath,
            originalContent,
            originalStat,
            isNewFile,
            changedAt: Date.now(),
            source: options.source || 'ai',
            status: 'pending',
            metadata: options.metadata || {}
        };

        projectPending.set(filePath, pendingChange);

        if (this.config.persistOnEveryChange) {
            await this.saveToDisk(projectName);
        }

        console.log(`[PendingChanges] Recorded change ${changeId} for ${projectName}/${filePath}`);
        return pendingChange;
    }

    /**
     * Accept a pending change (finalize it)
     * @param {string} projectName 
     * @param {string} filePath 
     * @returns {Promise<object|null>} - The accepted change, or null if not found
     */
    async accept(projectName, filePath) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        const pendingChange = projectPending.get(filePath);
        
        if (!pendingChange) {
            console.log(`[PendingChanges] No pending change found for ${filePath}`);
            return null;
        }

        // Remove from pending (the disk change is kept)
        projectPending.delete(filePath);
        
        if (this.config.persistOnEveryChange) {
            await this.saveToDisk(projectName);
        }

        pendingChange.status = 'accepted';
        pendingChange.resolvedAt = Date.now();
        
        console.log(`[PendingChanges] Accepted change ${pendingChange.changeId} for ${filePath}`);
        return pendingChange;
    }

    /**
     * Accept a pending change by changeId
     * @param {string} changeId 
     * @returns {Promise<object|null>}
     */
    async acceptByChangeId(changeId) {
        for (const [projectName, projectPending] of this.pending) {
            for (const [filePath, change] of projectPending) {
                if (change.changeId === changeId) {
                    return this.accept(projectName, filePath);
                }
            }
        }
        return null;
    }

    /**
     * Reject a pending change (revert to original)
     * @param {string} projectName 
     * @param {string} filePath 
     * @returns {Promise<object|null>} - The rejected change, or null if not found
     */
    async reject(projectName, filePath) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        const pendingChange = projectPending.get(filePath);
        
        if (!pendingChange) {
            console.log(`[PendingChanges] No pending change found for ${filePath}`);
            return null;
        }

        const absolutePath = path.join(this.projectsRoot, projectName, filePath);

        try {
            if (pendingChange.isNewFile) {
                // File was newly created - delete it
                await fs.unlink(absolutePath);
                console.log(`[PendingChanges] Deleted new file ${filePath}`);
            } else if (pendingChange.originalContent !== null) {
                // Restore original content
                await fs.writeFile(absolutePath, pendingChange.originalContent, 'utf8');
                console.log(`[PendingChanges] Restored original content for ${filePath}`);
            }
        } catch (err) {
            console.error(`[PendingChanges] Error reverting ${filePath}:`, err.message);
            throw err;
        }

        // Remove from pending
        projectPending.delete(filePath);
        
        if (this.config.persistOnEveryChange) {
            await this.saveToDisk(projectName);
        }

        pendingChange.status = 'rejected';
        pendingChange.resolvedAt = Date.now();
        
        console.log(`[PendingChanges] Rejected change ${pendingChange.changeId} for ${filePath}`);
        return pendingChange;
    }

    /**
     * Reject a pending change by changeId
     * @param {string} changeId 
     * @returns {Promise<object|null>}
     */
    async rejectByChangeId(changeId) {
        for (const [projectName, projectPending] of this.pending) {
            for (const [filePath, change] of projectPending) {
                if (change.changeId === changeId) {
                    return this.reject(projectName, filePath);
                }
            }
        }
        return null;
    }

    /**
     * Reject all pending changes for a project
     * @param {string} projectName 
     * @returns {Promise<object[]>} - Array of rejected changes
     */
    async rejectAll(projectName) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        const rejected = [];
        
        // Process in reverse order (newest first) to handle dependencies
        const entries = Array.from(projectPending.entries())
            .sort((a, b) => b[1].changedAt - a[1].changedAt);
        
        for (const [filePath] of entries) {
            try {
                const result = await this.reject(projectName, filePath);
                if (result) rejected.push(result);
            } catch (err) {
                console.error(`[PendingChanges] Error rejecting ${filePath}:`, err.message);
            }
        }
        
        return rejected;
    }

    /**
     * Accept all pending changes for a project
     * @param {string} projectName 
     * @returns {Promise<object[]>} - Array of accepted changes
     */
    async acceptAll(projectName) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        const accepted = [];
        
        for (const [filePath] of projectPending) {
            const result = await this.accept(projectName, filePath);
            if (result) accepted.push(result);
        }
        
        return accepted;
    }

    /**
     * Get all pending changes for a project
     * @param {string} projectName 
     * @returns {Promise<object[]>}
     */
    async getPending(projectName) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        return Array.from(projectPending.values());
    }

    /**
     * Get a specific pending change
     * @param {string} projectName 
     * @param {string} filePath 
     * @returns {Promise<object|null>}
     */
    async get(projectName, filePath) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        return projectPending.get(filePath) || null;
    }

    /**
     * Check if a file has a pending change
     * @param {string} projectName 
     * @param {string} filePath 
     * @returns {Promise<boolean>}
     */
    async hasPending(projectName, filePath) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        return projectPending.has(filePath);
    }

    /**
     * Get count of pending changes for a project
     * @param {string} projectName 
     * @returns {Promise<number>}
     */
    async count(projectName) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        return projectPending.size;
    }

    /**
     * Check if the original content has been modified externally
     * (conflict detection)
     * @param {string} projectName 
     * @param {string} filePath 
     * @returns {Promise<boolean>} - true if conflict detected
     */
    async hasConflict(projectName, filePath) {
        await this.ensureLoaded(projectName);
        
        const projectPending = this.pending.get(projectName);
        const pendingChange = projectPending.get(filePath);
        
        if (!pendingChange || !pendingChange.originalStat) {
            return false;
        }

        const absolutePath = path.join(this.projectsRoot, projectName, filePath);
        
        try {
            const currentStat = await fs.stat(absolutePath);
            // Conflict if mtime changed significantly (more than 1 second)
            return Math.abs(currentStat.mtime.getTime() - pendingChange.originalStat.mtime) > 1000;
        } catch {
            return true; // File missing = conflict
        }
    }

    /**
     * Run maintenance (expire old entries)
     */
    async runMaintenance() {
        for (const [projectName, projectPending] of this.pending) {
            const now = Date.now();
            let expired = 0;
            
            for (const [filePath, change] of projectPending) {
                if (now - change.changedAt > this.config.autoExpireMs) {
                    projectPending.delete(filePath);
                    expired++;
                }
            }
            
            if (expired > 0) {
                console.log(`[PendingChanges] Expired ${expired} old entries for ${projectName}`);
                await this.saveToDisk(projectName);
            }
        }
    }
}

// Singleton instance (will be initialized with projectsRoot in server startup)
let instance = null;

function getInstance(projectsRoot) {
    if (!instance && projectsRoot) {
        instance = new PendingChangesManager(projectsRoot);
    }
    return instance;
}

function setInstance(manager) {
    instance = manager;
}

module.exports = {
    PendingChangesManager,
    getInstance,
    setInstance
};
