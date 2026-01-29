// ============================================================
// RESIZER LOGIC
// ============================================================

function initResizer() {
    // Helper to prevent iframe event stealing
    const setIframeEvents = (pointerEvents) => {
        const iframes = document.querySelectorAll('iframe');
        iframes.forEach(i => i.style.pointerEvents = pointerEvents);
    };

    // 1. Vertical Resizer (Sidebar)
    const mainResizer = document.getElementById('mainResizer');
    const leftPane = document.querySelector('.left-pane');

    if (mainResizer && leftPane) {
        let isResizing = false;

        mainResizer.addEventListener('mousedown', (e) => {
            e.preventDefault();
            isResizing = true;
            mainResizer.classList.add('dragging');
            document.body.style.cursor = 'col-resize';
            setIframeEvents('none');
        });

        window.addEventListener('mousemove', (e) => {
            if (!isResizing) return;
            let newWidth = e.clientX;
            if (newWidth < 300) newWidth = 300;
            if (newWidth > 800) newWidth = 800;
            leftPane.style.width = `${newWidth}px`;
        });

        window.addEventListener('mouseup', () => {
            if (isResizing) {
                isResizing = false;
                mainResizer.classList.remove('dragging');
                document.body.style.cursor = 'default';
                setIframeEvents('auto');
                saveUISettings();
            }
        });
    }

    // 2. Horizontal Resizer (Split Chat)
    const chatResizer = document.getElementById('chatResizer');
    const chatSection = document.getElementById('chatSection');

    if (chatResizer && chatSection && leftPane) {
        let isResizingChat = false;

        chatResizer.addEventListener('mousedown', (e) => {
            e.preventDefault();
            isResizingChat = true;
            chatResizer.classList.add('dragging');
            document.body.style.cursor = 'row-resize';
            setIframeEvents('none');
        });

        window.addEventListener('mousemove', (e) => {
            if (!isResizingChat) return;
            const paneRect = leftPane.getBoundingClientRect();
            const newHeight = paneRect.bottom - e.clientY;
            if (newHeight < 150) return;
            if (newHeight > paneRect.height - 100) return;
            chatSection.style.height = `${newHeight}px`;
        });

        window.addEventListener('mouseup', () => {
            if (isResizingChat) {
                isResizingChat = false;
                chatResizer.classList.remove('dragging');
                document.body.style.cursor = 'default';
                setIframeEvents('auto');
                saveUISettings();
            }
        });
    }

    // 3. Expanded Chat Resizer (Corner)
    const chatResizeCorner = document.getElementById('chatResizeCorner');

    if (chatSection && chatResizeCorner) {
        let isResizingCorner = false;
        let activePointerId = null;

        const updateCornerSize = (clientX, clientY) => {
            const newWidth = clientX - 10;
            const newHeight = window.innerHeight - clientY - 10;
            if (newWidth > 300 && newWidth < window.innerWidth - 20) {
                chatSection.style.width = `${newWidth}px`;
            }
            if (newHeight > 200 && newHeight < window.innerHeight - 20) {
                chatSection.style.height = `${newHeight}px`;
            }
        };

        chatResizeCorner.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            isResizingCorner = true;
            activePointerId = e.pointerId;
            chatResizeCorner.classList.add('dragging');
            document.body.style.cursor = 'ne-resize';
            setIframeEvents('none');
            if (chatResizeCorner.setPointerCapture) {
                chatResizeCorner.setPointerCapture(activePointerId);
            }
        });

        chatResizeCorner.addEventListener('pointermove', (e) => {
            if (!isResizingCorner || e.pointerId !== activePointerId) return;
            updateCornerSize(e.clientX, e.clientY);
        });

        const stopCornerResize = (e) => {
            if (!isResizingCorner || (activePointerId !== null && e.pointerId !== activePointerId)) return;
            isResizingCorner = false;
            activePointerId = null;
            chatResizeCorner.classList.remove('dragging');
            document.body.style.cursor = 'default';
            setIframeEvents('auto');
            saveUISettings();
            if (chatResizeCorner.releasePointerCapture && e.pointerId != null) {
                chatResizeCorner.releasePointerCapture(e.pointerId);
            }
        };

        chatResizeCorner.addEventListener('pointerup', stopCornerResize);
        chatResizeCorner.addEventListener('pointercancel', stopCornerResize);
    }
}

