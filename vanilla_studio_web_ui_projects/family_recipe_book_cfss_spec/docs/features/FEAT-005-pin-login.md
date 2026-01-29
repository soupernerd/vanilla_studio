# FEAT-005 PIN Login (Family Users)

## Status
- State: Planned
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Goal
Allow family members to sign in with a simple name + PIN so the app can store per-user preferences.

## Non-goals
- No strong security, password recovery, or multi-factor auth.
- No server-based account management.

## Acceptance criteria
- [ ] A user can create a profile with a display name and a 4-digit PIN.
- [ ] User names must be unique; duplicates show a friendly error.
- [ ] A user can log in with name + PIN.
- [ ] The session persists across refresh using a cookie or localStorage until logout.
- [ ] A user can log out and return to the login screen.
- [ ] The active user is visible in the UI.

## API impact
- Endpoints added/changed: None
- OpenAPI updates required: no

## DB impact
- Tables/columns/indexes: Local user list stored in localStorage or IndexedDB.
- Migration required: no

## Edge cases
- Wrong PIN shows a clear error and does not log the user in.
- Deleting browser storage removes all local users (expected).

## Test plan
- Unit tests: N/A
- Integration tests: N/A
- Manual checks: Create user, log in, refresh page, confirm session persists, logout.
