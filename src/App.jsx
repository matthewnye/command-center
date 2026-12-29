import { useState, useEffect, useRef, useCallback } from 'react';
import { Settings, X, LayoutGrid, ShoppingBag, TrendingUp, TrendingDown } from 'lucide-react';
import { requestNotificationPermission, restoreReminders } from './utils/notifications';
import { loadMsStatus } from './utils/microsoft';
import WIDGET_REGISTRY from './widgets/registry';
import SettingsPanel from './components/SettingsPanel';
import WidgetMarketplace from './components/WidgetMarketplace';
import EditModeBar, { loadWidgetVisibility, saveWidgetVisibility, loadWidgetOrder, saveWidgetOrder, loadMarqueeWidgets, saveMarqueeWidgets } from './components/EditModeBar';

export default function App() {
  // Widgets wait for this, so they know whether to load real mail and calendar data
  const [msReady, setMsReady] = useState(false);
  useEffect(() => { loadMsStatus().finally(() => setMsReady(true)); }, []);

  const [showSettings, setShowSettings] = useState(false);
  const [showMarketplace, setShowMarketplace] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [time, setTime] = useState(new Date());
  const [visibleWidgets, setVisibleWidgets] = useState(loadWidgetVisibility);
  const [widgetOrder, setWidgetOrder] = useState(loadWidgetOrder);
  const [marqueeWidgets, setMarqueeWidgets] = useState(loadMarqueeWidgets);

  // Shared JIRA tracking state
  const [trackedTicket, setTrackedTicket] = useState(null);

  // Marquee data store — each widget publishes its data here
  const marqueeDataRef = useRef({});
  const [marqueeItems, setMarqueeItems] = useState([]);

  // Callback for widgets to publish marquee data
  const publishMarqueeData = useCallback((widgetId, data) => {
    // data = { segments: [{ text, color }] }
    marqueeDataRef.current[widgetId] = data;
  }, []);

  // Rebuild marquee content every 2 seconds from published data
  useEffect(() => {
    const interval = setInterval(() => {
      const items = [];
      marqueeWidgets.forEach(id => {
        const widget = WIDGET_REGISTRY.find(w => w.id === id);
        const data = marqueeDataRef.current[id];
        if (widget && data?.segments?.length > 0) {
          items.push({ id, icon: widget.icon, segments: data.segments });
        }
      });
      setMarqueeItems(items);
    }, 2000);
    // Initial
    setTimeout(() => {
      const items = [];
      marqueeWidgets.forEach(id => {
        const widget = WIDGET_REGISTRY.find(w => w.id === id);
        const data = marqueeDataRef.current[id];
        if (widget && data?.segments?.length > 0) {
          items.push({ id, icon: widget.icon, segments: data.segments });
        }
      });
      setMarqueeItems(items);
    }, 3000);
    return () => clearInterval(interval);
  }, [marqueeWidgets]);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    restoreReminders();
    requestNotificationPermission();
    return () => clearInterval(timer);
  }, []);

  const toggleWidget = (id) => {
    setVisibleWidgets(prev => {
      const next = prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id];
      saveWidgetVisibility(next);
      return next;
    });
  };

  const toggleMarquee = (id) => {
    setMarqueeWidgets(prev => {
      const next = prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id];
      saveMarqueeWidgets(next);
      return next;
    });
  };

  const updateOrder = (newOrder) => {
    setWidgetOrder(newOrder);
    saveWidgetOrder(newOrder);
  };

  const formatDate = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const formatTime = (d) => d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  // Build ordered, filtered widget list
  const activeWidgets = widgetOrder
    .filter(id => visibleWidgets.includes(id))
    .map(id => WIDGET_REGISTRY.find(w => w.id === id))
    .filter(w => w && w.component);

  // Props to inject per widget — all marquee-capable widgets get publishMarqueeData
  const widgetProps = {
    jira: { onTrackTicket: setTrackedTicket, onMarqueeData: (d) => publishMarqueeData('jira', d) },
    timer: { trackedTicket, onClearTracked: () => setTrackedTicket(null), onMarqueeData: (d) => publishMarqueeData('timer', d) },
    spotify: { onNowPlaying: (np) => {
      // Bridge now-playing to marquee format
      if (np?.name) {
        publishMarqueeData('spotify', { segments: [
          { text: np.name, color: '#e8e8ed', fontWeight: 500 },
          { text: '—', color: '#666' },
          { text: np.artist, color: '#8888a0' },
        ]});
      } else {
        publishMarqueeData('spotify', { segments: [] });
      }
    }},
    stocks: { onMarqueeData: (quotes) => {
      if (quotes?.length > 0) {
        const segs = [];
        quotes.forEach((q, i) => {
          if (i > 0) segs.push({ text: '·', color: '#444' });
          segs.push({ text: q.symbol, color: '#e8e8ed', fontWeight: 700, mono: true });
          segs.push({ text: `$${q.price?.toFixed(2)}`, color: '#8888a0', mono: true });
          segs.push({ text: `${q.changePercent >= 0 ? '+' : ''}${q.changePercent?.toFixed(2)}%`, color: q.change >= 0 ? '#6ee7b7' : '#f87171', fontWeight: 600, mono: true });
        });
        publishMarqueeData('stocks', { segments: segs });
      }
    }},
    heartbeat: { onMarqueeData: (d) => publishMarqueeData('heartbeat', { segments: Array.isArray(d) ? d : d?.segments || [] }) },
    outlook: { onMarqueeData: (d) => publishMarqueeData('outlook', { segments: Array.isArray(d) ? d : d?.segments || [] }) },
    pinned: { onMarqueeData: (d) => publishMarqueeData('pinned', { segments: Array.isArray(d) ? d : d?.segments || [] }) },
    network: { onMarqueeData: (d) => publishMarqueeData('network', { segments: Array.isArray(d) ? d : d?.segments || [] }) },
  };

  // Calculate marquee speed based on content length
  const totalSegments = marqueeItems.reduce((sum, item) => sum + item.segments.length, 0);
  const marqueeSpeed = Math.max(15, totalSegments * 3);

  return (
    <div className="app">
      {/* ── Unified Marquee Bar ── */}
      {marqueeItems.length > 0 && (
        <div style={{
          background: '#0d0d14', borderBottom: '1px solid rgba(110,231,183,0.1)',
          height: 28, overflow: 'hidden', position: 'relative', width: '100vw',
        }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            whiteSpace: 'nowrap', height: '100%',
            animation: `marquee-scroll ${marqueeSpeed}s linear infinite`,
          }}>
            {/* Render twice for seamless loop */}
            {[0, 1].map(pass => (
              <span key={pass} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, paddingLeft: pass === 0 ? '100vw' : '60px' }}>
                {marqueeItems.map((item, idx) => (
                  <span key={`${pass}-${idx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {(idx > 0 || pass > 0) && <span style={{ color: '#333', margin: '0 12px', fontSize: '0.65rem' }}>│</span>}
                    <span style={{ fontSize: '0.8rem' }}>{item.icon}</span>
                    {item.segments.map((seg, si) => (
                      <span key={si} style={{
                        color: seg.color || '#8888a0',
                        fontSize: '0.72rem',
                        fontWeight: seg.fontWeight || 400,
                        fontFamily: seg.mono ? 'var(--font-mono)' : 'inherit',
                      }}>{seg.text}</span>
                    ))}
                  </span>
                ))}
              </span>
            ))}
          </div>
          <style>{`@keyframes marquee-scroll { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }`}</style>
        </div>
      )}

      <header className="app-header">
        <div className="app-logo">
          <span className="dot"></span>
          <span>Command Center</span>
          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginLeft: 6, opacity: 0.5 }}>v29.1</span>
        </div>
        <div className="header-actions">
          <span className="header-time">{formatDate(time)} — {formatTime(time)}</span>
          <button
            className="btn btn-icon"
            onClick={() => setEditMode(true)}
            title="Edit Layout"
          >
            <LayoutGrid size={16} />
          </button>
          <button className="btn btn-icon" onClick={() => setShowMarketplace(true)} title="Widget Marketplace">
            <ShoppingBag size={16} />
          </button>
          <button className="btn btn-icon" onClick={() => setShowSettings(true)} title="Settings">
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main className="dashboard">
        {msReady && activeWidgets.map(w => {
          const Component = w.component;
          const props = widgetProps[w.id] || {};
          return <Component key={w.id} {...props} />;
        })}
        {activeWidgets.length === 0 && (
          <div style={{
            gridColumn: '1 / -1', textAlign: 'center', padding: 48,
            color: 'var(--text-muted)', fontSize: '0.95rem',
          }}>
            No widgets visible. Click the grid icon above to add some.
          </div>
        )}
      </main>

      {editMode && (
        <EditModeBar
          visible={visibleWidgets}
          order={widgetOrder}
          onToggle={toggleWidget}
          onReorder={updateOrder}
          onClose={() => setEditMode(false)}
          marqueeWidgets={marqueeWidgets}
          onMarqueeToggle={toggleMarquee}
        />
      )}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showMarketplace && <WidgetMarketplace onClose={() => { setShowMarketplace(false); setVisibleWidgets(loadWidgetVisibility()); }} />}
    </div>
  );
}
