// ============================================================
// TERMINAL
// ============================================================

function appendTerminalLine(text, type = 'stdout') {
    if (!elements.terminalOutput) return;
    const span = document.createElement('span');
    if (type === 'stderr') span.className = 'stderr';
    if (type === 'system') span.className = 'system';
    span.textContent = text;
    elements.terminalOutput.appendChild(span);
    elements.terminalOutput.scrollTop = elements.terminalOutput.scrollHeight;
}

function connectTerminalWebSocket() {
    if (state.terminalWs && state.terminalWs.readyState === WebSocket.OPEN) return;

    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    state.terminalWs = new WebSocket(`${protocol}//${location.host}/ws/terminal`);

    state.terminalWs.onopen = () => {
        if (state.terminalQueue.length > 0) {
            state.terminalQueue.forEach(payload => state.terminalWs.send(payload));
            state.terminalQueue = [];
        }
        appendTerminalLine('Connected to terminal.\n', 'system');
    };

    state.terminalWs.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            if (data.type === 'terminal_output') {
                appendTerminalLine(data.content, data.stream);
            } else if (data.type === 'terminal_error') {
                appendTerminalLine(`${data.message}\n`, 'stderr');
            } else if (data.type === 'terminal_exit') {
                const suffix = data.truncated ? ' (terminated)' : '';
                appendTerminalLine(`\n[exit ${data.code}${suffix}]\n`, 'system');
            }
        } catch (err) {
            appendTerminalLine(`Terminal error: ${err.message}\n`, 'stderr');
        }
    };

    state.terminalWs.onclose = () => {
        appendTerminalLine('Terminal disconnected.\n', 'system');
    };
}

function runTerminalCommand() {
    if (!elements.terminalCommand) return;
    const command = elements.terminalCommand.value.trim();
    if (!command) return;

    if (!state.currentProject) {
        appendTerminalLine('Select a project before running commands.\n', 'system');
        return;
    }

    const payload = JSON.stringify({
        type: 'run',
        project: state.currentProject.name,
        command,
        requestId: ++state.terminalRequestId
    });

    elements.terminalCommand.value = '';
    appendTerminalLine(`$ ${command}\n`, 'system');

    if (state.terminalWs && state.terminalWs.readyState === WebSocket.OPEN) {
        state.terminalWs.send(payload);
    } else {
        state.terminalQueue.push(payload);
        connectTerminalWebSocket();
    }
}

