#!/usr/bin/env bash
# Setup local development environment
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$SCRIPT_DIR/.."

echo "Setting up Python environments..."
cd "$ROOT/apps/agents" && uv sync
cd "$ROOT/apps/functions" && uv sync 2>/dev/null || true

echo "Setting up frontend..."
cd "$ROOT/apps/web" && npm install

echo "Installing Playwright browsers..."
cd "$ROOT/apps/web" && npx playwright install chromium --with-deps

echo ""
echo "Setup complete. Copy .env.local.example to .env.local and fill in values."
echo "  cp apps/web/.env.local.example apps/web/.env.local"
