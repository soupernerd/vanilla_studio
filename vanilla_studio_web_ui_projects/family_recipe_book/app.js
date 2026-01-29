const DB_NAME = "family_recipe_book";
const DB_VERSION = 1;

const state = {
  recipes: [],
  users: [],
  ratings: [],
  currentUser: null,
  activeCategory: null,
  activeTag: null,
  search: "",
  sort: "title",
  favoritesOnly: false,
  heroRecipe: null,
  sideRecipes: [],
  editingRecipeId: null,
  photoState: { existing: [], remove: new Set(), pending: [] },
  mealPlan: null,
  shoppingList: null
};

const elements = {
  views: {
    login: document.getElementById("view-login"),
    home: document.getElementById("view-home"),
    detail: document.getElementById("view-detail"),
    editor: document.getElementById("view-editor"),
    planner: document.getElementById("view-planner"),
    shopping: document.getElementById("view-shopping")
  },
  navButtons: document.querySelectorAll(".nav-btn"),
  menuToggle: document.getElementById("menu-toggle"),
  themeToggle: document.getElementById("theme-toggle"),
  nav: document.querySelector(".nav"),
  userMenu: document.getElementById("user-menu"),
  userTrigger: document.getElementById("user-trigger"),
  userDropdown: document.getElementById("user-dropdown"),
  userName: document.getElementById("user-name"),
  userMeta: document.getElementById("user-meta"),
  logoutBtn: document.getElementById("logout-btn"),
  quickTags: document.getElementById("quick-tags"),
  heroMain: document.getElementById("hero-main"),
  heroSide1: document.getElementById("hero-side-1"),
  heroSide2: document.getElementById("hero-side-2"),
  categories: document.getElementById("categories"),
  search: document.getElementById("search"),
  sort: document.getElementById("sort"),
  cards: document.getElementById("cards"),
  resultsCount: document.getElementById("results-count"),
  favoritesCount: document.getElementById("favorites-count"),
  emptyState: document.getElementById("empty-state"),
  detailCard: document.getElementById("detail-card"),
  editRecipe: document.getElementById("edit-recipe"),
  deleteRecipe: document.getElementById("delete-recipe"),
  recipeForm: document.getElementById("recipe-form"),
  editorTitle: document.getElementById("editor-title"),
  cancelEdit: document.getElementById("cancel-edit"),
  ingredientsList: document.getElementById("ingredients-list"),
  addIngredient: document.getElementById("add-ingredient"),
  photoInput: document.getElementById("photo-input"),
  photoPreview: document.getElementById("photo-preview"),
  photoError: document.getElementById("photo-error"),
  recipeError: document.getElementById("recipe-error"),
  loginForm: document.getElementById("login-form"),
  signupForm: document.getElementById("signup-form"),
  loginError: document.getElementById("login-error"),
  signupError: document.getElementById("signup-error"),
  plannerStart: document.getElementById("planner-start"),
  plannerDays: document.getElementById("planner-days"),
  plannerGrid: document.getElementById("planner-grid"),
  plannerSave: document.getElementById("planner-save"),
  searchBtn: document.getElementById("search-btn"),
  generateList: document.getElementById("generate-list"),
  clearList: document.getElementById("clear-list"),
  shoppingDays: document.getElementById("shopping-days"),
  shoppingList: document.getElementById("shopping-list"),
  profileName: document.getElementById("profile-name"),
  profileStats: document.getElementById("profile-stats"),
  profileRatings: document.getElementById("profile-ratings"),
  profileRecipes: document.getElementById("profile-recipes")
};

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
      if (!db.objectStoreNames.contains("recipes")) db.createObjectStore("recipes", { keyPath: "id" });
      if (!db.objectStoreNames.contains("users")) db.createObjectStore("users", { keyPath: "id" });
      if (!db.objectStoreNames.contains("ratings")) db.createObjectStore("ratings", { keyPath: "key" });
      if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
      if (!db.objectStoreNames.contains("mealPlans")) db.createObjectStore("mealPlans", { keyPath: "id" });
      if (!db.objectStoreNames.contains("shopping")) db.createObjectStore("shopping", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function dbGetAll(db, store) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function dbGet(db, store, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

function dbPut(db, store, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const request = tx.objectStore(store).put(value);
    request.onsuccess = () => resolve(value);
    request.onerror = () => reject(request.error);
  });
}

function dbDelete(db, store, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const request = tx.objectStore(store).delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

function placeholderSvg(title) {
  const safe = title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#efe6d7" />
          <stop offset="100%" stop-color="#d9cbb5" />
        </linearGradient>
      </defs>
      <rect width="800" height="600" fill="url(#g)" />
      <text x="50%" y="50%" text-anchor="middle" fill="#3a3a3a" font-family="Inter" font-size="32">${safe}</text>
    </svg>`
  )}`;
}

function formatMinutes(value) {
  const minutes = Number(value || 0);
  return `${minutes} min${minutes === 1 ? "" : "s"}`;
}

function totalMinutes(recipe) {
  return Number(recipe.prep || 0) + Number(recipe.cook || 0);
}

function normalizeList(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function toTags(text) {
  if (!text) return [];
  return text.split(",").map((tag) => tag.trim()).filter(Boolean);
}

const unitOptions = [
  "unit",
  "tsp",
  "tbsp",
  "cup",
  "oz",
  "lb",
  "g",
  "kg",
  "ml",
  "l",
  "pinch",
  "clove",
  "slice",
  "piece",
  "can",
  "package",
  "bunch"
];

const unitLabels = {
  unit: "unit",
  tsp: "tsp",
  tbsp: "tbsp",
  cup: "cup",
  oz: "oz",
  lb: "lb",
  g: "g",
  kg: "kg",
  ml: "ml",
  l: "l",
  pinch: "pinch",
  clove: "clove",
  slice: "slice",
  piece: "piece",
  can: "can",
  package: "package",
  bunch: "bunch"
};

function parseAmount(value) {
  if (!value) return null;
  const fractionMatch = value.trim().match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (fractionMatch) {
    const whole = Number(fractionMatch[1]);
    const num = Number(fractionMatch[2]);
    const den = Number(fractionMatch[3]);
    return whole + num / den;
  }
  const simpleFraction = value.trim().match(/^(\d+)\/(\d+)$/);
  if (simpleFraction) {
    return Number(simpleFraction[1]) / Number(simpleFraction[2]);
  }
  const numeric = Number(value);
  return Number.isNaN(numeric) ? null : numeric;
}

function normalizeIngredient(ingredient) {
  if (!ingredient) return { amount: "", unit: "unit", name: "" };
  if (typeof ingredient === "object") {
    return {
      amount: ingredient.amount || "",
      unit: ingredient.unit || "unit",
      name: ingredient.name || ""
    };
  }
  const text = ingredient.trim();
  const tokens = text.split(" ");
  const amount = tokens[0];
  const unit = tokens[1] && unitOptions.includes(tokens[1].toLowerCase()) ? tokens[1].toLowerCase() : "";
  if (parseAmount(amount) !== null && unit) {
    return { amount, unit, name: tokens.slice(2).join(" ") };
  }
  if (parseAmount(amount) !== null) {
    return { amount, unit: "unit", name: tokens.slice(1).join(" ") };
  }
  return { amount: "", unit: "unit", name: text };
}

function formatIngredient(ingredient) {
  const amount = ingredient.amount ? `${ingredient.amount} ` : "";
  const unit = ingredient.unit && ingredient.unit !== "unit" ? `${ingredient.unit} ` : "";
  return `${amount}${unit}${ingredient.name}`.trim();
}

function sameName(nameA, nameB) {
  return nameA.trim().toLowerCase() === nameB.trim().toLowerCase();
}

function getCurrentUser() {
  return state.currentUser;
}

function getFavorites() {
  const user = getCurrentUser();
  return user ? new Set(user.favorites || []) : new Set();
}

function ratingSummary(recipeId) {
  const ratings = state.ratings.filter((rating) => rating.recipeId === recipeId);
  if (!ratings.length) return { avg: 0, count: 0 };
  const sum = ratings.reduce((acc, rating) => acc + rating.rating, 0);
  return { avg: sum / ratings.length, count: ratings.length };
}

function recipeImage(recipe) {
  if (recipe.photoIds && recipe.photoIds.length) {
    return { type: "photo", id: recipe.photoIds[0] };
  }
  if (recipe.image) {
    return { type: "url", src: recipe.image };
  }
  return { type: "placeholder", src: placeholderSvg(recipe.title || "Recipe") };
}

async function loadPhotoSrc(id) {
  if (!id) return null;
  const db = await openDb();
  const record = await dbGet(db, "photos", id);
  if (!record) return null;
  return URL.createObjectURL(record.blob);
}

const recipeImages = [
  "https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1504754524776-8f4f37790ca0?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1484723091739-30a097e8f929?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1498579809087-ef1e558fd1da?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1506084868230-bb9d95c24759?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1525755662778-989d0524087e?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1509482560494-4f10f83c1440?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1506368249639-73a05d6f6488?auto=format&fit=crop&w=1200&q=80"
];

const seedRecipes = [
  {
    title: "Crispy Lemon Pancakes",
    category: "Breakfast",
    tags: ["Sweet", "Quick"],
    prep: 10,
    cook: 10,
    servings: "2",
    description: "Bright, fluffy pancakes with lemon zest and a hint of vanilla.",
    ingredients: ["1 cup flour", "1 egg", "1 cup milk", "1 lemon (zest)", "2 tbsp sugar", "1 tsp baking powder", "Butter for pan"],
    steps: ["Whisk dry ingredients", "Add egg, milk, lemon zest", "Cook on buttered pan until golden"],
    featured: true
  },
  {
    title: "Savory Herb Omelette",
    category: "Breakfast",
    tags: ["Quick", "Healthy"],
    prep: 5,
    cook: 6,
    servings: "1",
    description: "Fluffy eggs folded with fresh herbs and a touch of cheese.",
    ingredients: ["3 eggs", "Fresh parsley", "Chives", "Salt/pepper", "1 tbsp butter", "Grated cheese"],
    steps: ["Whisk eggs and herbs", "Melt butter, pour eggs", "Fold with cheese just set"],
    featured: true
  },
  {
    title: "Avocado Toast with Chili Honey",
    category: "Breakfast",
    tags: ["Spicy", "Quick", "Vegetarian"],
    prep: 8,
    cook: 2,
    servings: "1",
    description: "Creamy avocado on toasted sourdough with chili honey drizzle.",
    ingredients: ["Sourdough slice", "1/2 avocado", "Chili flakes", "Honey", "Lemon juice", "Salt"],
    steps: ["Toast bread", "Mash avocado with lemon and salt", "Top, drizzle honey and chili"],
    featured: false
  },
  {
    title: "Smoky Chickpea Salad",
    category: "Lunch",
    tags: ["Healthy", "Vegetarian"],
    prep: 12,
    cook: 0,
    servings: "2",
    description: "Crunchy chickpeas with greens, tahini-lemon dressing, and smoked paprika.",
    ingredients: ["1 can chickpeas", "Mixed greens", "Cherry tomatoes", "Cucumber", "Tahini", "Lemon", "Smoked paprika"],
    steps: ["Mix dressing", "Toss veggies and chickpeas", "Sprinkle paprika"],
    featured: false
  },
  {
    title: "Sesame Ginger Noodle Bowl",
    category: "Lunch",
    tags: ["Quick", "Healthy"],
    prep: 12,
    cook: 8,
    servings: "2",
    description: "Soba noodles with sesame-ginger dressing and crisp veggies.",
    ingredients: ["Soba noodles", "Carrots", "Cucumber", "Edamame", "Sesame oil", "Ginger", "Soy sauce", "Rice vinegar"],
    steps: ["Cook noodles", "Shake dressing", "Toss with veggies"],
    featured: true
  },
  {
    title: "Garlic Butter Shrimp Rice",
    category: "Dinner",
    tags: ["Quick"],
    prep: 10,
    cook: 12,
    servings: "2",
    description: "Juicy shrimp in garlic butter over fluffy rice with herbs.",
    ingredients: ["Shrimp", "Butter", "Garlic", "Parsley", "Cooked rice", "Lemon"],
    steps: ["Sear shrimp in butter/garlic", "Finish with lemon and herbs", "Serve over rice"],
    featured: true
  },
  {
    title: "Spicy Honey Glazed Chicken",
    category: "Dinner",
    tags: ["Spicy", "Comfort"],
    prep: 12,
    cook: 22,
    servings: "3",
    description: "Crispy-skinned chicken thighs with spicy honey glaze.",
    ingredients: ["Chicken thighs", "Honey", "Chili flakes", "Garlic", "Paprika", "Olive oil"],
    steps: ["Sear chicken", "Roast until done", "Brush spicy honey glaze"],
    featured: true
  },
  {
    title: "Classic Brownies",
    category: "Dessert",
    tags: ["Sweet", "Comfort"],
    prep: 12,
    cook: 25,
    servings: "9",
    description: "Fudgy brownies with crackly tops and dark chocolate.",
    ingredients: ["Butter", "Sugar", "Eggs", "Flour", "Cocoa", "Chocolate chips"],
    steps: ["Melt butter/chocolate", "Mix dry, combine, bake"],
    featured: true
  }
];

async function seedIfNeeded() {
  const db = await openDb();
  const seeded = await dbGet(db, "meta", "seeded");
  if (seeded) return;
  for (const [index, recipe] of seedRecipes.entries()) {
    await dbPut(db, "recipes", {
      id: uid("recipe"),
      ...recipe,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      photoIds: [],
      image: recipeImages[index % recipeImages.length]
    });
  }
  await dbPut(db, "meta", { key: "seeded", value: true });
}

async function loadState() {
  const db = await openDb();
  const [recipes, users, ratings, mealPlan, shopping] = await Promise.all([
    dbGetAll(db, "recipes"),
    dbGetAll(db, "users"),
    dbGetAll(db, "ratings"),
    dbGet(db, "mealPlans", "current"),
    dbGet(db, "shopping", "current")
  ]);
  state.recipes = recipes;
  state.users = users;
  state.ratings = ratings;
  state.mealPlan = mealPlan;
  state.shoppingList = shopping;

  const storedUserId = localStorage.getItem("frb.user");
  if (storedUserId) {
    state.currentUser = users.find((user) => user.id === storedUserId) || null;
  }
}

async function backfillSeedImages() {
  const db = await openDb();
  const imageMap = new Map(
    seedRecipes.map((recipe, index) => [recipe.title, recipeImages[index % recipeImages.length]])
  );
  let updated = false;
  const updatedRecipes = await Promise.all(
    state.recipes.map(async (recipe) => {
      if (!recipe.image && imageMap.has(recipe.title)) {
        const nextRecipe = { ...recipe, image: imageMap.get(recipe.title) };
        await dbPut(db, "recipes", nextRecipe);
        updated = true;
        return nextRecipe;
      }
      return recipe;
    })
  );
  if (updated) state.recipes = updatedRecipes;
}

function setView(view) {
  Object.entries(elements.views).forEach(([key, el]) => {
    el.classList.toggle("active", key === view);
  });
}

function setActiveNav(target) {
  elements.navButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.nav === target);
  });
}

function setUserDisplay() {
  const user = getCurrentUser();
  if (!user) {
    elements.userName.textContent = "Guest";
    elements.userMeta.textContent = "Not signed in";
    elements.userTrigger.disabled = true;
    if (elements.userMenu) elements.userMenu.classList.remove("open");
    return;
  }
  elements.userName.textContent = user.name;
  elements.userMeta.textContent = "Signed in";
  elements.userTrigger.disabled = false;
}

function applyTheme(theme) {
  document.body.classList.toggle("theme-dark", theme === "dark");
  localStorage.setItem("frb.theme", theme);
  if (elements.themeToggle) {
    elements.themeToggle.textContent = theme === "dark" ? "Light" : "Dark";
  }
}

function initTheme() {
  const saved = localStorage.getItem("frb.theme");
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (prefersDark ? "dark" : "light"));
}

function addIngredientRow(ingredient = { amount: "", unit: "unit", name: "" }) {
  const row = document.createElement("div");
  row.className = "ingredient-row";
  row.innerHTML = `
    <input type="text" inputmode="decimal" placeholder="1/2" value="${ingredient.amount || ""}">
    <select>
      ${unitOptions.map((unit) => `<option value="${unit}" ${unit === ingredient.unit ? "selected" : ""}>${unitLabels[unit]}</option>`).join("")}
    </select>
    <input type="text" placeholder="Ingredient name" value="${ingredient.name || ""}">
    <button class="ghost" type="button">Remove</button>
  `;
  const [amountInput, unitSelect, nameInput, removeBtn] = row.querySelectorAll("input, select, button");
  removeBtn.addEventListener("click", () => row.remove());
  elements.ingredientsList.appendChild(row);
  return { amountInput, unitSelect, nameInput };
}

function renderIngredientRows(ingredients) {
  elements.ingredientsList.innerHTML = "";
  const list = (ingredients || []).length ? ingredients : [{ amount: "", unit: "unit", name: "" }];
  list.map(normalizeIngredient).forEach((item) => addIngredientRow(item));
}

function readIngredientsFromForm() {
  const rows = Array.from(elements.ingredientsList.querySelectorAll(".ingredient-row"));
  return rows
    .map((row) => {
      const inputs = row.querySelectorAll("input, select");
      const amount = inputs[0].value.trim();
      const unit = inputs[1].value;
      const name = inputs[2].value.trim();
      return { amount, unit, name };
    })
    .filter((item) => item.name);
}

function filteredRecipes() {
  const query = state.search.trim().toLowerCase();
  const favorites = getFavorites();
  let list = state.recipes.filter((recipe) => {
    if (state.favoritesOnly && !favorites.has(recipe.id)) return false;
    if (state.activeCategory && recipe.category !== state.activeCategory) return false;
    if (state.activeTag && !recipe.tags.includes(state.activeTag)) return false;
    if (!query) return true;
    const ingredientsText = recipe.ingredients
      .map((item) => formatIngredient(normalizeIngredient(item)))
      .join(" ");
    const hay = `${recipe.title} ${recipe.description} ${ingredientsText}`.toLowerCase();
    return hay.includes(query);
  });

  if (state.sort === "time") {
    list = list.slice().sort((a, b) => totalMinutes(a) - totalMinutes(b));
  } else if (state.sort === "rating") {
    list = list.slice().sort((a, b) => ratingSummary(b.id).avg - ratingSummary(a.id).avg);
  } else {
    list = list.slice().sort((a, b) => a.title.localeCompare(b.title));
  }

  return list;
}

function renderFilters() {
  const categories = Array.from(new Set(state.recipes.map((recipe) => recipe.category))).sort();
  elements.categories.innerHTML =
    `<button class="chip ${state.activeCategory ? "" : "active"}" data-cat="">All</button>` +
    categories
      .map(
        (cat) =>
          `<button class="chip ${state.activeCategory === cat ? "active" : ""}" data-cat="${cat}">${cat}</button>`
      )
      .join("");

  const tags = Array.from(new Set(state.recipes.flatMap((recipe) => recipe.tags))).sort();
  elements.quickTags.innerHTML = tags
    .map(
      (tag) => `<button class="chip ${state.activeTag === tag ? "active" : ""}" data-tag="${tag}">${tag}</button>`
    )
    .join("");
}

function buildFeatured(list) {
  const featured = list.filter((recipe) => recipe.featured);
  const pool = featured.length >= 3 ? featured : list;
  if (!pool.length) {
    state.heroRecipe = null;
    state.sideRecipes = [];
    return;
  }
  const shuffled = pool.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  state.heroRecipe = shuffled[0] || null;
  state.sideRecipes = shuffled.slice(1, 3);
}
async function renderFeatured() {
  const hero = state.heroRecipe;
  if (!hero) {
    elements.heroMain.innerHTML = "";
    elements.heroSide1.innerHTML = "";
    elements.heroSide2.innerHTML = "";
    return;
  }
  const heroImage = recipeImage(hero);
  const heroImgSrc = heroImage.type === "photo" ? await loadPhotoSrc(heroImage.id) : heroImage.src;
  const heroTagsHtml = hero.tags.map((tag) => `<span class="tag">${tag}</span>`).join("");
  const summary = ratingSummary(hero.id);

  elements.heroMain.innerHTML = `
    <img class="hero-img" src="${heroImgSrc}" alt="${hero.title}" data-detail="${hero.id}">
    <div class="meta">${hero.category} | ${formatMinutes(totalMinutes(hero))} | Serves ${hero.servings || "-"}</div>
    <h2 data-detail="${hero.id}">${hero.title}</h2>
    <div class="rating">Average ${summary.avg.toFixed(1)} (${summary.count})</div>
    <div class="tags">${heroTagsHtml}</div>
    <p class="muted">${hero.description || ""}</p>
    <div class="form-actions">
      <button class="btn primary" data-detail="${hero.id}">View recipe</button>
      <button class="btn ghost" data-fav="${hero.id}">${getFavorites().has(hero.id) ? "Favorited" : "Favorite"}</button>
    </div>
  `;

  const side = [elements.heroSide1, elements.heroSide2];
  await Promise.all(
    side.map(async (el, idx) => {
      const recipe = state.sideRecipes[idx];
      if (!recipe) {
        el.innerHTML = "";
        return;
      }
      const image = recipeImage(recipe);
      const imgSrc = image.type === "photo" ? await loadPhotoSrc(image.id) : image.src;
      el.innerHTML = `
        <img class="side-img" src="${imgSrc}" alt="${recipe.title}" data-detail="${recipe.id}">
        <h3 data-detail="${recipe.id}">${recipe.title}</h3>
        <p class="meta">${recipe.category} | ${formatMinutes(totalMinutes(recipe))}</p>
        <a class="link" href="#/recipe/${recipe.id}">View recipe</a>
      `;
    })
  );
}

async function renderGrid(list) {
  const favorites = getFavorites();
  const remainder = list.filter(
    (recipe) => recipe.id !== state.heroRecipe?.id && !state.sideRecipes.find((side) => side.id === recipe.id)
  );
  elements.resultsCount.textContent = `Showing ${remainder.length} recipe${remainder.length === 1 ? "" : "s"}`;
  elements.favoritesCount.textContent = `Favorites: ${favorites.size}`;

  if (!remainder.length) {
    elements.cards.innerHTML = "";
    elements.emptyState.style.display = "block";
    elements.emptyState.textContent = state.favoritesOnly
      ? "No favorites yet. Add some from the Home view."
      : "No matches. Try a different search, category, or tag.";
    return;
  }

  elements.emptyState.style.display = "none";
  const cardHtml = await Promise.all(
    remainder.map(async (recipe) => {
      const image = recipeImage(recipe);
      const imgSrc = image.type === "photo" ? await loadPhotoSrc(image.id) : image.src;
      const summary = ratingSummary(recipe.id);
      return `
        <article class="card">
          <img class="card-img" src="${imgSrc}" alt="${recipe.title}" data-detail="${recipe.id}">
          <div class="card-body">
            <div class="meta">${recipe.category} | ${formatMinutes(totalMinutes(recipe))}</div>
            <h3 data-detail="${recipe.id}">${recipe.title}</h3>
            <div class="rating">Avg ${summary.avg.toFixed(1)} (${summary.count})</div>
            <div class="tags">${recipe.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}</div>
            <p class="muted">${recipe.description || ""}</p>
            <div class="form-actions">
              <a class="link" href="#/recipe/${recipe.id}">View recipe</a>
              <button class="btn ghost" data-fav="${recipe.id}">${favorites.has(recipe.id) ? "Favorited" : "Favorite"}</button>
            </div>
          </div>
        </article>
      `;
    })
  );
  elements.cards.innerHTML = cardHtml.join("");
}

async function renderHome() {
  const list = filteredRecipes();
  renderFilters();
  buildFeatured(list);
  await renderFeatured();
  await renderGrid(list);
}

async function renderDetail(recipeId) {
  const recipe = state.recipes.find((item) => item.id === recipeId);
  if (!recipe) {
    elements.detailCard.innerHTML = `
      <div class="empty">Recipe not found. <a class="link" href="#/home">Return to home</a>.</div>
    `;
    return;
  }
  const image = recipeImage(recipe);
  const imgSrc = image.type === "photo" ? await loadPhotoSrc(image.id) : image.src;
  const summary = ratingSummary(recipe.id);
  elements.detailCard.innerHTML = `
    <div class="detail-grid">
      <img src="${imgSrc}" alt="${recipe.title}">
      <div>
        <div class="meta">${recipe.category} | ${formatMinutes(totalMinutes(recipe))} | Serves ${recipe.servings || "-"}</div>
        <h2>${recipe.title}</h2>
        <p class="muted">${recipe.description || ""}</p>
        <div class="rating" data-rating="${recipe.id}">
          ${[1, 2, 3, 4, 5]
            .map(
              (num) =>
                `<button type="button" data-rate="${num}" class="${getUserRating(recipe.id) >= num ? "active" : ""}">&#9733;</button>`
            )
            .join("")}
          <span class="muted">Average ${summary.avg.toFixed(1)} (${summary.count})</span>
        </div>
        <div class="tags">${recipe.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}</div>
      </div>
    </div>
    <div class="detail-grid">
      <div>
        <h3>Ingredients</h3>
        <ul class="ingredients-columns">${recipe.ingredients.map((item) => `<li>${formatIngredient(normalizeIngredient(item))}</li>`).join("")}</ul>
      </div>
      <div>
        <h3>Steps</h3>
        <ol>${recipe.steps.map((step) => `<li>${step}</li>`).join("")}</ol>
      </div>
    </div>
  `;
}

function getUserRating(recipeId) {
  const user = getCurrentUser();
  if (!user) return 0;
  const rating = state.ratings.find((item) => item.recipeId === recipeId && item.userId === user.id);
  return rating ? rating.rating : 0;
}

async function setRating(recipeId, value) {
  const user = getCurrentUser();
  if (!user) {
    alert("Please sign in to rate recipes.");
    return;
  }
  const db = await openDb();
  const key = `${user.id}:${recipeId}`;
  const record = { key, userId: user.id, recipeId, rating: value };
  await dbPut(db, "ratings", record);
  state.ratings = await dbGetAll(db, "ratings");
  await renderDetail(recipeId);
  await renderHome();
}

function resetEditor() {
  state.editingRecipeId = null;
  state.photoState = { existing: [], remove: new Set(), pending: [] };
  elements.recipeForm.reset();
  if (elements.ingredientsList) {
    renderIngredientRows([]);
  }
  elements.photoPreview.innerHTML = "";
  elements.photoError.textContent = "";
  elements.recipeError.textContent = "";
}

function setEditor(recipe) {
  resetEditor();
  if (!recipe) {
    elements.editorTitle.textContent = "Add a recipe";
    renderIngredientRows([]);
    return;
  }
  state.editingRecipeId = recipe.id;
  elements.editorTitle.textContent = "Edit recipe";
  elements.recipeForm.title.value = recipe.title;
  elements.recipeForm.category.value = recipe.category;
  elements.recipeForm.tags.value = recipe.tags.join(", ");
  elements.recipeForm.servings.value = recipe.servings || "";
  elements.recipeForm.prep.value = recipe.prep || 0;
  elements.recipeForm.cook.value = recipe.cook || 0;
  elements.recipeForm.description.value = recipe.description || "";
  elements.recipeForm.steps.value = recipe.steps.join("\n");
  elements.recipeForm.featured.checked = !!recipe.featured;
  renderIngredientRows(recipe.ingredients);
  state.photoState.existing = recipe.photoIds ? [...recipe.photoIds] : [];
  renderPhotoPreview();
}

async function renderPhotoPreview() {
  elements.photoPreview.innerHTML = "";
  const allIds = state.photoState.existing.filter((id) => !state.photoState.remove.has(id));
  const existing = await Promise.all(
    allIds.map(async (id) => {
      const src = await loadPhotoSrc(id);
      return { id, src, type: "existing" };
    })
  );
  const pending = state.photoState.pending.map((file, index) => ({
    id: `pending-${index}`,
    src: URL.createObjectURL(file),
    type: "pending"
  }));
  const combined = [...existing, ...pending];
  combined.forEach((item) => {
    const wrapper = document.createElement("div");
    wrapper.className = "photo-item";
    wrapper.innerHTML = `
      <img src="${item.src}" alt="Recipe photo">
      <button class="btn ghost" data-photo-remove="${item.id}">Remove</button>
    `;
    elements.photoPreview.appendChild(wrapper);
  });
}

function validatePhotoFiles(files) {
  const valid = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) {
      elements.photoError.textContent = "Only image files are allowed.";
      continue;
    }
    if (file.size > 2 * 1024 * 1024) {
      elements.photoError.textContent = "Each photo must be 2MB or less.";
      continue;
    }
    valid.push(file);
  }
  return valid;
}

async function saveRecipe(formData) {
  const title = formData.get("title").trim();
  const category = formData.get("category").trim();
  const ingredients = readIngredientsFromForm();
  const steps = normalizeList(formData.get("steps"));
  if (!title || !category || !ingredients.length || !steps.length) {
    elements.recipeError.textContent = "Title, category, ingredients, and steps are required.";
    return;
  }

  const db = await openDb();
  const recipeId = state.editingRecipeId || uid("recipe");
  const existing = state.recipes.find((recipe) => recipe.id === recipeId);
  const photoIds = existing ? [...(existing.photoIds || [])] : [];

  for (const id of state.photoState.remove) {
    await dbDelete(db, "photos", id);
  }
  const remaining = photoIds.filter((id) => !state.photoState.remove.has(id));
  const pending = state.photoState.pending;
  const allPhotos = [...remaining, ...pending.map(() => uid("photo"))];
  if (allPhotos.length > 4) {
    elements.photoError.textContent = "You can only store up to 4 photos per recipe.";
    return;
  }

  const newPhotoIds = [...remaining];
  for (let i = 0; i < pending.length; i += 1) {
    const id = allPhotos[remaining.length + i];
    await dbPut(db, "photos", { id, blob: pending[i] });
    newPhotoIds.push(id);
  }

  const recipe = {
    id: recipeId,
    title,
    category,
    tags: toTags(formData.get("tags")),
    servings: formData.get("servings").trim(),
    prep: Number(formData.get("prep") || 0),
    cook: Number(formData.get("cook") || 0),
    description: formData.get("description").trim(),
    ingredients,
    steps,
    featured: formData.get("featured") === "on",
    photoIds: newPhotoIds,
    createdBy: getCurrentUser() ? getCurrentUser().id : null
  };

  await dbPut(db, "recipes", recipe);
  state.recipes = await dbGetAll(db, "recipes");
  resetEditor();
  window.location.hash = `#/recipe/${recipeId}`;
}

async function deleteRecipe(recipeId) {
  if (!confirm("Delete this recipe? This cannot be undone.")) return;
  const db = await openDb();
  await dbDelete(db, "recipes", recipeId);
  state.recipes = await dbGetAll(db, "recipes");
  const ratingsToDelete = state.ratings.filter((rating) => rating.recipeId === recipeId);
  for (const rating of ratingsToDelete) {
    await dbDelete(db, "ratings", rating.key);
  }
  state.ratings = state.ratings.filter((rating) => rating.recipeId !== recipeId);
  const user = getCurrentUser();
  if (user) {
    user.favorites = (user.favorites || []).filter((id) => id !== recipeId);
    await dbPut(db, "users", user);
  }
  window.location.hash = "#/home";
  await renderHome();
}
function buildMealPlanRange(startDate, days) {
  const result = {};
  const start = new Date(startDate);
  for (let i = 0; i < days; i += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const key = date.toISOString().slice(0, 10);
    result[key] = result[key] || { breakfast: [], lunch: [], dinner: [] };
  }
  return result;
}

function ensureMealPlan() {
  if (!state.mealPlan) {
    const start = new Date().toISOString().slice(0, 10);
    state.mealPlan = { id: "current", startDate: start, dayCount: 7, entries: buildMealPlanRange(start, 7) };
  }
}

function ingredientCategory(name) {
  const value = name.toLowerCase();
  if (/(lettuce|spinach|tomato|onion|garlic|pepper|carrot|cucumber|broccoli|apple|banana|lime|lemon|avocado)/.test(value)) {
    return "Produce";
  }
  if (/(milk|cheese|butter|yogurt|cream|egg)/.test(value)) {
    return "Dairy";
  }
  if (/(chicken|beef|pork|shrimp|fish|salmon|tofu|sausage)/.test(value)) {
    return "Protein";
  }
  if (/(flour|sugar|salt|pepper|oil|rice|pasta|bread|oats|beans|lentils|spice|canned|can )/.test(value)) {
    return "Pantry";
  }
  if (/(frozen|ice cream)/.test(value)) {
    return "Frozen";
  }
  return "Other";
}

function formatShoppingItem(item) {
  if (item.ingredient) {
    return item.count > 1 ? `${item.count} x ${item.ingredient}` : item.ingredient;
  }
  if (item.amountSum > 0) {
    const amount = Math.round(item.amountSum * 100) / 100;
    const unit = item.unit && item.unit !== "unit" ? ` ${item.unit}` : "";
    return `${amount}${unit} ${item.name}`;
  }
  if (item.amountCount > 1) {
    return `${item.amountCount} x ${item.name}`;
  }
  return item.name;
}

function groupShoppingItems(items) {
  const grouped = new Map();
  items.forEach((item, index) => {
    const name = item.name || item.ingredient || "";
    const label = ingredientCategory(name);
    if (!grouped.has(label)) grouped.set(label, []);
    grouped.get(label).push({ ...item, name, index });
  });
  return Array.from(grouped.entries()).map(([label, list]) => ({
    label,
    items: list.sort((a, b) => a.name.localeCompare(b.name))
  }));
}

function renderPlanner() {
  ensureMealPlan();
  elements.plannerStart.value = state.mealPlan.startDate;
  elements.plannerDays.value = state.mealPlan.dayCount;
  elements.plannerGrid.innerHTML = "";
  elements.plannerGrid.className = "planner-calendar";

  const recipes = state.recipes.slice().sort((a, b) => a.title.localeCompare(b.title));
  const dates = Object.keys(state.mealPlan.entries).sort();
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const header = document.createElement("div");
  header.className = "calendar-header";
  header.innerHTML = dayNames.map((day) => `<span>${day}</span>`).join("");
  elements.plannerGrid.appendChild(header);

  const grid = document.createElement("div");
  grid.className = "calendar-grid";

  const firstDate = new Date(dates[0]);
  const startDay = firstDate.getDay();
  for (let i = 0; i < startDay; i += 1) {
    const placeholder = document.createElement("div");
    placeholder.className = "calendar-cell empty";
    grid.appendChild(placeholder);
  }

  dates.forEach((date) => {
    const day = state.mealPlan.entries[date];
    const cell = document.createElement("div");
    cell.className = "calendar-cell";
    cell.innerHTML = `<div class="calendar-date">${date}</div>`;

    ["breakfast", "lunch", "dinner"].forEach((slot) => {
      const slotDiv = document.createElement("div");
      slotDiv.className = "plan-slot";
      const label = document.createElement("strong");
      label.textContent = slot.toUpperCase();
      const select = document.createElement("select");
      select.innerHTML = `<option value="">Add ${slot}</option>` +
        recipes.map((recipe) => `<option value="${recipe.id}">${recipe.title}</option>`).join("");
      const list = document.createElement("div");
      list.className = "slot-list";
      (day[slot] || []).forEach((recipeId) => {
        const recipe = state.recipes.find((item) => item.id === recipeId);
        if (!recipe) return;
        const pill = document.createElement("span");
        pill.className = "slot-pill";
        pill.innerHTML = `${recipe.title} <button type="button" data-plan-remove="${date}|${slot}|${recipeId}">x</button>`;
        list.appendChild(pill);
      });
      select.addEventListener("change", () => {
        if (!select.value) return;
        day[slot] = day[slot] || [];
        if (!day[slot].includes(select.value)) day[slot].push(select.value);
        renderPlanner();
      });
      slotDiv.appendChild(label);
      slotDiv.appendChild(select);
      slotDiv.appendChild(list);
      cell.appendChild(slotDiv);
    });

    grid.appendChild(cell);
  });

  elements.plannerGrid.appendChild(grid);
}

async function saveMealPlan() {
  const startDate = elements.plannerStart.value;
  const dayCount = Number(elements.plannerDays.value || 7);
  const entries = buildMealPlanRange(startDate, dayCount);
  const existing = state.mealPlan?.entries || {};
  Object.keys(entries).forEach((date) => {
    if (existing[date]) entries[date] = existing[date];
  });
  state.mealPlan = { id: "current", startDate, dayCount, entries };
  const db = await openDb();
  await dbPut(db, "mealPlans", state.mealPlan);
  renderPlanner();
}

function aggregateShoppingList() {
  ensureMealPlan();
  const days = Number(elements.shoppingDays.value || state.mealPlan.dayCount || 7);
  const items = new Map();
  const dates = Object.keys(state.mealPlan.entries).sort().slice(0, days);
  dates.forEach((dateKey) => {
    const day = state.mealPlan.entries[dateKey];
    ["breakfast", "lunch", "dinner"].forEach((slot) => {
      (day[slot] || []).forEach((recipeId) => {
        const recipe = state.recipes.find((item) => item.id === recipeId);
        if (!recipe) return;
        recipe.ingredients.forEach((ingredient) => {
          const normalized = normalizeIngredient(ingredient);
          const name = normalized.name.trim();
          if (!name) return;
          const key = `${name.toLowerCase()}|${normalized.unit}`;
          const existing = items.get(key) || {
            name,
            unit: normalized.unit,
            amountSum: 0,
            amountCount: 0,
            checked: false
          };
          const amountValue = parseAmount(normalized.amount);
          if (amountValue !== null) {
            existing.amountSum += amountValue;
            existing.amountCount += 1;
          } else {
            existing.amountCount += 1;
          }
          items.set(key, existing);
        });
      });
    });
  });
  return Array.from(items.values());
}

async function renderShoppingList() {
  const list = state.shoppingList?.items || [];
  if (!list.length) {
    elements.shoppingList.innerHTML = `<div class="empty">No items yet. Generate a list from your plan.</div>`;
    return;
  }
  const grouped = groupShoppingItems(list);
  elements.shoppingList.innerHTML = grouped
    .map(
      (group) => `
        <div class="shopping-group">
          <h4>${group.label}</h4>
          <div class="shopping-items">
            ${group.items
              .map(
                (item) => `
                  <label class="shopping-item">
                    <input type="checkbox" data-shop-index="${item.index}" ${item.checked ? "checked" : ""}>
                    ${formatShoppingItem(item)}
                  </label>
                `
              )
              .join("")}
          </div>
        </div>
      `
    )
    .join("");
}

async function renderProfile() {
  const user = getCurrentUser();
  if (!user) return;
  elements.profileName.textContent = `${user.name}'s Profile`;
  const created = state.recipes.filter((recipe) => recipe.createdBy === user.id);
  const ratings = state.ratings.filter((rating) => rating.userId === user.id);
  elements.profileStats.textContent = `${created.length} recipe${created.length === 1 ? "" : "s"} created`;
  elements.profileRatings.textContent = `${ratings.length} rating${ratings.length === 1 ? "" : "s"} submitted`;
  if (!created.length) {
    elements.profileRecipes.innerHTML = `<div class="empty">No recipes added yet.</div>`;
    return;
  }
  const cards = await Promise.all(
    created.map(async (recipe) => {
      const image = recipeImage(recipe);
      const imgSrc = image.type === "photo" ? await loadPhotoSrc(image.id) : image.src;
      return `
        <article class="card">
          <img class="card-img" src="${imgSrc}" alt="${recipe.title}">
          <div class="card-body">
            <div class="meta">${recipe.category} | ${formatMinutes(totalMinutes(recipe))}</div>
            <h3>${recipe.title}</h3>
            <p class="muted">${recipe.description || ""}</p>
            <div class="form-actions">
              <a class="link" href="#/recipe/${recipe.id}">View recipe</a>
            </div>
          </div>
        </article>
      `;
    })
  );
  elements.profileRecipes.innerHTML = cards.join("");
}

async function generateShoppingList() {
  if (elements.shoppingDays && !elements.shoppingDays.value) {
    elements.shoppingDays.value = Math.min(state.mealPlan?.dayCount || 7, 31);
  }
  const items = aggregateShoppingList();
  state.shoppingList = { id: "current", items };
  const db = await openDb();
  await dbPut(db, "shopping", state.shoppingList);
  await renderShoppingList();
}

async function clearShoppingList() {
  state.shoppingList = { id: "current", items: [] };
  const db = await openDb();
  await dbPut(db, "shopping", state.shoppingList);
  await renderShoppingList();
}

function handlePlanRemove(target) {
  const [date, slot, recipeId] = target.split("|");
  const day = state.mealPlan.entries[date];
  if (!day) return;
  day[slot] = (day[slot] || []).filter((id) => id !== recipeId);
  renderPlanner();
}

function goTo(route) {
  window.location.hash = route;
}

function showRoute() {
  const hash = window.location.hash || "#/home";
  const parts = hash.replace("#/", "").split("/");
  const view = parts[0] || "home";

  if (!getCurrentUser()) {
    setView("login");
    return;
  }

  if (view === "recipe" && parts[1]) {
    setView("detail");
    setActiveNav("home");
    renderDetail(parts[1]);
    return;
  }

  if (view === "planner") {
    setView("planner");
    setActiveNav("planner");
    renderPlanner();
    return;
  }

  if (view === "shopping") {
    setView("shopping");
    setActiveNav("shopping");
    if (elements.shoppingDays) {
      elements.shoppingDays.value = Math.min(state.mealPlan?.dayCount || 7, 31);
    }
    renderShoppingList();
    return;
  }

  if (view === "profile") {
    setView("profile");
    setActiveNav("home");
    renderProfile();
    return;
  }

  if (view === "editor") {
    setView("editor");
    setActiveNav("editor");
    if (!state.editingRecipeId) setEditor(null);
    return;
  }

  setView("home");
  setActiveNav(view === "favorites" ? "favorites" : "home");
  state.favoritesOnly = view === "favorites";
  renderHome();
}

function bindEvents() {
  elements.menuToggle.addEventListener("click", () => {
    elements.nav.classList.toggle("open");
    if (elements.userMenu) elements.userMenu.classList.remove("open");
  });

  if (elements.themeToggle) {
    elements.themeToggle.addEventListener("click", () => {
      const next = document.body.classList.contains("theme-dark") ? "light" : "dark";
      applyTheme(next);
    });
  }

  if (elements.userTrigger) {
    elements.userTrigger.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!getCurrentUser()) return;
      elements.userMenu.classList.toggle("open");
    });
  }

  elements.logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("frb.user");
    state.currentUser = null;
    setUserDisplay();
    setView("login");
  });

  if (elements.searchBtn) {
    elements.searchBtn.addEventListener("click", () => {
      goTo("#/home");
      elements.search.focus();
      elements.search.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  elements.categories.addEventListener("click", (event) => {
    const cat = event.target.dataset.cat;
    if (cat !== undefined) {
      state.activeCategory = cat || null;
      renderHome();
    }
  });

  elements.quickTags.addEventListener("click", (event) => {
    const tag = event.target.dataset.tag;
    if (tag !== undefined) {
      state.activeTag = state.activeTag === tag ? null : tag;
      renderHome();
    }
  });

  elements.search.addEventListener("input", () => {
    state.search = elements.search.value;
    renderHome();
  });

  elements.sort.addEventListener("change", () => {
    state.sort = elements.sort.value;
    renderHome();
  });

  document.body.addEventListener("click", async (event) => {
    const navTarget = event.target.closest("[data-nav]");
    if (navTarget) {
      event.preventDefault();
      const target = navTarget.dataset.nav;
      if (target === "favorites") {
        goTo("#/favorites");
      } else if (target === "search") {
        goTo("#/home");
        elements.search.focus();
      } else {
        goTo(`#/${target}`);
      }
      elements.nav.classList.remove("open");
      if (elements.userMenu) elements.userMenu.classList.remove("open");
      return;
    }

    const detail = event.target.dataset.detail;
    if (detail) {
      event.preventDefault();
      goTo(`#/recipe/${detail}`);
      return;
    }
    const fav = event.target.dataset.fav;
    if (fav) {
      event.preventDefault();
      const user = getCurrentUser();
      if (!user) {
        alert("Please sign in to save favorites.");
        return;
      }
      user.favorites = user.favorites || [];
      if (user.favorites.includes(fav)) {
        user.favorites = user.favorites.filter((id) => id !== fav);
      } else {
        user.favorites.push(fav);
      }
      const db = await openDb();
      await dbPut(db, "users", user);
      state.users = await dbGetAll(db, "users");
      state.currentUser = state.users.find((item) => item.id === user.id);
      renderHome();
      return;
    }

    const rate = event.target.dataset.rate;
    if (rate) {
      const recipeId = event.target.closest("[data-rating]").dataset.rating;
      await setRating(recipeId, Number(rate));
    }

    const photoRemove = event.target.dataset.photoRemove;
    if (photoRemove) {
      if (photoRemove.startsWith("pending")) {
        const index = Number(photoRemove.split("-")[1]);
        state.photoState.pending.splice(index, 1);
      } else {
        state.photoState.remove.add(photoRemove);
      }
      renderPhotoPreview();
    }

    const planRemove = event.target.dataset.planRemove;
    if (planRemove) {
      handlePlanRemove(planRemove);
    }
  });

  elements.editRecipe.addEventListener("click", () => {
    const currentId = window.location.hash.split("/")[2];
    const recipe = state.recipes.find((item) => item.id === currentId);
    if (recipe) {
      setEditor(recipe);
      goTo("#/editor");
    }
  });

  elements.deleteRecipe.addEventListener("click", () => {
    const currentId = window.location.hash.split("/")[2];
    deleteRecipe(currentId);
  });

  elements.recipeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    elements.recipeError.textContent = "";
    saveRecipe(new FormData(elements.recipeForm));
  });

  elements.cancelEdit.addEventListener("click", () => {
    resetEditor();
    goTo("#/home");
  });

  elements.photoInput.addEventListener("change", () => {
    elements.photoError.textContent = "";
    const files = Array.from(elements.photoInput.files || []);
    const valid = validatePhotoFiles(files);
    if (!valid.length) return;
    const currentCount = state.photoState.existing.filter((id) => !state.photoState.remove.has(id)).length;
    if (currentCount + state.photoState.pending.length + valid.length > 4) {
      elements.photoError.textContent = "You can only store up to 4 photos per recipe.";
      return;
    }
    state.photoState.pending.push(...valid);
    renderPhotoPreview();
  });

  if (elements.addIngredient) {
    elements.addIngredient.addEventListener("click", () => {
      addIngredientRow();
    });
  }

  elements.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    elements.loginError.textContent = "";
    const name = event.target.name.value.trim();
    const pin = event.target.pin.value.trim();
    const user = state.users.find((item) => sameName(item.name, name) && item.pin === pin);
    if (!user) {
      elements.loginError.textContent = "Name or PIN did not match.";
      return;
    }
    state.currentUser = user;
    localStorage.setItem("frb.user", user.id);
    setUserDisplay();
    goTo("#/home");
  });

  elements.signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    elements.signupError.textContent = "";
    const name = event.target.name.value.trim();
    const pin = event.target.pin.value.trim();
    if (!name || pin.length !== 4) {
      elements.signupError.textContent = "Enter a name and 4-digit PIN.";
      return;
    }
    if (state.users.some((item) => sameName(item.name, name))) {
      elements.signupError.textContent = "That name already exists.";
      return;
    }
    const db = await openDb();
    const user = { id: uid("user"), name, pin, favorites: [], createdAt: new Date().toISOString() };
    await dbPut(db, "users", user);
    state.users = await dbGetAll(db, "users");
    state.currentUser = user;
    localStorage.setItem("frb.user", user.id);
    setUserDisplay();
    goTo("#/home");
  });

  elements.plannerSave.addEventListener("click", () => {
    saveMealPlan();
  });

  elements.generateList.addEventListener("click", () => {
    generateShoppingList();
  });

  elements.clearList.addEventListener("click", () => {
    clearShoppingList();
  });

  if (elements.shoppingDays) {
    elements.shoppingDays.addEventListener("change", () => {
      if (state.shoppingList?.items?.length) {
        generateShoppingList();
      }
    });
  }

  elements.shoppingList.addEventListener("change", async (event) => {
    const index = event.target.dataset.shopIndex;
    if (index === undefined) return;
    const list = state.shoppingList?.items || [];
    list[Number(index)].checked = event.target.checked;
    state.shoppingList.items = list;
    const db = await openDb();
    await dbPut(db, "shopping", state.shoppingList);
  });

  window.addEventListener("hashchange", showRoute);

  document.addEventListener("click", (event) => {
    if (elements.userMenu && !elements.userMenu.contains(event.target)) {
      elements.userMenu.classList.remove("open");
    }
  });
}

async function init() {
  initTheme();
  await seedIfNeeded();
  await loadState();
  await backfillSeedImages();
  setUserDisplay();
  bindEvents();
  showRoute();
}

init();
