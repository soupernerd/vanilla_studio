# FEAT-007 Monthly Meal Planner

## Status
- State: Planned
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Goal
Plan meals for a date range with a default 7-day view and the option to extend up to a month.

## Non-goals
- No nutrition calculations or calorie tracking.
- No shared calendars or external integrations.

## Acceptance criteria
- [ ] The planner defaults to a 7-day view starting from today.
- [ ] The user can change the range from 7 to 31 days.
- [ ] The user can assign recipes to breakfast, lunch, and dinner slots for each day.
- [ ] The user can edit or remove planned recipes.
- [ ] The plan persists locally across refresh.
- [ ] Layout works on mobile and desktop.

## API impact
- Endpoints added/changed: None
- OpenAPI updates required: no

## DB impact
- Tables/columns/indexes: Local plan data stored in localStorage or IndexedDB.
- Migration required: no

## Edge cases
- Empty days show a clear "no meal planned" state.
- Changing the date range preserves existing entries when possible.

## Test plan
- Unit tests: N/A
- Integration tests: N/A
- Manual checks: Create a 7-day plan, extend to 30 days, verify persistence.
