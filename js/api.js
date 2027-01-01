import { createCache } from './cache.js';

const MEALDB = 'https://www.themealdb.com/api/json/v1/1';
const OFF = 'https://world.openfoodfacts.org/api/v2';
const OFF_FIELDS = 'product_name,nutriments,nutriscore_grade,ecoscore_grade,environmental_score_grade';

// Assumed to be in every kitchen: never counted as missing
const STAPLES = new Set(['salt', 'pepper', 'black pepper', 'water', 'oil', 'vegetable oil', 'olive oil', 'sea salt']);
// Names that end like an ingredient but are a different food
const NOT_SAME = new Set(['coconut milk', 'almond milk', 'peanut butter', 'sweet potato']);
const EXTRA = { egg: ['egg white', 'egg yolk'] };
// Name -> Open Food Facts category (v2 has no full-text search)
const OFF_CATEGORY = { egg: 'eggs', tomato: 'tomatoes', spinach: 'spinachs', rice: 'rices', bread: 'breads',
  milk: 'milks', cheese: 'cheeses', potato: 'potatoes', chicken: 'chickens', yogurt: 'yogurts' };

export const normalize = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  .replace(/ies$/, 'y').replace(/(tomato|potato)es$/, '$1').replace(/([^su])s$/, '$1');

export function matches(wanted, ingredient) {
  const w = normalize(wanted), n = normalize(ingredient);
  if (n === w || EXTRA[w]?.includes(n)) return true;
  return n.endsWith(' ' + w) && !NOT_SAME.has(n);
}

const variants = term => {
  const one = normalize(term);
  const many = /(tomato|potato)$/.test(one) ? one + 'es' : one + 's';
  return [one, many];
};

const median = nums => {
  const a = nums.filter(Number.isFinite).sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : null;
};
const commonest = grades => {
  const count = {};
  grades.filter(g => /^[a-f]$/.test(g)).forEach(g => (count[g] = (count[g] || 0) + 1));
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] ?? null;
};

function toRecipe(m, wanted) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const name = m[`strIngredient${i}`]?.trim();
    if (name) ingredients.push({ name, measure: m[`strMeasure${i}`]?.trim() || '' });
  }
  const core = ingredients.filter(x => !STAPLES.has(x.name.toLowerCase()));
  const missing = core.filter(x => !wanted.some(w => matches(w, x.name)));
  return {
    id: m.idMeal, name: m.strMeal, image: m.strMealThumb, category: m.strCategory, area: m.strArea,
    steps: (m.strInstructions || '').split(/\r?\n+/).map(s => s.trim()).filter(Boolean),
    source: m.strSource || null, imageSource: m.strImageSource || null, youtube: m.strYoutube || null,
    attribution: `https://www.themealdb.com/meal/${m.idMeal}`,
    ingredients, missing,
    rescued: wanted.filter(w => ingredients.some(x => matches(w, x.name))),
    have: core.length - missing.length, total: core.length,
  };
}

export function createApi({ fetchFn = (...a) => fetch(...a), cache = createCache(), timeoutMs = 8000, retryMs = 600 } = {}) {
  async function getJson(url, retries) {
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      return await res.json();
    } catch (err) {
      if (retries < 1 || (err.status && err.status < 500)) throw err;
      await new Promise(r => setTimeout(r, retryMs));
      return getJson(url, retries - 1);
    }
  }

  // Fresh cache -> network -> stale cache. Failures are never cached.
  async function cached(key, url, pick, retries = 1) {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    try {
      const value = pick(await getJson(url, retries));
      cache.set(key, value);
      return value;
    } catch (err) {
      const stale = cache.get(key, { allowStale: true });
      if (stale !== undefined) return stale;
      throw err;
    }
  }

  const list = d => (Array.isArray(d?.meals) ? d.meals : []);

  async function idsFor(term) {
    const results = await Promise.allSettled(variants(term).map(v => {
      const q = encodeURIComponent(v.replace(/ /g, '_'));
      return cached(`filter:${q}`, `${MEALDB}/filter.php?i=${q}`, d => list(d).map(m => m.idMeal));
    }));
    const ok = results.filter(r => r.status === 'fulfilled');
    const ids = [...new Set(ok.flatMap(r => r.value))];
    if (!ids.length && ok.length < results.length) throw new Error(`Lookup failed: ${term}`);
    return ids;
  }

  const getMeal = id => cached(`meal:${id}`, `${MEALDB}/lookup.php?i=${encodeURIComponent(id)}`, d => {
    const m = list(d)[0];
    if (!m) throw new Error('Meal not found');
    return m;
  });

  /** Never rejects. `failed` = ingredients that couldn't be searched; `missed` = details that didn't load. */
  async function findRecipes(input, { limit = 24 } = {}) {
    const wanted = [...new Set(input.map(normalize).filter(Boolean))].slice(0, 4);
    const found = await Promise.allSettled(wanted.map(idsFor));
    const failed = wanted.filter((_, i) => found[i].status === 'rejected');
    const hits = new Map();
    found.forEach(r => r.value?.forEach(id => hits.set(id, (hits.get(id) || 0) + 1)));
    const ids = [...hits.keys()].sort((a, b) => hits.get(b) - hits.get(a)).slice(0, limit);

    const recipes = [];
    let missed = 0;
    for (let i = 0; i < ids.length; i += 4) { // small batches, polite to the free API
      const batch = await Promise.allSettled(ids.slice(i, i + 4).map(getMeal));
      batch.forEach(r => (r.status === 'fulfilled' ? recipes.push(toRecipe(r.value, wanted)) : missed++));
    }
    return {
      recipes: recipes.filter(r => r.rescued.length).sort((a, b) =>
        b.rescued.length - a.rescued.length || a.missing.length - b.missing.length || a.name.localeCompare(b.name)),
      failed, missed,
    };
  }

  /** Optional extra: typical per-100g values for packaged products, or null. Never rejects. */
  async function getNutrition(nameOrBarcode) {
    const q = String(nameOrBarcode).trim();
    const barcode = /^\d{8,14}$/.test(q);
    const tag = OFF_CATEGORY[normalize(q)] || normalize(q).replace(/ /g, '-');
    const url = barcode
      ? `${OFF}/product/${q}.json?fields=${OFF_FIELDS}`
      : `${OFF}/search?categories_tags_en=${encodeURIComponent(tag)}&fields=${OFF_FIELDS}&page_size=20`;
    try {
      // no retry: OFF search is limited to 10 requests/min
      const products = await cached(`off:${barcode ? q : tag}`, url,
        d => (barcode ? (d.product ? [d.product] : []) : d.products || []), 0);
      if (!products.length) return null;
      const per100 = key => median(products.map(p => Number(p.nutriments?.[key] ?? NaN)));
      return {
        kcal: per100('energy-kcal_100g'), protein: per100('proteins_100g'),
        nutri: commonest(products.map(p => p.nutriscore_grade)),
        eco: commonest(products.map(p => p.environmental_score_grade || p.ecoscore_grade)),
        sample: products.length,
        label: barcode ? 'Per 100 g, this product' : 'Rough estimate per 100 g (packaged products)',
      };
    } catch { return null; }
  }

  return { findRecipes, getMeal, getNutrition };
}
