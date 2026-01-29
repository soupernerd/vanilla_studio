# ADR 0001: Stack

## Status
Accepted

## Decision
Use a static HTML/CSS/JS stack with inline recipe data; no build tooling or backend required.

## Why
- Fits single-user, personal, no-backend requirements.
- Beginner-friendly and easy to edit in one file.
- Works offline after initial load.

## Options considered
- Static HTML/CSS/JS (chosen)
- SPA framework (React/Vue) with static data (not needed for scope)
- Backend-rendered pages with database (out of scope)

## Consequences
- Very low complexity and hosting needs; easy to open locally.
- No persistence beyond inline data unless added later.
- Minimal JS required for filtering/search/favorites UI state.

## Status Update - 2026-01-09
- Add local persistence (localStorage or IndexedDB) for post-MVP features.
- Keep stack as static HTML/CSS/JS with client-side routing for detail pages.
