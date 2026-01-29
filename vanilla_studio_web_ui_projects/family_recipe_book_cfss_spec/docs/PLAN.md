# PLAN

## Project snapshot
- Name: Family Recipe Book (family_recipe_book)
- Design Style: lusion-creative-agency (see DESIGN_PROFILE.md)
- One-liner: Personal responsive recipe gallery mock with ~25 dummy recipes, inline data, and no backend logic.
- Scale: Single-user, local-only; minimal traffic and performance demands.

## Goals and non-goals
- Goals:
  - Provide a navigable UI to browse ~25 recipes with featured items, categories, search, favorites, and detail views.
  - Keep the experience responsive for desktop and mobile.
  - Keep all content inline for easy editing; no backend or persistence required.
- Non-goals:
  - No authentication, user accounts, or sharing.
  - No real database, API, or server-side logic.
  - No production CMS, analytics, or SEO work unless added later.

## Target users
- Primary: Single personal user (the owner) viewing and organizing recipes.
- Context: Local browsing only; no multi-user flows.

## Core workflows (user stories)
- Browse the home/featured list and scan recipe cards.
- Filter by category to narrow the recipe set.
- Search by title or ingredient to find a matching recipe.
- Open a recipe detail to view ingredients, steps, prep/cook times, and tags.
- Mark/unmark a recipe as a favorite and view the favorites section (front-end-only state).
- Navigate between Home, Categories/Filters, Favorites, and Search.

## MVP scope (features)
- Responsive layout for desktop and mobile.
- Home/featured grid of ~25 seeded recipes with images or placeholders.
- Category filters (e.g., breakfast, lunch, dinner, dessert, snacks) and tag chips on cards and detail pages.
- Recipe detail page with ingredients list, ordered steps, prep/cook/total time, and tags.
- Favorites toggle on cards/detail; favorites view showing selected items (mock/presentation only).
- Search bar for title/ingredient filtering (front-end-only filtering on inline data).
- Navigation bar/links for Home, Categories/Filters, Favorites, Search.

## Data model draft
- Recipe
  - id (string)
  - title (string)
  - description/teaser (string)
  - category (string)
  - tags (array<string>)
  - prep_time_minutes (number)
  - cook_time_minutes (number)
  - total_time_minutes (number, deriveable)
  - servings (string/number)
  - ingredients (array<string>)
  - steps (array<string>, ordered)
  - image_url (string, optional placeholder)
  - featured (boolean)
- UI State (front-end only)
  - favorites (set of recipe ids, non-persistent)
  - search_query (string)
  - active_category (string)
  - active_tags (array<string>)

## API surface draft
- N/A - local-only inline data; no network or backend endpoints.

## NFR targets
- Performance: Instant client-side filtering on ~25 items; no network calls after load.
- Reliability: Single-page load; no external dependencies required beyond static assets.
- Security/Privacy: No auth, no PII; static content only.
- Maintainability: Simple HTML/CSS/JS structure suitable for a beginner; inline data easy to edit.
- Offline: Works offline after initial load since data is embedded.

## Options discussed
- Categories/tags to include: Pending (examples: breakfast, lunch, dinner, dessert, snacks, vegetarian, quick).
- Visual theme/palette: Pending (e.g., warm kitchen tones, clean minimal, or bold modern).
- Navigation extras beyond Home/Categories/Favorites/Search: Pending.

## Decisions locked
- Personal use only; no auth or sharing.
- Responsive web page for desktop and mobile.
- ~25 dummy recipes seeded inline; no backend or persistence.
- Features include browse, featured, category filters, search, favorites (UI-only), and recipe detail with ingredients/steps/times/tags.
- Data stored inline in HTML/JS (single file).

## Open questions
- Which categories and tags do you want in the seed data?
- Any preferred visual style or color palette?
- Any specific navigation items or sections beyond Home, Categories/Filters, Favorites, Search?

## Assumptions and risks
- Assumption: Using simple starter categories (breakfast, lunch, dinner, dessert, snacks) until specified.
- Risk: Favorites/search/filter are front-end-only and non-persistent; may surprise if persistence is later desired.
- Risk: Inline data means edits require touching the HTML/JS file, which is acceptable for personal use.

## Post-MVP scope expansion - 2026-01-09
- Add recipe creation/edit/delete with local persistence (no server).
- Add simple family users with name + PIN login and session persistence.
- Add per-user recipe ratings and sort by rating.
- Add monthly meal planner (7-31 day range) with local persistence.
- Add shopping list generated from planned meals.
- Add recipe photo uploads stored locally.
- Replace popup detail with a dedicated recipe detail page.

## Post-MVP decisions - 2026-01-09
- Storage: IndexedDB for users, recipes, ratings, plans, lists, and photos.
- Photos: 2MB max per image, up to 4 images per recipe, standard web image formats (jpg/png/webp).
- Ratings: Show average rating across all users.
- Meal planner: Breakfast/lunch/dinner slots per day.
- Hosting: Continue local/static hosting; only consider a minimal server if image storage cannot be local.
