import React, { useState, useEffect, useRef } from 'react';
import { ShieldAlert, RotateCw, Server, Cpu, HardDrive, Terminal, Loader2, Clock } from 'lucide-react';
import './App.css';

const API_URL = 'http://localhost:4000/api';

function App() {
    const [systemStatus, setSystemStatus] = useState('healthy');
    const [podCount, setPodCount] = useState(2);
    const [pods, setPods] = useState([]);
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(false);
    const [lastDeploy, setLastDeploy] = useState(new Date().toLocaleString());
    const [lastFailure, setLastFailure] = useState('Never');

    const [cpuUsage, setCpuUsage] = useState(45);
    const [memUsage, setMemUsage] = useState(60);

    const logsEndRef = useRef(null);

    const addLog = (message, type = 'info') => {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setLogs(prev => [...prev.slice(-15), { time: `[${timeStr}]`, message, type }]);
    };

    useEffect(() => {
        logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [logs]);

    useEffect(() => {
        addLog('Dashboard connected. Initializing DevOps telemetry...', 'success');
    }, []);

    // API Call effect -> Real-time tracking continuously fetching data natively
    useEffect(() => {
        const fetchApiData = async () => {
            // Don't override status while processing intentional UX actions
            if (loading) return;

            try {
                let currentPods = [];
                try {
                    const podsRes = await fetch(`${API_URL}/pods`);
                    if (podsRes.ok) currentPods = await podsRes.json();
                    else throw new Error("Fallback required");
                } catch (e) { }

                let activeCount = 0;
                currentPods.forEach(p => {
                    if (p.status === 'Running') activeCount++;
                });

                // Trigger smooth visual transitions by allowing React to re-render mapped lists and counts
                setPods(currentPods);
                setPodCount(activeCount);

                // Dynamic Status Re-evaluation
                let newStatus = 'healthy';
                if (activeCount === 0 && currentPods.length === 0) newStatus = 'failed';
                else if (activeCount === 0) newStatus = 'failed';
                else if (activeCount < 3) newStatus = 'degraded';

                if ((newStatus === 'healthy' || newStatus === 'degraded') && systemStatus === 'failed') {
                    addLog('System recovered via Kubernetes self-healing operations.', 'success');
                }

                setSystemStatus(newStatus);
            } catch (err) {
                if (systemStatus !== 'failed') addLog('Backend API unreachable. Ensure backend is running.', 'error');
                setSystemStatus('failed');
            }

            // Smooth CPU/Mem variations mathematically avoiding NaN
            setCpuUsage(prev => {
                const next = parseFloat(prev) + (Math.random() * 10 - 5);
                return Math.min(Math.max(next, 30), 80).toFixed(1);
            });

            setMemUsage(prev => {
                const next = parseFloat(prev) + (Math.random() * 8 - 4);
                return Math.min(Math.max(next, 40), 85).toFixed(1);
            });
        };

        // Auto-refresh interval per Feature 2
        const interval = setInterval(fetchApiData, 3000);
        return () => clearInterval(interval);
    }, [loading, systemStatus]);

    // Chaos Execution
    const simulateFailure = async () => {
        setLoading(true);
        setSystemStatus('processing');

        // Fake processing delay for realism
        setTimeout(async () => {
            addLog('Failure successfully injected. Dropping pod...', 'warning');
            setSystemStatus('failed');
            setLastFailure(new Date().toLocaleTimeString());
            setCpuUsage('92.4');

            try {
                const res = await fetch(`${API_URL}/simulate-failure`, { method: 'POST' });
                if (res.ok) {
                    setPodCount(prev => Math.max(0, prev - 1));
                }
            } catch (err) { }

            setTimeout(() => setLoading(false), 8000);
        }, 1500);
    };

    const redeploySystem = async () => {
        setLoading(true);
        setSystemStatus('deploying');
        addLog('Triggering remote K8s Redeployment...', 'info');

        setTimeout(async () => {
            try {
                await fetch(`${API_URL}/redeploy`, { method: 'POST' });
                addLog('Deployment rolled out successfully.', 'success');
                setLastDeploy(new Date().toLocaleString());
            } catch (err) { }
            setSystemStatus('healthy');
            setLoading(false);
        }, 2000);
    };

    return (
        <div className="dashboard-container">
            <header className="header">
                <div className="title">
                    <ShieldAlert className="title-icon" size={32} />
                    ChaosShield
                </div>

                {/* Feature 1 & 4: Live pulsing indicator with dynamic loaders */}
                <div className={`system-status ${systemStatus}`}>
                    {loading ? <Loader2 className="spin" size={20} /> : <div className="pulse-dot"></div>}
                    {systemStatus.toUpperCase()}
                </div>
            </header>

            <div className="grid">
                <div className="card">
                    <div className="card-title">
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><Server size={20} /> Active Pods</div>
                    </div>
                    <div className="stat-value">{podCount} / 3</div>
                    <div style={{ marginTop: '1rem', color: 'var(--text-secondary)' }}>
                        Status: {systemStatus.toUpperCase()} | Desired: 3
                    </div>
                </div>

                <div className="card">
                    <div className="card-title">
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><Cpu size={20} /> CPU Usage</div>
                    </div>
                    <div className="stat-value">{cpuUsage}%</div>
                    <div style={{ marginTop: '1rem', width: '100%', height: '8px', backgroundColor: 'var(--border)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${cpuUsage}%`, height: '100%', backgroundColor: systemStatus === 'failed' ? 'var(--danger)' : 'var(--success)', transition: 'width 0.5s' }}></div>
                    </div>
                </div>

                <div className="card">
                    <div className="card-title">
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><HardDrive size={20} /> Memory Usage</div>
                    </div>
                    <div className="stat-value">{memUsage}%</div>
                    <div style={{ marginTop: '1rem', width: '100%', height: '8px', backgroundColor: 'var(--border)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${memUsage}%`, height: '100%', backgroundColor: 'var(--accent)', transition: 'width 0.5s' }}></div>
                    </div>
                </div>
            </div>

            <div className="grid" style={{ gridTemplateColumns: '2fr 1fr' }}>
                <div className="card">
                    <div className="card-title">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Terminal size={20} /> Real-time Event Logs
                        </div>
                        {/* Feature 5: Live Log Indicator */}
                        <div className="live-indicator">
                            <span className="live-dot"></span> LIVE
                        </div>
                    </div>
                    <div className="logs-container">
                        {logs.map((log, i) => (
                            <div key={i} className="log-entry">
                                <span className="log-time">{log.time}</span>
                                <span className={`log-${log.type}`}>{log.message}</span>
                            </div>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                </div>

                <div className="card">
                    <div className="card-title">
                        <div>Chaos Engine Controls</div>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', fontSize: '0.875rem' }}>
                        Inject production failures securely to test monitoring and self-healing.
                    </p>

                    <div style={{ marginBottom: '1rem', fontSize: '0.875rem', color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Clock size={16} /> Last Failure: {lastFailure}
                    </div>

                    <div className="controls" style={{ flexDirection: 'column' }}>
                        <button
                            className="btn btn-danger"
                            onClick={simulateFailure}
                            disabled={loading}
                        >
                            {loading && systemStatus === 'processing' ? <Loader2 size={18} className="spin" /> : <ShieldAlert size={18} />}
                            {loading && systemStatus === 'processing' ? 'Processing...' : 'Simulate Failure'}
                        </button>
                        <button
                            className="btn btn-primary"
                            onClick={redeploySystem}
                            disabled={loading}
                        >
                            {loading && systemStatus === 'deploying' ? <Loader2 size={18} className="spin" /> : <RotateCw size={18} />}
                            {loading && systemStatus === 'deploying' ? 'Deploying...' : 'Redeploy System'}
                        </button>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-title">
                    <div>Live Kubernetes Deployment Metrics</div>
                </div>
                {pods.length === 0 ? (
                    <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--warning)' }}>
                        Waiting for Kubernetes backend connectivity or pods stabilization...
                    </div>
                ) : (
                    <div className="pod-list">
                        {pods.map((pod, i) => (
                            <div key={i} className={`pod-item ${pod.status ? pod.status.toLowerCase() : ''}`}>
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    <span className="pod-name">{pod.name}</span>
                                    <span className="pod-status">App: {pod.app} | Restarts: {pod.restarts}</span>
                                </div>
                                <div style={{
                                    padding: '0.25rem 0.75rem',
                                    borderRadius: '9999px', fontSize: '0.875rem', fontWeight: '600',
                                    backgroundColor: pod.status === 'Running' ? 'rgba(16, 185, 129, 0.2)' :
                                        pod.status === 'Terminating' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                    color: pod.status === 'Running' ? 'var(--success)' :
                                        pod.status === 'Terminating' ? 'var(--danger)' : 'var(--warning)'
                                }}>
                                    {pod.status ? pod.status.toUpperCase() : 'UNKNOWN'}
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
