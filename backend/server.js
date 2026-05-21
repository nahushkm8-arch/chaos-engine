const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.use(cors());
app.use(express.json());

// ─── Metrics Simulation Engine ───────────────────────────────────────────────
// Realistic, smoothly-varying server-side metrics with time-series history

const METRIC_HISTORY_SIZE = 60; // 60 data points = ~2 minutes at 2s intervals

let systemState = {
  status: 'healthy',
  uptime: 0,
  startTime: Date.now(),
  totalRequests: Math.floor(Math.random() * 5000) + 1000,
  totalErrors: Math.floor(Math.random() * 50),
  chaosEventsTriggered: 0,
  selfHealingCount: 0,
};

let metricsState = {
  cpu: 42,
  memory: 58,
  network: { in: 12.5, out: 8.3 },
  disk: 34,
  latency: 45, // ms
  requestsPerSec: 120,
};

let metricsHistory = {
  cpu: [],
  memory: [],
  latency: [],
  requestsPerSec: [],
  networkIn: [],
  networkOut: [],
};

// Initialize history with smooth data
for (let i = 0; i < METRIC_HISTORY_SIZE; i++) {
  const t = i / METRIC_HISTORY_SIZE;
  metricsHistory.cpu.push(40 + Math.sin(t * Math.PI * 4) * 10 + Math.random() * 5);
  metricsHistory.memory.push(55 + Math.sin(t * Math.PI * 2) * 8 + Math.random() * 3);
  metricsHistory.latency.push(40 + Math.sin(t * Math.PI * 3) * 15 + Math.random() * 10);
  metricsHistory.requestsPerSec.push(100 + Math.sin(t * Math.PI * 5) * 40 + Math.random() * 20);
  metricsHistory.networkIn.push(10 + Math.sin(t * Math.PI * 2) * 5 + Math.random() * 3);
  metricsHistory.networkOut.push(7 + Math.sin(t * Math.PI * 3) * 4 + Math.random() * 2);
}

// Smoothly evolve a metric with momentum + noise + drift
function evolveMetric(current, min, max, volatility = 0.3, drift = 0) {
  const noise = (Math.random() - 0.5) * 2 * volatility;
  const mean = (min + max) / 2;
  const meanReversion = (mean - current) * 0.02; // gently pull toward center
  const next = current + noise + drift + meanReversion;
  return Math.min(max, Math.max(min, parseFloat(next.toFixed(1))));
}

function updateMetrics() {
  const isChaos = systemState.status === 'failed' || systemState.status === 'degraded';

  metricsState.cpu = evolveMetric(
    metricsState.cpu,
    isChaos ? 65 : 25, isChaos ? 98 : 75,
    isChaos ? 2 : 0.8
  );
  metricsState.memory = evolveMetric(
    metricsState.memory,
    isChaos ? 70 : 40, isChaos ? 95 : 78,
    isChaos ? 1.5 : 0.5
  );
  metricsState.network.in = evolveMetric(metricsState.network.in, 5, 45, 1.2);
  metricsState.network.out = evolveMetric(metricsState.network.out, 3, 30, 0.9);
  metricsState.disk = evolveMetric(metricsState.disk, 28, 55, 0.1);
  metricsState.latency = evolveMetric(
    metricsState.latency,
    isChaos ? 150 : 20, isChaos ? 500 : 80,
    isChaos ? 15 : 3
  );
  metricsState.requestsPerSec = evolveMetric(
    metricsState.requestsPerSec,
    isChaos ? 20 : 80, isChaos ? 60 : 200,
    isChaos ? 5 : 8
  );

  systemState.totalRequests += Math.floor(metricsState.requestsPerSec * 2); // 2s interval
  systemState.uptime = Math.floor((Date.now() - systemState.startTime) / 1000);

  // Push to history (FIFO)
  metricsHistory.cpu.push(metricsState.cpu);
  metricsHistory.memory.push(metricsState.memory);
  metricsHistory.latency.push(metricsState.latency);
  metricsHistory.requestsPerSec.push(metricsState.requestsPerSec);
  metricsHistory.networkIn.push(metricsState.network.in);
  metricsHistory.networkOut.push(metricsState.network.out);

  // Trim to size
  Object.keys(metricsHistory).forEach(key => {
    if (metricsHistory[key].length > METRIC_HISTORY_SIZE) {
      metricsHistory[key] = metricsHistory[key].slice(-METRIC_HISTORY_SIZE);
    }
  });
}

// ─── Pod Simulation ──────────────────────────────────────────────────────────

let mockPods = [
  { name: 'frontend-deploy-7b98f', status: 'Running', restarts: 0, app: 'chaos-shield-frontend', cpu: '12m', memory: '64Mi', age: '4h23m', node: 'node-1' },
  { name: 'backend-deploy-4k2xd', status: 'Running', restarts: 1, app: 'chaos-shield-backend', cpu: '28m', memory: '128Mi', age: '4h23m', node: 'node-1' },
  { name: 'redis-cache-x9p2s', status: 'Running', restarts: 0, app: 'redis-cache', cpu: '8m', memory: '32Mi', age: '4h22m', node: 'node-2' },
];

const DESIRED_PODS = 3;
let podIdCounter = 1;

function generatePodName(app) {
  const suffix = Math.random().toString(36).substring(2, 7);
  return `${app}-${suffix}`;
}

// ─── K8s fallback logic ──────────────────────────────────────────────────────

async function runKubectl(cmd) {
  try {
    const { stdout } = await execPromise(cmd);
    return stdout;
  } catch (error) {
    throw error;
  }
}

async function getRealPods() {
  try {
    const stdout = await runKubectl('kubectl get pods -o json');
    const data = JSON.parse(stdout);
    if (data.items && data.items.length > 0) {
      return data.items.map(pod => ({
        name: pod.metadata.name,
        status: pod.metadata.deletionTimestamp ? 'Terminating' : pod.status.phase,
        restarts: pod.status.containerStatuses?.[0]?.restartCount || 0,
        app: pod.metadata.labels?.app || 'unknown',
        cpu: `${Math.floor(Math.random() * 50)}m`,
        memory: `${Math.floor(Math.random() * 200)}Mi`,
        age: '—',
        node: pod.spec.nodeName || 'unknown',
      }));
    }
  } catch { }
  return null; // Use mock fallback
}

// ─── Event Log Broadcasting ──────────────────────────────────────────────────

function broadcastLog(message, type = 'info') {
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  io.emit('log', { time: `[${timeStr}]`, message, type, timestamp: Date.now() });
}

// ─── Real-time Data Push (every 2 seconds) ───────────────────────────────────

let tickCounter = 0;

async function pushRealtimeData() {
  updateMetrics();
  tickCounter++;

  // Try real K8s, fall back to mock
  const realPods = await getRealPods();
  const currentPods = realPods || mockPods;

  const runningPods = currentPods.filter(p => p.status === 'Running').length;

  // Dynamic status evaluation
  let computedStatus = systemState.status;
  if (systemState.status !== 'processing' && systemState.status !== 'deploying') {
    if (runningPods === 0) computedStatus = 'failed';
    else if (runningPods < DESIRED_PODS) computedStatus = 'degraded';
    else computedStatus = 'healthy';
    systemState.status = computedStatus;
  }

  // Emit comprehensive real-time payload
  io.emit('realtime-update', {
    system: {
      status: systemState.status,
      uptime: systemState.uptime,
      totalRequests: systemState.totalRequests,
      totalErrors: systemState.totalErrors,
      chaosEventsTriggered: systemState.chaosEventsTriggered,
      selfHealingCount: systemState.selfHealingCount,
    },
    metrics: {
      cpu: metricsState.cpu,
      memory: metricsState.memory,
      network: metricsState.network,
      disk: metricsState.disk,
      latency: metricsState.latency,
      requestsPerSec: metricsState.requestsPerSec,
    },
    history: metricsHistory,
    pods: {
      list: currentPods,
      running: runningPods,
      desired: DESIRED_PODS,
    },
    timestamp: Date.now(),
  });

  // Periodic ambient logs
  if (tickCounter % 5 === 0) {
    const ambientLogs = [
      'Health check passed on all endpoints.',
      `Prometheus scrape completed. ${metricsState.requestsPerSec.toFixed(0)} req/s recorded.`,
      'TLS certificate validation: OK.',
      `Network throughput: ${metricsState.network.in.toFixed(1)} MB/s in, ${metricsState.network.out.toFixed(1)} MB/s out.`,
      `Pod resource utilization within threshold. CPU: ${metricsState.cpu.toFixed(1)}%.`,
      'Liveness and readiness probes: all passing.',
      `Disk usage: ${metricsState.disk.toFixed(1)}%. No action required.`,
      `Active connections: ${Math.floor(metricsState.requestsPerSec * 1.3)}.`,
    ];
    broadcastLog(ambientLogs[Math.floor(Math.random() * ambientLogs.length)], 'info');
  }
}

// Start real-time push loop
const PUSH_INTERVAL = 2000;
setInterval(pushRealtimeData, PUSH_INTERVAL);

// ─── Socket.IO Connection ────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log(`✅ Client connected: ${socket.id}`);
  broadcastLog(`Dashboard client connected (${socket.id.substring(0, 6)}...)`, 'success');

  // Send initial full state on connect
  socket.emit('initial-state', {
    system: systemState,
    metrics: metricsState,
    history: metricsHistory,
    pods: { list: mockPods, running: mockPods.filter(p => p.status === 'Running').length, desired: DESIRED_PODS },
  });

  socket.on('disconnect', () => {
    console.log(`❌ Client disconnected: ${socket.id}`);
  });
});

// ─── REST API (kept for compatibility) ───────────────────────────────────────

// 1. GET /api/status
app.get('/api/status', async (req, res) => {
  try {
    const stdout = await runKubectl('kubectl get pods -o json');
    const data = JSON.parse(stdout);

    let podsCount = 0;
    if (data.items && data.items.length > 0) {
      data.items.forEach(p => {
        if (p.status.phase === 'Running') podsCount++;
      });
      return res.json({ status: 'healthy', pods: podsCount, desired: 3 });
    }
  } catch (e) {
    // Silently continue to fallback
  }

  // FALLBACK FOR DEMO (If K8s fails or no pods)
  const running = mockPods.filter(p => p.status === 'Running').length;
  res.json({
    status: systemState.status,
    pods: running,
    desired: DESIRED_PODS
  });
});

// 2. GET /api/pods
app.get('/api/pods', async (req, res) => {
  try {
    const stdout = await runKubectl('kubectl get pods -o json');
    const data = JSON.parse(stdout);

    if (data.items && data.items.length > 0) {
      const parsedPods = data.items.map(pod => ({
        name: pod.metadata.name,
        status: pod.metadata.deletionTimestamp ? 'Terminating' : pod.status.phase,
        restarts: pod.status.containerStatuses && pod.status.containerStatuses.length > 0 ? pod.status.containerStatuses[0].restartCount : 0,
        app: pod.metadata.labels ? pod.metadata.labels.app : 'unknown'
      }));
      return res.json(parsedPods);
    }
  } catch (error) {
    // Silently continue to fallback
  }

  // FALLBACK FOR DEMO
  res.json(mockPods);
});

// 3. POST /api/simulate-failure
app.post('/api/simulate-failure', async (req, res) => {
  let simulatedSuccessfully = false;

  try {
    const stdout = await runKubectl('kubectl get pods -o json');
    const data = JSON.parse(stdout);
    const validPods = data.items.filter(p => !p.metadata.deletionTimestamp);

    if (validPods.length > 0) {
      const randomPod = validPods[Math.floor(Math.random() * validPods.length)];
      await runKubectl(`kubectl delete pod ${randomPod.metadata.name}`);
      simulatedSuccessfully = true;
      broadcastLog(`🔥 Pod ${randomPod.metadata.name} terminated via Chaos Engine.`, 'error');
      return res.json({ message: 'Pod deleted successfully', pod: randomPod.metadata.name });
    }
  } catch (error) {
    // Silently continue to fallback
  }

  // FALLBACK FOR DEMO
  if (!simulatedSuccessfully) {
    systemState.chaosEventsTriggered++;
    const targetPodIndex = Math.floor(Math.random() * mockPods.length);
    const targetPod = mockPods[targetPodIndex];
    const killedName = targetPod.name;

    broadcastLog(`🔥 Chaos Engine targeting pod: ${killedName}`, 'error');

    // Phase 1: Mark as Terminating
    mockPods[targetPodIndex] = { ...targetPod, status: 'Terminating' };
    systemState.status = 'degraded';
    broadcastLog(`Pod ${killedName} entering Terminating state...`, 'warning');

    // Phase 2: Remove the pod after 3s
    setTimeout(() => {
      mockPods.splice(targetPodIndex, 1);
      systemState.status = 'failed';
      broadcastLog(`Pod ${killedName} removed from cluster.`, 'error');
    }, 3000);

    // Phase 3: K8s self-healing - spin up replacement after 6s
    setTimeout(() => {
      const newPodName = generatePodName(targetPod.app);
      const healingPod = {
        ...targetPod,
        name: newPodName,
        status: 'ContainerCreating',
        restarts: 0,
        cpu: '0m',
        memory: '0Mi',
        age: '0s',
      };
      mockPods.push(healingPod);
      systemState.status = 'degraded';
      broadcastLog(`⚡ Self-healing detected. Scheduling replacement pod: ${newPodName}`, 'warning');

      // Phase 4: Pod becomes Running after 4 more seconds
      setTimeout(() => {
        const idx = mockPods.findIndex(p => p.name === newPodName);
        if (idx !== -1) {
          mockPods[idx] = { ...mockPods[idx], status: 'Running', cpu: `${Math.floor(Math.random() * 30)}m`, memory: `${Math.floor(Math.random() * 128)}Mi` };
          systemState.status = 'healthy';
          systemState.selfHealingCount++;
          broadcastLog(`✅ Pod ${newPodName} is Running. Self-healing complete.`, 'success');
        }
      }, 4000);
    }, 6000);

    res.json({ message: 'Pod deletion triggered', pod: killedName });
  }
});

// 4. POST /api/redeploy
app.post('/api/redeploy', async (req, res) => {
  try {
    await runKubectl('kubectl rollout restart deployment chaos-shield-frontend');
    broadcastLog('Deployment rollout completed successfully.', 'success');
    return res.json({ message: 'Redeployed successfully' });
  } catch (error) {
    // Fallback Mock
    broadcastLog('Rolling restart initiated across all deployments...', 'info');
    systemState.status = 'deploying';

    setTimeout(() => {
      systemState.status = 'healthy';
      broadcastLog('✅ All pods restarted and healthy.', 'success');
    }, 3000);

    res.json({ message: 'Redeployed successfully' });
  }
});

// 5. GET /api/metrics (Prometheus-compatible endpoint)
app.get('/metrics', (req, res) => {
  res.set('Content-Type', 'text/plain');
  res.send(`
# HELP chaos_shield_cpu_usage Current CPU usage percentage
# TYPE chaos_shield_cpu_usage gauge
chaos_shield_cpu_usage ${metricsState.cpu}

# HELP chaos_shield_memory_usage Current memory usage percentage
# TYPE chaos_shield_memory_usage gauge
chaos_shield_memory_usage ${metricsState.memory}

# HELP chaos_shield_requests_total Total requests processed
# TYPE chaos_shield_requests_total counter
chaos_shield_requests_total ${systemState.totalRequests}

# HELP chaos_shield_pods_running Number of running pods
# TYPE chaos_shield_pods_running gauge
chaos_shield_pods_running ${mockPods.filter(p => p.status === 'Running').length}

# HELP chaos_shield_chaos_events_total Total chaos events triggered
# TYPE chaos_shield_chaos_events_total counter
chaos_shield_chaos_events_total ${systemState.chaosEventsTriggered}

# HELP chaos_shield_self_healing_total Total self-healing recoveries
# TYPE chaos_shield_self_healing_total counter
chaos_shield_self_healing_total ${systemState.selfHealingCount}

# HELP chaos_shield_latency_ms Current request latency in milliseconds
# TYPE chaos_shield_latency_ms gauge
chaos_shield_latency_ms ${metricsState.latency}
  `.trim());
});

const PORT = 4000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 ChaosShield Backend (WebSocket + REST) running on port ${PORT}`);
});
