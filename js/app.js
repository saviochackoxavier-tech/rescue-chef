import { createApi, normalize } from './api.js';
import { createCache } from './cache.js';
import './recipes.js';

const MIN = 2, MAX = 4;
const QUICK = ['eggs', 'tomato', 'spinach', 'rice', 'bread', 'potato', 'chicken', 'garlic', 'onion', 'cheese'];

const api = createApi({ cache: createCache() });
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

let shelf = [];
let busy = false;
let run = 0; // ignores late responses from an older search

const has = name => shelf.some(s => normalize(s) === normalize(name));

function status(message, kind = 'info') {
  const box = $('status');
  box.textContent = message;
  box.dataset.kind = kind;
  box.hidden = !message;
}

// Any shelf edit makes old results misleading, so clear them
function clearResults() {
  run++;
  $('recipes-container').replaceChildren();
  $('nutrition-notes').hidden = true;
  status('');
}

function add(raw) {
  for (const part of raw.split(',')) {
    const name = part.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!name || has(name)) continue;
    if (shelf.length >= MAX) { status(`The shelf holds ${MAX}. Remove one to add ${name}.`, 'error'); break; }
    clearResults();
    shelf.push(name);
  }
  render();
}

function remove(name) {
  shelf = shelf.filter(s => normalize(s) !== normalize(name));
  clearResults();
  render();
}

function commitDraft() {
  const input = $('ingredient-input');
  const draft = input.value;
  input.value = '';
  if (draft.trim()) add(draft);
}

function render() {
  $('tag-list').replaceChildren(...Array.from({ length: MAX }, (_, i) => {
    const name = shelf[i];
    if (!name) return el('li', { className: 'slot slot-empty', textContent: i < MIN ? 'Add one' : 'Optional' });
    const x = el('button', { type: 'button', className: 'remove', textContent: '×', ariaLabel: `Remove ${name}`, disabled: busy });
    x.onclick = () => remove(name);
    return el('li', { className: 'slot' }, el('span', { className: 'min-w-0', textContent: name }), x);
  }));
  $('shelf-count').textContent = `${shelf.length} of ${MAX}`;
  $('quick-picks').querySelectorAll('button').forEach(chip => {
    const on = has(chip.dataset.name);
    chip.setAttribute('aria-pressed', on);
    chip.disabled = busy || (!on && shelf.length >= MAX);
  });
  for (const id of ['ingredient-input', 'add-btn', 'rescue-btn', 'surprise-btn']) $(id).disabled = busy;
}

function setBusy(value) {
  busy = value;
  $('skeletons').hidden = !value;
  $('recipes-container').setAttribute('aria-busy', value);
  render();
}

// recipes.js listens for this event and renders the cards
function handOff(recipes, ingredients) {
  $('recipes-container').dispatchEvent(new CustomEvent('rescue:results', { detail: { recipes, ingredients } }));
}

// Optional and non-blocking: Open Food Facts never holds up recipes
async function showNutrition(ingredients, id) {
  const results = await Promise.all(ingredients.map(i => api.getNutrition(i)));
  if (id !== run) return;
  const lines = results.map((n, i) => {
    const facts = n && [
      n.kcal != null && `about ${Math.round(n.kcal)} kcal`,
      n.protein != null && `${Math.round(n.protein)} g protein`,
      n.eco && `eco grade ${n.eco.toUpperCase()}`,
    ].filter(Boolean).join(', ');
    return `${ingredients[i]}: ${facts || 'no nutrition data available from Open Food Facts'}`;
  });
  const box = $('nutrition-notes');
  box.replaceChildren(
    el('h2', { className: 'font-semibold', textContent: 'Rough estimate per 100 g of packaged products' }),
    ...lines.map(textContent => el('p', { textContent })));
  box.hidden = false;
}

async function rescue() {
  if (busy) return;
  commitDraft();
  if (shelf.length < MIN) return status(`Add at least ${MIN} ingredients, then tap Rescue Recipes.`, 'error');

  clearResults();
  const id = run;
  const ingredients = [...shelf];
  setBusy(true);
  status('Searching TheMealDB…');
  try {
    const { recipes, failed, missed } = await api.findRecipes(ingredients);
    const problems = [];
    if (failed.length) problems.push(`TheMealDB search failed for ${failed.join(', ')}.`);
    if (missed) problems.push(`${missed} recipe(s) could not be loaded.`);
    if (problems.length) problems.push('Tap Rescue Recipes to try again.');

    let summary = `${recipes.length} recipe(s) found.`;
    if (!recipes.length) summary = problems.length ? 'No recipes to show.' : 'No recipes use these. Try swapping an ingredient.';
    status([summary, ...problems].join(' '), problems.length ? 'error' : 'info');
    handOff(recipes, ingredients);
    showNutrition(ingredients, id);
  } catch (err) {
    console.error(err);
    status('Something went wrong while showing results. Tap Rescue Recipes to try again.', 'error');
  } finally {
    setBusy(false);
  }
}

function surprise() {
  const pool = [...QUICK];
  shelf = Array.from({ length: 3 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  $('ingredient-input').value = '';
  rescue();
}

$('quick-picks').append(...QUICK.map(name => {
  const chip = el('button', { type: 'button', className: 'chip', textContent: name });
  chip.dataset.name = name;
  chip.onclick = () => (has(name) ? remove(name) : add(name));
  return chip;
}));
$('skeletons').append(...Array.from({ length: 4 }, () => el('div', { className: 'skeleton' })));
$('add-btn').onclick = commitDraft;
$('rescue-btn').onclick = rescue;
$('surprise-btn').onclick = surprise;
$('ingredient-input').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commitDraft(); }
};
render();
