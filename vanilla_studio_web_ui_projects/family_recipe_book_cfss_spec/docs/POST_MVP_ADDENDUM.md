# Post-MVP Addendum

## Summary - 2026-01-09
- Confirmed post-MVP feature set: recipe editor, PIN users, ratings + sort, meal planner, shopping list, photo uploads, and dedicated recipe detail page.
- Storage approach: local-only persistence (localStorage or IndexedDB).
- Hosting: static/local by default; optional minimal local server only if local photo storage proves insufficient.

## New feature briefs
- FEAT-002 Recipe Editor (Create/Edit/Delete)
- FEAT-003 Grocery List Builder
- FEAT-004 Recipe Detail Page
- FEAT-005 PIN Login (Family Users)
- FEAT-006 Recipe Ratings + Sort by Rating
- FEAT-007 Monthly Meal Planner
- FEAT-008 Shopping List from Planned Meals
- FEAT-009 Recipe Photo Uploads

## Open questions
- Resolved on 2026-01-09:
  - Storage: IndexedDB.
  - Photos: 2MB max per image, up to 4 images per recipe; standard web image formats (jpg/png/webp).
  - Ratings: show average across all users.
  - Meal planner: breakfast/lunch/dinner slots per day.

## Risks
- Local storage size limits may constrain photo uploads.
- If a server is introduced, ensure it remains optional and maintenance-free.
