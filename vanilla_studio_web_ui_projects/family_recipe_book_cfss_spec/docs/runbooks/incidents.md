# Incident Runbook

## Scope
Static site UI issues (rendering, broken interactions, hosting misconfiguration).

## Triage
1) Confirm environment
   - Local file open vs static host
   - Browser + version
2) Reproduce and capture
   - Steps to reproduce
   - Screenshot and console errors (DevTools)
3) Identify blast radius
   - Is it only one browser/device?
   - Is it only after a recent change?

## Common incidents and fixes
- Page renders but interactions don’t work
  - Check console for JavaScript errors.
  - Validate the HTML file wasn’t partially edited/corrupted.
  - Roll back to last known good `family_recipe_book_mock/`.

- Images don’t load
  - If using external image URLs, verify network access and CORS errors.
  - Consider vendoring images locally for offline reliability.

- Search/filters behave unexpectedly
  - Verify current filter state (category/tag) isn’t narrowing results.
  - Confirm recipe data includes expected ingredient/title text.

## Mitigation
1) Roll back (fastest) if issue affects core browsing.
2) Apply fix in a new copy; verify locally; then redeploy.

## Post-incident notes
- What happened
- Root cause
- What changed (file path + date)
- Action items (owners + due dates)
