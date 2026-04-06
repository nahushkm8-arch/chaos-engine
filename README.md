# ChaosShield 🛡️💥

**ChaosShield** is an interactive DevOps Dashboard that demonstrates self-healing capabilities and failure injection (Chaos Engineering) in a Kubernetes cluster.

## 🚀 Features

- **Full CI/CD Automation:** Automated testing, Docker image builds, and deployment to Kubernetes using GitHub Actions.
- **Containerized Microservices:** Frontend (React/Vite) and Backend (Node.js/Express) packaged as lightweight Docker images.
- **Kubernetes Orchestration:** Deployments and Services for scaling and orchestrating pods.
- **Self-Healing:** Kubernetes automatically replaces crashed or deleted pods to maintain the desired state.
- **Chaos Engineering Engine:** Programmatically delete pods via the dashboard to simulate production failures.
- **Observability:** Prometheus metrics integration in the backend API.

## 📁 System Architecture

```text
chaos-shield/
├── frontend/             # React (Vite) Web Dashboard (Port 3000 -> 80)
├── backend/              # Node.js + Express API (Port 4000)
├── k8s/                  # Kubernetes Configuration Files
│   ├── rbac.yaml         # ServiceAccounts & Roles for K8s API access
│   ├── backend.yaml      # Backend Deployment & Service
│   └── frontend.yaml     # Frontend Deployment & Service
└── .github/workflows/    # CI/CD Pipeline Configuration
```

## 🛠️ Local Development

### Prerequisites
- Node.js (v18+)
- Docker
- Minikube or Docker Desktop (with Kubernetes enabled)
- `kubectl` configured

### 1. Run Locally (Without Kubernetes)
This is useful for making UI/API changes quickly.

**Backend:**
```bash
cd backend
npm install
npm start
# Runs on http://localhost:4000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
# Runs on http://localhost:3000
```

### 2. Run with Docker Compose (Optional)
You can optionally create a docker-compose to run them together.

### 3. Deploy to Kubernetes (Minikube Example)

1. Start Minikube:
```bash
minikube start
```

2. Point your Docker daemon to Minikube's Docker daemon:
```bash
eval $(minikube docker-env)
```

3. Build the Docker images locally:
```bash
cd backend
docker build -t nahush/chaos-shield-backend:latest .
cd ../frontend
docker build -t nahush/chaos-shield-frontend:latest .
cd ..
```

4. Apply the Kubernetes resources:
```bash
kubectl apply -f k8s/rbac.yaml
kubectl apply -f k8s/backend.yaml
kubectl apply -f k8s/frontend.yaml
```

5. Access the applications:
```bash
# Optional: Minikube tunnel for NodePort or external IP
minikube service chaos-shield-frontend
```

## 💣 Chaos Engineering Demo

1. Open the dashboard.
2. Wait for the "System Healthy" status.
3. Click **"Simulate Failure (Kill Pod)"**.
4. The backend will randomly select and delete a pod.
5. Watch the dashboard as:
   - System turns red ("System Degraded")
   - A pod enters `Terminating` status
   - Kubernetes spins up a new pod (`ContainerCreating` / `Pending`)
   - The system returns to green ("System Healthy")

## 📊 Monitoring (Prometheus & Grafana)

The backend exposes metrics at `http://backend-ip:4000/metrics`.
To monitor this:
1. Install Prometheus using Helm.
2. Add a `ServiceMonitor` or scrape config targeting the `chaos-shield-backend` service.
3. Install Grafana and connect Prometheus as a data source to visualize `chaos_shield_requests_total`.
