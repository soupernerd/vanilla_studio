# NFR

- Scale target: Single personal user; ~25 recipes, local-only.
- Performance: Instant client-side filtering/search on the inline dataset; initial load under 1s on broadband for <1MB assets.
- Reliability: Static content; no backend dependency. Page renders fully offline after first load.
- Security: No auth or data entry; avoid loading untrusted remote assets.
- Privacy: No PII captured; all data is baked into the page.
- Maintainability: Simple HTML/CSS/JS suitable for a beginner; inline data easy to edit in one file.
- Accessibility: Use semantic HTML for cards, lists, and buttons; provide focus states and alt text on images/placeholders.

## Notes (implementation alignment)
- Current MVP uses external image URLs for recipe images; offline behavior depends on network access unless images are stored locally.

## Post-MVP additions - 2026-01-09
- Scale target: Small family use on a shared device; local-only storage.
- Performance: Instant client-side filtering/search on locally stored data; meal planner and shopping list generation under 200ms for 7-31 days.
- Reliability: Data persists locally across refresh; no server dependency.
- Security: Lightweight name + PIN login; no strong security requirements; local device trust assumed.
- Privacy: Local-only user names and PINs; no external data sharing.
- Maintainability: Keep storage logic simple (localStorage or IndexedDB) and beginner-friendly.
- Accessibility: Rating controls, planner inputs, and lists are keyboard accessible with visible focus states.
 - Storage limits: Images limited to 2MB each and 4 per recipe to stay within local storage constraints.
