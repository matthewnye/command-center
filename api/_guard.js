// Shared checks for the API functions.
// Files starting with "_" are not deployed as endpoints by Vercel.

// True only when the request comes from a page on this same deployment.
// Browsers always send Origin on POST, so other websites cannot use these endpoints.
export function isSameOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return false;
  let host;
  try { host = new URL(origin).host; } catch { return false; }
  return host === req.headers.host || host === req.headers['x-forwarded-host'];
}

const ALLOWED_HOSTS = ['api.tempo.io', 'www.rescuetime.com', 'graph.microsoft.com', 'api.spotify.com', 'finnhub.io'];

// Exact hosts, plus real Atlassian subdomains (not lookalikes such as notatlassian.net).
export function isAllowedTarget(url) {
  return url.protocol === 'https:' &&
    (ALLOWED_HOSTS.includes(url.hostname) || url.hostname.endsWith('.atlassian.net'));
}
