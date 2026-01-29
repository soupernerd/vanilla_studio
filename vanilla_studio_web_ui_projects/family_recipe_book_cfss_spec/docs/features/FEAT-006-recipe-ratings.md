# FEAT-006 Recipe Ratings + Sort by Rating

## Status
- State: Planned
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Goal
Let each signed-in user rate recipes and sort the list by their ratings.

## Non-goals
- No public reviews or comments.
- No cross-device syncing.

## Acceptance criteria
- [ ] A signed-in user can rate a recipe from 1 to 5.
- [ ] Ratings are stored per user and persist locally across refresh.
- [ ] A "Sort by rating" control sorts the list by average rating across all users (high to low), with unrated items last.
- [ ] If no user is signed in, the rating controls prompt for login or remain disabled.
- [ ] Average ratings are visible on the recipe card and detail page.

## API impact
- Endpoints added/changed: None
- OpenAPI updates required: no

## DB impact
- Tables/columns/indexes: Local per-user rating map stored in localStorage or IndexedDB.
- Migration required: no

## Edge cases
- Switching users shows their own ratings without affecting others.
- Removing a recipe clears its rating for all users (if recipe deletion is used).

## Test plan
- Unit tests: N/A
- Integration tests: N/A
- Manual checks: Rate recipes as two users, verify sorting and persistence.
