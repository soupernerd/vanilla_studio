// Global Design Mode State
window.designModeActive = false;

window.toggleDesignMode = function () {
    window.designModeActive = !window.designModeActive;
    const btn = document.getElementById('toggleDesignBtn');
    if (btn) btn.classList.toggle('active', window.designModeActive);

    const iframe = (typeof getActivePreviewFrame === 'function' ? getActivePreviewFrame() : null)
        || document.getElementById('appPreview');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'TOGGLE_DESIGN_MODE', payload: window.designModeActive }, '*');
    }

    // Visual feedback
    if (window.designModeActive) {
        addMessage('Design mode active. Click elements in preview to select.', 'system');
    }
};

// State for WYSIWYG Editor
window.wysiwygState = {
    selectedElement: null, // { tagName, id, className }
    currentStyles: {}
};

// Message Listener for Editor
window.addEventListener('message', (event) => {
    if (event.data.type === 'ELEMENT_SELECTED') {
        const { tagName, id, className, innerText, isInput } = event.data.payload;

        // Store selection
        window.wysiwygState.selectedElement = { tagName, id, className };

        // Build selector string
        let selector = tagName.toLowerCase();
        if (id) selector += `#${id}`;
        if (className) selector += `.${className.split(' ').filter(c => c).join('.')}`;

        // Update Property Panel UI
        const panel = document.getElementById('propertyPanel');
        const tagNameEl = document.getElementById('propTagName');
        const selectorEl = document.getElementById('propSelector');
        const textContentEl = document.getElementById('propTextContent');

        if (panel && tagNameEl && selectorEl) {
            panel.classList.remove('hidden');
            tagNameEl.textContent = `<${tagName.toLowerCase()}>`;
            selectorEl.textContent = selector;
        }
        if (textContentEl) {
            textContentEl.value = innerText || '';
            textContentEl.dataset.isInput = isInput ? 'true' : 'false';
        }

        // Request computed styles from iframe
        const iframe = (typeof getActivePreviewFrame === 'function' ? getActivePreviewFrame() : null)
            || document.getElementById('appPreview');
        if (iframe && iframe.contentWindow) {
            iframe.contentWindow.postMessage({ type: 'GET_STYLES' }, '*');
        }

        addMessage(`Selected: ${selector}`, 'system');
    }

    if (event.data.type === 'ELEMENT_STYLES') {
        const styles = event.data.payload;
        window.wysiwygState.currentStyles = styles;

        // Populate inputs
        const bgColor = document.getElementById('propBgColor');
        const bgTransparent = document.getElementById('propBgTransparent');
        const textColor = document.getElementById('propTextColor');
        const textTransparent = document.getElementById('propTextTransparent');
        const fontSize = document.getElementById('propFontSize');
        const fontSizeValue = document.getElementById('propFontSizeValue');
        const padding = document.getElementById('propPadding');
        const borderRadius = document.getElementById('propBorderRadius');

        if (bgColor) {
            const bgHex = rgbToHex(styles.backgroundColor);
            const isTransparent = !bgHex;
            if (bgTransparent) {
                bgTransparent.checked = isTransparent;
            }
            bgColor.disabled = isTransparent;
            if (!isTransparent) {
                bgColor.value = bgHex;
            }
        }
        if (textColor) {
            const textHex = rgbToHex(styles.color);
            const isTransparent = !textHex;
            if (textTransparent) {
                textTransparent.checked = isTransparent;
            }
            textColor.disabled = isTransparent;
            if (!isTransparent) {
                textColor.value = textHex;
            }
        }
        if (fontSize && styles.fontSize) {
            const size = parseInt(styles.fontSize);
            fontSize.value = size;
            if (fontSizeValue) fontSizeValue.textContent = `${size}px`;
        }
        if (padding && styles.padding) {
            padding.value = parseInt(styles.padding) || 0;
        }
        if (borderRadius && styles.borderRadius) {
            borderRadius.value = parseInt(styles.borderRadius) || 0;
        }
    }
});

// Helper: RGB to Hex
function rgbToHex(rgb) {
    if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return null;
    const match = rgb.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
    if (!match) return null;
    if (match[4] !== undefined && parseFloat(match[4]) < 1) return null;
    const hex = (x) => ('0' + parseInt(x).toString(16)).slice(-2);
    return `#${hex(match[1])}${hex(match[2])}${hex(match[3])}`;
}

// Send style change to iframe
function applyStyle(property, value) {
    const iframe = (typeof getActivePreviewFrame === 'function' ? getActivePreviewFrame() : null)
        || document.getElementById('appPreview');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({
            type: 'APPLY_STYLE',
            payload: { property, value }
        }, '*');
    }
}

// Save styles to project CSS file
async function saveStylesToFile() {
    if (!state.currentProject) {
        addMessage('No project selected', 'system');
        return;
    }

    const selectedEl = window.wysiwygState.selectedElement;
    if (!selectedEl) {
        addMessage('No element selected', 'system');
        return;
    }

    // Build selector (prefer ID, then class, then tag)
    let selector;
    if (selectedEl.id) {
        selector = `#${selectedEl.id}`;
    } else if (selectedEl.className) {
        const classes = selectedEl.className.split(' ').filter(c => c.trim());
        selector = classes.length > 0 ? `.${classes[0]}` : selectedEl.tagName.toLowerCase();
    } else {
        selector = selectedEl.tagName.toLowerCase();
    }

    // Collect current property values
    const bgColorInput = document.getElementById('propBgColor');
    const bgTransparent = document.getElementById('propBgTransparent');
    const textColorInput = document.getElementById('propTextColor');
    const textTransparent = document.getElementById('propTextTransparent');
    const bgColor = bgColorInput?.value;
    const textColor = textColorInput?.value;
    const fontSize = document.getElementById('propFontSize')?.value;
    const padding = document.getElementById('propPadding')?.value;
    const borderRadius = document.getElementById('propBorderRadius')?.value;

    const properties = {};
    if (bgTransparent?.checked) {
        properties['background-color'] = 'transparent';
    } else if (bgColor) {
        properties['background-color'] = bgColor;
    }
    if (textTransparent?.checked) {
        properties['color'] = 'transparent';
    } else if (textColor) {
        properties['color'] = textColor;
    }
    if (fontSize) properties['font-size'] = `${fontSize}px`;
    if (padding) properties['padding'] = `${padding}px`;
    if (borderRadius) properties['border-radius'] = `${borderRadius}px`;

    try {
        const response = await fetch(`/api/projects/${state.currentProject.name}/styles`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                file: 'styles.css',  // Default target file
                selector,
                properties
            })
        });

        const result = await response.json();

        if (result.success) {
            addMessage(`Saved styles for ${selector} to styles.css`, 'system');

            // Reload preview to show persisted changes
            const iframe = (typeof getActivePreviewFrame === 'function' ? getActivePreviewFrame() : null)
                || document.getElementById('appPreview');
            if (iframe) {
                iframe.contentWindow.location.reload();
            }
        } else {
            addMessage(`Save failed: ${result.error}`, 'system');
        }
    } catch (err) {
        addMessage(`Error saving: ${err.message}`, 'system');
    }
}

