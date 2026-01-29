// ============================================================
// FILE MODALS - Modal Dialog Utilities
// ============================================================

function promptModal({ title, label, placeholder = '', defaultValue = '', confirmLabel = 'OK', validate = null }) {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'promptModal';
        modal.innerHTML = `
            <div class="modal">
                <h3>${escapeHtml(title)}</h3>
                <p>${escapeHtml(label)}</p>
                <input type="text" id="promptModalInput" placeholder="${escapeHtml(placeholder)}" autocomplete="off" value="${escapeHtml(defaultValue)}">
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="promptCancelBtn">Cancel</button>
                    <button class="btn btn-primary" id="promptConfirmBtn">${escapeHtml(confirmLabel)}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const input = modal.querySelector('#promptModalInput');
        const confirmBtn = modal.querySelector('#promptConfirmBtn');
        const cancelBtn = modal.querySelector('#promptCancelBtn');

        const updateState = () => {
            if (typeof validate === 'function') {
                confirmBtn.disabled = !validate(input.value.trim());
            }
        };

        updateState();

        input.addEventListener('input', updateState);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !confirmBtn.disabled) {
                confirmBtn.click();
            }
        });

        const close = (value) => {
            modal.remove();
            resolve(value);
        };

        cancelBtn.addEventListener('click', () => close(null));
        confirmBtn.addEventListener('click', () => close(input.value.trim()));

        modal.addEventListener('click', (e) => {
            if (e.target === modal) close(null);
        });

        setTimeout(() => input.focus(), 50);
    });
}

function confirmModal(message, confirmLabel = 'Confirm') {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal">
                <h3>Confirm</h3>
                <p>${escapeHtml(message)}</p>
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="confirmCancelBtn">Cancel</button>
                    <button class="btn btn-primary" id="confirmOkBtn">${escapeHtml(confirmLabel)}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const cleanup = (value) => {
            modal.remove();
            resolve(value);
        };

        modal.querySelector('#confirmCancelBtn')?.addEventListener('click', () => cleanup(false));
        modal.querySelector('#confirmOkBtn')?.addEventListener('click', () => cleanup(true));
        modal.addEventListener('click', (e) => {
            if (e.target === modal) cleanup(false);
        });
    });
}

function showCreateProjectModal() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'createProjectModal';
    modal.innerHTML = `
        <div class="modal">
            <h3>New Project</h3>
            <p>Project names can include letters, numbers, dashes, and underscores.</p>
            <input type="text" id="newProjectName" placeholder="my_project" autocomplete="off">
            <div class="modal-actions">
                <button class="btn btn-secondary" id="cancelCreateProjectBtn">Cancel</button>
                <button class="btn btn-primary" id="confirmCreateProjectBtn" disabled>Create</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const input = modal.querySelector('#newProjectName');
    const confirmBtn = modal.querySelector('#confirmCreateProjectBtn');
    const cancelBtn = modal.querySelector('#cancelCreateProjectBtn');

    const isValidName = (value) => /^[a-zA-Z0-9_-]+$/.test(value);

    input.addEventListener('input', () => {
        confirmBtn.disabled = !isValidName(input.value.trim());
    });

    cancelBtn.addEventListener('click', () => {
        modal.remove();
    });

    confirmBtn.addEventListener('click', async () => {
        const name = input.value.trim();
        if (!isValidName(name)) return;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Creating...';

        const result = await createProject(name);
        modal.remove();

        if (result.error) {
            addMessage(`Failed to create project: ${result.error}`, 'system');
            return;
        }

        addMessage(`Created project: ${name}`, 'system');
        state.projects = await fetchProjects();
        renderProjects(state.projects);
        selectProject(name);
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });

    setTimeout(() => input.focus(), 100);
}

function confirmFileOps(actions, preview = []) {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        const previewHtml = Array.isArray(preview) && preview.length
            ? `<div class="file-ops-preview">
                    ${preview.map(item => `
                        <div class="file-ops-preview-item">
                            <div class="file-ops-preview-path">${escapeHtml(item.path)}</div>
                            <pre class="file-ops-diff">${escapeHtml(item.diff || '')}</pre>
                        </div>
                    `).join('')}
               </div>`
            : '';
        modal.innerHTML = `
            <div class="modal">
                <h3>Apply file changes?</h3>
                <p>The assistant proposed the following actions:</p>
                <ul class="file-ops-list">
                    ${actions.map(a => `<li>${escapeHtml(describeAction(a))}</li>`).join('')}
                </ul>
                ${previewHtml}
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="cancelFileOpsBtn">Cancel</button>
                    <button class="btn btn-primary" id="applyFileOpsBtn">Apply</button>
                    <button class="btn btn-secondary" id="applyTrustSessionBtn">Apply + Trust Session</button>
                    <button class="btn btn-secondary" id="applyTrustAlwaysBtn">Apply + Always Trust</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const cleanup = (value) => {
            modal.remove();
            resolve(value);
        };

        modal.querySelector('#cancelFileOpsBtn')?.addEventListener('click', () => cleanup({ apply: false }));
        modal.querySelector('#applyFileOpsBtn')?.addEventListener('click', () => cleanup({ apply: true, trust: 'none' }));
        modal.querySelector('#applyTrustSessionBtn')?.addEventListener('click', () => cleanup({ apply: true, trust: 'session' }));
        modal.querySelector('#applyTrustAlwaysBtn')?.addEventListener('click', () => cleanup({ apply: true, trust: 'always' }));
        modal.addEventListener('click', (e) => {
            if (e.target === modal) cleanup({ apply: false });
        });
    });
}
