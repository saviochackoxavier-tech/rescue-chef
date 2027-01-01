import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCache, DAY_MS } from '../js/cache.js';
import { createApi, matches, normalize } from '../js/api.js';

const memStore = () => {
  const m = new Map();
  return {
    getItem: k => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    key: i => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
};
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const meal = (id, ...ings) => Object.fromEntries([
  ['idMeal', id], ['strMeal', 'Meal ' + id], ['strInstructions', 'Cook.\r\nServe.'],
  ...ings.map((n, i) => [`strIngredient${i + 1}`, n]),
]);
const db = { 1: meal('1', 'Eggs', 'Tomatoes', 'Salt'), 2: meal('2', 'Basmati Rice', 'Eggs', 'Saffron', 'Milk') };
const mealFetch = async url => {
  const u = new URL(url), i = u.searchParams.get('i');
  if (u.pathname.endsWith('lookup.php')) return json({ meals: [db[i]] });
  const ids = { eggs: ['1', '2'], tomatoes: ['1'] }[i];
  return json({ meals: ids ? ids.map(idMeal => ({ idMeal })) : null });
};
const api = (fetchFn, store = memStore()) => createApi({ fetchFn, cache: createCache({ storage: store }), retryMs: 0 });

test('cache expires after 24h but stays available as stale', () => {
  let t = 0;
  const c = createCache({ storage: memStore(), now: () => t });
  c.set('a', 1);
  assert.equal(c.get('a'), 1);
  t = DAY_MS + 1;
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('a', { allowStale: true }), 1);
});

test('cache survives corrupt and blocked storage', () => {
  const s = memStore();
  s.setItem('rc:v1:bad', '{oops');
  assert.equal(createCache({ storage: s }).get('bad'), undefined);
  const blocked = createCache({ storage: { getItem() { throw 1; }, setItem() { throw 1; } } });
  blocked.set('a', 2);
  assert.equal(blocked.get('a'), 2);
});

test('ingredient matching handles plurals without false positives', () => {
  assert.equal(normalize('  Tomatoes '), 'tomato');
  assert.ok(matches('rice', 'Basmati Rice'));
  assert.ok(matches('egg', 'Egg Yolks'));
  assert.ok(!matches('rice', 'Rice Vinegar'));
  assert.ok(!matches('milk', 'Coconut Milk'));
});

test('ranks by ingredients rescued and lists missing items', async () => {
  const { recipes, failed } = await api(mealFetch).findRecipes(['egg', 'tomato']);
  assert.deepEqual(failed, []);
  assert.deepEqual(recipes.map(r => r.id), ['1', '2']);
  assert.deepEqual(recipes[0].rescued, ['egg', 'tomato']);
  assert.deepEqual([recipes[0].have, recipes[0].total], [2, 2]); // salt is a staple
  assert.deepEqual(recipes[1].missing.map(x => x.name), ['Basmati Rice', 'Saffron', 'Milk']);
  assert.deepEqual(recipes[0].steps, ['Cook.', 'Serve.']);
});

test('one failing ingredient does not sink the search', async () => {
  const f = async url => url.includes('tomato') ? json({}, 500) : mealFetch(url);
  const res = await api(f).findRecipes(['egg', 'tomato']);
  assert.deepEqual(res.failed, ['tomato']);
  assert.equal(res.recipes.length, 2);
});

test('total outage resolves instead of throwing', async () => {
  const res = await api(async () => { throw new TypeError('offline'); }).findRecipes(['egg']);
  assert.deepEqual([res.recipes, res.failed], [[], ['egg']]);
});

test('repeat searches are served from cache', async () => {
  let calls = 0;
  const a = api(url => (calls++, mealFetch(url)));
  await a.findRecipes(['egg']);
  const first = calls;
  await a.findRecipes(['egg']);
  assert.equal(calls, first);
});

test('Open Food Facts returns medians, and null on failure', async () => {
  const p = (kcal, g) => ({ nutriments: { 'energy-kcal_100g': kcal }, ecoscore_grade: g });
  const ok = api(async () => json({ products: [p(100, 'a'), p(140, 'b'), p(900, 'a')] }));
  const n = await ok.getNutrition('eggs');
  assert.deepEqual([n.kcal, n.eco, n.protein], [140, 'a', null]);
  assert.equal(await api(async () => json({}, 503)).getNutrition('eggs'), null);
});
