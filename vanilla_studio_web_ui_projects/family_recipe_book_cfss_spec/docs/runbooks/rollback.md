# Rollback Runbook

## Scope
Static files only. Rollback means restoring a prior version of `family_recipe_book_mock/`.

## Steps
1) Identify the last known good version (tag/release/zip or previous host deploy).
2) Replace the hosted files with the prior `family_recipe_book_mock/` contents.
3) Smoke test key flows:
   - Home renders featured + grid
   - Filters/search work
   - Favorites toggle works
   - Detail modal opens/closes

## Notes
- No database migrations or server config in this project.
