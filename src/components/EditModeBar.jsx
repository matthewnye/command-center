import { useState } from 'react';
import WIDGET_REGISTRY from '../widgets/registry';

const ALL_IDS = WIDGET_REGISTRY.map(w => w.id);

// Track which widgets user has seen — distinguishes "toggled off" from "brand new"
function getKnownWidgets() {
  try { return JSON.parse(localStorage.getItem('cmd_known_widgets')) || []; } catch { return []; }
}
function markWidgetsKnown(ids) {
  const known = getKnownWidgets();
  const updated = [...new Set([...known, ...ids])];
  localStorage.setItem('cmd_known_widgets', JSON.stringify(updated));
}

function loadWidgetVisibility() {
  try {
    const saved = JSON.parse(localStorage.getItem('cmd_widget_visibility'));
    if (Array.isArray(saved)) {
      const known = getKnownWidgets();
      // Only auto-add widgets never seen before (not ones user toggled off)
      const brandNew = ALL_IDS.filter(id => !saved.includes(id) && !known.includes(id));
      markWidgetsKnown(ALL_IDS);
      if (brandNew.length === 0) return saved;
      // Save now, or the widget is "known but not visible" on the next load and disappears
      const next = [...saved, ...brandNew];
      saveWidgetVisibility(next);
      return next;
    }
  } catch {}
  markWidgetsKnown(ALL_IDS);
  return [...ALL_IDS];
}

function saveWidgetVisibility(visible) {
  localStorage.setItem('cmd_widget_visibility', JSON.stringify(visible));
}

function loadWidgetOrder() {
  try {
    const saved = JSON.parse(localStorage.getItem('cmd_widget_order'));
    if (Array.isArray(saved)) {
      // Always append to order so they're accessible; visibility controls display
      const missing = ALL_IDS.filter(id => !saved.includes(id));
      // The morning brief is the primary widget, so it starts at the top
      const first = missing.filter(id => id === 'brief');
      const rest = missing.filter(id => id !== 'brief');
      return missing.length > 0 ? [...first, ...saved, ...rest] : saved;
    }
  } catch {}
  return [...ALL_IDS];
}

function saveWidgetOrder(order) {
  localStorage.setItem('cmd_widget_order', JSON.stringify(order));
}

function loadMarqueeWidgets() {
  try {
    const saved = JSON.parse(localStorage.getItem('cmd_marquee_widgets'));
    if (Array.isArray(saved)) return saved;
  } catch {}
  return ['spotify', 'stocks']; // Default: spotify + stocks
}

function saveMarqueeWidgets(ids) {
  localStorage.setItem('cmd_marquee_widgets', JSON.stringify(ids));
}

export { loadWidgetVisibility, saveWidgetVisibility, loadWidgetOrder, saveWidgetOrder, loadMarqueeWidgets, saveMarqueeWidgets };

// ── Full-Screen Edit Layout Modal ──

export default function EditModeBar({ visible, order, onToggle, onReorder, onClose, marqueeWidgets, onMarqueeToggle }) {
  const [dragItem, setDragItem] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [tab, setTab] = useState('widgets'); // widgets | marquee

  const handleDragStart = (id) => setDragItem(id);
  const handleDragOver = (e, id) => { e.preventDefault(); setDragOver(id); };
  const handleDrop = (targetId) => {
    if (!dragItem || dragItem === targetId) { setDragItem(null); setDragOver(null); return; }
    const newOrder = [...order];
    const fromIdx = newOrder.indexOf(dragItem);
    const toIdx = newOrder.indexOf(targetId);
    newOrder.splice(fromIdx, 1);
    newOrder.splice(toIdx, 0, dragItem);
    onReorder(newOrder);
    setDragItem(null); setDragOver(null);
  };

  const exportConfig = () => {
    const exportData = {};
    const keys = ['cmd_config', 'cmd_config_backup', 'cmd_tasks', 'cmd_voice_notes', 'cmd_jira_lists', 'cmd_launches',
      'cmd_widget_visibility', 'cmd_widget_order', 'cmd_marquee_widgets', 'cmd_timezones', 'cmd_reminders',
      'cmd_map_zoom', 'cmd_map_pan', 'cmd_cal_reminders', 'cmd_pulse_history', 'cmd_adaptive', 'cmd_adaptive_snapshots'];
    keys.forEach(k => { const v = localStorage.getItem(k); if (v) exportData[k] = v; });
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `command-center-config-${new Date().toISOString().split('T')[0]}.json`;
    a.click(); URL.revokeObjectURL(url);
  };

  const importConfig = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        Object.entries(data).forEach(([key, value]) => { if (key.startsWith('cmd_')) localStorage.setItem(key, value); });
        window.location.reload();
      } catch { alert('Invalid configuration file.'); }
    };
    reader.readAsText(file);
  };

  // Widgets that can contribute marquee data
  const MARQUEE_CAPABLE = WIDGET_REGISTRY.filter(w => w.component && w.marqueeSupport);

  return (
    <div className="settings-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="settings-panel" style={{ maxWidth: 750, width: '95vw' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700, margin: 0 }}>Edit Layout</h2>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3 }}>
              {visible.length} widgets active · {marqueeWidgets?.length || 0} in marquee
            </div>
          </div>
          <button className="btn btn-accent btn-sm" onClick={onClose} style={{ padding: '6px 16px' }}>Done</button>
        </div>

        {/* Tabs */}
        <div className="tab-bar" style={{ marginBottom: 16 }}>
          <button className={tab === 'widgets' ? 'active' : ''} onClick={() => setTab('widgets')}>Dashboard Widgets</button>
          <button className={tab === 'marquee' ? 'active' : ''} onClick={() => setTab('marquee')}>Marquee Ticker</button>
          <button className={tab === 'data' ? 'active' : ''} onClick={() => setTab('data')}>Import / Export</button>
        </div>

        {/* ── Widget Layout Tab ── */}
        {tab === 'widgets' && (
          <>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8 }}>
              Drag to reorder · Toggle to show/hide on dashboard
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 6, maxHeight: '55vh', overflowY: 'auto' }}>
              {order.map((id) => {
                const widget = WIDGET_REGISTRY.find(w => w.id === id);
                if (!widget || !widget.component) return null;
                const isVisible = visible.includes(id);
                const isDragging = dragItem === id;
                const isOver = dragOver === id;
                return (
                  <div key={id}
                    draggable
                    onDragStart={() => handleDragStart(id)}
                    onDragOver={(e) => handleDragOver(e, id)}
                    onDrop={() => handleDrop(id)}
                    onDragEnd={() => { setDragItem(null); setDragOver(null); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '8px 10px',
                      background: isOver ? 'var(--accent-dim)' : isVisible ? 'rgba(110,231,183,0.06)' : 'var(--bg-input)',
                      border: `1px solid ${isOver ? 'var(--accent)' : isVisible ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'grab', transition: 'all 0.15s',
                      opacity: isDragging ? 0.4 : isVisible ? 1 : 0.5,
                      transform: isOver ? 'scale(1.02)' : 'none',
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', cursor: 'grab' }}>⠿</span>
                    <div onClick={(e) => { e.stopPropagation(); onToggle(id); }} style={{
                      width: 32, height: 18, borderRadius: 9,
                      background: isVisible ? 'var(--accent)' : 'var(--bg-elevated)',
                      border: `1px solid ${isVisible ? 'var(--accent)' : 'var(--border-default)'}`,
                      position: 'relative', flexShrink: 0, cursor: 'pointer', transition: 'all 0.2s',
                    }}>
                      <div style={{
                        width: 14, height: 14, borderRadius: '50%',
                        background: isVisible ? '#0a0a0f' : 'var(--text-muted)',
                        position: 'absolute', top: 1, left: isVisible ? 16 : 1, transition: 'left 0.2s',
                      }} />
                    </div>
                    <span style={{ fontSize: '0.85rem' }}>{widget.icon}</span>
                    <span style={{
                      fontSize: '0.78rem', fontWeight: 500,
                      color: isVisible ? 'var(--text-primary)' : 'var(--text-muted)',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1,
                    }}>{widget.label}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop: 12 }}>
              <button className="btn btn-sm" onClick={() => {
                onReorder(WIDGET_REGISTRY.map(w => w.id));
                ALL_IDS.forEach(id => { if (!visible.includes(id)) onToggle(id); });
              }} style={{ fontSize: '0.72rem' }}>Reset to Default Order</button>
            </div>
          </>
        )}

        {/* ── Marquee Tab ── */}
        {tab === 'marquee' && (
          <>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 12 }}>
              Toggle which widgets contribute data to the scrolling ticker bar at the top of the page. Each widget's data is separated by its icon.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '55vh', overflowY: 'auto' }}>
              {WIDGET_REGISTRY.filter(w => w.component).map(widget => {
                const inMarquee = marqueeWidgets?.includes(widget.id);
                const hasSupport = widget.marqueeSupport;
                return (
                  <div key={widget.id} style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                    background: inMarquee ? 'rgba(110,231,183,0.06)' : 'var(--bg-input)',
                    border: `1px solid ${inMarquee ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
                    borderRadius: 'var(--radius-sm)',
                    opacity: hasSupport ? 1 : 0.4,
                  }}>
                    <span style={{ fontSize: '1.1rem' }}>{widget.icon}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 500 }}>{widget.label}</div>
                      <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 1 }}>
                        {hasSupport ? widget.marqueeDescription || 'Contributes live data to the marquee ticker' : 'Marquee not available for this widget'}
                      </div>
                    </div>
                    <button
                      onClick={() => hasSupport && onMarqueeToggle?.(widget.id)}
                      disabled={!hasSupport}
                      style={{
                        width: 38, height: 20, borderRadius: 10, border: 'none',
                        cursor: hasSupport ? 'pointer' : 'default',
                        background: inMarquee ? 'var(--accent)' : 'var(--bg-elevated)',
                        position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                      }}>
                      <div style={{
                        width: 16, height: 16, borderRadius: '50%', background: '#fff',
                        position: 'absolute', top: 2,
                        left: inMarquee ? 20 : 2, transition: 'left 0.2s',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                      }} />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── Import/Export Tab ── */}
        {tab === 'data' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Export your entire dashboard configuration (widget order, visibility, API keys, tasks, timezones, and more) or import a previously saved configuration.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-accent btn-sm" onClick={exportConfig} style={{ padding: '8px 16px' }}>Export All Settings</button>
              <label className="btn btn-sm" style={{ padding: '8px 16px', cursor: 'pointer' }}>
                Import Settings
                <input type="file" accept=".json" style={{ display: 'none' }} onChange={importConfig} />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
