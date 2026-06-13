#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")" && pwd)}"
cd "$APP_DIR"

python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

if [ -f .env ]; then
  set -a
  source .env
  set +a
fi

exec uvicorn src.api:app --host 0.0.0.0 --port "${PORT:-8000}" --workers "${WORKERS:-2}"
