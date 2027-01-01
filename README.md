# Visual Food-Waste Rescue Chef

Pick 2–4 leftover or expiring ingredients and find visual recipes ranked by how many they rescue. Static web app: no backend, accounts or API keys.

## Quick start
There is no hosted version; run it locally.

    cd rescue-chef
    python3 -m http.server 8000

Open http://localhost:8000 (`file://` will not work with ES modules). Internet access is required.

Tests (current Node.js LTS, no install): `node --test tests/core.test.js`

## Who it is for
Students, busy home cooks, budget-conscious families, sustainability advocates, and developers studying zero-backend ES modules.

## Problems it solves
| Problem | Solution |
|---|---|
| TheMealDB's free filter takes one ingredient | `api.js` searches each, merges results, loads details for at most 24 |
| Open Food Facts v2 has no full-text search | `api.js` maps names to categories, falling back to the name as a tag |
| Salt or oil would show as "missing" | `api.js` leaves pantry staples out of "You have X/Y" |
| One API request fails | `api.js` isolates failures and uses expired cache if available |
| Repeat requests to free APIs | `cache.js` keeps responses for 24h, with an in-memory fallback |
| Cache cleanup could erase saved meals | `cache.js` purges only `rc:v1:`; saved meals live in `rc:saved` |
| Broken or incomplete saved entries | `recipes.js` skips them |
| Saved titles squeezed at 390px | `styles.css` gives the title its own line |

## Features
- Ingredient tag input and quick-pick chips
- **Rescue Recipes** and **Surprise Fridge** buttons
- Ranked photo cards with "You have X/Y", missing items and rough estimate notes
- Step-by-step `<dialog id="recipe-dialog">`, closed by Escape, backdrop click or Close
- Save, remove and clear recipes
- Photo fallbacks and 44px touch targets on chips and buttons

## Structure
    rescue-chef/
    ├── index.html
    ├── package.json
    ├── css/styles.css
    ├── js/
    │   ├── api.js
    │   ├── app.js
    │   ├── cache.js
    │   └── recipes.js
    ├── tests/core.test.js
    ├── README.md
    ├── LICENSE
    ├── PRIVACY_POLICY.md
    ├── TERMS_OF_USE.md
    ├── SECURITY.md
    └── .gitignore

## How it works
```mermaid
flowchart TD
  A[Ingredient input / chips] --> B[app.js]
  B --> C[api.js findRecipes]
  C <--> D[(cache.js, rc:v1:)]
  C <--> E[TheMealDB]
  C --> F[rescue:results event]
  F --> G[recipes.js ranked cards]
  G --> H[recipe dialog]
  G <--> I[(rc:saved)]
  H <--> I
  B -. after results, non-blocking .-> J[getNutrition]
  J <--> D
  J <--> K[Open Food Facts]
  J --> L[Nutrition notes]
```

## Usage examples
1. **Use up eggs and tomatoes.** Tap `eggs` and `tomato`, then Rescue Recipes. Recipes using both rank above those using one.
2. **No idea what to pick.** Tap Surprise Fridge. It replaces the shelf with 3 random quick-pick ingredients and searches.
3. **Keep a meal.** Tap Save, reload the page, open it from Saved Recipes, press Escape to close, then tap Remove.

## Illustrative case studies
These are hypothetical scenarios, not reports from real users.

**Hostel weeknight clear-out.** A student has eggs, rice and an ageing onion. They shelve all three, pick a card with few missing items and save it. The app costs nothing to use, though data charges and any extra ingredients still apply.

**Zero-backend portfolio project.** A developer needs a demo without a server bill or secrets. This code shows client-side merging of a limited API, error isolation, caching and tests with mocked requests, and states its limits openly.

## Data sources and attribution
| Source | Used for | Conditions |
|---|---|---|
| [TheMealDB](https://www.themealdb.com) | Recipes, photos | Credit and link. Test key `1` is for development and learning; check their terms before public release |
| [Open Food Facts](https://world.openfoodfacts.org) | Nutrition, eco grades | Database: ODbL. Contents: Database Contents License. Search limit 10 requests/min |
| Tailwind CSS play CDN | Styling | Not recommended for production |
| Google Fonts | Typeface | Falls back to system font |

## Limitations
- Savings use placeholder values, `USD_EACH = 0.5` and `KG_CO2E_EACH = 0.4` per rescued ingredient (in `js/recipes.js`). They are **rough estimates**, not researched or live prices.
- Nutrition and eco values are typical of a small sample of packaged products, not your food.
- **Check allergens and spoilage yourself.** The app does neither. When in doubt, throw it out.
- Verification used mocked APIs. **The live APIs have not been checked.**
