# Deploy Runbook

## Scope
Static, client-only site (no backend). Primary deploy targets are local file usage or static hosting.

## Deploy (local)
1) Open `family_recipe_book_mock/index.html` in a browser.
2) Verify the page renders and interactive flows work:
   - Category filters
   - Search (title/ingredient)
   - Favorites (session-only)
   - Recipe detail modal

## Deploy (static hosting)
1) Upload the contents of `family_recipe_book_mock/` to a static host (e.g., GitHub Pages/Netlify).
2) Ensure the host serves `index.html` at the site root.
3) Smoke test:
   - Home renders featured + grid
   - Filters/search/favorites work
   - Detail modal opens/closes properly

## Notes
- This build loads recipe images from external URLs; offline mode depends on network availability unless images are vendored locally.
