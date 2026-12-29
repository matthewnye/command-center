import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, RefreshCw, Sunrise } from 'lucide-react';
import { isMsConnected, MS_LOGIN_URL } from '../utils/microsoft';

const GROUPS = [
  { id: 'reply', label: 'Needs your reply' },
  { id: 'promised', label: 'You promised' },
  { id: 'waiting', label: 'Waiting on others' },
  { id: 'prep', label: 'Meetings to prepare for' },
];

const LOCK_MS = 150000; // longer than the slowest normal run
const DAY = 86400000;

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full */ } };

// A new brief day starts at 4 AM, so late nights don't use up the next morning's brief.
const briefDay = (t) => new Date(new Date(t).getTime() - 4 * 3600000).toLocaleDateString('en-CA');
const isLocked = () => Date.now() - read('cmd_brief_lock', 0) < LOCK_MS;

// ── Dates ──

const daysFromToday = (d) => Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
const shortDate = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const clock = (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

function whenText(item) {
  if (item.start) {
    const n = daysFromToday(item.start);
    return `${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : shortDate(item.start)} ${clock(item.start)}`;
  }
  const n = -daysFromToday(item.activity);
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`;
}

function dueText(due) {
  if (!due) return null;
  const n = daysFromToday(`${due}T12:00:00`);
  if (n < 0) return { text: `Was due ${shortDate(`${due}T12:00:00`)}`, late: true };
  if (n === 0) return { text: 'Due today', late: true };
  return { text: n === 1 ? 'Due tomorrow' : `Due ${shortDate(`${due}T12:00:00`)}`, late: false };
}

// ── Item ──

function BriefItem({ item, onDone }) {
  const due = dueText(item.due);
  return (
    <li className="brief-item" draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/json', JSON.stringify({ type: 'pinned-email', subject: item.title, from: item.who }));
        e.dataTransfer.effectAllowed = 'copy';
      }}>
      <button className="brief-done" onClick={() => onDone(item)} aria-label={`Mark done: ${item.title}`} title="Mark done"><Check size={12} /></button>
      <div className="brief-text">
        {item.link
          ? <a className="brief-title" href={item.link} target="_blank" rel="noreferrer" draggable={false}>{item.title}</a>
          : <span className="brief-title">{item.title}</span>}
        <div className="brief-meta">
          <span>{item.who}</span>
          <span>{whenText(item)}</span>
          {due && <span className={due.late ? 'brief-late' : undefined}>{due.text}</span>}
          {item.urgency === 'high' && !due?.late && <span className="brief-late">Urgent</span>}
        </div>
        <p className="brief-detail">{item.detail}</p>
      </div>
    </li>
  );
}

// ── Widget ──

export default function MorningBrief() {
  const connected = isMsConnected();
  const [enabled, setEnabled] = useState(() => read('cmd_brief_enabled', false) === true);
  const [brief, setBrief] = useState(() => read('cmd_brief', null));
  const [done, setDone] = useState(() => read('cmd_brief_done', {}));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const attempted = useRef(null);

  const run = useCallback(async () => {
    attempted.current = briefDay(Date.now());
    write('cmd_brief_lock', Date.now());
    setRunning(true);
    setError(null);
    try {
      const resp = await fetch('/api/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      const data = await resp.json().catch(() => ({ error: `The server returned an error (${resp.status}). Try again.` }));
      if (data.ok) {
        write('cmd_brief', data.brief);
        setBrief(data.brief);
      } else {
        setError({ code: data.code, text: data.error || 'The brief failed. Try again.' });
      }
    } catch {
      setError({ text: 'Could not reach the server. Check your connection and try again.' });
    }
    write('cmd_brief_lock', 0);
    setRunning(false);
  }, []);

  // Once per morning, on the first look at the dashboard.
  useEffect(() => {
    if (!connected || !enabled) return;
    const check = () => {
      if (document.hidden) return;
      const today = briefDay(Date.now());
      const latest = read('cmd_brief', null);
      if (latest && briefDay(latest.generatedAt) === today) { setBrief(latest); return; }
      if (attempted.current === today || isLocked()) return;
      run();
    };
    check();
    const timer = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('storage', check); // another tab finished it
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('storage', check); };
  }, [connected, enabled, run]);

  // A finished item stays hidden until something new happens in that thread.
  const doneKey = (item) => `${item.category}|${item.key}`;
  const isDone = (item) => done[doneKey(item)]?.activity >= item.activity;
  const saveDone = (next) => {
    const recent = Object.fromEntries(Object.entries(next).filter(([, v]) => Date.now() - v.at < 90 * DAY));
    setDone(recent);
    write('cmd_brief_done', recent);
  };
  const markDone = (item) => saveDone({ ...done, [doneKey(item)]: { activity: item.activity, at: Date.now() } });
  const restore = () => {
    const next = { ...done };
    brief.items.forEach((item) => delete next[doneKey(item)]);
    saveDone(next);
  };

  const turnOn = () => { write('cmd_brief_enabled', true); setEnabled(true); };

  const active = connected && enabled;
  const open = (brief?.items || []).filter((item) => !isDone(item));
  const hidden = (brief?.items.length || 0) - open.length;
  const stale = brief && briefDay(brief.generatedAt) !== briefDay(Date.now());

  return (
    <section className="widget brief" aria-label="Morning brief" aria-busy={running}>
      <div className="widget-header">
        <div className="widget-title"><Sunrise className="icon" /> Morning Brief</div>
        {active && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {brief && <span className="brief-stamp">{stale ? `${shortDate(brief.generatedAt)} ` : ''}{clock(brief.generatedAt)}</span>}
            <button className="btn btn-sm" onClick={run} disabled={running} title="Refresh brief" aria-label="Refresh brief">
              <RefreshCw size={12} className={running ? 'spin' : ''} />
            </button>
          </div>
        )}
      </div>

      <div className="brief-body">
        {!connected && (
          <div className="brief-setup">
            <p>See what is still open in your mail and calendar each morning.</p>
            <a className="btn btn-accent" href={MS_LOGIN_URL}>Sign in with Microsoft</a>
          </div>
        )}

        {connected && !enabled && (
          <div className="brief-setup">
            <p>Once a day, this reads your last 14 days of inbox and sent mail, your flagged mail, and nearby meetings. The text is sent to Anthropic's API to find what is still open. The finished brief is saved only in this browser.</p>
            <button className="btn btn-accent" onClick={turnOn}>Turn on morning brief</button>
          </div>
        )}

        {active && error && (
          <div className="brief-error" role="alert">
            <AlertCircle size={14} />
            <span>{error.text}</span>
            {error.code === 'signin'
              ? <a className="btn btn-sm" href={MS_LOGIN_URL}>Sign in</a>
              : <button className="btn btn-sm" onClick={run}>Try again</button>}
          </div>
        )}

        {active && !brief && !error && (
          <p className="brief-loading" role="status">Reading your mail and calendar. This usually takes under a minute.</p>
        )}

        {active && brief && (
          <>
            {running && <p className="brief-loading" role="status">Updating your brief...</p>}
            <p className="brief-summary">{brief.summary}</p>
            {open.length === 0 && <p className="brief-loading">{hidden ? 'Everything here is done.' : 'Nothing is outstanding.'}</p>}
            <div className="brief-groups">
              {GROUPS.map((g) => {
                const items = open.filter((item) => item.category === g.id);
                if (items.length === 0) return null;
                return (
                  <div key={g.id}>
                    <h3 className="brief-group">{g.label} <span>{items.length}</span></h3>
                    <ul className="brief-list">
                      {items.map((item) => <BriefItem key={doneKey(item)} item={item} onDone={markDone} />)}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div className="brief-foot">
              <span>Read {brief.counts.emails} {brief.counts.emails === 1 ? 'email' : 'emails'} from the last {brief.counts.days} days and {brief.counts.meetings} {brief.counts.meetings === 1 ? 'meeting' : 'meetings'}.</span>
              {brief.warnings.map((w) => <span key={w}>{w}</span>)}
              {hidden > 0 && <button onClick={restore}>Restore {hidden} done</button>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
