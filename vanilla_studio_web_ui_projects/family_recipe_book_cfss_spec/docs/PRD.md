# PRD

## One-liner
Personal responsive recipe gallery mock with ~25 inline recipes; no backend.

## Target users
- Single personal user (owner only)

## Problem / value
- Keep favorite recipes in one place with quick browsing, filtering, and detail views, all without needing a backend.

## MVP scope
- Home/featured grid of ~25 seeded recipes with images or placeholders.
- Category filters and tag chips on cards/detail.
- Recipe detail page with ingredients, ordered steps, prep/cook/total time, and tags.
- Favorites toggle and favorites view (front-end-only state).
- Search bar filtering by title/ingredient on inline data.
- Navigation for Home, Categories/Filters, Favorites, Search; responsive layout.

## Non-goals
- No authentication, accounts, or sharing.
- No database, API, or persistence beyond page load.
- No CMS, analytics, or SEO setup.

## Success criteria (measurable)
- Page loads and displays ~25 recipes without network calls beyond static assets.
- Category filter, search, and favorites interactions update the UI state instantly.
- Recipe detail shows ingredients, steps, and time info for every seeded recipe.
- Layout remains usable on mobile and desktop (no horizontal scrolling; tap targets comfortable).

## Primary user flows
- Browse featured recipes from the home grid.
- Filter by category and scan results.
- Search by title/ingredient and see matching cards.
- Open a recipe detail to read ingredients and steps.
- Mark/unmark favorites and view the favorites list.

## Post-MVP (M2+) candidates
Pending selection (see: docs/POST_MVP_ADDENDUM.md).

## Post-MVP update - 2026-01-09
### Target users
- Family members on a shared device (local-only).

### Expanded scope
- Add recipes (create/edit/delete) with local persistence.
- Simple user profiles with name + PIN login and session persistence.
- Per-user recipe ratings and sort by rating.
- Monthly meal planner (7-31 day range).
- Shopping list generated from planned meals.
- Local recipe photo uploads.
- Dedicated recipe detail page (no popup modal).

### Updated non-goals
- No cloud sync or multi-device sharing.
- No strong security (PIN only, local device trust).
