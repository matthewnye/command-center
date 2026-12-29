import { REDIRECT_URI, requestTokens, stateMatches, writeSession } from './_session.js';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function failed(res, message) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(400).send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign-in failed</title></head>
<body style="background:#0a0a0f;color:#e8e8ed;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
<div style="max-width:560px;padding:32px"><h1 style="font-size:1.3rem">Microsoft sign-in did not finish</h1>
<p style="color:#8888a0;line-height:1.5;overflow-wrap:anywhere">${escapeHtml(message)}</p>
<p><a style="color:#6ee7b7" href="/api/ms-login">Try again</a> &nbsp; <a style="color:#8888a0" href="/">Back to the dashboard</a></p></div></body></html>`);
}

export default async function handler(req, res) {
  const { code, state, error, error_description: description } = req.query;
  if (error) return failed(res, description || error);
  if (!code) return failed(res, 'Microsoft did not return a sign-in code.');
  if (!stateMatches(req, state)) return failed(res, 'This sign-in link expired or was started in another browser.');

  try {
    const data = await requestTokens({ grant_type: 'authorization_code', code: String(code), redirect_uri: REDIRECT_URI });
    if (!data.access_token || !data.refresh_token) return failed(res, data.error_description || 'Microsoft did not return a token.');

    const me = await fetch('https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName', {
      headers: { Authorization: `Bearer ${data.access_token}` },
    }).then((r) => (r.ok ? r.json() : {}));

    writeSession(res, {
      rt: data.refresh_token,
      name: me.displayName || '',
      email: me.mail || me.userPrincipalName || '',
      upn: me.userPrincipalName || '',
    }, { signedIn: true });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', '/');
    return res.status(302).end();
  } catch (err) {
    console.error('Microsoft callback failed:', err);
    return failed(res, 'Something went wrong while finishing sign-in.');
  }
}
