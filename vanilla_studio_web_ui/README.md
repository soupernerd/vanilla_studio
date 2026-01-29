# Vanilla Studio WebUI

Vanilla Studio is a lightweight, local-first web IDE with AI assistance. It supports modular personalities that control tools, UI traits, and system prompts.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment (optional):
   ```bash
   cp env.example .env
   ```

3. Ensure Ollama is running (if using local models):
   ```bash
   ollama serve
   ```

4. Start the server:
   ```bash
   npm start
   ```

5. Open in browser:
   ```
   http://localhost:3456
   ```

## Workspace Layout

- `vanilla_studio_web_ui/` — Web UI source
- `vanilla_studio_web_ui_projects/` — Project folders (served by the IDE)
- `chat_test_responses/` — Saved chat test transcripts
- `vanilla_traits.md` — Personality trait catalog (workspace root)

## Features

- Projects: create, delete, and download projects
- Files: tree view, in-tab editing, rename, delete
- Preview: renderable files can be previewed per-tab
- AI chat: streaming responses from multiple providers
- File ops: AI proposes edits, you approve/apply
- WYSIWYG: element selection and CSS patching
- Conversations: per-project chat history files

## Personalities

Personality load order:
1) `PERSONALITY_PATH` (explicit path)
2) `PERSONALITY` name under `vanilla_studio_web_ui/personalities/<name>`
3) `vanilla_studio_web_ui/.default_personality` (fallback)

> **Note:** The `personalities/` folder is intentionally empty. Custom personalities can be added there. The `.default_personality/` folder contains the built-in default and should not be modified.

Personality folder layout (optional):
```
<personality>/
  manifest.json
  tools.json
  ui.json
  ai.json
  system.txt
  modes/
    discovery.txt
    planning.txt
  assets/
  templates/
```

Trait catalog lives in `vanilla_traits.md`.

## File Ops & Context

- File operations are proposed and require approval.
- You can request files on demand using `/file path/to/file`.

## API Endpoints

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/projects` | List projects |
| `POST` | `/api/projects` | Create project |
| `GET` | `/api/projects/:name/files` | File tree |
| `GET` | `/api/projects/:name/file?path=...` | File content |
| `POST` | `/api/projects/:name/file` | Create/update file |
| `DELETE` | `/api/projects/:name/file?path=...` | Delete file |
| `DELETE` | `/api/projects/:name` | Delete project |
| `GET` | `/api/projects/:name/download` | Download project as zip |

### WYSIWYG / Styles
| Method | Endpoint | Description |
|--------|----------|-------------|
| `PATCH` | `/api/projects/:name/styles` | Patch CSS file with new styles |

### AI Settings
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/ai/providers` | List providers |
| `GET` | `/api/ai/models` | List models |
| `GET` | `/api/ai/settings` | Current settings |
| `POST` | `/api/ai/settings` | Update settings |
| `POST` | `/api/ai/keys/clear` | Clear provider key |
| `POST` | `/api/ai/test` | Test provider key |

### Config
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/config` | Check configuration |
| `GET` | `/api/personality` | Current personality info |

### WebSocket
| Endpoint | Description |
|----------|-------------|
| `WS /ws` | Real-time chat streaming |

## Development

```bash
npm run dev  # Starts with --watch for auto-reload
```

## License

MIT
