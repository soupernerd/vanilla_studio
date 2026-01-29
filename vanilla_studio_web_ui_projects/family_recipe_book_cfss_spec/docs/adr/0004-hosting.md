# ADR 0004: Hosting

## Status
Accepted

## Decision
Run locally or host as static files (e.g., GitHub Pages/Netlify) with no server logic.

## Why
- Static HTML/CSS/JS with inline data; requires only static hosting.
- Personal use and offline-friendly behavior.

## Alternatives
- Managed static hosting (e.g., Vercel/Netlify) for convenience.
- Local filesystem only (default for personal use).

## Consequences
- No server-side features or persistence unless added later.
- If hosted publicly, ensure assets remain local/trusted.

## Status Update - 2026-01-09
### Decision
Continue static/local hosting. If image uploads exceed local storage limits, allow an optional minimal local server for file storage only.

### Consequences
- Default remains zero-maintenance static use.
- Any server use is optional and should be auto-start and low maintenance.
