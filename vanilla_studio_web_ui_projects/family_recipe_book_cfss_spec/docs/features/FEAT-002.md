# FEAT-002 Recipe Editor (Create/Edit/Delete) — Proposed

## Goal
Allow adding and editing recipes from the UI, so the cookbook can evolve without editing code.

## Non-goals
- No multi-user accounts or sharing.
- No cloud sync (unless explicitly selected later).

## Acceptance criteria (Pending)
- [ ] A user can create a new recipe with title, category, tags, times, servings, ingredients, and steps.
- [ ] A user can edit an existing recipe and see updates reflected in the list and detail views.
- [ ] A user can delete a recipe (with a confirmation prompt).
- [ ] Validation prevents empty titles and empty ingredients/steps.
- [ ] The experience remains usable on mobile and desktop.

## API impact
- Pending (none if client-only).

## DB impact
- Pending (localStorage vs file import/export vs backend).

## Edge cases
- Editing a favorited recipe preserves favorite association.
- Deleting a favorited recipe removes it from favorites gracefully.

## Test plan (Pending)
- Create/edit/delete flows work end-to-end.
- Validation and error states are visible and accessible.
- Persistence behavior matches chosen approach.

## Status
- State: Planned (pending confirmation)
- Milestone: M2 Post-MVP (pending)
- Shipped in version: TBD

## Status Update - 2026-01-09
- State: Planned (requirements confirmed)
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Acceptance criteria (Confirmed)
- [ ] A user can create a new recipe with title, category, tags, times, servings, ingredients, and steps.
- [ ] A user can edit an existing recipe and see updates reflected in the list and detail views.
- [ ] A user can delete a recipe with a confirmation prompt.
- [ ] Validation prevents empty titles and empty ingredients/steps.
- [ ] Recipes persist locally without a server (localStorage or IndexedDB).
- [ ] The experience remains usable on mobile and desktop.

## DB impact (Updated)
- Storage: localStorage or IndexedDB (no server).
- Migration required: no
