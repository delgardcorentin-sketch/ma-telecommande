import { loadState, saveState, uid, loadImages, getImage, putImage, fileToDataUrl, pruneImages } from './store.js';
import { RENDER, CATALOG, SIZES, esc, icon, defaultTitle } from './widgets.js';
import * as spotify from './spotify.js';
import { openSettings, WALLPAPERS, ICONS } from './settings.js';

const $ = s => document.querySelector(s);
const app = {
  state: loadState(),
  edit: false,
  cleanups: new Map(),
  save() { saveState(this.state); },
  page() { return this.state.pages.find(p => p.id === this.state.activePage) || this.state.pages[0]; },
  find(id) { for (const p of this.state.pages) { const w = p.widgets.find(x => x.id === id); if (w) return { p, w }; } return {}; },
};
window.__app = app; // pratique pour déboguer dans la console

export const icons = () => window.lucide?.createIcons({ icons: window.lucide.icons, attrs: { 'stroke-width': 1.8 } });

/* --------------------------- Apparence ---------------------------- */
export function applyLook() {
  const s = app.state.settings, root = document.documentElement;
  root.style.setProperty('--accent', s.accent);
  const wp = s.wallpaper;
  let bg = WALLPAPERS[0].css;
  if (wp.type === 'preset') bg = (WALLPAPERS.find(x => x.id === wp.value) || WALLPAPERS[0]).css;
  if (wp.type === 'color') bg = wp.value;
  if (wp.type === 'image' && getImage(wp.value)) bg = `center / cover no-repeat url('${getImage(wp.value)}')`;
  document.body.style.background = bg;
  document.body.classList.toggle('photo', wp.type === 'image');
}

/* ----------------------------- Pages ------------------------------ */
function renderTabs() {
  const nav = $('#tabs');
  nav.innerHTML = app.state.pages.map(p => `<button type="button" role="tab" data-id="${esc(p.id)}" aria-selected="${p.id === app.page().id}">${esc(p.name)}</button>`).join('')
    + (app.edit ? `<button type="button" class="tab-add" id="addPage">${icon('plus')}Page</button>` : '');
  nav.querySelectorAll('[role=tab]').forEach(b => {
    b.onclick = () => { if (app.edit && b.dataset.id === app.page().id) return editPage(); app.state.activePage = b.dataset.id; app.save(); render(); };
  });
  $('#addPage')?.addEventListener('click', () => {
    const p = { id: uid('p'), name: 'Nouvelle page', widgets: [] };
    app.state.pages.push(p); app.state.activePage = p.id; app.save(); render(); editPage();
  });
}

function editPage() {
  const p = app.page();
  dialog(`<h2>Modifier la page</h2>
    <label class="field">Nom<input id="pgName" value="${esc(p.name)}" maxlength="30"></label>
    <div class="row">${app.state.pages.length > 1 ? `<button type="button" class="btn danger" id="pgDel">${icon('trash-2')}Supprimer la page</button>` : ''}
      <span class="grow"></span>
      <button type="button" class="btn" data-close>Annuler</button><button class="btn primary">Enregistrer</button></div>`,
  d => {
    d.querySelector('#pgDel')?.addEventListener('click', () => {
      if (!confirmInline(d.querySelector('#pgDel'), 'Confirmer la suppression')) return;
      app.state.pages = app.state.pages.filter(x => x !== p);
      app.state.activePage = app.state.pages[0].id; app.save(); d.close(); render();
    });
  },
  d => { p.name = d.querySelector('#pgName').value.trim() || 'Page'; app.save(); renderTabs(); icons(); });
}

/* ----------------------------- Grille ----------------------------- */
let sortable;
export function render() {
  for (const fn of app.cleanups.values()) try { fn?.(); } catch {}
  app.cleanups.clear();
  document.body.classList.toggle('editing', app.edit);
  $('#editBtn').innerHTML = app.edit ? `${icon('check')}<span>Terminé</span>` : `${icon('layout-grid')}<span>Modifier</span>`;
  $('#editBtn').classList.toggle('primary', app.edit);
  renderTabs();
  const grid = $('#grid');
  const p = app.page();
  grid.innerHTML = p.widgets.map(w => `<article class="w s-${esc(w.size)} t-${esc(w.type)}" data-id="${esc(w.id)}">
      <div class="w-body"></div>
      <div class="w-tools">
        <button type="button" class="ic" data-t="size" aria-label="Taille : ${esc(SIZES[w.size])}" title="Taille">${icon('scaling')}</button>
        <button type="button" class="ic" data-t="edit" aria-label="Personnaliser" title="Personnaliser">${icon('pencil')}</button>
        <button type="button" class="ic" data-t="del" aria-label="Retirer" title="Retirer">${icon('x')}</button>
      </div>
    </article>`).join('')
    + (app.edit ? `<button type="button" class="w add" id="addW">${icon('plus')}<span>Ajouter un widget</span></button>` : '')
    + (!p.widgets.length && !app.edit ? `<div class="blank"><p>Cette page est vide.</p><button class="btn primary" type="button" id="startEdit">${icon('plus')}Ajouter des widgets</button></div>` : '');

  grid.querySelectorAll('.w[data-id]').forEach(el => mountWidget(el));
  $('#addW')?.addEventListener('click', catalog);
  $('#startEdit')?.addEventListener('click', () => { app.edit = true; render(); });
  icons();

  sortable?.destroy();
  if (app.edit && window.Sortable) {
    sortable = Sortable.create(grid, {
      animation: 200, draggable: '.w[data-id]', filter: '.w-tools, .add', preventOnFilter: false,
      ghostClass: 'ghost', chosenClass: 'chosen',
      onEnd: () => {
        const order = [...grid.querySelectorAll('.w[data-id]')].map(e => e.dataset.id);
        p.widgets.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        app.save();
      },
    });
  }
}

function mountWidget(el) {
  const { w } = app.find(el.dataset.id);
  if (!w) return;
  app.cleanups.get(w.id)?.();
  const bgImg = w.bg?.type === 'image' && getImage(w.bg.id);
  el.style.background = bgImg ? `center / cover url('${bgImg}')` : w.bg?.type === 'color' ? w.bg.value : '';
  el.classList.toggle('on-photo', !!bgImg);
  el.classList.toggle('on-color', w.bg?.type === 'color');
  const body = el.querySelector('.w-body');
  try { app.cleanups.set(w.id, RENDER[w.type]?.(body, w, ctx)); }
  catch (e) { console.error(e); body.innerHTML = `<p class="muted">Ce widget a rencontré une erreur.</p>`; }
  el.querySelector('.w-tools').onclick = e => {
    const t = e.target.closest('button')?.dataset.t;
    if (t === 'del') { const { p } = app.find(w.id); p.widgets = p.widgets.filter(x => x !== w); app.save(); render(); }
    if (t === 'edit') editWidget(w.id);
    if (t === 'size') { const k = Object.keys(SIZES); w.size = k[(k.indexOf(w.size) + 1) % k.length]; app.save(); render(); }
  };
}

const ctx = {
  get state() { return app.state; },
  icons,
  openSettings: section => openSettings(app, section),
  editWidget: id => editWidget(id),
  refreshType(types) {
    document.querySelectorAll('#grid .w[data-id]').forEach(el => {
      const { w } = app.find(el.dataset.id);
      if (w && types.includes(w.type)) mountWidget(el);
    });
    icons();
  },
};
app.ctx = ctx;

/* ----------------------------- Dialogue ---------------------------- */
export function dialog(html, setup, onSubmit, cls = '') {
  const d = $('#dlg');
  d.className = cls;
  d.innerHTML = `<form method="dialog">${html}</form>`;
  icons();
  const f = d.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault();
    if (onSubmit && (await onSubmit(d)) === false) return;
    d.close();
  };
  d.querySelectorAll('[data-close]').forEach(b => b.onclick = () => d.close());
  setup?.(d);
  d.showModal();
  return d;
}

/** Premier clic : demande confirmation sur le bouton lui-même. Renvoie true au second. */
export function confirmInline(btn, label) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1';
  const old = btn.innerHTML;
  btn.textContent = label;
  setTimeout(() => { delete btn.dataset.armed; btn.innerHTML = old; icons(); }, 3500);
  return false;
}

function catalog() {
  dialog(`<h2>Ajouter un widget</h2><ul class="catalog">${CATALOG.map(c => `
      <li><button type="button" data-type="${c.type}"><span class="cat-ico">${icon(c.icon)}</span>
      <span><b>${esc(c.name)}</b><span class="muted small">${esc(c.desc)}</span></span>${icon('plus', 'cat-plus')}</button></li>`).join('')}</ul>
    <div class="row"><span class="grow"></span><button type="button" class="btn" data-close>Fermer</button></div>`,
  d => d.querySelectorAll('[data-type]').forEach(b => b.onclick = () => {
    const c = CATALOG.find(x => x.type === b.dataset.type);
    const w = { id: uid(), type: c.type, size: c.size };
    if (c.type === 'shortcut') Object.assign(w, { name: '', url: '', icon: 'link', color: app.state.settings.accent });
    app.page().widgets.push(w); app.save(); d.close(); render();
    if (c.type === 'shortcut') editWidget(w.id);
    $(`.w[data-id="${w.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }), null, 'wide');
}

/* ------------------------ Personnaliser un widget -------------------- */
export function editWidget(id) {
  const { w } = app.find(id);
  if (!w) return;
  const draft = structuredClone(w);
  const isSc = w.type === 'shortcut';
  const bgKind = draft.bg?.type || 'none';
  dialog(`<h2>${isSc ? 'Raccourci' : 'Personnaliser : ' + esc(defaultTitle(w, app.state))}</h2>
    ${isSc ? `
      <label class="field">Nom<input id="fName" value="${esc(draft.name)}" placeholder="Par exemple : YouTube" maxlength="40"></label>
      <label class="field">Adresse du site<input id="fUrl" type="url" value="${esc(draft.url)}" placeholder="https://www.youtube.com" required></label>
      <fieldset class="field"><legend>Icône</legend>
        <div class="icon-grid">${ICONS.map(n => `<button type="button" data-icon="${n}" aria-label="${n}" aria-pressed="${!draft.image && draft.icon === n}">${icon(n)}</button>`).join('')}</div>
        <div class="row"><label class="btn">${icon('upload')}Importer une image<input type="file" accept="image/*" id="fIco" hidden></label>
          <span class="muted small" id="icoState">${draft.image ? 'Image personnalisée utilisée' : ''}</span></div>
      </fieldset>
      <label class="field">Couleur de l'icône<input id="fColor" type="color" value="${esc(draft.color || '#ff6b4a')}"></label>` : `
      <label class="field">Titre<input id="fTitle" value="${esc(draft.title || '')}" placeholder="${esc(defaultTitle(w, app.state))}" maxlength="40"></label>`}
    <label class="field">Taille<select id="fSize">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${draft.size === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <fieldset class="field"><legend>Fond du widget</legend>
      <div class="seg" role="radiogroup">${[['none', 'Par défaut'], ['color', 'Couleur'], ['image', 'Image']].map(([k, v]) =>
        `<label><input type="radio" name="bgk" value="${k}" ${bgKind === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
      <div class="row bg-color"><input type="color" id="fBgColor" value="${esc(draft.bg?.type === 'color' ? draft.bg.value : '#ffffff')}" aria-label="Couleur de fond"></div>
      <div class="row bg-image"><label class="btn">${icon('image')}Choisir une image<input type="file" accept="image/*" id="fBgImg" hidden></label>
        <span class="muted small" id="bgState">${draft.bg?.type === 'image' ? 'Image choisie' : 'Aucune image'}</span></div>
    </fieldset>
    <div class="row"><span class="grow"></span><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">Enregistrer</button></div>`,
  d => {
    const sync = () => {
      const k = d.querySelector('[name=bgk]:checked').value;
      d.querySelector('.bg-color').hidden = k !== 'color';
      d.querySelector('.bg-image').hidden = k !== 'image';
    };
    d.querySelectorAll('[name=bgk]').forEach(r => r.onchange = sync); sync();
    d.querySelector('#fBgImg').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      draft.bg = { type: 'image', id: await putImage(await fileToDataUrl(f, 1200)) };
      d.querySelector('#bgState').textContent = 'Image choisie';
    };
    if (isSc) {
      d.querySelector('.icon-grid').onclick = e => {
        const b = e.target.closest('[data-icon]'); if (!b) return;
        draft.icon = b.dataset.icon; delete draft.image;
        d.querySelectorAll('[data-icon]').forEach(x => x.setAttribute('aria-pressed', x === b));
        d.querySelector('#icoState').textContent = '';
      };
      d.querySelector('#fIco').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        draft.image = await putImage(await fileToDataUrl(f, 256, 'image/png'));
        d.querySelectorAll('[data-icon]').forEach(x => x.setAttribute('aria-pressed', false));
        d.querySelector('#icoState').textContent = 'Image personnalisée utilisée';
      };
      const url = d.querySelector('#fUrl');
      url.onblur = () => { if (url.value && !/^https?:\/\//i.test(url.value)) url.value = 'https://' + url.value.trim(); };
    }
  },
  d => {
    const v = s => d.querySelector(s)?.value.trim();
    if (isSc) {
      let u = v('#fUrl'); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
      u = u.replace(/^http:\/\//i, 'https://');
      try { new URL(u); } catch { d.querySelector('#fUrl').setCustomValidity('Adresse invalide'); d.querySelector('#fUrl').reportValidity(); d.querySelector('#fUrl').setCustomValidity(''); return false; }
      Object.assign(draft, { name: v('#fName'), url: u, color: v('#fColor') });
    } else draft.title = v('#fTitle');
    draft.size = v('#fSize');
    const k = d.querySelector('[name=bgk]:checked').value;
    if (k === 'none') delete draft.bg;
    if (k === 'color') draft.bg = { type: 'color', value: v('#fBgColor') };
    if (k === 'image' && draft.bg?.type !== 'image') delete draft.bg;
    Object.keys(w).forEach(x => delete w[x]); Object.assign(w, draft);
    app.save(); pruneImages(app.state); render();
  }, 'wide');
}

/* ----------------------------- Démarrage ---------------------------- */
async function boot() {
  await loadImages();
  applyLook();
  const r = await spotify.handleRedirect(app.state.settings.spotifyClientId).catch(e => ({ error: e.message }));
  render();
  if (r?.error) toast(r.error);
  if (r?.ok) toast('Spotify est connecté.');
  $('#editBtn').onclick = () => { app.edit = !app.edit; render(); };
  $('#setBtn').onclick = () => openSettings(app);
  addEventListener('storage', e => { if (e.key?.startsWith('telecommande.state')) { app.state = loadState(); applyLook(); render(); } });
}

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), 5000);
}

app.render = render; app.applyLook = applyLook; app.dialog = dialog; app.toast = toast; app.icons = icons; app.confirmInline = confirmInline;
boot();
