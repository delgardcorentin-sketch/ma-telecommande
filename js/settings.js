// Panneau des paramètres : apparence, raccourcis, météo, connexions, sauvegarde.
import { esc, icon } from './widgets.js';
import { putImage, fileToDataUrl, pruneImages, allImages, clearImages, migrate, saveState, defaultState, loadImages } from './store.js';
import { searchCity } from './weather.js';
import * as spotify from './spotify.js';
import * as google from './google.js';

export const WALLPAPERS = [
  { id: 'aube', name: 'Aube', css: 'radial-gradient(at 12% 8%, #ffd9c7 0, transparent 55%), radial-gradient(at 88% 12%, #ffe9b8 0, transparent 50%), radial-gradient(at 70% 92%, #d8e6ff 0, transparent 55%), #fbefe8' },
  { id: 'lagon', name: 'Lagon', css: 'radial-gradient(at 10% 10%, #c9f1e6 0, transparent 55%), radial-gradient(at 90% 20%, #cfe6ff 0, transparent 55%), radial-gradient(at 50% 100%, #e7fbf3 0, transparent 60%), #eaf5f6' },
  { id: 'sable', name: 'Sable', css: 'radial-gradient(at 20% 0%, #f6e7cf 0, transparent 60%), radial-gradient(at 100% 100%, #efd9c4 0, transparent 55%), #f7f1e8' },
  { id: 'lilas', name: 'Lilas', css: 'radial-gradient(at 15% 15%, #f3dcf2 0, transparent 55%), radial-gradient(at 85% 85%, #dfe3ff 0, transparent 55%), #f5f0fa' },
  { id: 'brume', name: 'Brume', css: 'radial-gradient(at 50% 0%, #ffffff 0, transparent 60%), linear-gradient(180deg, #eef0f3, #e3e6ea)' },
];
const ACCENTS = ['#ff6b4a', '#f2a93b', '#2fb380', '#2f8cf0', '#8a6cf0', '#e2557f', '#1f2328'];
export const ICONS = ['link', 'globe', 'landmark', 'wallet', 'credit-card', 'shopping-bag', 'shopping-cart', 'youtube', 'tv', 'film', 'gamepad-2', 'music', 'headphones', 'podcast',
  'newspaper', 'book-open', 'graduation-cap', 'briefcase', 'mail', 'message-circle', 'phone', 'users', 'map', 'car', 'train-front', 'plane', 'utensils', 'coffee',
  'dumbbell', 'heart-pulse', 'trophy', 'house', 'lightbulb', 'camera', 'image', 'cloud', 'folder', 'file-text', 'calendar', 'star', 'heart', 'bot', 'code', 'github'];

const copyBtn = text => `<span class="copy"><code>${esc(text)}</code><button type="button" class="btn sm" data-copy="${esc(text)}">${icon('copy')}Copier</button></span>`;
const ext = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)} ${icon('arrow-up-right', 'inline')}</a>`;

const SECTIONS = [
  ['look', 'Apparence', 'palette'], ['shortcuts', 'Raccourcis', 'link'], ['weather', 'Météo et horloge', 'cloud-sun'],
  ['spotify', 'Spotify', 'music'], ['google', 'Agenda et Gmail', 'calendar-days'], ['backup', 'Sauvegarde', 'hard-drive-download'],
];

export function openSettings(app, section = 'look') {
  const d = document.getElementById('settings');
  const s = app.state.settings;
  const save = (rerender = true) => { app.save(); if (rerender) { app.applyLook(); app.render(); } };
  const redirect = spotify.redirectUri();

  const shortcutList = () => {
    const all = app.state.pages.flatMap(p => p.widgets.filter(w => w.type === 'shortcut').map(w => ({ w, p })));
    return all.length ? `<ul class="sc-list">${all.map(({ w, p }) => `<li>
        <span class="sc-ico sm" style="--c:${esc(w.color || s.accent)}">${icon(w.icon || 'link')}</span>
        <span class="grow"><b>${esc(w.title || w.name || 'Raccourci vide')}</b><span class="muted small">${esc(w.url || 'Pas encore d\'adresse')} · ${esc(p.name)}</span></span>
        <button type="button" class="ic" data-sc-edit="${esc(w.id)}" aria-label="Modifier">${icon('pencil')}</button>
        <button type="button" class="ic" data-sc-del="${esc(w.id)}" aria-label="Supprimer">${icon('trash-2')}</button></li>`).join('')}</ul>`
      : `<p class="muted">Aucun raccourci pour l'instant.</p>`;
  };

  d.innerHTML = `
  <div class="set">
    <header class="set-head"><h2>Paramètres</h2><button type="button" class="ic" id="setClose" aria-label="Fermer">${icon('x')}</button></header>
    <nav class="set-nav">${SECTIONS.map(([id, n, ic]) => `<a href="#s-${id}" data-s="${id}">${icon(ic)}<span>${n}</span></a>`).join('')}</nav>
    <div class="set-body">

    <section id="s-look"><h3>Apparence</h3>
      <p class="label">Fond d'écran</p>
      <div class="swatches wp">${WALLPAPERS.map(w => `<button type="button" data-wp="${w.id}" style="background:${w.css}" aria-pressed="${s.wallpaper.type === 'preset' && s.wallpaper.value === w.id}"><span>${w.name}</span></button>`).join('')}</div>
      <div class="row">
        <label class="btn">${icon('image')}Utiliser ma photo<input type="file" accept="image/*" id="wpFile" hidden></label>
        <label class="btn">${icon('paint-bucket')}Couleur unie<input type="color" id="wpColor" value="${esc(s.wallpaper.type === 'color' ? s.wallpaper.value : '#f4ede6')}"></label>
      </div>
      <p class="label">Couleur d'accent</p>
      <div class="swatches acc">${ACCENTS.map(c => `<button type="button" data-acc="${c}" style="--c:${c}" aria-label="${c}" aria-pressed="${s.accent === c}"></button>`).join('')}
        <label class="acc-custom" title="Autre couleur">${icon('plus')}<input type="color" id="accColor" value="${esc(s.accent)}"></label></div>
    </section>

    <section id="s-shortcuts"><h3>Raccourcis</h3>
      <p class="muted">Tous vos raccourcis, toutes pages confondues. Un raccourci peut avoir une icône de la bibliothèque ou votre propre image.</p>
      <div id="scList">${shortcutList()}</div>
      <button type="button" class="btn" id="scAdd">${icon('plus')}Ajouter un raccourci sur « ${esc(app.page().name)} »</button>
    </section>

    <section id="s-weather"><h3>Météo et horloge</h3>
      <label class="field">Ville de la météo<input id="city" value="${esc(s.city.name)}" autocomplete="off"></label>
      <ul class="city-res" id="cityRes"></ul>
      <label class="toggle"><input type="checkbox" id="h24" ${s.clock.h24 ? 'checked' : ''}><span>Format 24 heures</span></label>
      <label class="toggle"><input type="checkbox" id="secs" ${s.clock.seconds ? 'checked' : ''}><span>Afficher les secondes</span></label>
    </section>

    <section id="s-spotify"><h3>Spotify</h3>
      <p class="status ${spotify.isConnected() ? 'ok' : ''}">${icon(spotify.isConnected() ? 'circle-check' : 'circle-dashed')}${spotify.isConnected() ? 'Connecté' : s.spotifyClientId ? 'Identifiant enregistré, connexion à faire depuis le widget' : 'Non configuré'}</p>
      <ol class="guide">
        <li>Ouvrez ${ext('https://developer.spotify.com/dashboard', 'le tableau de bord développeur Spotify')} et connectez-vous avec votre compte Spotify habituel. La première fois, acceptez les conditions.</li>
        <li>Cliquez sur <b>Create app</b> et remplissez :
          <ul><li><b>App name</b> : Ma télécommande</li><li><b>App description</b> : Télécommande personnelle</li>
          <li><b>Redirect URIs</b> : collez exactement cette adresse puis cliquez sur <b>Add</b> ${copyBtn(redirect)}</li>
          <li>Cochez <b>Web API</b>, acceptez les conditions, puis <b>Save</b>.</li></ul></li>
        <li>Dans votre appli, ouvrez <b>Settings</b> et copiez le <b>Client ID</b>. Collez-le ci-dessous.</li>
        <li>Ensuite, sur le widget Spotify, cliquez sur <b>Se connecter à Spotify</b>.</li>
      </ol>
      <label class="field">Client ID Spotify<input id="spId" value="${esc(s.spotifyClientId)}" placeholder="32 caractères, par exemple 1a2b3c…" spellcheck="false" autocomplete="off"></label>
      <div class="row"><button type="button" class="btn primary" id="spSave">Enregistrer</button>
        ${spotify.isConnected() ? `<button type="button" class="btn" id="spOut">Se déconnecter</button>` : ''}</div>
      <p class="muted small">En cas d'erreur « action refusée » : dans votre appli Spotify, onglet <b>User Management</b>, ajoutez votre nom et l'adresse e-mail de votre compte Spotify.</p>
    </section>

    <section id="s-google"><h3>Google Agenda et Gmail</h3>
      <p class="status ${google.isValid() ? 'ok' : ''}">${icon(google.isValid() ? 'circle-check' : 'circle-dashed')}${google.isValid() ? 'Connecté' : s.googleClientId ? 'Identifiant enregistré, connexion à faire depuis un widget' : 'Non configuré'}</p>
      <ol class="guide">
        <li>${ext('https://console.cloud.google.com/projectcreate', 'Créez un projet Google Cloud')} nommé « Ma telecommande », puis cliquez sur <b>Créer</b>. Vérifiez qu'il est bien sélectionné en haut de la page.</li>
        <li>Activez les deux services, en cliquant sur <b>Activer</b> sur chacune de ces pages : ${ext('https://console.cloud.google.com/apis/library/calendar-json.googleapis.com', 'Google Calendar API')} et ${ext('https://console.cloud.google.com/apis/library/gmail.googleapis.com', 'Gmail API')}.</li>
        <li>Ouvrez ${ext('https://console.cloud.google.com/auth/overview', 'Google Auth Platform')} et cliquez sur <b>Commencer</b> : nom de l'appli « Ma télécommande », votre adresse e-mail, audience <b>Externe</b>, puis <b>Créer</b>.</li>
        <li>Dans ${ext('https://console.cloud.google.com/auth/audience', 'Audience')}, sous <b>Utilisateurs test</b>, ajoutez votre adresse Gmail.</li>
        <li>Dans ${ext('https://console.cloud.google.com/auth/clients', 'Clients')}, cliquez sur <b>Créer un client</b>, type <b>Application Web</b>. Sous <b>Origines JavaScript autorisées</b>, ajoutez ${copyBtn(location.origin)} puis cliquez sur <b>Créer</b>.</li>
        <li>Copiez l'<b>ID client</b> (il finit par <code>.apps.googleusercontent.com</code>) et collez-le ci-dessous.</li>
        <li>Sur le widget Agenda ou Gmail, cliquez sur <b>Se connecter à Google</b>. Google affiche « Google n'a pas validé cette application » : c'est normal, c'est la vôtre. Cliquez sur <b>Continuer</b> et cochez les deux autorisations.</li>
      </ol>
      <label class="field">ID client Google<input id="gId" value="${esc(s.googleClientId)}" placeholder="…apps.googleusercontent.com" spellcheck="false" autocomplete="off"></label>
      <div class="row"><button type="button" class="btn primary" id="gSave">Enregistrer</button>
        ${google.hasEverConnected() ? `<button type="button" class="btn" id="gOut">Se déconnecter</button>` : ''}</div>
      <p class="muted small">Par sécurité, Google demande de reconfirmer la connexion environ toutes les heures : un bouton « Actualiser » apparaît alors sur le widget.</p>
    </section>

    <section id="s-backup"><h3>Sauvegarde</h3>
      <p class="muted">Vos réglages sont enregistrés dans ce navigateur. Exportez-les pour les garder en lieu sûr ou les retrouver sur un autre ordinateur. Les connexions Spotify et Google ne sont pas incluses.</p>
      <div class="row">
        <button type="button" class="btn" id="exp">${icon('download')}Exporter</button>
        <label class="btn">${icon('upload')}Importer<input type="file" accept="application/json,.json" id="imp" hidden></label>
        <span class="grow"></span>
        <button type="button" class="btn danger" id="reset">${icon('rotate-ccw')}Tout réinitialiser</button>
      </div>
      <p class="err" id="bkErr" role="alert"></p>
    </section>
    </div>
  </div>`;
  app.icons();

  const $ = q => d.querySelector(q);
  $('#setClose').onclick = () => d.close();
  d.onclick = e => { if (e.target === d) d.close(); };
  d.querySelectorAll('[data-s]').forEach(a => a.onclick = e => { e.preventDefault(); $('#s-' + a.dataset.s).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  d.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.lastChild.textContent = 'Copié'; }
    catch { b.lastChild.textContent = 'Sélectionnez le texte'; }
    setTimeout(() => (b.lastChild.textContent = 'Copier'), 2000);
  });

  // Apparence
  d.querySelectorAll('[data-wp]').forEach(b => b.onclick = () => {
    s.wallpaper = { type: 'preset', value: b.dataset.wp }; save(false); app.applyLook(); pruneImages(app.state);
    d.querySelectorAll('[data-wp]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  $('#wpColor').oninput = e => { s.wallpaper = { type: 'color', value: e.target.value }; save(false); app.applyLook(); d.querySelectorAll('[data-wp]').forEach(x => x.setAttribute('aria-pressed', false)); };
  $('#wpFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    s.wallpaper = { type: 'image', value: await putImage(await fileToDataUrl(f, 2400)) };
    save(false); app.applyLook(); pruneImages(app.state);
    d.querySelectorAll('[data-wp]').forEach(x => x.setAttribute('aria-pressed', false));
  };
  const setAcc = c => { s.accent = c; save(false); app.applyLook(); d.querySelectorAll('[data-acc]').forEach(x => x.setAttribute('aria-pressed', x.dataset.acc === c)); };
  d.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => setAcc(b.dataset.acc));
  $('#accColor').oninput = e => setAcc(e.target.value);

  // Raccourcis
  const bindSc = () => {
    d.querySelectorAll('[data-sc-edit]').forEach(b => b.onclick = () => { d.close(); app.ctx.editWidget(b.dataset.scEdit); });
    d.querySelectorAll('[data-sc-del]').forEach(b => b.onclick = () => {
      if (!app.confirmInline(b, 'Sûr ?')) return;
      app.state.pages.forEach(p => p.widgets = p.widgets.filter(w => w.id !== b.dataset.scDel));
      save(); pruneImages(app.state); $('#scList').innerHTML = shortcutList(); app.icons(); bindSc();
    });
  };
  bindSc();
  $('#scAdd').onclick = () => {
    const w = { id: 'w_' + Math.random().toString(36).slice(2, 9), type: 'shortcut', size: 's', name: '', url: '', icon: 'link', color: s.accent };
    app.page().widgets.push(w); save(); d.close(); app.ctx.editWidget(w.id);
  };

  // Météo et horloge
  let timer;
  $('#city').oninput = e => {
    clearTimeout(timer);
    const q = e.target.value.trim();
    if (q.length < 2) return ($('#cityRes').innerHTML = '');
    timer = setTimeout(async () => {
      try {
        const res = await searchCity(q);
        $('#cityRes').innerHTML = res.length ? res.map((c, i) => `<li><button type="button" data-i="${i}"><b>${esc(c.name)}</b> <span class="muted">${esc(c.detail)}</span></button></li>`).join('') : '<li class="muted">Aucune ville trouvée</li>';
        $('#cityRes').querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
          const c = res[b.dataset.i]; s.city = { name: c.name, lat: c.lat, lon: c.lon };
          $('#city').value = c.name; $('#cityRes').innerHTML = ''; save();
          app.toast('Météo : ' + c.name);
        });
      } catch (err) { $('#cityRes').innerHTML = `<li class="err">${esc(err.message)}</li>`; }
    }, 350);
  };
  $('#h24').onchange = e => { s.clock.h24 = e.target.checked; save(); };
  $('#secs').onchange = e => { s.clock.seconds = e.target.checked; save(); };

  // Spotify
  $('#spSave').onclick = () => {
    const v = $('#spId').value.trim();
    if (v && !/^[0-9a-f]{32}$/i.test(v)) return app.toast('Ce Client ID ne semble pas valide : il fait 32 caractères (chiffres et lettres a à f).');
    if (v !== s.spotifyClientId) spotify.disconnect();
    s.spotifyClientId = v; save(); d.close(); app.toast(v ? 'Enregistré. Connectez-vous depuis le widget Spotify.' : 'Spotify retiré.');
  };
  $('#spOut')?.addEventListener('click', () => { spotify.disconnect(); save(); d.close(); app.toast('Spotify déconnecté.'); });

  // Google
  $('#gSave').onclick = () => {
    const v = $('#gId').value.trim();
    if (v && !/\.apps\.googleusercontent\.com$/.test(v)) return app.toast("Cet ID client ne semble pas valide : il doit finir par .apps.googleusercontent.com");
    if (v !== s.googleClientId) google.disconnect();
    s.googleClientId = v; save(); d.close(); app.toast(v ? 'Enregistré. Connectez-vous depuis le widget Agenda ou Gmail.' : 'Google retiré.');
  };
  $('#gOut')?.addEventListener('click', () => { google.disconnect(); save(); d.close(); app.toast('Google déconnecté.'); });

  // Sauvegarde
  $('#exp').onclick = () => {
    const data = JSON.stringify({ app: 'ma-telecommande', exported: new Date().toISOString(), state: app.state, images: allImages() });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const t = new Date(); a.download = `ma-telecommande-${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== 'ma-telecommande' || !j.state) throw new Error();
      await clearImages();
      for (const [id, url] of Object.entries(j.images || {})) if (/^img_[a-z0-9]+$/.test(id) && /^data:image\//.test(url)) await putImage(url, id);
      app.state = migrate(j.state); saveState(app.state); await loadImages();
      d.close(); app.applyLook(); app.render(); app.toast('Réglages importés.');
    } catch { $('#bkErr').textContent = "Ce fichier n'est pas une sauvegarde de Ma télécommande."; }
  };
  $('#reset').onclick = async () => {
    if (!app.confirmInline($('#reset'), 'Cliquez encore pour tout effacer')) return;
    app.state = defaultState(); saveState(app.state); await clearImages();
    spotify.disconnect(); google.disconnect();
    d.close(); app.applyLook(); app.render(); app.toast('Tout a été réinitialisé.');
  };

  d.showModal();
  if (section !== 'look') requestAnimationFrame(() => $('#s-' + section)?.scrollIntoView({ block: 'start' }));
}
