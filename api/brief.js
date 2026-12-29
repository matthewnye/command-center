// POST /api/brief: builds the morning brief for the signed-in person. Nothing is stored on the server.

import { DAYS, askClaude, buildPrompt, gather, tidy, toItems } from './_brief.js';
import { isSameOrigin } from './_guard.js';
import { getAccessToken, readSession } from './_session.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  if (!isSameOrigin(req)) return res.status(403).json({ ok: false, error: 'Forbidden' });

  const me = readSession(req);
  if (!me) return res.status(200).json({ ok: false, code: 'signin', error: 'Sign in with Microsoft to get your brief.' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(200).json({ ok: false, code: 'no_key', error: 'Add ANTHROPIC_API_KEY in Vercel, then redeploy.' });

  let tz = 'America/Los_Angeles';
  try { new Intl.DateTimeFormat('en-US', { timeZone: req.body?.tz }); if (req.body?.tz) tz = req.body.tz; } catch { /* keep the default */ }

  try {
    const now = Date.now();
    const token = await getAccessToken(req, res);
    const data = await gather(token, now);
    const mine = new Set([me.email, me.upn].filter(Boolean).map((a) => a.toLowerCase()));
    const prompt = buildPrompt(data, mine, now, tz);

    const answer = prompt.refs.size > 0
      ? await askClaude(me, prompt.text, now, tz)
      : { summary: 'No recent mail or meetings to review.', items: [] };

    const warnings = [...data.warnings];
    if (data.inbox.more) warnings.push(`Only your ${data.inbox.items.length} most recent inbox messages were read.`);
    if (prompt.skipped) warnings.push(`${prompt.skipped} older threads were left out to stay within the size limit.`);

    return res.status(200).json({
      ok: true,
      brief: {
        generatedAt: new Date(now).toISOString(),
        summary: tidy(answer.summary, 500),
        items: toItems(answer, prompt.refs),
        counts: { emails: data.inbox.items.length + data.sent.items.length, meetings: prompt.counts.meetings, days: DAYS },
        warnings,
      },
    });
  } catch (err) {
    const timedOut = err.name === 'TimeoutError';
    console.error('Brief failed:', err.message);
    return res.status(200).json({ ok: false, code: err.code || 'failed', error: timedOut ? 'The brief took too long. Try again.' : err.message });
  }
}
