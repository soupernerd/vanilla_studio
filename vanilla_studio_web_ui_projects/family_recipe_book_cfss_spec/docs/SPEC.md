# SPEC

## User stories (from PLAN)
- Browse featured recipes and scan cards.
- Filter by category and tags to narrow results.
- Search by title/ingredient on the inline dataset.
- View recipe detail with ingredients, steps, prep/cook/total time, and tags.
- Mark/unmark favorites and view favorites list (front-end-only state).

## Data model summary
- Recipe: id, title, description, category, tags, prep_time_minutes, cook_time_minutes, total_time_minutes, servings, ingredients[], steps[], image_url, featured.
- UI State (front-end only): favorites (set of recipe ids), search_query, active_category, active_tags.

## API surface summary
- None; local-only inline data. No network endpoints.

## Directory sketch
- Static HTML/CSS/JS for the UI.
- Inline data block or script containing ~25 recipes.
- Optional assets folder for images/placeholders.
