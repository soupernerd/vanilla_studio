# ARCHITECTURE.md — Vanilla Studio WebUI

High-level architecture overview for developers and AI agents.

---

## Overview

Vanilla Studio is a lightweight, local-first web IDE with AI assistance. It provides:
- Project management (create, delete, download)
- File editing with tree view and tabs
- Live preview of HTML/CSS projects
- AI chat with streaming responses (supports Ollama, Anthropic, OpenAI, Google)
- File operations proposed by AI with approval workflow
- WYSIWYG CSS editing
- Per-project conversation persistence

---

## Folder Structure

```
vanilla_studio_web_ui/
├── server.js                  # Entry point: HTTP server, WebSocket upgrade routing
├── server/
│   ├── app.js                 # Express config, static serving, rate limiting, security headers
│   ├── config.js              # Environment config (ports, paths, API keys)
│   ├── ws.js                  # Chat WebSocket handler
│   ├── ws-terminal.js         # Terminal WebSocket handler
│   ├── routes/
│   │   └── api.js             # REST API routes
│   └── services/
│       ├── ai-provider.js     # AI provider factory (runtime settings)
│       ├── ai-edits.js        # File edit proposal/apply with backup system
│       ├── conversations.js   # Conversation persistence per project
│       ├── projects.js        # Project CRUD, file operations, path validation
│       ├── prompts.js         # System prompt loading
│       ├── search.js          # Project file search
│       ├── styles.js          # CSS patching for WYSIWYG
│       └── providers/
│           ├── anthropic.js   # Anthropic (Claude) provider
│           ├── google.js      # Google (Gemini) provider
│           ├── ollama.js      # Ollama (local) provider
│           └── openai.js      # OpenAI (ChatGPT) provider
├── public/
│   ├── index.html             # Single-page app shell
│   ├── scripts/
│   │   ├── app-core.js        # Shared state, utilities, crypto helpers
│   │   ├── app-init.js        # Event listeners, initialization
│   │   ├── app-chat.js        # Chat UI and message handling
│   │   ├── app-files.js       # File operations UI
│   │   ├── app-file-tree.js   # File tree rendering
│   │   ├── app-file-tabs.js   # Tab management
│   │   ├── app-file-ops.js    # File CRUD operations
│   │   ├── app-file-modals.js # Create/rename modals
│   │   ├── app-file-search.js # File search UI
│   │   ├── app-preview-tab.js # Preview tab handling
│   │   ├── app-terminal.js    # Terminal UI
│   │   ├── app-wysiwyg.js     # WYSIWYG element selection
│   │   ├── app-settings.js    # Settings modal
│   │   ├── app-commands.js    # Command palette
│   │   └── app-resizers.js    # Panel resizing
│   └── styles/
│       ├── main.css           # Main stylesheet
│       └── markdown.css       # Markdown rendering styles
├── prompts/                   # System prompts and mode prompts
├── personalities/             # Personality modules (optional)
└── docs/                      # Additional documentation

vanilla_studio_web_ui_projects/
└── <project_name>/            # User project folders
    ├── .studio/
    │   └── conversations/     # Conversation JSON files
    └── <project files>
```

---

## Data Flow

### Request → Response

1. **Browser** loads `index.html` + modular scripts
2. **WebSocket** connects to `/ws` (chat) or `/ws/terminal` (terminal)
3. **REST API** calls to `/api/*` for CRUD operations

### Chat Flow

```
Client (app-chat.js)
    ↓ WebSocket message { type: 'chat', message, project, ... }
ws.js handleChatMessage()
    ↓ loads project context
    ↓ gets/creates conversation
ai-provider.js streamResponse()
    ↓ routes to correct provider
providers/anthropic.js (or other)
    ↓ builds messages array
    ↓ streams response via fetch
    ↓ sends chunks back via WebSocket
Client renders streaming response
```

### File Edit Flow

```
AI proposes edits in response (JSON block)
    ↓
Client parses, displays diff preview
    ↓ User clicks Apply
POST /api/projects/:name/ai-edits { mode: 'propose', ... }
    ↓ ai-edits.js validates, creates backup
    ↓ returns apply_token
POST /api/projects/:name/ai-edits { mode: 'apply', apply_token }
    ↓ ai-edits.js writes files
    ↓ returns success + backup_id
```

---

## Key Components

### Server

| Component | Responsibility |
|-----------|----------------|
| `server.js` | HTTP/WS server bootstrap |
| `server/app.js` | Express middleware, static files, rate limiting |
| `server/ws.js` | Chat WebSocket handling, file watching |
| `server/services/ai-provider.js` | Provider factory, runtime settings management |
| `server/services/ai-edits.js` | Safe file operations with backup/rollback |
| `server/services/conversations.js` | Conversation persistence, cleanup |
| `server/services/projects.js` | Project CRUD, path validation |

### Client

| Component | Responsibility |
|-----------|----------------|
| `app-core.js` | Global state object, WebSocket management, crypto utilities |
| `app-init.js` | DOM event binding, initialization sequence |
| `app-chat.js` | Chat UI, message rendering, AI response parsing |
| `app-files.js` | File operation coordination |
| `app-file-tree.js` | Tree view rendering, folder expand/collapse |
| `app-file-tabs.js` | Tab CRUD, active tab management |

---

## State Ownership

| State | Location | Persistence |
|-------|----------|-------------|
| UI settings | `state.ui` (client) | localStorage (`vanilla_ui_settings`) |
| Current project | `state.currentProject` (client) | Session only |
| Open tabs | `state.openTabs` (client) | Session only |
| AI provider/model | `runtimeSettings` (server) | Memory (resets on restart) |
| API keys | `runtimeSettings.apiKeys` (server) + localStorage (client encrypted) | Both |
| Conversations | Disk (`.studio/conversations/*.json`) | 30-day retention |
| Projects | Disk (`vanilla_studio_web_ui_projects/`) | Permanent |

---

## Security Invariants

1. **Path Traversal Protection**: `ensureSafePath()` in ai-edits.js, `validatePath()` in projects.js
2. **Binary File Blocklist**: ai-edits.js blocks editing of images, media, archives, etc.
3. **Project Isolation**: All file ops scoped to `PROJECTS_ROOT`
4. **API Key Encryption**: Client encrypts keys with AES-GCM before localStorage
5. **Rate Limiting**: In-memory IP-based limiting (200 req/min default)

---

## Debug Entry Points

### Client
```javascript
// Enable debug logging
localStorage.setItem('vanilla_debug', 'true');

// Check state
console.log(state);
```

### Server
- Console logs throughout `ws.js` and providers
- `POST /api/debug/save_chat` — saves chat transcript to `chat_test_responses/`

---

## How to Run

```bash
cd vanilla_studio_web_ui
npm install
npm start
# Open http://localhost:3456
```

For development with auto-reload:
```bash
npm run dev
```

---

## Common Tasks

### Adding a new AI provider

1. Create `server/services/providers/<name>.js`
2. Export: `streamResponse()`, `getModels()`, `setActiveConversation()`, `clearHistory()`
3. Register in `ai-provider.js` `getAvailableProviders()` and `getProvider()` switch

### Adding a new API endpoint

1. Add route to `server/routes/api.js`
2. Use existing services or create new service in `server/services/`
3. Follow existing patterns for error handling and response format

### Modifying file operations

1. Update `server/services/ai-edits.js` for safe file handling
2. Ensure `ensureSafePath()` is called for all paths
3. Update `simulateOp()` for new operation types
