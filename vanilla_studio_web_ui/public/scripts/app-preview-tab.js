// ============================================================
// PREVIEW TAB (Quarantined - not loaded by vanilla runtime)
// ============================================================

// This module keeps preview-tab logic isolated for future personalities.
// It is intentionally not included in index.html for vanilla mode.

function listHtmlFiles(files, parentPath = '', entries = []) {
    if (!files) return entries;
    files.forEach(file => {
        const currentPath = parentPath ? `${parentPath}/${file.name}` : file.name;
        if (file.type === 'directory' && file.children) {
            listHtmlFiles(file.children, currentPath, entries);
        } else if (isHtmlFile(file.name)) {
            entries.push({ path: currentPath, name: file.name, depth: parentPath ? parentPath.split('/').length : 0 });
        }
    });
    return entries;
}

function getPreviewEntryKey(projectName) {
    return `vanilla_preview_entry_${projectName}`;
}

function getStoredPreviewEntry(projectName) {
    if (!projectName) return null;
    return localStorage.getItem(getPreviewEntryKey(projectName));
}

function setStoredPreviewEntry(projectName, entryPath) {
    if (!projectName) return;
    const key = getPreviewEntryKey(projectName);
    if (!entryPath) {
        localStorage.removeItem(key);
        return;
    }
    localStorage.setItem(key, entryPath);
}

function detectPreviewEntry(files) {
    const htmlFiles = listHtmlFiles(files);
    if (htmlFiles.length === 0) return null;
    const preferred = ['index.html', 'index.htm', 'main.html'];
    const rootFiles = htmlFiles.filter(f => f.depth === 0);
    for (const name of preferred) {
        const match = rootFiles.find(f => f.name.toLowerCase() === name);
        if (match) return match.path;
    }
    if (rootFiles.length > 0) return rootFiles[0].path;
    return htmlFiles[0].path;
}

async function loadProjectPreview(projectName, files = null) {
    if (!elements?.appPreview || !elements?.placeholderPreview) return;
    if (!files) {
        files = await fetchFiles(projectName);
    }

    const showPlaceholder = (title, msg) => {
        elements.appPreview.classList.add('hidden');
        elements.placeholderPreview.classList.remove('hidden');
        elements.placeholderPreview.innerHTML = `
            <div class="placeholder-content">
                <h3>${title}</h3>
                <p>${msg}</p>
            </div>
        `;
    };

    const storedEntry = getStoredPreviewEntry(projectName);
    const validStoredEntry = storedEntry && filePathExists(files, storedEntry);
    const previewEntry = validStoredEntry ? storedEntry : detectPreviewEntry(files);

    if (!previewEntry) {
        showPlaceholder('No preview yet', 'Add an HTML file or set a preview entry.');
        return;
    }

    elements.placeholderPreview.classList.add('hidden');
    elements.appPreview.classList.remove('hidden');

    const rootEntries = new Set(['index.html', 'index.htm', 'main.html']);
    const isRootEntry = previewEntry && !previewEntry.includes('/') && rootEntries.has(previewEntry.toLowerCase());
    const previewUrl = isRootEntry
        ? `/projects/${projectName}/`
        : `/projects/${projectName}/${previewEntry}`;

    if (elements.appPreview.src.includes(previewUrl)) {
        elements.appPreview.contentWindow.location.reload();
    } else {
        elements.appPreview.src = previewUrl;
    }

    if (typeof attachEditorRuntime === 'function') {
        attachEditorRuntime(elements.appPreview);
    }

    if (typeof updatePreviewHeader === 'function') {
        updatePreviewHeader(`localhost:3456${previewUrl}`);
    }
}
