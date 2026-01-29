# FEAT-008 Shopping List from Planned Meals

## Status
- State: Planned
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Goal
Generate a shopping list from the planned meals for a chosen date range.

## Non-goals
- No store ordering or third-party integrations.
- No nutrition totals.

## Acceptance criteria
- [ ] A user can generate a shopping list from the current meal plan and selected date range.
- [ ] The list aggregates duplicate ingredients by exact text and shows counts.
- [ ] The list is a checklist with per-item toggle.
- [ ] A user can clear the list and regenerate after plan changes.
- [ ] Works on mobile and desktop.

## API impact
- Endpoints added/changed: None
- OpenAPI updates required: no

## DB impact
- Tables/columns/indexes: Local list data stored in localStorage or IndexedDB.
- Migration required: no

## Edge cases
- Empty plan shows an empty state message.

## Test plan
- Unit tests: N/A
- Integration tests: N/A
- Manual checks: Plan meals, generate list, toggle items, regenerate after edits.
