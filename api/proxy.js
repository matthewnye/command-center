import { graphFetch } from './_graph.js';
import { isSameOrigin, isAllowedTarget } from './_guard.js';
import { getAccessToken } from './_session.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(200).json({ ok: false, error: 'Method not allowed' });
  if (!isSameOrigin(req)) return res.status(200).json({ ok: false, status: 403, error: 'Forbidden' });

  const { url, method, headers, body } = req.body || {};
  if (!url) return res.status(200).json({ ok: false, error: 'Missing url' });

  let parsedUrl;
  try { parsedUrl = new URL(url); } catch { return res.status(200).json({ ok: false, error: 'Invalid URL' }); }
  if (!isAllowedTarget(parsedUrl)) {
    return res.status(200).json({ ok: false, status: 403, error: 'Domain not allowed: ' + parsedUrl.hostname });
  }

  try {
    const opts = { method: method || 'GET', headers: { ...(headers || {}) } };
    if (!opts.headers['Accept']) opts.headers['Accept'] = 'application/json';
    if (method && method !== 'GET' && body) {
      opts.body = typeof body === 'string' ? body : JSON.stringify(body);
      if (!opts.headers['Content-Type']) opts.headers['Content-Type'] = 'application/json';
    }

    // Microsoft calls use the signed-in session. The browser never holds that token.
    const isGraph = parsedUrl.hostname === 'graph.microsoft.com';
    if (isGraph) {
      for (const name of Object.keys(opts.headers)) if (name.toLowerCase() === 'authorization') delete opts.headers[name];
      opts.headers.Authorization = `Bearer ${await getAccessToken(req, res)}`;
    }

    let response = await (isGraph ? graphFetch(url, opts) : fetch(url, opts));
    if (isGraph && response.status === 401) {
      opts.headers.Authorization = `Bearer ${await getAccessToken(req, res, { force: true })}`;
      response = await graphFetch(url, opts);
    }

    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }

    return res.status(200).json({ ok: response.ok, status: response.status, data });
  } catch (err) {
    if (err.code === 'signin') return res.status(200).json({ ok: false, status: 401, code: 'signin', error: err.message });
    return res.status(200).json({ ok: false, status: 502, error: err.message });
  }
}
