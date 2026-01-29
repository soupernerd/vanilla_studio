/**
 * Response Validator Service
 * Detects AI assistant protocol violations (claims without file operations)
 */

const fs = require('fs');
const path = require('path');

class ResponseValidator {
    constructor() {
        // Patterns that indicate the assistant is claiming actions
        this.violationPatterns = [
            { 
                pattern: /\b(created|updated|saved|wrote|modified|renamed|deleted)\s+(the\s+)?file/i,
                requiresOps: true,
                type: 'FILE_ACTION_CLAIM'
            },
            { 
                pattern: /\b(I've|I have)\s+(reviewed|audited|analyzed|examined|looked at|checked)\s/i,
                requiresOps: true,
                type: 'REVIEW_CLAIM'
            },
            { 
                pattern: /\bapplied (the\s+)?changes/i,
                requiresOps: true,
                type: 'APPLY_CLAIM'
            },
            { 
                pattern: /\b(edited|editing|made changes to)\s/i,
                requiresOps: true,
                type: 'EDIT_CLAIM'
            }
        ];
    }

    /**
     * Validate assistant response for protocol compliance
     * @param {string} responseText - Full assistant response
     * @param {Object} extractedCommands - Parsed file-ops from response
     * @returns {Object} { valid: boolean, violations: Array, opsCount: Object }
     */
    validate(responseText, extractedCommands) {
        const violations = [];
        const hasWriteOps = (extractedCommands?.writeOps || 0) > 0;
        const hasReadOps = (extractedCommands?.readOps || 0) > 0;
        const hasAnyOps = hasWriteOps || hasReadOps;

        for (const check of this.violationPatterns) {
            if (check.pattern.test(responseText)) {
                if (check.requiresOps && !hasAnyOps) {
                    violations.push({
                        type: check.type,
                        pattern: check.pattern.toString(),
                        excerpt: this.extractExcerpt(responseText, check.pattern)
                    });
                }
            }
        }

        return {
            valid: violations.length === 0,
            violations,
            opsCount: { 
                read: hasReadOps ? extractedCommands.readOps : 0,
                write: hasWriteOps ? extractedCommands.writeOps : 0
            }
        };
    }

    /**
     * Extract text excerpt around pattern match for logging
     * @param {string} text - Full text
     * @param {RegExp} pattern - Pattern to find
     * @param {number} contextChars - Characters before/after match
     * @returns {string} Excerpt with context
     */
    extractExcerpt(text, pattern, contextChars = 50) {
        const match = text.match(pattern);
        if (!match) return '';
        
        const start = Math.max(0, match.index - contextChars);
        const end = Math.min(text.length, match.index + match[0].length + contextChars);
        const excerpt = text.slice(start, end);
        
        return `...${excerpt}...`;
    }

    /**
     * Log protocol violation to file
     * @param {Object} violation - Violation details
     * @param {string} wsClientId - WebSocket client ID
     * @param {string} projectName - Current project name
     */
    logViolation(violation, wsClientId, projectName) {
        const logEntry = {
            timestamp: new Date().toISOString(),
            clientId: wsClientId || 'unknown',
            project: projectName || 'unknown',
            type: violation.type,
            excerpt: violation.excerpt
        };
        
        try {
            // Ensure log directory exists
            const logDir = path.join(process.cwd(), '.studio');
            if (!fs.existsSync(logDir)) {
                fs.mkdirSync(logDir, { recursive: true });
            }
            
            // Append to log file
            const logPath = path.join(logDir, 'protocol-violations.log');
            fs.appendFileSync(logPath, JSON.stringify(logEntry) + '\n', 'utf8');
            
            console.warn('[PROTOCOL VIOLATION]', logEntry);
        } catch (err) {
            console.error('Failed to log protocol violation:', err);
        }
    }

    /**
     * Get violation statistics
     * @param {string} logPath - Path to violations log file
     * @returns {Object} Statistics summary
     */
    getViolationStats(logPath) {
        try {
            if (!fs.existsSync(logPath)) {
                return { total: 0, byType: {}, byProject: {} };
            }
            
            const content = fs.readFileSync(logPath, 'utf8');
            const lines = content.trim().split('\n').filter(Boolean);
            
            const stats = {
                total: lines.length,
                byType: {},
                byProject: {},
                recent: []
            };
            
            lines.forEach(line => {
                try {
                    const entry = JSON.parse(line);
                    
                    // Count by type
                    stats.byType[entry.type] = (stats.byType[entry.type] || 0) + 1;
                    
                    // Count by project
                    stats.byProject[entry.project] = (stats.byProject[entry.project] || 0) + 1;
                    
                    // Keep last 10
                    if (stats.recent.length < 10) {
                        stats.recent.push(entry);
                    }
                } catch (err) {
                    // Skip malformed lines
                }
            });
            
            return stats;
        } catch (err) {
            console.error('Failed to read violation stats:', err);
            return { total: 0, byType: {}, byProject: {}, error: err.message };
        }
    }
}

// Export singleton instance
module.exports = new ResponseValidator();
