#!/usr/bin/env bash
# dev.sh — local development for project-status-portal
#
# Default: start the Vite dev server (connects to deployed AWS backend).
# Deploy infra first: cd apps/infra && npx cdk deploy --all
# Then configure env:  ./scripts/setup-env.sh
#
# Usage:
#   ./dev.sh              — start frontend dev server (default)
#   ./dev.sh web          — same as above
#   ./dev.sh backend-agents    — run agents test suite with coverage
#   ./dev.sh backend-functions — run functions test suite with coverage
#   ./dev.sh frontend     — run frontend unit tests with coverage
#   ./dev.sh e2e          — build e2e bundle and run Playwright specs
#   ./dev.sh all          — run all test suites

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "${1:-web}" in
  web)
    WEB_DIR="$SCRIPT_DIR/apps/web"
    if [[ ! -d "$WEB_DIR/node_modules" ]]; then
      echo "📦  Installing frontend dependencies..."
      (cd "$WEB_DIR" && npm install)
    fi
    if [[ ! -f "$WEB_DIR/.env" ]]; then
      echo "⚠️   No .env found — run ./scripts/setup-env.sh after deploying infra"
      cp "$WEB_DIR/.env.example" "$WEB_DIR/.env" 2>/dev/null || true
    fi
    echo "🚀  Starting web UI on http://localhost:3000"
    echo "    (connects to deployed AWS — run ./scripts/setup-env.sh if env is missing)"
    echo ""
    (cd "$WEB_DIR" && npm run dev)
    ;;
  backend-agents)
    cd "$SCRIPT_DIR/apps/agents"
    uv run pytest tests/ --cov=. --cov-report=term-missing -q
    ;;
  backend-functions)
    cd "$SCRIPT_DIR/apps/functions"
    uv run pytest tests/ --cov=. --cov-report=term-missing -q
    ;;
  frontend)
    cd "$SCRIPT_DIR/apps/web"
    npm run test:coverage
    ;;
  e2e)
    cd "$SCRIPT_DIR/apps/web"
    npm run build:e2e
    npm run test:e2e
    ;;
  all)
    "$0" backend-agents
    "$0" backend-functions
    "$0" frontend
    ;;
  *)
    echo "Usage: $0 {web|backend-agents|backend-functions|frontend|e2e|all}"
    exit 1
    ;;
esac
