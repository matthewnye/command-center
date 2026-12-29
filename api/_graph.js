// Microsoft Graph requests that wait and retry when Microsoft asks for a slowdown.
//
// Microsoft allows 4 requests at a time per app and mailbox. The page keeps under that
// (2 for the widgets, 1 for the brief), but a second open tab can still go over it.

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const RETRY = new Set([429, 503, 504]);

export async function graphFetch(url, options = {}, { tries = 4, maxWait = 10, deadline = Infinity } = {}) {
  for (let attempt = 1; ; attempt++) {
    const resp = await fetch(url, options);
    const canRetry = RETRY.has(resp.status) && (options.method || 'GET') === 'GET' && attempt < tries;
    if (!canRetry) return resp;
    // Microsoft usually says how long to wait. If not: 1, 2, 4, 8... seconds.
    const wait = Number(resp.headers.get('retry-after')) || 2 ** (attempt - 1);
    if (wait > maxWait || Date.now() + wait * 1000 > deadline) return resp;
    await resp.body?.cancel();
    await sleep(wait * 1000 + Math.random() * 400);
  }
}
