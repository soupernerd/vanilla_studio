# PROJECT RULES

## Goals
- Deliver a static, responsive recipe gallery with ~25 seeded recipes and no backend.
- Provide browsing, filtering, search, favorites (UI-only), and recipe detail views.
- Keep structure simple enough for a beginner to edit.

## Truth sources
- PRD.md, NFR.md, PLAN.md, ARCHITECTURE.md, ADRs, db/schema.md

## Definition of Done
- Pages render with the seeded recipes and required interactions functioning on the client.
- No backend calls; all data available inline.
- Responsive behavior verified on mobile and desktop breakpoints.
- Docs updated (PRD/NFR/PLAN/ADRs/schema/openapi) and checklists pass.

## Security baseline
- No secrets or credentials in the repo.
- No auth or user data collected.
- Only trusted local/static assets referenced.

## Style constraints
- Responsive layout; semantic HTML.
- Clear focus states and readable typography; maintain alt text for images/placeholders.
