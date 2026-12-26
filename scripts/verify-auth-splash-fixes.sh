#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f package.json || ! -f package-lock.json ]]; then
  echo "ERROR: Run this script from the BlueSea frontend project with package.json and package-lock.json present." >&2
  exit 1
fi

echo "[1/4] Installing the exact locked dependencies..."
npm ci

echo "[2/4] Running the full TypeScript + Vite production build..."
npm run build

echo "[3/4] Running ESLint..."
npm run lint

if [[ "${1:-}" == "--android" ]]; then
  echo "[4/4] Synchronizing the verified web build into Android..."
  npx cap sync android
else
  echo "[4/4] Android sync skipped. Re-run with --android after the web checks pass."
fi

echo "SUCCESS: All requested verification steps completed."
