# FEAT-009 Recipe Photo Uploads

## Status
- State: Planned
- Milestone: M2 Post-MVP
- Shipped in version: TBD

## Goal
Allow adding photos to recipes without requiring a server to store them.

## Non-goals
- No cloud hosting or multi-device sync.
- No advanced image editing tools.

## Acceptance criteria
- [ ] A user can upload a photo when creating or editing a recipe.
- [ ] A preview is shown before saving.
- [ ] Saved photos appear on the recipe card and detail page.
- [ ] Photos are stored locally (no server required).
- [ ] Accepted formats include standard web images (jpg/png/webp).
- [ ] Maximum 4 photos per recipe.
- [ ] Oversized files (over 2MB) are rejected with a friendly message.
- [ ] If no photo is provided, a placeholder image is shown.

## API impact
- Endpoints added/changed: None
- OpenAPI updates required: no

## DB impact
- Tables/columns/indexes: Store image data locally (IndexedDB blob or data URL).
- Migration required: no

## Edge cases
- Storage limits reached should show a clear warning and prevent save.
- Uploading more than 4 photos shows a clear limit message.

## Test plan
- Unit tests: N/A
- Integration tests: N/A
- Manual checks: Upload small image, verify display and persistence.
