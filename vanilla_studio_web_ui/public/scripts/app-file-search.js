// ============================================================
// FILE SEARCH - Search Functionality
// ============================================================

const MIN_SEARCH_LENGTH = 3; // MS-0013: Minimum characters before search executes

async function performFileSearch(query) {
    if (!state.currentProject || !elements.fileSearchResults) return;

    if (!query) {
        elements.fileSearchResults.classList.add('hidden');
        elements.fileSearchResults.innerHTML = '';
        return;
    }

    // MS-0013: Require minimum characters to avoid noisy single-char searches
    if (query.length < MIN_SEARCH_LENGTH) {
        elements.fileSearchResults.classList.remove('hidden');
        elements.fileSearchResults.innerHTML = `<div class="muted">Type at least ${MIN_SEARCH_LENGTH} characters...</div>`;
        return;
    }

    try {
        const res = await fetch(`/api/projects/${state.currentProject.name}/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (data.error) {
            renderSearchResults([{ error: data.error }]);
            return;
        }
        renderSearchResults(data.results || []);
    } catch (err) {
        renderSearchResults([{ error: err.message }]);
    }
}

function renderSearchResults(results) {
    if (!elements.fileSearchResults) return;
    elements.fileSearchResults.classList.remove('hidden');

    if (!results || results.length === 0) {
        elements.fileSearchResults.innerHTML = '<div class="muted">No matches.</div>';
        return;
    }

    if (results[0].error) {
        elements.fileSearchResults.innerHTML = `<div class="muted">${escapeHtml(results[0].error)}</div>`;
        return;
    }

    elements.fileSearchResults.innerHTML = results.map(r => {
        // Filename matches show differently than content matches
        if (r.isFilenameMatch || r.line === 0) {
            return `
                <div class="search-result filename-match" data-path="${encodeURIComponent(r.path)}" data-line="0" data-column="0">
                    <span class="search-path">${escapeHtml(r.path)}</span>
                    <span class="search-line">📄 Filename match</span>
                </div>
            `;
        }
        return `
            <div class="search-result" data-path="${encodeURIComponent(r.path)}" data-line="${r.line}" data-column="${r.column}" data-text="${encodeURIComponent(r.text || '')}">
                <span class="search-path">${escapeHtml(r.path)}</span>
                <span class="search-line">Line ${r.line}, Col ${r.column}: ${escapeHtml(r.text)}</span>
            </div>
        `;
    }).join('');

    elements.fileSearchResults.querySelectorAll('.search-result').forEach(item => {
        item.addEventListener('click', () => {
            const path = decodeURIComponent(item.dataset.path || '');
            const line = parseInt(item.dataset.line, 10) || 0;
            const column = parseInt(item.dataset.column, 10) || 0;
            const searchText = decodeURIComponent(item.dataset.text || '');
            if (!path) return;
            if (typeof openFileTab === 'function') {
                const name = path.split('/').pop();
                // MS-0012: Pass line number so tab opens at correct position
                openFileTab(path, name, { goToLine: line, goToColumn: column, highlightText: searchText });
            } else {
                loadFilePreview(path);
            }
        });
    });
}

async function loadFilePreview(filePath) {
    if (!state.currentProject) return;

    const result = await fetchFileContent(state.currentProject.name, filePath);
    const codeView = document.getElementById('filePreview');
    const appPreview = document.getElementById('appPreview');
    const contentEl = document.getElementById('fileContent');
    const pathEl = document.getElementById('filePath');

    // Load File Preview
    if (filePath.endsWith('.png') || filePath.endsWith('.jpg')) {
        // Image handling (simple)
        elements.filePreview.classList.remove('hidden');
        elements.appPreview.classList.add('hidden');
        elements.fileTree.classList.add('hidden');

        const contentEl = document.getElementById('fileContent');
        contentEl.innerHTML = `<img src="/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}" style="max-width:100%">`;
    } else {
        // Text/Code handling
        try {
            const res = await fetch(`/api/projects/${state.currentProject.name}/file?path=${encodeURIComponent(filePath)}`);
            const data = await res.json();

            elements.filePreview.classList.remove('hidden');
            elements.appPreview.classList.add('hidden');

            const pathEl = document.getElementById('filePath');
            pathEl.textContent = filePath;

            const fileContentEl = document.getElementById('fileContent');
            const markdownContentEl = document.getElementById('markdownContent');

            if (filePath.endsWith('.md')) {
                // MARKDOWN MODE
                if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.add('hidden');
                if (markdownContentEl) {
                    markdownContentEl.classList.remove('hidden');
                    if (typeof marked !== 'undefined') {
                        markdownContentEl.innerHTML = marked.parse(data.content);
                    } else {
                        markdownContentEl.textContent = data.content;
                    }
                }
            } else {
                // CODE MODE
                if (markdownContentEl) markdownContentEl.classList.add('hidden');
                if (fileContentEl && fileContentEl.parentElement) fileContentEl.parentElement.classList.remove('hidden');
                if (fileContentEl) fileContentEl.textContent = data.content;
            }

        } catch (e) {
            console.error('Error loading file:', e);
        }
    }
}
