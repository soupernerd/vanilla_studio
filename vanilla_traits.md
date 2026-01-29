# Vanilla Studio Personality Traits

This file lists the traits a personality can toggle or shape. Keep this current so new personalities can target known capabilities without guessing.

## Tools
- terminal.enabled (bool): Show terminal panel and allow shell commands.
- terminal.allowlist (array): Allowed command prefixes for terminal tool.
- wysiwyg.enabled (bool): Enable WYSIWYG editor features.
- preview.enabled (bool): Enable preview rendering for renderable files.
- search.enabled (bool): Enable project search.
- git.enabled (bool): Enable git-related actions (reserved).
- fileOps.enabled (bool): Allow AI file operations (requires approvals).

## UI
- ui.layout.leftPaneWidth (number): Default width for left pane.
- ui.layout.chatHeight (string): Default chat height (e.g. "50%").
- ui.layout.showTerminal (bool): Show terminal toggle on the toolbar.
- ui.layout.showChat (bool): Show/hide chat panel.
- ui.layout.defaultTab (string): Default tab on open ("file" or "preview").
- ui.layout.showPreviewTab (bool): Show/hide the dedicated preview tab.
- ui.theme (string): UI theme (e.g. "dark").
- ui.fonts.code (string): Code font stack.
- ui.fonts.ui (string): UI font stack.
- ui.features.costVisibility (bool): Show cost metrics in chat header.
- ui.features.explanations (bool): Add explanations to AI responses.
- ui.features.hints (bool): Add hints in AI responses.

## AI
- ai.defaultProvider (string): Default provider ("ollama", "anthropic", "openai", "google").
- ai.defaultModel (string): Default model ID.
- ai.contextFiles (number): Always include N files in context (0 = none).
- ai.contextFilesOnDemand (number): Number of files to auto-load for /file requests.
- ai.verboseResponses (bool): Prefer verbose responses.

## Notes
- Personality files live in `.default_personality/` (fallback) or `personalities/<name>/`.
- See `vanilla_studio_web_ui/server/services/personality.js` for defaults and merge order.
