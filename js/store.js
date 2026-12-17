// État de l'application : réglages et disposition (localStorage), images (IndexedDB).

const KEY = 'telecommande.state.v1';

export const uid = (p = 'w') => p + '_' + Math.random().toString(36).slice(2, 9);

export function defaultState() {
  return {
    version: 1,
    settings: {
      accent: '#ff6b4a',
      wallpaper: { type: 'preset', value: 'aube' },
      city: { name: 'Clermont-Ferrand', lat: 45.7797, lon: 3.0863 },
      clock: { h24: true, seconds: false },
      spotifyClientId: '',
      googleClientId: '',
    },
    activePage: 'home',
    pages: [
      {
        id: 'home',
        name: 'Accueil',
        widgets: [
          { id: uid(), type: 'clock', size: 'm' },
          { id: uid(), type: 'weather', size: 'm' },
          { id: uid(), type: 'calendar', size: 'l' },
          { id: uid(), type: 'gmail', size: 'l' },
          { id: uid(), type: 'spotify', size: 'l' },
          { id: uid(), type: 'shortcut', size: 's', name: 'Revolut', url: 'https://app.revolut.com', icon: 'landmark', color: '#191c1f' },
          { id: uid(), type: 'shortcut', size: 's', name: '', url: '', icon: 'link', color: '#ff6b4a' },
        ],
      },
    ],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { console.warn('Réglages illisibles, valeurs par défaut utilisées', e); }
  return defaultState();
}

export function migrate(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object' || !Array.isArray(s.pages) || !s.pages.length) return d;
  s.settings = { ...d.settings, ...(s.settings || {}) };
  s.settings.clock = { ...d.settings.clock, ...(s.settings.clock || {}) };
  if (!s.pages.some(p => p.id === s.activePage)) s.activePage = s.pages[0].id;
  s.pages.forEach(p => { p.widgets = Array.isArray(p.widgets) ? p.widgets : []; });
  s.version = 1;
  return s;
}

export function saveState(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); }
  catch (e) { console.warn('Enregistrement impossible', e); }
}

/* ---------- Images (fonds d'écran, icônes, fonds de widgets) ---------- */

const images = new Map(); // id -> dataURL
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('telecommande', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('images');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('images', mode);
    const out = fn(t.objectStore('images'));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
}

export async function loadImages() {
  try {
    const d = await db();
    await new Promise((res, rej) => {
      const t = d.transaction('images', 'readonly');
      const req = t.objectStore('images').openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { images.set(c.key, c.value); c.continue(); } };
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  } catch (e) { console.warn('Images indisponibles', e); }
}

export const getImage = id => (id && images.get(id)) || '';
export const allImages = () => Object.fromEntries(images);

export async function putImage(dataUrl, id = uid('img')) {
  images.set(id, dataUrl);
  try { await tx('readwrite', st => st.put(dataUrl, id)); } catch (e) { console.warn(e); }
  return id;
}

export async function clearImages() {
  images.clear();
  try { await tx('readwrite', st => st.clear()); } catch (e) { console.warn(e); }
}

/** Supprime les images qui ne sont plus utilisées par l'état. */
export async function pruneImages(state) {
  const used = new Set(JSON.stringify(state).match(/img_[a-z0-9]+/g) || []);
  for (const id of [...images.keys()]) {
    if (!used.has(id)) {
      images.delete(id);
      try { await tx('readwrite', st => st.delete(id)); } catch {}
    }
  }
}

/** Réduit une image importée pour qu'elle reste légère. */
export function fileToDataUrl(file, max = 2000, type = 'image/jpeg') {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL(type, 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Image illisible')); };
    img.src = url;
  });
}
