# ARCHITECTURE

## Overview
- Static client: HTML/CSS/JS delivering all UI and data.
- Data source: Inline recipe dataset embedded in the page.
- State: Client-side only (filters, search, favorites not persisted).
- Assets: Local images/placeholders referenced by the page.

## Data flow
1) Load static HTML/CSS/JS and inline recipe data.
2) Render featured/home grid from the dataset.
3) Client-side filters/search/favorites update rendered cards and favorites view.
4) Selecting a card opens a recipe detail view populated from the dataset.

## Key design choices
- No backend, auth, or API; local-only storage per PLAN.
- Responsive layout for desktop and mobile.
- Favor semantic HTML and minimal JS suitable for a beginner.

## Stack & hosting
- Stack: Static HTML/CSS/JS (see ADR 0001).
- Hosting: Local file or optional static hosting if desired later (see ADR 0004).

## Post-MVP architecture notes - 2026-01-09
- Storage: Local-only persistence using IndexedDB for users, recipes, ratings, meal plans, shopping lists, and photos.
- Auth: Simple name + PIN gate stored locally; session persisted in localStorage or cookie.
- Detail view: Dedicated recipe detail page routed client-side; preserve list state on return.
- Media: Recipe photos stored locally (IndexedDB blobs/data URLs), 2MB max per image, up to 4 images per recipe.
