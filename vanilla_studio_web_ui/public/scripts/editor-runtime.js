// editor-runtime.js
// Injected into the Live Preview iframe to enable WYSIWYG editing

(function () {
    console.log('Editor runtime injected');

    let designMode = false;
    let hoveredElement = null;
    let selectedElement = null;
    const history = { undo: [], redo: [] };
    const HIGHLIGHT_ID = 'vanilla-editor-highlight';
    const SELECT_ID = 'vanilla-editor-selection';

    // Create highlight overlays
    function createOverlay(id, color) {
        let el = document.getElementById(id);
        if (!el) {
            el = document.createElement('div');
            el.id = id;
            el.style.position = 'absolute';
            el.style.pointerEvents = 'none'; // Click through
            el.style.border = `2px solid ${color}`;
            el.style.zIndex = '9999';
            el.style.display = 'none';
            document.body.appendChild(el);
        }
        return el;
    }

    const hoverBox = createOverlay(HIGHLIGHT_ID, '#3b82f6'); // Blue
    const selectBox = createOverlay(SELECT_ID, '#10b981');   // Green

    // Message Listener
    window.addEventListener('message', (event) => {
        const { type, payload } = event.data;

        if (type === 'TOGGLE_DESIGN_MODE') {
            designMode = payload;
            console.log(`Design Mode: ${designMode ? 'ON' : 'OFF'}`);
            if (!designMode) {
                hoverBox.style.display = 'none';
                selectBox.style.display = 'none';
            }
        }

        if (type === 'GET_STYLES') {
            if (selectedElement) {
                const computed = window.getComputedStyle(selectedElement);
                window.parent.postMessage({
                    type: 'ELEMENT_STYLES',
                    payload: {
                        backgroundColor: computed.backgroundColor,
                        color: computed.color,
                        fontSize: computed.fontSize,
                        padding: computed.padding,
                        borderRadius: computed.borderRadius,
                        fontFamily: computed.fontFamily,
                        fontWeight: computed.fontWeight
                    }
                }, '*');
            }
        }

        if (type === 'APPLY_STYLE') {
            if (selectedElement && payload) {
                const { property, value } = payload;
                const uid = ensureUid(selectedElement);
                const before = selectedElement.style[property];
                selectedElement.style[property] = value;
                pushAction({
                    type: 'style',
                    property,
                    before,
                    after: value,
                    uid
                });

                // Reposition selection box if element size changes
                positionOverlay(selectBox, selectedElement);
            }
        }

        if (type === 'SET_TEXT') {
            if (selectedElement && payload !== undefined) {
                const uid = ensureUid(selectedElement);
                const tag = selectedElement.tagName.toLowerCase();
                if (tag === 'input' || tag === 'textarea') {
                    const before = selectedElement.value || '';
                    selectedElement.value = payload;
                    pushAction({
                        type: 'value',
                        before,
                        after: payload,
                        uid
                    });
                } else {
                    const before = selectedElement.innerText || '';
                    selectedElement.innerText = payload;
                    pushAction({
                        type: 'text',
                        before,
                        after: payload,
                        uid
                    });
                }
                positionOverlay(selectBox, selectedElement);
            }
        }

        if (type === 'DELETE_ELEMENT') {
            if (selectedElement) {
                const uid = ensureUid(selectedElement);
                const parent = selectedElement.parentElement;
                if (!parent) return;
                const parentUid = ensureUid(parent);
                const nextSibling = selectedElement.nextElementSibling;
                const nextSiblingUid = nextSibling ? ensureUid(nextSibling) : null;
                const html = selectedElement.outerHTML;
                pushAction({
                    type: 'delete',
                    uid,
                    parentUid,
                    nextSiblingUid,
                    html
                });
                selectedElement.remove();
                selectedElement = null;
                selectBox.style.display = 'none';
            }
        }

        if (type === 'UNDO') {
            handleUndo();
        }

        if (type === 'REDO') {
            handleRedo();
        }

        if (type === 'CLEAR_SELECTION') {
            selectedElement = null;
            selectBox.style.display = 'none';
        }
    });

    // Interaction Listeners
    document.addEventListener('mouseover', (e) => {
        if (!designMode) return;
        e.stopPropagation();

        const target = e.target;
        if (target === hoverBox || target === selectBox) return; // Ignore overlays
        if (target.tagName === 'BODY' || target.tagName === 'HTML') return;

        hoveredElement = target;
        positionOverlay(hoverBox, target);
    }, true);

    document.addEventListener('click', (e) => {
        if (!designMode) return;
        e.preventDefault();
        e.stopPropagation();

        const target = e.target;
        if (target === hoverBox || target === selectBox) return;

        selectedElement = target;
        ensureUid(selectedElement);
        positionOverlay(selectBox, target);

        // Notify Host
        const tag = target.tagName.toLowerCase();
        const textValue = (tag === 'input' || tag === 'textarea') ? target.value : target.innerText;
        window.parent.postMessage({
            type: 'ELEMENT_SELECTED',
            payload: {
                tagName: target.tagName,
                id: target.id,
                className: target.className,
                innerText: (textValue || '').substring(0, 2000),
                isInput: tag === 'input' || tag === 'textarea'
            }
        }, '*');
    }, true);

    document.addEventListener('pointerdown', () => {
        window.parent.postMessage({ type: 'PREVIEW_POINTER_DOWN' }, '*');
    }, true);

    function positionOverlay(overlay, target) {
        const rect = target.getBoundingClientRect();
        // Adjust for scroll
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;

        overlay.style.top = `${rect.top + scrollY}px`;
        overlay.style.left = `${rect.left + scrollX}px`;
        overlay.style.width = `${rect.width}px`;
        overlay.style.height = `${rect.height}px`;
        overlay.style.display = 'block';
    }

    function ensureUid(el) {
        if (!el.dataset) return null;
        if (!el.dataset.vanillaUid) {
            el.dataset.vanillaUid = `vuid-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        }
        return el.dataset.vanillaUid;
    }

    function findByUid(uid) {
        if (!uid) return null;
        return document.querySelector(`[data-vanilla-uid="${uid}"]`);
    }

    function pushAction(action) {
        history.undo.push(action);
        history.redo = [];
    }

    function handleUndo() {
        const action = history.undo.pop();
        if (!action) return;
        applyAction(action, 'undo');
        history.redo.push(action);
    }

    function handleRedo() {
        const action = history.redo.pop();
        if (!action) return;
        applyAction(action, 'redo');
        history.undo.push(action);
    }

    function applyAction(action, direction) {
        if (action.type === 'style') {
            const el = findByUid(action.uid);
            if (!el) return;
            el.style[action.property] = direction === 'undo' ? action.before : action.after;
            selectedElement = el;
            positionOverlay(selectBox, el);
        } else if (action.type === 'text') {
            const el = findByUid(action.uid);
            if (!el) return;
            el.innerText = direction === 'undo' ? action.before : action.after;
            selectedElement = el;
            positionOverlay(selectBox, el);
        } else if (action.type === 'value') {
            const el = findByUid(action.uid);
            if (!el) return;
            el.value = direction === 'undo' ? action.before : action.after;
            selectedElement = el;
            positionOverlay(selectBox, el);
        } else if (action.type === 'delete') {
            if (direction === 'undo') {
                const parent = findByUid(action.parentUid);
                if (!parent) return;
                const wrapper = document.createElement('div');
                wrapper.innerHTML = action.html;
                const restored = wrapper.firstElementChild;
                if (!restored) return;
                const nextSibling = findByUid(action.nextSiblingUid);
                if (nextSibling) {
                    parent.insertBefore(restored, nextSibling);
                } else {
                    parent.appendChild(restored);
                }
                selectedElement = restored;
                positionOverlay(selectBox, restored);
            } else {
                const el = findByUid(action.uid);
                if (el) el.remove();
                selectedElement = null;
                selectBox.style.display = 'none';
            }
        }
    }

    // Scroll sync (reposition overlays)
    window.addEventListener('scroll', () => {
        if (designMode) {
            if (hoveredElement) positionOverlay(hoverBox, hoveredElement);
            if (selectedElement) positionOverlay(selectBox, selectedElement);
        }
    });

})();
