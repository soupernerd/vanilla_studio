const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const apiRoutes = require('./routes/api');

const app = express();

// Security: Request size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Security: Basic rate limiting (simple in-memory)
const requestCounts = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX = 200; // max requests per window
const RATE_LIMIT_MAP_CAP = 10000; // VAN-0001: max tracked IPs to prevent memory DoS

app.use((req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    
    // VAN-0001: Enforce Map size cap - evict oldest entries if exceeded
    if (requestCounts.size >= RATE_LIMIT_MAP_CAP && !requestCounts.has(ip)) {
        // Find and delete oldest entry
        let oldestIp = null;
        let oldestTime = Infinity;
        for (const [trackedIp, record] of requestCounts) {
            if (record.windowStart < oldestTime) {
                oldestTime = record.windowStart;
                oldestIp = trackedIp;
            }
        }
        if (oldestIp) requestCounts.delete(oldestIp);
    }
    
    if (!requestCounts.has(ip)) {
        requestCounts.set(ip, { count: 1, windowStart: now });
    } else {
        const record = requestCounts.get(ip);
        if (now - record.windowStart > RATE_LIMIT_WINDOW) {
            record.count = 1;
            record.windowStart = now;
        } else {
            record.count++;
            if (record.count > RATE_LIMIT_MAX) {
                return res.status(429).json({ error: 'Too many requests' });
            }
        }
    }
    next();
});

// Clean up rate limit records periodically
setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of requestCounts) {
        if (now - record.windowStart > RATE_LIMIT_WINDOW * 2) {
            requestCounts.delete(ip);
        }
    }
}, RATE_LIMIT_WINDOW);

// Security: Set security headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
});

app.use(express.static(path.join(config.WEBUI_ROOT, 'public')));

// Serve user projects for preview
app.use('/projects', express.static(config.PROJECTS_ROOT));

// Serve optional personality static assets
let personalityPath = null;
if (config.PERSONALITY_PATH) {
    personalityPath = path.isAbsolute(config.PERSONALITY_PATH)
        ? config.PERSONALITY_PATH
        : path.resolve(config.WORKSPACE_ROOT, config.PERSONALITY_PATH);
} else if (config.PERSONALITY_NAME) {
    const namedPersonality = path.join(config.PERSONALITIES_ROOT, config.PERSONALITY_NAME);
    if (fs.existsSync(namedPersonality)) {
        personalityPath = namedPersonality;
    }
}

if (!personalityPath) {
    const defaultPersonality = path.join(config.WEBUI_ROOT, '.default_personality');
    if (fs.existsSync(defaultPersonality)) {
        personalityPath = defaultPersonality;
    }
}

if (personalityPath) {
    const personalityPublic = path.join(personalityPath, 'public');
    if (fs.existsSync(personalityPublic)) {
        app.use('/personality', express.static(personalityPublic));
    }
}

// API Routes
app.use('/api', apiRoutes);

module.exports = app;
