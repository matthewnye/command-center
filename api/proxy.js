import { isSameOrigin, isAllowedTarget } from './_guard.js';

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

    const response = await fetch(url, opts);

    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }

    return res.status(200).json({ ok: response.ok, status: response.status, data });
  } catch (err) {
    return res.status(200).json({ ok: false, status: 502, error: err.message });
  }
}
