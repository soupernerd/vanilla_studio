// ============================================================
// CODEMIRROR 6 - Syntax Highlighted Code Editor
// MS-0016: Text Editor Upgrade
// MS-0022: Custom side search panel
// ============================================================

// Import CodeMirror from ESM CDN
import { EditorState, StateEffect, StateField } from 'https://esm.sh/@codemirror/state@6';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightSpecialChars, drawSelection, highlightActiveLineGutter, rectangularSelection, crosshairCursor, Decoration, ViewPlugin } from 'https://esm.sh/@codemirror/view@6';
import { defaultKeymap, history, historyKeymap, indentWithTab } from 'https://esm.sh/@codemirror/commands@6';
import { searchKeymap, highlightSelectionMatches, search, openSearchPanel, SearchQuery, findNext, findPrevious, replaceNext, replaceAll, setSearchQuery, getSearchQuery } from 'https://esm.sh/@codemirror/search@6';
import { foldGutter, indentOnInput, syntaxHighlighting, defaultHighlightStyle, bracketMatching, foldKeymap } from 'https://esm.sh/@codemirror/language@6';
import { javascript } from 'https://esm.sh/@codemirror/lang-javascript@6';
import { html } from 'https://esm.sh/@codemirror/lang-html@6';
import { css } from 'https://esm.sh/@codemirror/lang-css@6';
import { json } from 'https://esm.sh/@codemirror/lang-json@6';
import { markdown } from 'https://esm.sh/@codemirror/lang-markdown@6';

// ============================================================
// Custom Theme (Dark mode to match Vanilla Studio)
// MS-0021: Darker, less neon colors
// ============================================================
const vanillaTheme = EditorView.theme({
    '&': {
        backgroundColor: '#0d0d14',
        color: '#c8c8d0',
        height: '100%',
        fontSize: '13px',
        fontFamily: '"Fira Code", "Consolas", "Monaco", monospace'
    },
    '.cm-content': {
        caretColor: '#6699cc',
        padding: '8px 0',
        position: 'relative',
        zIndex: 1
    },
    '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: '#6699cc'
    },
    // MS-0028: Selection visibility fix
    // drawSelection() creates .cm-selectionLayer with .cm-selectionBackground divs
    // These need explicit styling with high visibility
    '.cm-selectionLayer': {
        zIndex: '0 !important'
    },
    '.cm-selectionBackground': {
        backgroundColor: 'rgba(38, 79, 120, 0.35) !important'
    },
    '&.cm-focused .cm-selectionBackground': {
        backgroundColor: 'rgba(38, 79, 120, 0.35) !important'
    },
    // MS-0028: Ensure selected text is readable (white on blue)
    '.cm-line ::selection': {
        backgroundColor: '#264f78 !important',
        color: '#ffffff !important'
    },
    // highlightSelectionMatches adds .cm-selectionMatch for other occurrences
    '.cm-selectionMatch': {
        backgroundColor: '#2e5c3a !important',
        outline: '1px solid #4a8a5a'
    },
    '.cm-gutters': {
        backgroundColor: '#0a0a10',
        color: '#5a5a6a',
        border: 'none',
        borderRight: '1px solid #1a1a24'
    },
    '.cm-activeLineGutter': {
        backgroundColor: '#12121a'
    },
    '.cm-activeLine': {
        backgroundColor: '#12121a'
    },
    '.cm-foldGutter': {
        width: '12px'
    },
    '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 8px 0 16px',
        minWidth: '40px'
    },
    // Search panel styling
    '.cm-panels': {
        backgroundColor: '#0a0a10',
        color: '#c8c8d0'
    },
    '.cm-panels.cm-panels-top': {
        borderBottom: '1px solid #1a1a24'
    },
    '.cm-searchMatch': {
        backgroundColor: '#3a4a5a',
        outline: '1px solid #5a6a7a'
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: '#4a5a6a',
        outline: '1px solid #6699cc'
    },
    // MS-0028: Style for "highlight selection matches" (other occurrences of selected text)
    // Make these distinct from the actual selection
    '.cm-selectionMatch': {
        backgroundColor: '#2e5c3a !important',
        borderRadius: '2px'
    },
    // Line highlight effect (for go-to-line from search)
    '.cm-highlightedLine': {
        backgroundColor: '#1a2a3a !important'
    },
    // Bracket matching
    '.cm-matchingBracket': {
        backgroundColor: '#3a4a5a',
        outline: '1px solid #6699cc'
    }
}, { dark: true });

// ============================================================
// Syntax Highlighting Colors
// MS-0021: Softer, less saturated colors
// ============================================================
import { HighlightStyle } from 'https://esm.sh/@codemirror/language@6';
import { tags } from 'https://esm.sh/@lezer/highlight@1';

const vanillaHighlightStyle = HighlightStyle.define([
    { tag: tags.keyword, color: '#a58ec4' },
    { tag: tags.operator, color: '#7cb3cc' },
    { tag: tags.special(tags.variableName), color: '#d0d0d8' },
    { tag: tags.typeName, color: '#d4b88c' },
    { tag: tags.atom, color: '#cc9878' },
    { tag: tags.number, color: '#cc9878' },
    { tag: tags.definition(tags.variableName), color: '#7899bb' },
    { tag: tags.string, color: '#99b87c' },
    { tag: tags.special(tags.string), color: '#99b87c' },
    { tag: tags.comment, color: '#5a5a6a', fontStyle: 'italic' },
    { tag: tags.variableName, color: '#d0d0d8' },
    { tag: tags.tagName, color: '#c47878' },
    { tag: tags.bracket, color: '#7cb3cc' },
    { tag: tags.meta, color: '#d4b88c' },
    { tag: tags.link, color: '#7899bb', textDecoration: 'underline' },
    { tag: tags.heading, color: '#7cb3cc', fontWeight: 'bold' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strong, fontWeight: 'bold' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: tags.className, color: '#d4b88c' },
    { tag: tags.propertyName, color: '#7899bb' },
    { tag: tags.attributeName, color: '#d4b88c' },
    { tag: tags.attributeValue, color: '#99b87c' },
    { tag: tags.function(tags.variableName), color: '#7899bb' },
    { tag: tags.bool, color: '#cc9878' },
    { tag: tags.null, color: '#cc9878' },
    { tag: tags.regexp, color: '#99b87c' },
]);

// ============================================================
// Line Highlight Effect (for search navigation)
// ============================================================
const highlightLineEffect = StateEffect.define();
const highlightedLineField = StateField.define({
    create() { return null; },
    update(value, tr) {
        for (let e of tr.effects) {
            if (e.is(highlightLineEffect)) return e.value;
        }
        return value;
    }
});

const highlightLineDecoration = EditorView.decorations.compute([highlightedLineField], state => {
    const lineNum = state.field(highlightedLineField);
    if (lineNum === null) return import('https://esm.sh/@codemirror/view@6').then(m => m.Decoration.none);
    // We need to return synchronously, so we'll handle this differently
    return null;
});

// ============================================================
// Language Detection
// ============================================================
function getLanguageExtension(filePath) {
    if (!filePath) return [];
    const ext = filePath.split('.').pop().toLowerCase();
    const map = {
        'js': javascript(),
        'mjs': javascript(),
        'jsx': javascript({ jsx: true }),
        'ts': javascript({ typescript: true }),
        'tsx': javascript({ jsx: true, typescript: true }),
        'html': html(),
        'htm': html(),
        'css': css(),
        'json': json(),
        'md': markdown(),
        'markdown': markdown(),
        'txt': [],
    };
    return map[ext] || [];
}

// ============================================================
// CodeMirror Editor Class
// ============================================================
class VanillaCodeEditor {
    constructor(container) {
        this.container = container;
        this.view = null;
        this.currentFilePath = null;
        this.onChangeCallback = null;
        this.highlightTimeout = null;
        this.autoSaveTimeout = null; // MS-0029: debounced auto-save
    }

    initialize(content, filePath, onChange) {
        // Destroy existing editor if any
        if (this.view) {
            this.view.destroy();
        }

        // Clear any pending auto-save
        if (this.autoSaveTimeout) {
            clearTimeout(this.autoSaveTimeout);
            this.autoSaveTimeout = null;
        }

        this.currentFilePath = filePath;
        this.onChangeCallback = onChange;
        const languageExtension = getLanguageExtension(filePath);

        // MS-0029: Reference to 'this' for closure
        const self = this;

        const extensions = [
            lineNumbers(),
            highlightActiveLineGutter(),
            highlightSpecialChars(),
            history(),
            foldGutter(),
            drawSelection(),
            indentOnInput(),
            syntaxHighlighting(vanillaHighlightStyle),
            syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
            bracketMatching(),
            highlightActiveLine(),
            highlightSelectionMatches(),
            rectangularSelection(),
            crosshairCursor(),
            keymap.of([
                ...defaultKeymap,
                ...searchKeymap,
                ...historyKeymap,
                ...foldKeymap,
                indentWithTab
            ]),
            vanillaTheme,
            languageExtension,
            // Ctrl+S to save
            keymap.of([{
                key: 'Mod-s',
                run: () => {
                    if (typeof saveActiveFileEdits === 'function') {
                        saveActiveFileEdits();
                    }
                    return true;
                }
            }]),
            // Track changes
            EditorView.updateListener.of((update) => {
                if (update.docChanged) {
                    if (self.onChangeCallback) {
                        self.onChangeCallback(self.getValue());
                    }
                    // MS-0029: Debounced auto-save to IndexedDB (every 2 seconds after last change)
                    if (self.autoSaveTimeout) {
                        clearTimeout(self.autoSaveTimeout);
                    }
                    self.autoSaveTimeout = setTimeout(() => {
                        self.saveStateToIndexedDB();
                    }, 2000);
                }
            })
        ];

        const state = EditorState.create({
            doc: content || '',
            extensions
        });

        this.view = new EditorView({
            state,
            parent: this.container
        });

        // Focus the editor
        this.view.focus();
    }

    getValue() {
        return this.view?.state.doc.toString() || '';
    }

    setValue(content) {
        if (!this.view) return;
        this.view.dispatch({
            changes: {
                from: 0,
                to: this.view.state.doc.length,
                insert: content || ''
            }
        });
    }

    /**
     * Go to a specific line number and optionally highlight text
     * MS-0012: Preserve search-to-line functionality
     */
    goToLine(lineNumber, highlightText = '') {
        if (!this.view) return;

        const doc = this.view.state.doc;
        const totalLines = doc.lines;
        const targetLine = Math.min(Math.max(1, lineNumber), totalLines);
        const line = doc.line(targetLine);

        // Calculate selection range
        let selStart = line.from;
        let selEnd = line.from;

        if (highlightText && highlightText.length > 0) {
            const lineContent = line.text;
            const matchIndex = lineContent.toLowerCase().indexOf(highlightText.toLowerCase());
            if (matchIndex >= 0) {
                selStart = line.from + matchIndex;
                selEnd = selStart + highlightText.length;
            }
        }

        // Set selection and scroll into view
        this.view.dispatch({
            selection: { anchor: selStart, head: selEnd },
            scrollIntoView: true,
            effects: EditorView.scrollIntoView(selStart, {
                y: 'center'  // Center the line vertically
            })
        });

        // Apply temporary line highlight effect
        this.highlightLine(targetLine);

        // Focus the editor
        this.view.focus();
    }

    /**
     * Temporarily highlight a line (for visual feedback)
     */
    highlightLine(lineNumber) {
        if (!this.view) return;

        const doc = this.view.state.doc;
        const line = doc.line(Math.min(lineNumber, doc.lines));

        // Clear any existing highlight timeout
        if (this.highlightTimeout) {
            clearTimeout(this.highlightTimeout);
        }

        // Add highlight class to the line
        const lineEl = this.view.domAtPos(line.from).node;
        let lineContainer = lineEl;
        while (lineContainer && !lineContainer.classList?.contains('cm-line')) {
            lineContainer = lineContainer.parentElement;
        }
        if (lineContainer) {
            lineContainer.classList.add('cm-highlightedLine');

            // Remove highlight after 2 seconds
            this.highlightTimeout = setTimeout(() => {
                lineContainer.classList.remove('cm-highlightedLine');
            }, 2000);
        }
    }

    /**
     * Open the search panel
     */
    openSearch() {
        if (!this.view) return;
        openSearchPanel(this.view);
    }

    /**
     * Focus the editor
     */
    focus() {
        this.view?.focus();
    }

    /**
     * Check if editor is initialized
     */
    isReady() {
        return this.view !== null;
    }

    /**
     * Destroy the editor
     */
    destroy() {
        if (this.highlightTimeout) {
            clearTimeout(this.highlightTimeout);
        }
        this.view?.destroy();
        this.view = null;
        this.currentFilePath = null;
    }

    /**
     * MS-0029: Get the current file path
     */
    getFilePath() {
        return this.currentFilePath;
    }

    /**
     * MS-0029: Get cursor position for state persistence
     */
    getCursorPosition() {
        if (!this.view) return null;
        const selection = this.view.state.selection.main;
        return {
            anchor: selection.anchor,
            head: selection.head
        };
    }

    /**
     * MS-0029: Restore cursor position
     */
    setCursorPosition(pos) {
        if (!this.view || !pos) return;
        try {
            this.view.dispatch({
                selection: { anchor: pos.anchor, head: pos.head }
            });
        } catch (e) {
            console.warn('[CodeMirror] Failed to restore cursor:', e);
        }
    }

    /**
     * MS-0029: Save editor state to IndexedDB
     * Call this periodically or on significant changes
     */
    async saveStateToIndexedDB() {
        if (!this.view || !this.currentFilePath) return;
        if (typeof VanillaDB === 'undefined' || !VanillaDB.isAvailable()) return;

        const projectName = window.VanillaApp?.state?.currentProject;
        if (!projectName) return;

        try {
            await VanillaDB.editorHistory.save(projectName, this.currentFilePath, {
                content: this.getValue(),
                cursorPosition: this.getCursorPosition()
            });
        } catch (err) {
            console.warn('[CodeMirror] Failed to save state to IndexedDB:', err);
        }
    }

    /**
     * MS-0029: Load editor state from IndexedDB
     * Returns the saved state if available
     */
    async loadStateFromIndexedDB(filePath) {
        if (typeof VanillaDB === 'undefined' || !VanillaDB.isAvailable()) return null;

        const projectName = window.VanillaApp?.state?.currentProject;
        if (!projectName) return null;

        try {
            return await VanillaDB.editorHistory.load(projectName, filePath);
        } catch (err) {
            console.warn('[CodeMirror] Failed to load state from IndexedDB:', err);
            return null;
        }
    }
}

// ============================================================
// Global Instance & Integration
// ============================================================
window.vanillaCodeEditor = null;
window.codemirrorReady = false;

/**
 * Initialize CodeMirror in the container
 */
function initCodeMirror() {
    const container = document.getElementById('codemirrorContainer');
    if (!container) {
        console.warn('CodeMirror container not found');
        return false;
    }

    if (!window.vanillaCodeEditor) {
        window.vanillaCodeEditor = new VanillaCodeEditor(container);
    }

    window.codemirrorReady = true;
    console.log('[CodeMirror] Editor initialized');
    return true;
}

/**
 * Show CodeMirror editor with content
 */
window.showCodeMirrorEditor = function (content, filePath, onChange) {
    const container = document.getElementById('codemirrorContainer');
    const fallbackEditor = document.getElementById('fileEditor');

    if (!window.codemirrorReady) {
        initCodeMirror();
    }

    if (window.vanillaCodeEditor && container) {
        // Hide fallback, show CodeMirror
        if (fallbackEditor) fallbackEditor.classList.add('hidden');
        container.classList.remove('hidden');

        // Initialize with content
        window.vanillaCodeEditor.initialize(content, filePath, onChange);

        // MS-0029: Restore cursor position from IndexedDB
        window.vanillaCodeEditor.loadStateFromIndexedDB(filePath).then(savedState => {
            if (savedState && savedState.cursorPosition) {
                // Only restore cursor if file content hasn't changed since last save
                // (This prevents jumping to invalid positions after external edits)
                const savedContent = savedState.content || '';
                const currentContent = content || '';

                if (savedContent === currentContent) {
                    window.vanillaCodeEditor.setCursorPosition(savedState.cursorPosition);
                    console.log('[CodeMirror] MS-0029: Restored cursor position');
                } else {
                    console.log('[CodeMirror] MS-0029: Content changed, skip cursor restore');
                }
            }
        }).catch(err => {
            console.warn('[CodeMirror] MS-0029: Failed to restore state:', err);
        });

        return true;
    }

    // Fallback to textarea
    console.warn('[CodeMirror] Falling back to textarea');
    if (container) container.classList.add('hidden');
    if (fallbackEditor) {
        fallbackEditor.classList.remove('hidden');
        fallbackEditor.value = content || '';
    }
    return false;
};

/**
 * Hide CodeMirror editor
 */
window.hideCodeMirrorEditor = function () {
    const container = document.getElementById('codemirrorContainer');
    if (container) container.classList.add('hidden');
};

/**
 * Get CodeMirror content
 */
window.getCodeMirrorContent = function () {
    if (window.vanillaCodeEditor?.isReady()) {
        return window.vanillaCodeEditor.getValue();
    }
    // Fallback to textarea
    const fallback = document.getElementById('fileEditor');
    return fallback?.value || '';
};

/**
 * Go to line in CodeMirror (MS-0012 compatibility)
 */
window.codeMirrorGoToLine = function (lineNumber, highlightText = '') {
    if (window.vanillaCodeEditor?.isReady()) {
        window.vanillaCodeEditor.goToLine(lineNumber, highlightText);
        return true;
    }
    return false;
};

/**
 * Focus CodeMirror editor
 */
window.focusCodeMirror = function () {
    if (window.vanillaCodeEditor?.isReady()) {
        window.vanillaCodeEditor.focus();
        return true;
    }
    return false;
};

// ============================================================
// MS-0022: Custom Side Search Panel Manager
// ============================================================
class EditorSearchPanel {
    constructor() {
        this.panel = document.getElementById('editorSearchPanel');
        this.toggle = document.getElementById('searchPanelToggle');
        this.closeBtn = document.getElementById('closeSearchPanel');
        this.searchInput = document.getElementById('editorSearchInput');
        this.replaceInput = document.getElementById('editorReplaceInput');
        this.matchCount = document.getElementById('searchMatchCount');
        this.caseSensitive = document.getElementById('searchCaseSensitive');
        this.wholeWord = document.getElementById('searchWholeWord');
        this.regexMode = document.getElementById('searchRegex');
        this.prevBtn = document.getElementById('searchPrevBtn');
        this.nextBtn = document.getElementById('searchNextBtn');
        this.replaceBtn = document.getElementById('replaceBtn');
        this.replaceAllBtn = document.getElementById('replaceAllBtn');

        this.searchDebounce = null;
        this.currentMatches = [];
        this.currentMatchIndex = -1;

        this.bindEvents();
        this.restoreState();
    }

    bindEvents() {
        // Click anywhere on collapsed panel to expand
        this.panel?.addEventListener('click', (e) => {
            if (this.panel.classList.contains('collapsed')) {
                e.stopPropagation();
                this.expand();
            }
        });

        // Close button - use capture to ensure it fires
        this.closeBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.collapse();
        }, true);

        // Search input
        this.searchInput?.addEventListener('input', () => this.debouncedSearch());
        this.searchInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) {
                    this.findPrev();
                } else {
                    this.findNext();
                }
            } else if (e.key === 'Escape') {
                this.collapse();
            }
        });

        // Replace input
        this.replaceInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.replace();
            } else if (e.key === 'Escape') {
                this.collapse();
            }
        });

        // Option toggles
        [this.caseSensitive, this.wholeWord, this.regexMode].forEach(el => {
            el?.addEventListener('change', () => this.debouncedSearch());
        });

        // Navigation buttons
        this.prevBtn?.addEventListener('click', () => this.findPrev());
        this.nextBtn?.addEventListener('click', () => this.findNext());
        this.replaceBtn?.addEventListener('click', () => this.replace());
        this.replaceAllBtn?.addEventListener('click', () => this.replaceAllMatches());

        // Keyboard shortcut (Ctrl+Shift+F)
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'f') {
                e.preventDefault();
                this.expand();
                this.searchInput?.focus();
            }
        });
    }

    expand() {
        this.panel?.classList.remove('collapsed');
        this.saveState();
        setTimeout(() => this.searchInput?.focus(), 50);
    }

    collapse() {
        this.panel?.classList.add('collapsed');
        this.saveState();
        window.vanillaCodeEditor?.focus();
    }

    isExpanded() {
        return !this.panel?.classList.contains('collapsed');
    }

    debouncedSearch() {
        clearTimeout(this.searchDebounce);
        this.searchDebounce = setTimeout(() => this.performSearch(), 150);
    }

    performSearch() {
        const searchTerm = this.searchInput?.value || '';
        this.saveState();

        if (!searchTerm || !window.vanillaCodeEditor?.isReady()) {
            this.matchCount.textContent = '0/0';
            this.currentMatches = [];
            this.currentMatchIndex = -1;
            return;
        }

        const view = window.vanillaCodeEditor.view;
        const doc = view.state.doc.toString();
        const caseSensitive = this.caseSensitive?.checked || false;
        const wholeWord = this.wholeWord?.checked || false;
        const isRegex = this.regexMode?.checked || false;

        // Build search pattern
        let pattern;
        try {
            if (isRegex) {
                pattern = new RegExp(searchTerm, caseSensitive ? 'g' : 'gi');
            } else {
                let escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                if (wholeWord) {
                    escaped = `\\b${escaped}\\b`;
                }
                pattern = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
            }
        } catch (e) {
            this.matchCount.textContent = 'Invalid';
            return;
        }

        // Find all matches
        this.currentMatches = [];
        let match;
        while ((match = pattern.exec(doc)) !== null) {
            this.currentMatches.push({
                from: match.index,
                to: match.index + match[0].length,
                text: match[0]
            });
        }

        // Update match count
        if (this.currentMatches.length > 0) {
            // Find closest match to cursor
            const cursor = view.state.selection.main.head;
            this.currentMatchIndex = 0;
            for (let i = 0; i < this.currentMatches.length; i++) {
                if (this.currentMatches[i].from >= cursor) {
                    this.currentMatchIndex = i;
                    break;
                }
            }
            this.matchCount.textContent = `${this.currentMatchIndex + 1}/${this.currentMatches.length}`;
        } else {
            this.currentMatchIndex = -1;
            this.matchCount.textContent = '0/0';
        }
    }

    findNext() {
        if (this.currentMatches.length === 0) {
            this.performSearch();
            if (this.currentMatches.length === 0) return;
        }

        this.currentMatchIndex = (this.currentMatchIndex + 1) % this.currentMatches.length;
        this.goToMatch(this.currentMatchIndex);
    }

    findPrev() {
        if (this.currentMatches.length === 0) {
            this.performSearch();
            if (this.currentMatches.length === 0) return;
        }

        this.currentMatchIndex = (this.currentMatchIndex - 1 + this.currentMatches.length) % this.currentMatches.length;
        this.goToMatch(this.currentMatchIndex);
    }

    goToMatch(index) {
        if (index < 0 || index >= this.currentMatches.length) return;

        const match = this.currentMatches[index];
        const view = window.vanillaCodeEditor?.view;
        if (!view) return;

        view.dispatch({
            selection: { anchor: match.from, head: match.to },
            scrollIntoView: true,
            effects: EditorView.scrollIntoView(match.from, { y: 'center' })
        });

        this.matchCount.textContent = `${index + 1}/${this.currentMatches.length}`;
    }

    replace() {
        if (this.currentMatchIndex < 0 || !window.vanillaCodeEditor?.isReady()) return;

        const match = this.currentMatches[this.currentMatchIndex];
        const replaceWith = this.replaceInput?.value || '';
        const view = window.vanillaCodeEditor.view;

        view.dispatch({
            changes: { from: match.from, to: match.to, insert: replaceWith }
        });

        // Re-search after replacement
        setTimeout(() => this.performSearch(), 50);
    }

    replaceAllMatches() {
        if (this.currentMatches.length === 0 || !window.vanillaCodeEditor?.isReady()) return;

        const replaceWith = this.replaceInput?.value || '';
        const view = window.vanillaCodeEditor.view;

        // Build changes array (reverse order to preserve positions)
        const changes = this.currentMatches
            .slice()
            .reverse()
            .map(m => ({ from: m.from, to: m.to, insert: replaceWith }));

        view.dispatch({ changes });

        // Re-search after replacement
        setTimeout(() => this.performSearch(), 50);
    }

    saveState() {
        const state = {
            expanded: this.isExpanded(),
            searchTerm: this.searchInput?.value || '',
            replaceTerm: this.replaceInput?.value || '',
            caseSensitive: this.caseSensitive?.checked || false,
            wholeWord: this.wholeWord?.checked || false,
            regex: this.regexMode?.checked || false
        };
        localStorage.setItem('vanillaEditorSearch', JSON.stringify(state));
    }

    restoreState() {
        try {
            const saved = localStorage.getItem('vanillaEditorSearch');
            if (!saved) return;

            const state = JSON.parse(saved);

            if (state.expanded && this.panel) {
                this.panel.classList.remove('collapsed');
            }
            if (state.searchTerm && this.searchInput) {
                this.searchInput.value = state.searchTerm;
            }
            if (state.replaceTerm && this.replaceInput) {
                this.replaceInput.value = state.replaceTerm;
            }
            if (this.caseSensitive) this.caseSensitive.checked = state.caseSensitive || false;
            if (this.wholeWord) this.wholeWord.checked = state.wholeWord || false;
            if (this.regexMode) this.regexMode.checked = state.regex || false;

            // Re-search if there's a search term
            if (state.searchTerm) {
                setTimeout(() => this.performSearch(), 100);
            }
        } catch (e) {
            console.warn('[SearchPanel] Could not restore state:', e);
        }
    }

    // Called when file changes to refresh search
    refresh() {
        if (this.searchInput?.value) {
            this.performSearch();
        }
    }
}

// Global search panel instance
window.editorSearchPanel = null;

function initSearchPanel() {
    const panel = document.getElementById('editorSearchPanel');
    if (panel && !window.editorSearchPanel) {
        window.editorSearchPanel = new EditorSearchPanel();
        console.log('[SearchPanel] Initialized');
    }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initCodeMirror();
        initSearchPanel();
    });
} else {
    // DOM already loaded, init on next tick to ensure container exists
    setTimeout(() => {
        initCodeMirror();
        initSearchPanel();
    }, 0);
}

// MS-0029: Save editor state before page unload (refresh/close)
window.addEventListener('beforeunload', () => {
    if (window.vanillaCodeEditor?.isReady()) {
        // Synchronous save attempt - may not complete on fast closes
        // The debounced auto-save already catches most changes
        try {
            window.vanillaCodeEditor.saveStateToIndexedDB();
        } catch (e) {
            // Ignore errors during unload
        }
    }
});

// MS-0029: Also save when visibility changes (tab switch)
document.addEventListener('visibilitychange', () => {
    if (document.hidden && window.vanillaCodeEditor?.isReady()) {
        window.vanillaCodeEditor.saveStateToIndexedDB();
    }
});

console.log('[CodeMirror] Module loaded');
