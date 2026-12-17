// Les widgets : chacun dessine son contenu dans `el` et renvoie une fonction de nettoyage.
import * as weather from './weather.js';
import * as spotify from './spotify.js';
import * as google from './google.js';
import { getImage } from './store.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = (name, cls = '') => `<i data-lucide="${esc(name)}" class="${cls}"></i>`;
const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '';

export const CATALOG = [
  { type: 'clock', name: 'Horloge et date', icon: 'clock', desc: "L'heure en direct et la date du jour", size: 'm' },
  { type: 'weather', name: 'Météo', icon: 'cloud-sun', desc: 'Température, ciel et prévisions', size: 'm' },
  { type: 'calendar', name: 'Google Agenda', icon: 'calendar-days', desc: "Vos événements d'aujourd'hui et de demain", size: 'l' },
  { type: 'gmail', name: 'Gmail', icon: 'mail', desc: 'Vos derniers mails non lus', size: 'l' },
  { type: 'spotify', name: 'Spotify', icon: 'music', desc: 'Ce qui joue et la télécommande', size: 'l' },
  { type: 'shortcut', name: 'Raccourci', icon: 'link', desc: "Un lien vers n'importe quel site", size: 's' },
];

export const SIZES = { s: 'Petit', m: 'Moyen', l: 'Grand' };

export function defaultTitle(w, state) {
  return ({
    clock: 'Horloge', weather: state.settings.city.name, calendar: 'Agenda',
    gmail: 'Gmail', spotify: 'Spotify', shortcut: w.name || 'Raccourci',
  })[w.type] || 'Widget';
}

const head = (w, ctx, ico, extra = '') =>
  `<header class="w-head">${icon(ico)}<span>${esc(w.title || defaultTitle(w, ctx.state))}</span>${extra}</header>`;

const fmtTime = (d, h24 = true) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: !h24 });

function connectCard(el, w, ctx, { ico, title, text, action, onClick }) {
  el.innerHTML = head(w, ctx, ico) + `<div class="w-empty"><p><strong>${esc(title)}</strong><br>${esc(text)}</p>
    <button class="btn primary" type="button">${esc(action)}</button><p class="err" role="alert"></p></div>`;
  const btn = el.querySelector('button');
  btn.onclick = async () => {
    btn.disabled = true;
    try { await onClick(); } catch (e) { el.querySelector('.err').textContent = e.message; }
    btn.disabled = false;
  };
}

/** Rafraîchit `fn` toutes les `ms`, et dès que l'onglet redevient visible. */
function every(ms, fn) {
  fn();
  const t = setInterval(() => document.visibilityState === 'visible' && fn(), ms);
  const v = () => document.visibilityState === 'visible' && fn();
  document.addEventListener('visibilitychange', v);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
}

/* ------------------------------ Horloge ------------------------------ */
function clock(el, w, ctx) {
  const c = ctx.state.settings.clock;
  el.innerHTML = `<div class="clock"><div class="time"></div><div class="date"></div><div class="greet"></div></div>`;
  const [t, d, g] = el.querySelectorAll('.time,.date,.greet');
  const tick = () => {
    const n = new Date();
    t.textContent = n.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: c.seconds ? '2-digit' : undefined, hour12: !c.h24 });
    const s = n.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    d.textContent = s.charAt(0).toUpperCase() + s.slice(1);
    const h = n.getHours();
    g.textContent = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  };
  tick();
  const i = setInterval(tick, 1000);
  return () => clearInterval(i);
}

/* ------------------------------- Météo ------------------------------- */
function weatherW(el, w, ctx) {
  const city = ctx.state.settings.city;
  el.innerHTML = head(w, ctx, 'map-pin') + `<div class="wx"><p class="muted">Chargement…</p></div>`;
  const box = el.querySelector('.wx');
  return every(15 * 60e3, async () => {
    try {
      const d = await weather.getWeather(city);
      const cur = d.current, now = weather.describe(cur.weather_code, cur.is_day);
      const days = d.daily.time.slice(1, 4).map((t, i) => {
        const k = i + 1, x = weather.describe(d.daily.weather_code[k]);
        const name = new Date(t + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
        return `<li><span>${esc(name)}</span>${icon(x.icon)}<span>${Math.round(d.daily.temperature_2m_max[k])}°<small>${Math.round(d.daily.temperature_2m_min[k])}°</small></span></li>`;
      }).join('');
      box.innerHTML = `<div class="wx-now">${icon(now.icon, 'wx-ico')}<div><div class="temp">${Math.round(cur.temperature_2m)}°</div>
        <div class="muted">${esc(now.label)} · ressenti ${Math.round(cur.apparent_temperature)}°</div></div></div><ul class="wx-days">${days}</ul>`;
      ctx.icons();
    } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  });
}

/* ------------------------------- Google ------------------------------ */
function googleGate(el, w, ctx, ico, label, load) {
  const id = ctx.state.settings.googleClientId;
  if (!id) return connectCard(el, w, ctx, { ico, title: `Connectez ${label}`, text: 'Une configuration de 15 minutes, guidée pas à pas.', action: 'Ouvrir le guide', onClick: () => ctx.openSettings('google') });
  if (!google.isValid()) {
    google.preload();
    const again = google.hasEverConnected();
    return connectCard(el, w, ctx, {
      ico, title: again ? 'Session Google expirée' : `Connectez ${label}`,
      text: again ? 'Google demande de reconfirmer toutes les heures.' : 'Une fenêtre Google va s\'ouvrir.',
      action: again ? 'Actualiser' : 'Se connecter à Google',
      onClick: async () => { await google.connect(id); ctx.refreshType(['calendar', 'gmail']); },
    });
  }
  return load();
}

function calendar(el, w, ctx) {
  return googleGate(el, w, ctx, 'calendar-days', 'Google Agenda', () => {
    el.innerHTML = head(w, ctx, 'calendar-days', `<a class="w-link" href="https://calendar.google.com" target="_blank" rel="noopener" aria-label="Ouvrir Google Agenda">${icon('arrow-up-right')}</a>`) + `<div class="cal"><p class="muted">Chargement…</p></div>`;
    const box = el.querySelector('.cal');
    return every(5 * 60e3, async () => {
      try {
        const evs = await google.events();
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
        const group = (from, to) => evs.filter(e => e.start < to && e.end > from);
        const h24 = ctx.state.settings.clock.h24;
        const row = e => {
          const time = e.allDay ? 'Journée' : fmtTime(e.start, h24);
          const href = safeUrl(e.link);
          const inner = `<span class="ev-time">${esc(time)}</span><span class="ev-main"><span class="ev-title">${esc(e.title)}</span>${e.location ? `<span class="muted ev-loc">${esc(e.location)}</span>` : ''}</span>`;
          return href ? `<li><a href="${esc(href)}" target="_blank" rel="noopener">${inner}</a></li>` : `<li><div>${inner}</div></li>`;
        };
        const end2 = new Date(tomorrow); end2.setDate(end2.getDate() + 1);
        const sec = (name, list) => `<h3>${name}</h3>` + (list.length ? `<ul class="ev">${list.map(row).join('')}</ul>` : `<p class="muted small">Rien de prévu</p>`);
        box.innerHTML = sec("Aujourd'hui", group(today, tomorrow)) + sec('Demain', group(tomorrow, end2));
      } catch (e) {
        if (e.auth) return ctx.refreshType(['calendar', 'gmail']);
        box.innerHTML = `<p class="muted">${esc(e.message)}</p>`;
      }
    });
  });
}

function gmail(el, w, ctx) {
  return googleGate(el, w, ctx, 'mail', 'Gmail', () => {
    el.innerHTML = head(w, ctx, 'mail', `<span class="badge" hidden></span><a class="w-link" href="https://mail.google.com" target="_blank" rel="noopener" aria-label="Ouvrir Gmail">${icon('arrow-up-right')}</a>`) + `<div class="mail"><p class="muted">Chargement…</p></div>`;
    ctx.icons();
    const box = el.querySelector('.mail'), badge = el.querySelector('.badge');
    return every(3 * 60e3, async () => {
      try {
        const m = await google.mail();
        badge.hidden = !m.unread; badge.textContent = m.unread > 99 ? '99+' : m.unread;
        const now = new Date();
        const when = d => d.toDateString() === now.toDateString() ? fmtTime(d, ctx.state.settings.clock.h24)
          : (now - d < 2 * 864e5 && new Date(now - 864e5).toDateString() === d.toDateString()) ? 'Hier'
          : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        box.innerHTML = m.items.length
          ? `<ul class="ml">${m.items.map(x => `<li><a href="${esc(x.link)}" target="_blank" rel="noopener"><span class="ml-top"><b>${esc(x.from)}</b><span class="muted small">${esc(when(x.date))}</span></span><span class="ml-sub">${esc(x.subject)}</span></a></li>`).join('')}</ul>`
          : `<div class="w-empty"><p>${icon('check-check')}<br>Aucun mail non lu</p></div>`;
        ctx.icons();
      } catch (e) {
        if (e.auth) return ctx.refreshType(['calendar', 'gmail']);
        box.innerHTML = `<p class="muted">${esc(e.message)}</p>`;
      }
    });
  });
}

/* ------------------------------- Spotify ----------------------------- */
function spotifyW(el, w, ctx) {
  const id = ctx.state.settings.spotifyClientId;
  if (!id) return connectCard(el, w, ctx, { ico: 'music', title: 'Connectez Spotify', text: 'Une configuration de 5 minutes, guidée pas à pas.', action: 'Ouvrir le guide', onClick: () => ctx.openSettings('spotify') });
  if (!spotify.isConnected()) return connectCard(el, w, ctx, { ico: 'music', title: 'Connectez Spotify', text: 'Vous allez être redirigé vers Spotify.', action: 'Se connecter à Spotify', onClick: () => spotify.login(id) });

  el.innerHTML = head(w, ctx, 'music', `<a class="w-link" href="https://open.spotify.com" target="_blank" rel="noopener" aria-label="Ouvrir Spotify">${icon('arrow-up-right')}</a>`) + `
    <div class="sp">
      <div class="sp-art"></div>
      <div class="sp-info"><div class="sp-title">—</div><div class="sp-artist muted"></div>
        <div class="sp-bar"><span></span></div></div>
      <div class="sp-ctl">
        <button class="ic" data-a="prev" aria-label="Précédent">${icon('skip-back')}</button>
        <button class="ic big" data-a="toggle" aria-label="Lecture ou pause">${icon('play')}</button>
        <button class="ic" data-a="next" aria-label="Suivant">${icon('skip-forward')}</button>
      </div>
      <div class="sp-more">
        <label class="sp-vol">${icon('volume-2')}<input type="range" min="0" max="100" aria-label="Volume"></label>
        <label class="sp-dev">${icon('speaker')}<select aria-label="Appareil"></select></label>
      </div>
      <p class="err small" role="alert"></p>
    </div>`;
  ctx.icons();
  const $ = s => el.querySelector(s);
  const err = $('.err');
  let state = null, busy = false, volTimer, last = 0;

  const draw = () => {
    const it = state?.item;
    $('.sp-title').textContent = it ? it.name : 'Rien en cours';
    $('.sp-artist').textContent = it ? (it.artists || it.show && [it.show] || []).map(a => a.name).join(', ') : 'Choisissez un appareil pour lancer la musique';
    const img = it?.album?.images?.[0]?.url || it?.images?.[0]?.url;
    $('.sp-art').style.backgroundImage = img && safeUrl(img) ? `url("${img.replace(/"/g, '')}")` : '';
    $('.sp-art').classList.toggle('empty', !img);
    const pct = it ? Math.min(100, (state.progress_ms + (state.is_playing ? Date.now() - last : 0)) / it.duration_ms * 100) : 0;
    $('.sp-bar span').style.width = pct + '%';
    const tg = $('[data-a=toggle]');
    tg.innerHTML = icon(state?.is_playing ? 'pause' : 'play');
    tg.setAttribute('aria-label', state?.is_playing ? 'Pause' : 'Lecture');
    if (document.activeElement !== $('.sp-vol input') && state?.device) $('.sp-vol input').value = state.device.volume_percent ?? 50;
    $('.sp-vol input').disabled = !state?.device || state.device.supports_volume === false;
    ctx.icons();
  };

  const loadDevices = async () => {
    const list = await spotify.devices(id);
    const sel = $('.sp-dev select');
    const cur = list.find(d => d.is_active)?.id || '';
    sel.innerHTML = (cur ? '' : '<option value="">Choisir un appareil…</option>') +
      list.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('') +
      (list.length ? '' : '<option value="" disabled>Aucun appareil : ouvrez Spotify</option>');
    sel.value = cur;
  };

  const poll = async () => {
    if (busy) return;
    try {
      state = await spotify.player(id); last = Date.now();
      err.textContent = '';
      draw();
      if (!state?.device || $('.sp-dev select').options.length === 0) await loadDevices();
    } catch (e) {
      if (e.auth) return ctx.refreshType(['spotify']);
      err.textContent = e.message;
    }
  };

  const act = async fn => {
    busy = true; err.textContent = '';
    try { await fn(); } catch (e) { err.textContent = e.message; }
    busy = false;
    setTimeout(poll, 400);
  };

  el.querySelector('.sp-ctl').onclick = e => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'prev') act(() => spotify.previous(id));
    if (a === 'next') act(() => spotify.next(id));
    if (a === 'toggle') act(() => state?.is_playing ? spotify.pause(id) : spotify.play(id));
  };
  $('.sp-vol input').oninput = e => { clearTimeout(volTimer); volTimer = setTimeout(() => act(() => spotify.volume(id, e.target.value)), 250); };
  $('.sp-dev select').onfocus = () => loadDevices().catch(() => {});
  $('.sp-dev select').onchange = e => e.target.value && act(() => spotify.transfer(id, e.target.value));

  const stop = every(5000, poll);
  const anim = setInterval(() => state?.is_playing && draw(), 1000);
  return () => { stop(); clearInterval(anim); };
}

/* ------------------------------ Raccourci ---------------------------- */
function shortcut(el, w, ctx) {
  const url = safeUrl(w.url);
  if (!url) {
    el.innerHTML = `<button class="sc sc-empty" type="button">${icon('plus')}<span>Choisir un raccourci</span></button>`;
    el.querySelector('button').onclick = () => ctx.editWidget(w.id);
    return;
  }
  const img = getImage(w.image);
  const visual = img ? `<span class="sc-ico img" style="background-image:url('${img}')"></span>`
    : `<span class="sc-ico" style="--c:${esc(w.color || '#ff6b4a')}">${icon(w.icon || 'link')}</span>`;
  el.innerHTML = `<a class="sc" href="${esc(url)}" target="_blank" rel="noopener">${visual}<span class="sc-name">${esc(w.title || w.name || new URL(url).hostname)}</span><span class="muted small sc-host">${esc(new URL(url).hostname.replace(/^www\./, ''))}</span></a>`;
}

export const RENDER = { clock, weather: weatherW, calendar, gmail, spotify: spotifyW, shortcut };
