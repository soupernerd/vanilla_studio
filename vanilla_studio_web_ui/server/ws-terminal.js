/**
 * WebSocket Handler - Terminal
 * Provides a safe, allowlisted command runner per project.
 */

const { WebSocketServer } = require('ws');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const personality = require('./services/personality');

const DEFAULT_ALLOWED_COMMANDS = ['npm', 'node', 'git'];
const COMMAND_TIMEOUT_MS = 30000;
const MAX_OUTPUT_BYTES = 10000;
const MAX_COMMAND_LENGTH = 200;

function splitCommand(input) {
    const tokens = [];
    const regex = /"([^"]*)"|'([^']*)'|\\S+/g;
    let match;
    while ((match = regex.exec(input)) !== null) {
        tokens.push(match[1] || match[2] || match[0]);
    }
    return tokens;
}

function resolveProjectDir(projectName) {
    const root = path.resolve(config.PROJECTS_ROOT);
    const projectRoot = path.resolve(root, projectName);
    if (!projectRoot.startsWith(root + path.sep)) return null;
    if (!fs.existsSync(projectRoot)) return null;
    return projectRoot;
}

function appendAuditLog(projectRoot, entry) {
    try {
        const studioDir = path.join(projectRoot, '.studio');
        if (!fs.existsSync(studioDir)) {
            fs.mkdirSync(studioDir, { recursive: true });
        }
        const logPath = path.join(studioDir, 'terminal.log');
        fs.appendFileSync(logPath, entry, 'utf-8');
    } catch (err) {
        console.warn('Failed to write terminal audit log:', err.message);
    }
}

function setupTerminalWebSocket() {
    const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

    wss.on('connection', (ws) => {
        console.log('Terminal WebSocket client connected');

        ws.on('message', (data) => {
            let message;
            try {
                message = JSON.parse(data);
            } catch (err) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Invalid JSON' }));
                return;
            }

            if (message.type === 'ping') {
                ws.send(JSON.stringify({ type: 'pong' }));
                return;
            }

            if (message.type !== 'run') {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Unknown message type' }));
                return;
            }

            const requestId = message.requestId || null;
            const project = message.project;
            const rawCommand = String(message.command || '').trim();

            if (!project) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'No project selected', requestId }));
                return;
            }

            if (!rawCommand) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Empty command', requestId }));
                return;
            }

            if (rawCommand.length > MAX_COMMAND_LENGTH) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Command too long', requestId }));
                return;
            }

            if (/[&|;]/.test(rawCommand)) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Compound commands are not allowed', requestId }));
                return;
            }

            const args = splitCommand(rawCommand);
            if (args.length === 0) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Invalid command', requestId }));
                return;
            }

            const command = args.shift();
            const baseCommand = path.basename(command).toLowerCase();

            const allowed = personality.getTerminalAllowlist();
            const allowlist = Array.isArray(allowed) && allowed.length > 0
                ? allowed
                : DEFAULT_ALLOWED_COMMANDS;
            const allowedSet = new Set(allowlist.map(item => String(item).toLowerCase()));

            if (!allowedSet.has(baseCommand)) {
                ws.send(JSON.stringify({
                    type: 'terminal_error',
                    message: `Command not allowed. Allowed: ${Array.from(allowedSet).join(', ')}`,
                    requestId
                }));
                return;
            }

            const cwd = resolveProjectDir(project);
            if (!cwd) {
                ws.send(JSON.stringify({ type: 'terminal_error', message: 'Project not found', requestId }));
                return;
            }

            const child = spawn(command, args, { cwd, shell: false, windowsHide: true });
            let outputBytes = 0;
            let killedForLimit = false;

            ws.send(JSON.stringify({ type: 'terminal_start', requestId }));
            appendAuditLog(cwd, `[${new Date().toISOString()}] $ ${rawCommand}\n`);

            const killTimer = setTimeout(() => {
                killedForLimit = true;
                child.kill('SIGKILL');
            }, COMMAND_TIMEOUT_MS);

            const handleChunk = (chunk, stream) => {
                if (!chunk) return;
                outputBytes += chunk.length;
                if (outputBytes > MAX_OUTPUT_BYTES) {
                    killedForLimit = true;
                    child.kill('SIGKILL');
                    return;
                }
                ws.send(JSON.stringify({
                    type: 'terminal_output',
                    stream,
                    content: chunk.toString('utf-8'),
                    requestId
                }));
            };

            child.stdout.on('data', (chunk) => handleChunk(chunk, 'stdout'));
            child.stderr.on('data', (chunk) => handleChunk(chunk, 'stderr'));

            child.on('error', (err) => {
                clearTimeout(killTimer);
                ws.send(JSON.stringify({
                    type: 'terminal_error',
                    message: err.message,
                    requestId
                }));
            });

            child.on('close', (code) => {
                clearTimeout(killTimer);
                const truncatedNote = killedForLimit ? ' (terminated)' : '';
                appendAuditLog(cwd, `[${new Date().toISOString()}] exit ${code}${truncatedNote}\n`);
                ws.send(JSON.stringify({
                    type: 'terminal_exit',
                    code,
                    requestId,
                    truncated: killedForLimit
                }));
            });
        });

        ws.on('close', () => {
            console.log('Terminal WebSocket client disconnected');
        });
    });
    return wss;
}

module.exports = setupTerminalWebSocket;
