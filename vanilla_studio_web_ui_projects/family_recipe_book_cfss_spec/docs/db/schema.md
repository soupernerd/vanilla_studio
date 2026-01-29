# Schema (conceptual)

## Entities
- Recipe
  - id (string)
  - title (string)
  - description (string)
  - category (string)
  - tags (array<string>)
  - prep_time_minutes (number) (implementation uses `prep`)
  - cook_time_minutes (number) (implementation uses `cook`)
  - total_time_minutes (number)
  - servings (string/number)
  - ingredients (array<string>)
  - steps (array<string>, ordered)
  - image_url (string, optional) (implementation uses `image`)
  - featured (boolean)

## Notes
- Data is inline in the static page; no database or persistence layer.
- Favorites/search/filter operate on the in-memory dataset only.
- Relationships: flat structure; categories/tags used for filtering.

## Post-MVP additions (conceptual)
- User
  - id (string)
  - name (string)
  - pin_hash_or_pin (string, low security)
  - created_at (string)
- Rating
  - user_id (string)
  - recipe_id (string)
  - rating (number, 1-5)
- MealPlan
  - id (string)
  - start_date (string)
  - day_count (number, 7-31)
- MealPlanEntry
  - meal_plan_id (string)
  - date (string)
  - breakfast_recipe_ids (array<string>)
  - lunch_recipe_ids (array<string>)
  - dinner_recipe_ids (array<string>)
- ShoppingListItem
  - id (string)
  - meal_plan_id (string)
  - ingredient (string)
  - count (number)
  - checked (boolean)
- RecipePhoto
  - recipe_id (string)
  - image_data (string) (data URL) or image_blob_key (string)
  - order (number)

## Storage notes
- Store locally (IndexedDB).
