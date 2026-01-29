# DESIGN PROFILE

## Style Reference

### Status
Selected

### Source
Library: lusion-creative-agency

### Visual Reference
Path: cfss_design_studio/style_library/lusion-creative-agency/reference.png

### Style Guide Summary
- **Color Palette**: Off-white/cream backgrounds (#F5F5F0), near-black text (#1A1A1A), charcoal accents (#333333), minimal borders.
- **Typography**: Bold sans-serif headings, clean sans-serif body; hero 48-64px, body 16-18px.
- **Components**: Minimal top bar with pill CTAs; pill-shaped dark buttons with white text; full-bleed imagery cards with hover states.
- **Dark Mode**: Supported; invert to dark background (#1A1A1A) with light text (#F5F5F0).

### Full Style Guide
See: cfss_design_studio/style_library/lusion-creative-agency/style_guide.md

### Selection Notes
- Date: 2026-01-09
- Method: Library selection

## Layout Reference

### Status
Generated

### Layout Spec Summary
- Navigation: Top bar with Home/Recipes and Favorites; hamburger on mobile with search below header.
- Pages: 5 screens (Home/Recipes, Recipe Detail, Favorites, Search state, 404/Error).
- Responsive: Web-first with breakpoints at 768px and 1024px; asymmetrical (masonry-style) grid adapts 1-2-3+ columns.

### Key Page Layouts
1. Home/Recipes: Hero + filter/search row + asymmetrical (masonry) card grid.
2. Recipe Detail: Title/meta + image + ingredients/steps; two-column on desktop, stacked on mobile.
3. Favorites: Card grid filtered to favorites with empty state fallback.

### Full Layout Spec
See: docs/LAYOUT_SPEC.md

### Generation Notes
- Date: 2026-01-09
- Method: Auto-generated from PRD/PLAN
- App Domain: Catalog/content (recipes)
- Platform Priority: Web-first, responsive
