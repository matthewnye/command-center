// Microsoft sign-in session.
//
// The refresh token lives only in an encrypted, httpOnly cookie. Page scripts cannot read it,
// and nothing is stored on the server. The encryption key is derived from MS_CLIENT_SECRET,
// so rotating that secret signs everyone out.

import crypto from 'node:crypto';

export const BASE_URL = process.env.APP_BASE_URL || 'https://command-center-matthew-nyes-projects.vercel.app';
export const REDIRECT_URI = `${BASE_URL}/api/ms-callback`;
export const SCOPES = 'Mail.Read Calendars.Read User.Read Files.Read OnlineMeetings.Read offline_access';

const COOKIE = '__Host-cc_ms';
const STATE_COOKIE = '__Host-cc_ms_state';
const CHUNK = 3500; // browsers cap a cookie at about 4 KB
const MAX_CHUNKS = 4;
const NINETY_DAYS = 90 * 86400;

export class SignInRequired extends Error {
  constructor(message = 'Sign in with Microsoft again') { super(message); this.code = 'signin'; }
}

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ── Encryption ──

function key() {
  const secret = process.env.MS_CLIENT_SECRET;
  if (!secret) throw new Error('MS_CLIENT_SECRET is not set');
  return Buffer.from(crypto.hkdfSync('sha256', secret, 'command-center', 'ms-session-v1', 32));
}

function seal(value) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url');
}

function open(text) {
  try {
    const raw = Buffer.from(text, 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
  } catch { return null; } // tampered, or sealed with an old secret
}

// ── Cookies ──

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

export function readSession(req) {
  const jar = parseCookies(req);
  let text = '';
  for (let i = 0; i < MAX_CHUNKS && jar[`${COOKIE}.${i}`]; i++) text += jar[`${COOKIE}.${i}`];
  const session = text ? open(text) : null;
  return session?.rt ? session : null;
}

function sessionCookies(session) {
  const text = session ? seal(session) : '';
  const parts = text.match(new RegExp(`.{1,${CHUNK}}`, 'g')) || [];
  if (parts.length > MAX_CHUNKS) throw new Error('Session is too large for cookies');
  return Array.from({ length: MAX_CHUNKS }, (_, i) =>
    parts[i] ? cookie(`${COOKIE}.${i}`, parts[i], NINETY_DAYS) : cookie(`${COOKIE}.${i}`, '', 0));
}

export function writeSession(res, session, { signedIn = false } = {}) {
  res.setHeader('Set-Cookie', [...sessionCookies(session), ...(signedIn ? [cookie(STATE_COOKIE, '', 0)] : [])]);
}
export function clearSession(res) { res.setHeader('Set-Cookie', sessionCookies(null)); }

export function startState(res) {
  const state = crypto.randomBytes(24).toString('base64url');
  res.setHeader('Set-Cookie', [cookie(STATE_COOKIE, state, 600)]);
  return state;
}

export function stateMatches(req, state) {
  const saved = parseCookies(req)[STATE_COOKIE];
  if (!saved || typeof state !== 'string') return false;
  return crypto.timingSafeEqual(Buffer.from(hash(saved)), Buffer.from(hash(state)));
}

// ── Tokens ──

export async function requestTokens(params) {
  const resp = await fetch(`https://login.microsoftonline.com/${process.env.MS_TENANT_ID}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.MS_CLIENT_ID,
      client_secret: process.env.MS_CLIENT_SECRET,
      scope: SCOPES,
      ...params,
    }).toString(),
  });
  return resp.json();
}

// Access tokens last about an hour, so a warm function reuses them.
const cache = new Map(); // hash of refresh token -> { token, exp }
const pending = new Map();

export async function getAccessToken(req, res, { force = false } = {}) {
  const session = readSession(req);
  if (!session) throw new SignInRequired();
  const id = hash(session.rt);

  const hit = cache.get(id);
  if (!force && hit && hit.exp > Date.now()) return hit.token;

  // Widgets load together, so share one refresh between them.
  if (!pending.has(id)) {
    pending.set(id, requestTokens({ grant_type: 'refresh_token', refresh_token: session.rt }).finally(() => pending.delete(id)));
  }
  const data = await pending.get(id);

  if (!data.access_token) {
    console.error('Microsoft refresh failed:', data.error, (data.error_description || '').slice(0, 160));
    if (data.error === 'invalid_grant' || data.error === 'interaction_required') {
      clearSession(res);
      throw new SignInRequired();
    }
    const err = new Error(/AADSTS7000222/.test(data.error_description || '')
      ? 'The Microsoft client secret has expired. Create a new one in Azure and update MS_CLIENT_SECRET in Vercel.'
      : `Microsoft sign-in error: ${(data.error_description || data.error || 'unknown').split('\n')[0].slice(0, 200)}`);
    err.code = 'microsoft';
    throw err;
  }

  if (cache.size > 200) cache.clear();
  const entry = { token: data.access_token, exp: Date.now() + Math.max(60, (data.expires_in || 3600) - 300) * 1000 };
  cache.set(id, entry);
  if (data.refresh_token && data.refresh_token !== session.rt) {
    cache.set(hash(data.refresh_token), entry);
    writeSession(res, { ...session, rt: data.refresh_token });
  }
  return entry.token;
}
