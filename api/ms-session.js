import { isSameOrigin } from './_guard.js';
import { clearSession, readSession } from './_session.js';

// GET: who is signed in. DELETE: sign out of this browser.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'DELETE') {
    if (!isSameOrigin(req)) return res.status(403).json({ ok: false, error: 'Forbidden' });
    clearSession(res);
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  const s = readSession(req);
  return res.status(200).json({ connected: !!s, name: s?.name || '', email: s?.email || '' });
}
