# FEAT-004 Recipe Detail Page

## Status
- State: Planned
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Goal
Replace the recipe popup with a dedicated detail page while keeping the experience simple and fast.

## Non-goals
- No server-side rendering or SEO work.
- No public sharing or authentication changes in this feature.

## Acceptance criteria
- [ ] Clicking "View recipe" opens a dedicated recipe detail page for that recipe.
- [ ] The detail page shows image, category, tags, prep/cook/total time, servings, description, ingredients, and steps.
- [ ] The detail page includes a favorite toggle and a clear way to return to the recipe list.
- [ ] Returning to the list keeps the current session state (filters, search, favorites view).
- [ ] Layout works on mobile and desktop without horizontal scrolling.

## API impact
- Endpoints added/changed: None
- OpenAPI updates required: no

## DB impact
- Tables/columns/indexes: None
- Migration required: no

## Edge cases
- Invalid or missing recipe id shows a "not found" message with a link back to the list.

## Test plan
- Unit tests: N/A
- Integration tests: N/A
- Manual checks: Open a recipe, verify details, return to list with state preserved.
