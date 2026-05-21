import React, { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  ShieldAlert, RotateCw, Server, Cpu, HardDrive, Terminal,
  Loader2, Clock, Activity, Wifi, WifiOff, Zap, Database,
  ArrowUpRight, ArrowDownRight, TrendingUp, Globe, AlertTriangle
} from 'lucide-react';
import './App.css';

const SOCKET_URL = 'http://localhost:4000';

// ─── Sparkline Mini-Chart Component ──────────────────────────────────────────
function Sparkline({ data, color, height = 40, width = 200, fill = true }) {
  if (!data || data.length < 2) return null;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const step = width / (data.length - 1);

  const points = data.map((val, i) => {
    const x = i * step;
    const y = height - ((val - min) / range) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(' ');

  const fillPoints = `0,${height} ${points} ${width},${height}`;

  return (
    <svg width={width} height={height} className="sparkline" viewBox={`0 0 ${width} ${height}`}>
      {fill && (
        <defs>
          <linearGradient id={`grad-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.3" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
      )}
      {fill && <polygon points={fillPoints} fill={`url(#grad-${color.replace('#', '')})`} />}
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Glow dot on last point */}
      {data.length > 0 && (() => {
        const lastX = (data.length - 1) * step;
        const lastY = height - ((data[data.length - 1] - min) / range) * (height - 4) - 2;
        return <circle cx={lastX} cy={lastY} r="3" fill={color} className="sparkline-dot" />;
      })()}
    </svg>
  );
}

// ─── Metric Card Component ───────────────────────────────────────────────────
function MetricCard({ icon: Icon, title, value, unit, subtitle, color, history, trend }) {
  const trendUp = trend > 0;
  return (
    <div className="card metric-card">
      <div className="card-title">
        <div className="card-title-left"><Icon size={18} />{title}</div>
        {trend !== undefined && (
          <div className={`trend ${trendUp ? 'trend-up' : 'trend-down'}`}>
            {trendUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
            {Math.abs(trend).toFixed(1)}%
          </div>
        )}
      </div>
      <div className="stat-value" style={{ color }}>{value}<span className="stat-unit">{unit}</span></div>
      {history && <Sparkline data={history.slice(-30)} color={color} width={260} height={45} />}
      {subtitle && <div className="card-subtitle">{subtitle}</div>}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────
function App() {
  const [connected, setConnected] = useState(false);
  const [systemStatus, setSystemStatus] = useState('healthy');
  const [pods, setPods] = useState([]);
  const [podCount, setPodCount] = useState(0);
  const [desiredPods, setDesiredPods] = useState(3);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [lastFailure, setLastFailure] = useState('Never');

  const [metrics, setMetrics] = useState({
    cpu: 0, memory: 0, network: { in: 0, out: 0 }, disk: 0, latency: 0, requestsPerSec: 0,
  });
  const [system, setSystem] = useState({
    uptime: 0, totalRequests: 0, totalErrors: 0, chaosEventsTriggered: 0, selfHealingCount: 0,
  });
  const [history, setHistory] = useState({
    cpu: [], memory: [], latency: [], requestsPerSec: [], networkIn: [], networkOut: [],
  });

  const socketRef = useRef(null);
  const logsEndRef = useRef(null);

  const addLog = useCallback((message, type = 'info', time = null) => {
    const timeStr = time || `[${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}]`;
    setLogs(prev => [...prev.slice(-30), { time: timeStr, message, type, id: Date.now() + Math.random() }]);
  }, []);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // ─── WebSocket Connection ──────────────────────────────────────────────────
  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: Infinity,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      addLog('WebSocket connection established. Real-time telemetry active.', 'success');
    });

    socket.on('disconnect', () => {
      setConnected(false);
      addLog('WebSocket disconnected. Attempting reconnection...', 'error');
    });

    socket.on('initial-state', (data) => {
      setSystem(data.system);
      setMetrics(data.metrics);
      setHistory(data.history);
      setPods(data.pods.list);
      setPodCount(data.pods.running);
      setDesiredPods(data.pods.desired);
      setSystemStatus(data.system.status);
    });

    socket.on('realtime-update', (data) => {
      setSystem(data.system);
      setMetrics(data.metrics);
      setHistory(data.history);
      setPods(data.pods.list);
      setPodCount(data.pods.running);
      setDesiredPods(data.pods.desired);
      setSystemStatus(data.system.status);
    });

    socket.on('log', (logData) => {
      addLog(logData.message, logData.type, logData.time);
    });

    return () => {
      socket.disconnect();
    };
  }, [addLog]);

  // ─── Format uptime ────────────────────────────────────────────────────────
  const formatUptime = (seconds) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h}h ${m}m ${s}s`;
  };

  // ─── Format large numbers ─────────────────────────────────────────────────
  const formatNumber = (num) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };

  // ─── Chaos Execution ──────────────────────────────────────────────────────
  const simulateFailure = async () => {
    setLoading(true);
    addLog('🔥 Initiating Chaos Engineering sequence...', 'warning');
    setLastFailure(new Date().toLocaleTimeString());

    try {
      await fetch(`${SOCKET_URL}/api/simulate-failure`, { method: 'POST' });
    } catch (err) {
      addLog('Failed to reach Chaos Engine endpoint.', 'error');
    }

    setTimeout(() => setLoading(false), 10000);
  };

  const redeploySystem = async () => {
    setLoading(true);
    addLog('🚀 Initiating rolling deployment restart...', 'info');

    try {
      await fetch(`${SOCKET_URL}/api/redeploy`, { method: 'POST' });
    } catch (err) {
      addLog('Redeploy request failed.', 'error');
    }

    setTimeout(() => setLoading(false), 4000);
  };

  // ─── Compute trends ───────────────────────────────────────────────────────
  const computeTrend = (hist) => {
    if (!hist || hist.length < 10) return 0;
    const recent = hist.slice(-5).reduce((a, b) => a + b, 0) / 5;
    const older = hist.slice(-10, -5).reduce((a, b) => a + b, 0) / 5;
    return older === 0 ? 0 : ((recent - older) / older) * 100;
  };

  // ─── Status info ───────────────────────────────────────────────────────────
  const statusConfig = {
    healthy: { label: 'HEALTHY', color: 'var(--success)' },
    degraded: { label: 'DEGRADED', color: 'var(--warning)' },
    failed: { label: 'CRITICAL', color: 'var(--danger)' },
    processing: { label: 'INJECTING', color: 'var(--accent)' },
    deploying: { label: 'DEPLOYING', color: 'var(--accent)' },
  };

  const currentStatus = statusConfig[systemStatus] || statusConfig.healthy;

  return (
    <div className="dashboard-container">
      {/* ─── Header ─────────────────────────────────────────────────────── */}
      <header className="header">
        <div className="title">
          <ShieldAlert className="title-icon" size={32} />
          <span>ChaosShield</span>
          <span className="title-tag">REAL-TIME</span>
        </div>
        <div className="header-right">
          <div className={`connection-badge ${connected ? 'connected' : 'disconnected'}`}>
            {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {connected ? 'LIVE' : 'OFFLINE'}
          </div>
          <div className={`system-status ${systemStatus}`}>
            {loading ? <Loader2 className="spin" size={18} /> : <div className="pulse-dot"></div>}
            {currentStatus.label}
          </div>
        </div>
      </header>

      {/* ─── System Overview Bar ────────────────────────────────────────── */}
      <div className="overview-bar">
        <div className="overview-item">
          <Clock size={14} />
          <span className="overview-label">Uptime</span>
          <span className="overview-value">{formatUptime(system.uptime)}</span>
        </div>
        <div className="overview-divider" />
        <div className="overview-item">
          <TrendingUp size={14} />
          <span className="overview-label">Total Requests</span>
          <span className="overview-value">{formatNumber(system.totalRequests)}</span>
        </div>
        <div className="overview-divider" />
        <div className="overview-item">
          <Zap size={14} />
          <span className="overview-label">Chaos Events</span>
          <span className="overview-value chaos">{system.chaosEventsTriggered}</span>
        </div>
        <div className="overview-divider" />
        <div className="overview-item">
          <Activity size={14} />
          <span className="overview-label">Self-Healed</span>
          <span className="overview-value healed">{system.selfHealingCount}</span>
        </div>
        <div className="overview-divider" />
        <div className="overview-item">
          <Globe size={14} />
          <span className="overview-label">Latency</span>
          <span className="overview-value">{metrics.latency.toFixed(0)}ms</span>
        </div>
      </div>

      {/* ─── Metrics Grid ───────────────────────────────────────────────── */}
      <div className="metrics-grid">
        <MetricCard
          icon={Cpu}
          title="CPU Usage"
          value={metrics.cpu.toFixed(1)}
          unit="%"
          color={metrics.cpu > 80 ? 'var(--danger)' : metrics.cpu > 60 ? 'var(--warning)' : 'var(--success)'}
          history={history.cpu}
          trend={computeTrend(history.cpu)}
          subtitle={`${metrics.requestsPerSec.toFixed(0)} req/s`}
        />
        <MetricCard
          icon={HardDrive}
          title="Memory"
          value={metrics.memory.toFixed(1)}
          unit="%"
          color={metrics.memory > 85 ? 'var(--danger)' : metrics.memory > 70 ? 'var(--warning)' : 'var(--accent)'}
          history={history.memory}
          trend={computeTrend(history.memory)}
          subtitle={`Disk: ${metrics.disk.toFixed(1)}%`}
        />
        <MetricCard
          icon={Activity}
          title="Latency"
          value={metrics.latency.toFixed(0)}
          unit="ms"
          color={metrics.latency > 200 ? 'var(--danger)' : metrics.latency > 100 ? 'var(--warning)' : 'var(--teal)'}
          history={history.latency}
          trend={computeTrend(history.latency)}
          subtitle="p99 response time"
        />
        <MetricCard
          icon={Server}
          title="Active Pods"
          value={podCount}
          unit={` / ${desiredPods}`}
          color={podCount < desiredPods ? 'var(--warning)' : 'var(--success)'}
          subtitle={`${system.totalErrors} total errors`}
        />
      </div>

      {/* ─── Bottom Grid: Logs + Controls + Pods ────────────────────────── */}
      <div className="bottom-grid">
        {/* Event Logs */}
        <div className="card logs-card">
          <div className="card-title">
            <div className="card-title-left"><Terminal size={18} />Event Stream</div>
            <div className="live-indicator">
              <span className="live-dot"></span> LIVE
            </div>
          </div>
          <div className="logs-container">
            {logs.map((log) => (
              <div key={log.id} className="log-entry">
                <span className="log-time">{log.time}</span>
                <span className={`log-${log.type}`}>{log.message}</span>
              </div>
            ))}
            <div ref={logsEndRef} />
          </div>
        </div>

        {/* Chaos Controls */}
        <div className="card controls-card">
          <div className="card-title">
            <div className="card-title-left"><AlertTriangle size={18} />Chaos Engine</div>
          </div>
          <p className="controls-description">
            Inject production failures to test self-healing and observability.
          </p>

          <div className="controls-stats">
            <div className="controls-stat">
              <Clock size={14} />
              <span>Last Failure</span>
              <strong>{lastFailure}</strong>
            </div>
            <div className="controls-stat">
              <Zap size={14} />
              <span>Events Fired</span>
              <strong>{system.chaosEventsTriggered}</strong>
            </div>
            <div className="controls-stat">
              <Activity size={14} />
              <span>Recoveries</span>
              <strong>{system.selfHealingCount}</strong>
            </div>
          </div>

          <div className="controls-buttons">
            <button
              className="btn btn-danger"
              onClick={simulateFailure}
              disabled={loading}
              id="btn-simulate-failure"
            >
              {loading && systemStatus === 'failed' ? <Loader2 size={18} className="spin" /> : <ShieldAlert size={18} />}
              {loading ? 'Injecting...' : 'Simulate Failure'}
            </button>
            <button
              className="btn btn-primary"
              onClick={redeploySystem}
              disabled={loading}
              id="btn-redeploy"
            >
              {loading && systemStatus === 'deploying' ? <Loader2 size={18} className="spin" /> : <RotateCw size={18} />}
              {loading && systemStatus === 'deploying' ? 'Deploying...' : 'Redeploy System'}
            </button>
          </div>
        </div>
      </div>

      {/* ─── Pod Detail Grid ────────────────────────────────────────────── */}
      <div className="card pods-card">
        <div className="card-title">
          <div className="card-title-left"><Database size={18} />Kubernetes Pod Telemetry</div>
          <div className="pod-count-badge">{podCount} / {desiredPods} Running</div>
        </div>
        {pods.length === 0 ? (
          <div className="pods-empty">
            <Loader2 size={24} className="spin" />
            <span>Waiting for pod data...</span>
          </div>
        ) : (
          <div className="pod-grid">
            {pods.map((pod, i) => (
              <div key={i} className={`pod-item ${pod.status ? pod.status.toLowerCase() : ''}`}>
                <div className="pod-header">
                  <span className="pod-name">{pod.name}</span>
                  <span className={`pod-badge ${pod.status?.toLowerCase()}`}>
                    {pod.status === 'Running' && <span className="pod-badge-dot running" />}
                    {pod.status === 'Terminating' && <span className="pod-badge-dot terminating" />}
                    {(pod.status === 'ContainerCreating' || pod.status === 'Pending') && <Loader2 size={10} className="spin" />}
                    {pod.status?.toUpperCase()}
                  </span>
                </div>
                <div className="pod-details">
                  <div className="pod-detail"><span>App</span><strong>{pod.app}</strong></div>
                  <div className="pod-detail"><span>CPU</span><strong>{pod.cpu}</strong></div>
                  <div className="pod-detail"><span>Memory</span><strong>{pod.memory}</strong></div>
                  <div className="pod-detail"><span>Restarts</span><strong>{pod.restarts}</strong></div>
                  <div className="pod-detail"><span>Node</span><strong>{pod.node}</strong></div>
                  <div className="pod-detail"><span>Age</span><strong>{pod.age}</strong></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
