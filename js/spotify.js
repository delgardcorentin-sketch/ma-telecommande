// Spotify : connexion PKCE (aucun secret dans le code) et contrôle de la lecture.

const TOK = 'telecommande.spotify.token';
const VER = 'telecommande.spotify.verifier';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';

export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function readTok() { try { return JSON.parse(localStorage.getItem(TOK)) || null; } catch { return null; } }
function writeTok(t) { t ? localStorage.setItem(TOK, JSON.stringify(t)) : localStorage.removeItem(TOK); }

export const isConnected = () => !!readTok();
export function disconnect() { writeTok(null); }

export async function login(clientId) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  localStorage.setItem(VER, verifier);
  const u = new URL('https://accounts.spotify.com/authorize');
  u.search = new URLSearchParams({
    response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: redirectUri(),
    code_challenge_method: 'S256', code_challenge: challenge, state: 'spotify',
  });
  location.assign(u);
}

/** À appeler au démarrage : termine la connexion au retour de Spotify. */
export async function handleRedirect(clientId) {
  const p = new URLSearchParams(location.search);
  if (p.get('state') !== 'spotify') return null;
  history.replaceState(null, '', redirectUri() + location.hash);
  if (p.get('error')) return { error: p.get('error') === 'access_denied' ? 'Connexion refusée.' : 'Connexion impossible : ' + p.get('error') };
  const code = p.get('code');
  const verifier = localStorage.getItem(VER);
  localStorage.removeItem(VER);
  if (!code || !verifier || !clientId) return { error: 'Connexion interrompue, réessayez.' };
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: clientId, code_verifier: verifier }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { error: 'Spotify a refusé la connexion (' + (j.error_description || j.error || r.status) + ').' };
  writeTok({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000 });
  return { ok: true };
}

let refreshing;
async function refresh(clientId) {
  const t = readTok();
  if (!t?.refresh) throw Object.assign(new Error('Reconnectez Spotify'), { auth: true });
  refreshing ??= (async () => {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: clientId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { writeTok(null); throw Object.assign(new Error('Reconnectez Spotify'), { auth: true }); }
    writeTok({ access: j.access_token, refresh: j.refresh_token || t.refresh, exp: Date.now() + (j.expires_in - 60) * 1000 });
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function api(clientId, path, opts = {}, retry = true) {
  let t = readTok();
  if (!t) throw Object.assign(new Error('Non connecté'), { auth: true });
  if (Date.now() > t.exp) { await refresh(clientId); t = readTok(); }
  const r = await fetch('https://api.spotify.com/v1' + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + t.access, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (r.status === 401 && retry) { await refresh(clientId); return api(clientId, path, opts, false); }
  if (r.status === 204 || r.status === 202) return null;
  const text = await r.text();
  const j = text ? JSON.parse(text) : null;
  if (!r.ok) {
    const msg = j?.error?.reason === 'PREMIUM_REQUIRED' ? 'Spotify Premium est nécessaire.'
      : j?.error?.reason === 'NO_ACTIVE_DEVICE' ? 'Aucun appareil actif : ouvrez Spotify sur un appareil.'
      : r.status === 403 ? 'Action refusée par Spotify. Vérifiez que votre compte est ajouté dans « User Management » de votre appli.'
      : (j?.error?.message || 'Erreur Spotify ' + r.status);
    throw new Error(msg);
  }
  return j;
}

export const player = id => api(id, '/me/player');
export const devices = id => api(id, '/me/player/devices').then(j => j?.devices || []);
export const play = id => api(id, '/me/player/play', { method: 'PUT' });
export const pause = id => api(id, '/me/player/pause', { method: 'PUT' });
export const next = id => api(id, '/me/player/next', { method: 'POST' });
export const previous = id => api(id, '/me/player/previous', { method: 'POST' });
export const volume = (id, v) => api(id, '/me/player/volume?volume_percent=' + Math.round(v), { method: 'PUT' });
export const transfer = (id, device) => api(id, '/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [device], play: true }) });
