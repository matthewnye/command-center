import { BASE_URL, REDIRECT_URI, SCOPES, startState } from './_session.js';

export default function handler(req, res) {
  // Azure only knows the production address, so sign-in always happens there.
  if (req.headers.host !== new URL(BASE_URL).host) {
    res.setHeader('Location', `${BASE_URL}/api/ms-login`);
    return res.status(302).end();
  }
  const params = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    response_mode: 'query',
    scope: SCOPES,
    state: startState(res),
  });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Location', `https://login.microsoftonline.com/${process.env.MS_TENANT_ID}/oauth2/v2.0/authorize?${params}`);
  return res.status(302).end();
}
