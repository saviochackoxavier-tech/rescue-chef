import { matches } from './api.js';

const SAVED_KEY = 'rc:saved'; // outside the cache's 'rc:v1:' prefix, so purges never touch it
// Assumptions behind the estimates, per rescued ingredient (edit to suit your prices)
const USD_EACH = 0.5;
const KG_CO2E_EACH = 0.4; // about 150 g of food at roughly 2.5 kg CO2e per kg

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : null);
const link = (href, text) => safeUrl(href) && el('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer', className: 'link' });
const button = (textContent, onclick, className = 'btn') => el('button', { type: 'button', textContent, onclick, className });

function loadSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_KEY));
    return Array.isArray(list) ? list.filter(r => r?.id && [r.ingredients, r.rescued, r.missing, r.steps].every(Array.isArray)) : [];
  } catch { return []; }
}
let saved = loadSaved();
let opener = null;

function store(next) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    saved = next;
    $('saved-error').hidden = true;
  } catch { $('saved-error').hidden = false; }
  renderSaved();
  document.querySelectorAll('[data-save]').forEach(syncSave);
}
const isSaved = id => saved.some(r => r.id === id);
function syncSave(btn) {
  const on = isSaved(btn.dataset.save);
  btn.textContent = on ? 'Saved' : 'Save';
  btn.setAttribute('aria-pressed', on);
}
function saveButton(recipe) {
  const btn = button('', () => store(isSaved(recipe.id) ? saved.filter(r => r.id !== recipe.id) : [recipe, ...saved]));
  btn.dataset.save = recipe.id;
  syncSave(btn);
  return btn;
}

function photo(recipe, className) {
  const fallback = () => el('div', { className: `${className} no-photo`, textContent: 'No photo available' });
  if (!safeUrl(recipe.image)) return fallback();
  const img = el('img', { src: recipe.image, alt: recipe.name, loading: 'lazy', className });
  img.onerror = () => img.replaceWith(fallback());
  return img;
}

const tags = r => el('p', { className: 'muted text-sm', textContent: [r.category, r.area].filter(Boolean).join(', ') });
const badge = r => el('p', { className: 'badge', textContent: `You have ${r.have}/${r.total}` });
const estimate = r => el('p', {
  className: 'muted text-sm',
  textContent: `Rough estimate: about US$${(r.rescued.length * USD_EACH).toFixed(2)} of food and ${(r.rescued.length * KG_CO2E_EACH).toFixed(1)} kg CO₂e saved if you use what you'd otherwise bin.`,
});
const summary = (label, items) => el('p', { className: 'text-sm' }, el('strong', { textContent: `${label}: ` }),
  items.length > 5 ? `${items.slice(0, 5).join(', ')} and ${items.length - 5} more` : items.join(', ') || 'nothing');

function card(r) {
  const view = button('View Steps', () => openModal(r, view), 'btn btn-primary');
  return el('li', { className: 'card' },
    photo(r, 'card-photo'),
    el('div', { className: 'p-3 flex flex-col gap-2 flex-1' },
      el('h3', { className: 'text-lg font-semibold', textContent: r.name }),
      tags(r), badge(r),
      summary('Rescues', r.rescued),
      summary('Missing', r.missing.map(x => x.name)),
      estimate(r),
      el('div', { className: 'mt-auto flex gap-2' }, view, saveButton(r))));
}

function openModal(r, from) {
  opener = from;
  const rows = r.ingredients.map(({ name, measure }) => {
    const state = r.rescued.some(w => matches(w, name)) ? 'have' : r.missing.some(m => m.name === name) ? 'need' : 'staple';
    const note = { have: 'You have it', need: 'Need', staple: 'Pantry staple' }[state];
    return el('li', {}, el('label', { className: `check check-${state}` },
      el('input', { type: 'checkbox', checked: state === 'have' }),
      el('span', { textContent: `${measure} ${name}`.trim() }),
      el('em', { textContent: note })));
  });
  // Some recipes include their own "STEP 1" lines; the list already numbers them
  const steps = r.steps.filter(s => !/^(step\s*)?\d+[.):]?$/i.test(s));
  $('dialog-body').replaceChildren(
    photo(r, 'modal-photo'),
    el('h2', { id: 'dialog-title', className: 'text-2xl font-extrabold', textContent: r.name }),
    tags(r), badge(r), estimate(r), saveButton(r),
    el('h3', { className: 'font-semibold', textContent: 'Ingredients' }), el('ul', {}, ...rows),
    el('h3', { className: 'font-semibold', textContent: 'Steps' }),
    steps.length ? el('ol', { className: 'list-decimal pl-6 space-y-2' }, ...steps.map(textContent => el('li', { textContent })))
      : el('p', { textContent: 'No instructions listed. Check the source link.' }),
    el('p', { className: 'flex flex-wrap gap-4' },
      link(r.youtube, 'Watch on YouTube'), link(r.source, 'Original recipe'),
      link(r.imageSource, 'Photo source'), link(r.attribution, 'View on TheMealDB')),
    el('p', { className: 'muted text-sm', textContent: 'Recipe and photo via TheMealDB. Check ingredients for allergens and food for spoilage before cooking.' }));
  $('recipe-dialog').showModal(); // native dialog traps focus and closes on Escape
  $('recipe-dialog').scrollTop = 0;
}

function renderSaved() {
  $('saved-empty').hidden = saved.length > 0;
  $('clear-saved').hidden = !saved.length;
  $('saved-list').replaceChildren(...saved.map(r => {
    const view = button('View Steps', () => openModal(r, view));
    const remove = button('Remove', () => { store(saved.filter(x => x.id !== r.id)); $('saved-title').focus(); });
    remove.ariaLabel = `Remove ${r.name}`;
    return el('li', { className: 'saved-row' }, el('span', { className: 'flex-1 min-w-0 font-semibold', textContent: r.name }), view, remove);
  }));
}

$('recipes-container').addEventListener('rescue:results', ({ target, detail }) => {
  const ranked = [...detail.recipes].sort((a, b) => b.rescued.length - a.rescued.length || a.missing.length - b.missing.length);
  target.replaceChildren(el('ul', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-4' }, ...ranked.map(card)));
});

const dialog = $('recipe-dialog');
$('dialog-close').onclick = () => dialog.close();
dialog.onclick = e => { if (e.target === dialog) dialog.close(); }; // backdrop click
dialog.addEventListener('close', () => { if (!opener?.isConnected) $('saved-title').focus(); });
$('clear-saved').onclick = () => {
  if (confirm('Remove all saved recipes?')) { store([]); $('saved-title').focus(); }
};
renderSaved();
