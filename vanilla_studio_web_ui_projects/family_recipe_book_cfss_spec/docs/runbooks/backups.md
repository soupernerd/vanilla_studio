# Backups & Restore Runbook

## What to back up
- `family_recipe_book_mock/index.html` (includes the inline recipe dataset)
- Any local assets folder if you later vendor images (e.g., `family_recipe_book_mock/assets/`)
- CFSS docs folder: `family_recipe_book_cfss_spec/docs/`

## Backup schedule (recommended)
- Before each change session, copy `family_recipe_book_mock/` to a dated folder or zip.
- Keep at least 5 recent backups.

## Restore drill
1) Restore a backup copy of `family_recipe_book_mock/` to a new folder.
2) Open `index.html` locally and verify:
   - Home renders featured + grid
   - Filters/search work
   - Favorites toggle works
   - Detail modal opens/closes
3) Record results (date, which backup, pass/fail).
