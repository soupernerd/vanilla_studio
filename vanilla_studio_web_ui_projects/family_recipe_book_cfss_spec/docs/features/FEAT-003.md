# FEAT-003 Grocery List Builder — Proposed

## Goal
Generate a combined ingredient checklist from selected recipes.

## Non-goals
- No nutrition calculations.
- No store integrations or online ordering.

## Acceptance criteria (Pending)
- [ ] A user can select 1+ recipes and generate a grocery list.
- [ ] The list groups similar items (basic grouping is fine: produce, pantry, dairy, other) or stays flat if grouping is deferred.
- [ ] The list is a checklist (toggle items on/off).
- [ ] A user can clear the list and start over.
- [ ] Works on mobile and desktop.

## API impact
- None (client-only).

## DB impact
- Optional (store last list in localStorage) — pending decision.

## Edge cases
- Duplicate ingredients across recipes appear once or are de-duped with counts (pending decision).

## Test plan (Pending)
- Selection, generation, and checklist toggles behave correctly.
- Empty state when no recipes selected.

## Status
- State: Planned (pending confirmation)
- Milestone: M2 Post-MVP (pending)
- Shipped in version: TBD

## Status Update - 2026-01-09
- State: Planned (requirements clarified)
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Acceptance criteria (Confirmed)
- [ ] A user can generate a shopping list from the current meal plan and selected date range.
- [ ] The list aggregates duplicate ingredients by exact text and shows counts.
- [ ] The list is a checklist with per-item toggle.
- [ ] A user can clear the list and regenerate after plan changes.
- [ ] Works on mobile and desktop.

## DB impact (Updated)
- Storage: localStorage or IndexedDB (no server).
- Migration required: no

## Edge cases (Updated)
- Empty plan shows an empty state message.
