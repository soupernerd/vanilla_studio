// ============================================================
// SETTINGS MODAL
// ============================================================

function updateAiHeader(modelId) {
    const header = document.getElementById('aiModelHeader');
    if (!header) return;

    if (!modelId) {
        header.textContent = ''; // Fallback to nothing if no model
        return;
    }

    // Try to find name in state
    let displayName = modelId;
    if (state.availableModels && state.availableModels.length > 0) {
        const m = state.availableModels.find(x => x.id === modelId);
        if (m && m.name) displayName = m.name;
    }

    header.textContent = displayName;
    header.title = modelId; // Tooltip shows exact model ID
}

// Load saved settings from localStorage on page load
// MS-0024: Ensure settings are ALWAYS sent to server before first chat
async function loadSavedSettings() {
    if (state.aiSettingsReadyPromise) return state.aiSettingsReadyPromise;

    state.aiSettingsReadyPromise = (async () => {
        try {
            const savedProvider = localStorage.getItem('vanilla_provider');
            const savedModel = localStorage.getItem('vanilla_model');
            const savedAnthropicKey = await readStoredKey('vanilla_key_anthropic');
            const savedOpenaiKey = await readStoredKey('vanilla_key_openai');
            const savedGoogleKey = await readStoredKey('vanilla_key_google');

            // MS-0024: Infer provider - ALWAYS send to server to prevent mismatch
            const inferredProvider = savedProvider
                || (savedAnthropicKey ? 'anthropic' : null)
                || (savedOpenaiKey ? 'openai' : null)
                || (savedGoogleKey ? 'google' : null);

            // MS-0024: Always send settings to server if we have any saved config
            // This prevents the server from using default 'ollama' when user has configured another provider
            if (inferredProvider) {
                debugLog(`Applying saved AI settings: provider=${inferredProvider}, model=${savedModel || 'default'}`);

                const apiKeys = {};
                if (savedAnthropicKey) apiKeys.anthropic = savedAnthropicKey;
                if (savedOpenaiKey) apiKeys.openai = savedOpenaiKey;
                if (savedGoogleKey) apiKeys.google = savedGoogleKey;

                const res = await fetch('/api/ai/settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        provider: inferredProvider,
                        model: savedModel || '',
                        apiKeys
                    })
                });

                if (!res.ok) {
                    console.error(`MS-0024: Failed to apply settings to server: ${res.status}`);
                } else {
                    debugLog('Saved settings applied to server');
                }
            } else {
                debugLog('No saved provider found, server will use default');
            }
        } catch (err) {
            console.error('Failed to apply saved settings:', err);
        } finally {
            state.aiSettingsReady = true;
        }
        return state.aiSettingsReady;
    })();

    return state.aiSettingsReadyPromise;
}

async function ensureAiSettingsReady() {
    if (state.aiSettingsReady) return true;
    try {
        await loadSavedSettings();
    } catch (err) {
        console.error('Failed to ensure AI settings are ready:', err);
    }
    return state.aiSettingsReady;
}



async function openSettingsModal() {
    const modal = document.getElementById('settingsModal');
    modal.classList.remove('hidden');

    // Load current settings
    try {
        const res = await fetch('/api/ai/settings');
        const settings = await res.json();

        // Check for saved provider/model in localStorage first
        const savedProvider = localStorage.getItem('vanilla_provider') || settings.provider || 'ollama';
        document.getElementById('providerSelect').value = savedProvider;
        updateSettingsVisibility(savedProvider);

        // Load models for current provider
        await loadModelsForProvider(savedProvider);
        const savedModel = localStorage.getItem('vanilla_model') || settings.model || '';
        document.getElementById('modelSelect').value = savedModel;

        // Load saved keys from localStorage
        const savedAnthropicKey = await readStoredKey('vanilla_key_anthropic');
        const savedOpenaiKey = await readStoredKey('vanilla_key_openai');
        const savedGoogleKey = await readStoredKey('vanilla_key_google');
        // File ops setting removed (MS-0010) - tool calling has built-in approval gates
        const contextAuditEnabled = localStorage.getItem('vanilla_context_audit') === 'true';
        const contextAuditEl = document.getElementById('enableContextAudit');
        if (contextAuditEl) {
            contextAuditEl.checked = contextAuditEnabled;
        }

        // Populate fields with saved keys (or show masked server-side keys)
        const applyServerMask = (inputEl, maskedValue) => {
            if (!inputEl || !maskedValue) return;
            inputEl.value = maskedValue;
            inputEl.dataset.serverMasked = 'true';
            inputEl.addEventListener('focus', () => {
                if (inputEl.dataset.serverMasked === 'true') {
                    inputEl.value = '';
                    delete inputEl.dataset.serverMasked;
                }
            }, { once: true });
        };

        if (savedAnthropicKey) {
            document.getElementById('anthropicKey').value = savedAnthropicKey;
        } else if (settings.apiKeys?.anthropic) {
            applyServerMask(document.getElementById('anthropicKey'), settings.apiKeys.anthropic);
        }
        if (savedOpenaiKey) {
            document.getElementById('openaiKey').value = savedOpenaiKey;
        } else if (settings.apiKeys?.openai) {
            applyServerMask(document.getElementById('openaiKey'), settings.apiKeys.openai);
        }
        if (savedGoogleKey) {
            document.getElementById('googleKey').value = savedGoogleKey;
        } else if (settings.apiKeys?.google) {
            applyServerMask(document.getElementById('googleKey'), settings.apiKeys.google);
        }
    } catch (err) {
        console.error('Failed to load settings:', err);
    }
}

function closeSettingsModal() {
    document.getElementById('settingsModal').classList.add('hidden');
}

function updateSettingsVisibility(provider) {
    const modelGroup = document.querySelector('.settings-model-group');
    if (modelGroup) {
        modelGroup.classList.toggle('hidden', !provider);
    }
    const divider = document.getElementById('apiKeysDivider');
    if (divider) {
        divider.classList.toggle('hidden', !provider || provider === 'ollama');
    }
    const groups = document.querySelectorAll('.api-key-group');
    groups.forEach(group => {
        const matches = group.dataset.provider === provider;
        group.classList.toggle('hidden', provider === 'ollama' || !matches);
    });
}

async function loadModelsForProvider(provider) {
    const modelSelect = document.getElementById('modelSelect');
    if (!provider || !modelSelect) return;
    modelSelect.innerHTML = '<option value="">Loading...</option>';

    try {
        const res = await fetch(`/api/ai/models?provider=${provider}`);
        const data = await res.json();

        state.availableModels = data.models || []; // Cache for header lookup

        modelSelect.innerHTML = data.models.map(m =>
            `<option value="${m.id}">${m.name || m.id}</option>`
        ).join('');

        if (data.models.length === 0) {
            modelSelect.innerHTML = '<option value="">No models found</option>';
        }
    } catch (err) {
        modelSelect.innerHTML = '<option value="">Error loading models</option>';
    }
}

async function saveSettings() {
    const provider = document.getElementById('providerSelect').value;
    const model = document.getElementById('modelSelect').value;
    const anthropicKey = document.getElementById('anthropicKey').value;
    const openaiKey = document.getElementById('openaiKey').value;
    const googleKey = document.getElementById('googleKey').value;
    const rememberKeys = document.getElementById('rememberKeys')?.checked;
    // File ops setting removed (MS-0010) - tool calling has built-in approval gates
    const contextAuditEnabled = document.getElementById('enableContextAudit')?.checked;

    const apiKeys = {};
    if (anthropicKey && document.getElementById('anthropicKey')?.dataset.serverMasked !== 'true') {
        apiKeys.anthropic = anthropicKey;
    }
    if (openaiKey && document.getElementById('openaiKey')?.dataset.serverMasked !== 'true') {
        apiKeys.openai = openaiKey;
    }
    if (googleKey && document.getElementById('googleKey')?.dataset.serverMasked !== 'true') {
        apiKeys.google = googleKey;
    }

    // Save to localStorage if "Remember" is checked
    if (rememberKeys) {
        const existingAnthropicKey = await readStoredKey('vanilla_key_anthropic');
        const existingOpenaiKey = await readStoredKey('vanilla_key_openai');
        const existingGoogleKey = await readStoredKey('vanilla_key_google');
        const keysToSave = {
            anthropic: anthropicKey || existingAnthropicKey || '',
            openai: openaiKey || existingOpenaiKey || '',
            google: googleKey || existingGoogleKey || ''
        };
        if (keysToSave.anthropic) {
            localStorage.setItem('vanilla_key_anthropic', await encryptValue(keysToSave.anthropic));
        }
        if (keysToSave.openai) {
            localStorage.setItem('vanilla_key_openai', await encryptValue(keysToSave.openai));
        }
        if (keysToSave.google) {
            localStorage.setItem('vanilla_key_google', await encryptValue(keysToSave.google));
        }
        localStorage.setItem('vanilla_provider', provider);
        localStorage.setItem('vanilla_model', model);
    } else {
        // Clear saved keys if "Remember" is unchecked
        localStorage.removeItem('vanilla_key_anthropic');
        localStorage.removeItem('vanilla_key_openai');
        localStorage.removeItem('vanilla_key_google');
    }
    // File ops setting removed (MS-0010)
    if (typeof contextAuditEnabled === 'boolean') {
        localStorage.setItem('vanilla_context_audit', contextAuditEnabled ? 'true' : 'false');
    }

    try {
        const res = await fetch('/api/ai/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider, model, apiKeys })
        });

        const result = await res.json();
        if (result.success) {
            addMessage(`Settings saved. Using ${provider} / ${model}`, 'system');
            updateAiHeader(model);
            closeSettingsModal();
        } else {
            addMessage(`Failed to save settings: ${result.error}`, 'system');
        }
    } catch (err) {
        addMessage(`Error saving settings: ${err.message}`, 'system');
    }
}

async function clearApiKey(provider) {
    if (!provider) return;
    const keyInput = document.getElementById(`${provider}Key`);
    if (keyInput) {
        keyInput.value = '';
        delete keyInput.dataset.serverMasked;
    }
    localStorage.removeItem(`vanilla_key_${provider}`);
    try {
        const res = await fetch('/api/ai/keys/clear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider })
        });
        const result = await res.json();
        if (result.success) {
            addMessage(`Cleared ${provider} API key.`, 'system');
        } else {
            addMessage(`Failed to clear ${provider} key: ${result.error}`, 'system');
        }
    } catch (err) {
        addMessage(`Failed to clear ${provider} key: ${err.message}`, 'system');
    }
}

async function testApiKey(provider, apiKey) {
    try {
        const res = await fetch('/api/ai/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider, apiKey })
        });

        const result = await res.json();
        if (result.success) {
            await confirmModal(`${provider} API key is valid!`, 'OK');
        } else {
            await confirmModal(`Invalid API key: ${result.error}`, 'OK');
        }
    } catch (err) {
        await confirmModal(`Test failed: ${err.message}`, 'OK');
    }
}

// Settings event listeners
document.getElementById('settingsBtn')?.addEventListener('click', openSettingsModal);
document.getElementById('closeSettingsBtn')?.addEventListener('click', closeSettingsModal);
document.getElementById('cancelSettingsBtn')?.addEventListener('click', closeSettingsModal);
document.getElementById('saveSettingsBtn')?.addEventListener('click', saveSettings);

document.getElementById('providerSelect')?.addEventListener('change', (e) => {
    loadModelsForProvider(e.target.value);
    updateSettingsVisibility(e.target.value);
});

// Test buttons
document.querySelectorAll('[data-test]').forEach(btn => {
    btn.addEventListener('click', () => {
        const provider = btn.dataset.test;
        const keyInput = document.getElementById(`${provider}Key`);
        if (keyInput && keyInput.value) {
            testApiKey(provider, keyInput.value);
        } else {
            confirmModal('Please enter an API key first', 'OK');
        }
    });
});

document.querySelectorAll('[data-clear]').forEach(btn => {
    btn.addEventListener('click', async () => {
        const provider = btn.dataset.clear;
        if (!provider) return;
        const confirmed = await confirmModal(`Clear ${provider} API key?`, 'Clear');
        if (confirmed) {
            clearApiKey(provider);
        }
    });
});

// Close modal on overlay click
document.getElementById('settingsModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'settingsModal') closeSettingsModal();
});
