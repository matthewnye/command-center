// ── Microsoft sign-in status ──
// Tokens live in an encrypted cookie that page scripts cannot read.
// The page only knows whether someone is signed in, and who.

export const MS_LOGIN_URL = '/api/ms-login';

let status = { connected: false, name: '', email: '' };

export const isMsConnected = () => status.connected;
export const getMsStatus = () => status;

export async function loadMsStatus() {
  try {
    const resp = await fetch('/api/ms-session', { signal: AbortSignal.timeout(8000) });
    const data = await resp.json();
    status = { connected: !!data.connected, name: data.name || '', email: data.email || '' };
  } catch (err) {
    console.error('Could not check Microsoft sign-in:', err);
  }
  if (status.connected) removeOldTokens();
  return status;
}

export async function signOutMicrosoft() {
  await fetch('/api/ms-session', { method: 'DELETE' });
  localStorage.removeItem('cmd_brief');
}

// Before v29 these were pasted into Settings and kept in browser storage.
function removeOldTokens() {
  for (const key of ['cmd_config', 'cmd_config_backup']) {
    try {
      const config = JSON.parse(localStorage.getItem(key));
      if (!config) continue;
      const { msGraphToken, msGraphRefreshToken, ringToken, ringRefreshToken, ...rest } = config;
      if (msGraphToken || msGraphRefreshToken || ringToken || ringRefreshToken) localStorage.setItem(key, JSON.stringify(rest));
    } catch { /* leave unreadable settings alone */ }
  }
}
