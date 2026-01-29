const http = require('http');
const app = require('./server/app');
const setupWebSocket = require('./server/ws');
const setupTerminalWebSocket = require('./server/ws-terminal');
const config = require('./server/config');
const conversations = require('./server/services/conversations');

const server = http.createServer(app);

// Initialize WebSocket servers (noServer)
const chatWss = setupWebSocket();
const terminalWss = setupTerminalWebSocket();

server.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (url === '/ws') {
        chatWss.handleUpgrade(req, socket, head, (ws) => {
            chatWss.emit('connection', ws, req);
        });
        return;
    }
    if (url === '/ws/terminal') {
        terminalWss.handleUpgrade(req, socket, head, (ws) => {
            terminalWss.emit('connection', ws, req);
        });
        return;
    }

    socket.destroy();
});

// Run cleanup on startup
conversations.cleanupAllProjects();

// Start Server
server.listen(config.PORT, () => {
    console.log(`Vanilla Studio WebUI running at http://localhost:${config.PORT}`);
});
