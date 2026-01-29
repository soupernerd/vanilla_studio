# FEAT-001 Recipe Browsing and Detail

## Goal
Enable browsing of ~25 inline recipes with filtering, search, favorites (UI-only), and detailed views.

## Non-goals
- No backend, persistence, or auth.
- No recipe editing/creation flows.

## Acceptance criteria
- [ ] Home/featured grid shows all seeded recipes with title, category, tags, and time info.
- [ ] Category filter narrows the grid to matching recipes.
- [ ] Search filters by title/ingredient on the inline dataset.
- [ ] Favorites toggle on cards or detail updates the favorites view in the session.
- [ ] Recipe detail shows ingredients list, ordered steps, and prep/cook/total time.
- [ ] Responsive layout works on mobile and desktop without horizontal scrolling.

## API impact
- None; no network calls.

## DB impact
- None; data remains inline.

## Edge cases
- Filtering + search combined should narrow results correctly.
- Favorites state clears on refresh (expected for non-persistent UI state).
- Missing images use placeholders with alt text.

## Test plan
- Verify initial load shows all seeded recipes.
- Verify category filter and search both update visible cards correctly.
- Verify favorites list updates after toggling items.
- Verify detail view renders ingredients, steps, and time fields for each recipe.
- Verify layout on a small mobile viewport and a desktop viewport.

## Status
- State: Planned
- Milestone: M1 MVP
- Shipped in version: v0.1.0 (placeholder)

## Status Update - 2026-01-09
- State: In Progress (build complete; verification pending)
- Milestone: M1 MVP
- Shipped in version: v0.1.0 (pending)

## Acceptance Verification - 2026-01-09
- [x] Home/featured grid shows all seeded recipes with title, category, tags, and time info.
- [x] Category filter narrows the grid to matching recipes.
- [x] Search filters by title/ingredient on the inline dataset.
- [x] Favorites toggle on cards or detail updates the favorites view in the session.
- [x] Recipe detail shows ingredients list, ordered steps, and prep/cook/total time.
- [x] Responsive layout works on mobile and desktop without horizontal scrolling.

## Ship Update - 2026-01-09
- State: Shipped
- Milestone: M1 MVP
- Shipped in version: v0.1.0
