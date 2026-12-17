// Google Agenda et Gmail, en lecture seule, via Google Identity Services.

const TOK = 'telecommande.google.token';
const SCOPES = 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/gmail.readonly';

let gisPromise, client, pending;

function readTok() { try { return JSON.parse(localStorage.getItem(TOK)) || null; } catch { return null; } }
function writeTok(t) { t ? localStorage.setItem(TOK, JSON.stringify(t)) : localStorage.removeItem(TOK); }

export const hasEverConnected = () => !!readTok();
export const isValid = () => { const t = readTok(); return !!t && Date.now() < t.exp; };
export function disconnect() {
  const t = readTok();
  writeTok(null);
  if (t?.access && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t.access, () => {});
}

function loadGis() {
  gisPromise ??= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = res;
    s.onerror = () => { gisPromise = null; rej(new Error('Impossible de charger la connexion Google')); };
    document.head.append(s);
  });
  return gisPromise;
}

/** Ouvre la fenêtre Google. À appeler depuis un clic. */
export async function connect(clientId) {
  await loadGis();
  if (!client || client._id !== clientId) {
    client = google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPES,
      callback: r => {
        const p = pending; pending = null;
        if (r.error) return p?.rej(new Error(r.error === 'access_denied' ? 'Connexion refusée.' : 'Connexion Google impossible : ' + r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES.split(' '))) {
          return p?.rej(new Error('Cochez bien les deux autorisations (Agenda et Gmail) dans la fenêtre Google.'));
        }
        writeTok({ access: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 });
        p?.res();
      },
      error_callback: e => { const p = pending; pending = null; p?.rej(new Error(e.type === 'popup_closed' ? 'Fenêtre fermée.' : 'Fenêtre Google bloquée : autorisez les pop-ups pour ce site.')); },
    });
    client._id = clientId;
  }
  return new Promise((res, rej) => {
    pending = { res, rej };
    client.requestAccessToken({ prompt: hasEverConnected() ? '' : 'consent' });
  });
}

/** Précharge le script Google pour que le clic « Actualiser » ouvre la fenêtre sans délai. */
export const preload = () => loadGis().catch(() => {});

async function api(url) {
  const t = readTok();
  if (!t || Date.now() > t.exp) throw Object.assign(new Error('Session Google expirée'), { auth: true });
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + t.access } });
  if (r.status === 401) { t.exp = 0; writeTok(t); throw Object.assign(new Error('Session Google expirée'), { auth: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = j?.error?.message || '';
    if (/has not been used|is disabled/i.test(m)) throw new Error('API non activée dans votre projet Google Cloud (voir le guide, étape 2).');
    throw new Error(m || 'Erreur Google ' + r.status);
  }
  return j;
}

export async function events() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 2);
  const u = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  u.search = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '30' });
  const j = await api(u);
  return (j.items || []).filter(e => e.status !== 'cancelled').map(e => ({
    title: e.summary || '(Sans titre)',
    allDay: !!e.start?.date,
    start: e.start?.dateTime ? new Date(e.start.dateTime) : parseDay(e.start?.date),
    end: e.end?.dateTime ? new Date(e.end.dateTime) : parseDay(e.end?.date),
    location: e.location || '',
    link: e.htmlLink || '',
  }));
}

// « 2026-12-17 » → minuit local (et non UTC).
function parseDay(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }

export async function mail() {
  const base = 'https://gmail.googleapis.com/gmail/v1/users/me';
  const [label, list] = await Promise.all([
    api(base + '/labels/INBOX'),
    api(base + '/messages?' + new URLSearchParams({ q: 'is:unread in:inbox', maxResults: '5' })),
  ]);
  const msgs = await Promise.all((list.messages || []).map(m =>
    api(base + '/messages/' + m.id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject')));
  return {
    unread: label.messagesUnread ?? 0,
    items: msgs.map(m => {
      const h = n => m.payload?.headers?.find(x => x.name.toLowerCase() === n)?.value || '';
      const from = h('from');
      return {
        from: (from.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] || from).trim(),
        subject: h('subject') || '(Sans objet)',
        date: new Date(Number(m.internalDate)),
        link: 'https://mail.google.com/mail/u/0/#inbox/' + m.threadId,
      };
    }),
  };
}
