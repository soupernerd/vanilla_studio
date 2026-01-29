# Layout Specification

## Overview
Catalog-style, responsive layout with a top navigation bar and asymmetrical (masonry-style) card grid for recipes; filters/search/favorites are presented inline to keep the flow simple and visual.

## Information Architecture

### Site Map / Screen Map
- Home / Recipes (featured banner + recipe grid with filters/search)
- Recipe Detail
- Favorites
- 404 / Error

### Navigation Architecture
- Primary Navigation: Top bar with Home/Recipes, Favorites, Search entry.
- Secondary Navigation: Breadcrumb on Recipe Detail; filter/tag chips within the list.
- Mobile Navigation: Top bar with hamburger to show Home/Recipes and Favorites; search bar sits below header; filters as a slide-down panel.
- Utility Navigation: Minimal (logo/title only); no auth or settings needed.

## Grid System

### Desktop (>=1024px)
- Container: 1200px max-width, centered.
- Columns: 12-column grid.
- Gutter: 24px.
- Page margins: 48px.

### Tablet (768px - 1023px)
- Container: 100% with 24px margins.
- Columns: Flexible 8-12 column; recipe cards typically 2-3 per row.
- Gutter: 16px.

### Mobile (<768px)
- Container: 100% with 16px margins.
- Columns: Single column; cards stacked; filters/search as stacked sections.
- Gutter: 12px.

## Responsive Breakpoints

| Breakpoint | Width | Key Layout Changes |
|------------|-------|-------------------|
| Mobile | <768px | Single-column cards; filters/search stacked; favorites and nav in hamburger. |
| Tablet | 768-1023px | Two-column cards; filters as top bar or modal; breadcrumb remains. |
| Desktop | >=1024px | Three-column grid; filters/search visible inline; top nav persistent. |

## Page Layouts

### Home / Recipes
**Purpose**: Landing plus main recipe list with featured banner, search, and filters.
**Layout Pattern**: Hero/summary + filter/search controls + asymmetrical (masonry-style) card grid.

**Structure (Desktop)**:
- Header/top nav.
- Hero/intro with title and brief description.
- Filter/search row (category dropdown, tag chips, search input, favorites shortcut).
- Asymmetrical card grid (masonry-style; 3-4 cards per row with varied heights).
- Footer (minimal).

**Components**:
- Header with nav links (Home/Recipes, Favorites, Search trigger).
- Hero band with CTA to browse featured.
- Filter/search controls with chips/dropdowns and input.
- Asymmetrical card grid: image/placeholder, title, category, tags, time info, favorite toggle; card heights vary based on description length or image aspect for a staggered visual rhythm.

**Responsive Behavior**:
- Desktop: Filters inline above grid; 3-4 column asymmetrical cards; masonry gaps consistent.
- Tablet: Filters above grid; 2-3 column asymmetrical cards.
- Mobile: Filters/search stacked; single-column cards with preserved staggered spacing; nav collapses to hamburger.

### Recipe Detail
**Purpose**: Show ingredients, steps, times, tags, and favorite toggle.
**Layout Pattern**: Content detail with sidebar-like meta where space allows.

**Structure (Desktop)**:
- Header/top nav with breadcrumb back to Home/Recipes.
- Hero with title, category, tags, time and servings summary, favorite toggle.
- Two-column body: left content (ingredients list, steps), right rail (time summary, tags) collapsing on small screens.

**Components**:
- Title and meta row (category, tags, time, servings, favorite toggle).
- Image/placeholder banner.
- Ingredients list (semantic list).
- Steps (ordered list).
- Back link/breadcrumb.

**Responsive Behavior**:
- Desktop: Two-column body; sticky side meta optional.
- Tablet: Two-column or stacked depending on width.
- Mobile: Single column; meta above ingredients; generous spacing for tap targets.

### Favorites
**Purpose**: Show the recipes marked as favorite in this session.
**Layout Pattern**: Card grid list filtered to favorites.

**Structure (Desktop)**:
- Header/top nav.
- Intro text showing count of favorites.
- Card grid similar to Home/Recipes but filtered.

**Components**:
- Cards with image/placeholder, title, category, tags, time, favorite toggle.
- Empty state message with link back to Home/Recipes if none selected.

**Responsive Behavior**:
- Desktop: 3-column grid; inline count.
- Tablet: 2-3 column grid.
- Mobile: Single-column cards with clear toggles.

### Search (stateful within list)
**Purpose**: Highlight search results within the main list view.
**Layout Pattern**: Shared with Home/Recipes; search input emphasized.

**Structure**:
- Search input prominent above filters.
- Results grid mirrors Home/Recipes layout.
- Empty state message when no matches.

**Responsive Behavior**:
- Matches Home/Recipes behavior at each breakpoint.

### Error (404 / fallback)
**Purpose**: Handle missing pages or recipes.
**Layout Pattern**: Centered message with links.

**Structure**:
- Header/top nav.
- Centered card with message and link back to Home/Recipes.

**Responsive Behavior**:
- Stacked, single column across breakpoints.

## Component Placement Rules

### Headers
- Position: Sticky at top.
- Height: ~64px desktop, ~56px mobile.
- Contents: Logo/title, primary nav links, search trigger (icon) on smaller screens.

### Sidebars / Filters
- Desktop: Filters inline above grid; optional left rail for categories if desired.
- Mobile: Filters collapse into a slide-down panel or modal from a filter button.

### Cards
- Desktop: 3-4 per row; asymmetrical heights allowed (masonry); image/placeholder, text, favorite toggle.
- Tablet: 2-3 per row; maintain staggered heights.
- Mobile: Full-width stacked; preserve vertical rhythm; enlarge tap areas for toggles.
- Spacing: 16-24px gaps between cards; consistent gutter in masonry grid.

### Forms / Inputs
- Layout: Single-row filter/search bar on desktop; stacked inputs on mobile.
- Label position: Above on mobile; inline/placeholder labels on desktop.
- Buttons: Right-aligned on desktop; full-width on mobile where appropriate.

### Tables
- Not used; lists are card-based.

## Interaction Patterns

### Modals / Dialogs
- Filters on mobile may use a slide-down panel or modal; otherwise avoid modals.

### Dropdowns / Menus
- Category dropdown and tag multi-select; on mobile, use full-width select or chips.

### Loading States
- Use simple skeletons for cards and detail hero; avoid spinners unless necessary.

### Transitions
- Subtle fades for card loads and favorites toggles (200-300ms); no heavy animations.

---
*Generated by CFSS UX Layout Expert*
*Based on: PRD features, platform (responsive web), target users (personal owner)*
