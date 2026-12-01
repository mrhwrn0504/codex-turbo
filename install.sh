#!/usr/bin/env sh
set -eu

CMD="${1:-install}"
if [ "$#" -gt 0 ]; then shift; fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js >= 20 is required. Install it from https://nodejs.org/" >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js >= 20 is required (found $(node -v))." >&2
  exit 1
fi

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" 2>/dev/null && pwd || true)"
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/plugins/codex-turbo/scripts/install.mjs" ]; then
  exec node "$SCRIPT_DIR/plugins/codex-turbo/scripts/install.mjs" "$CMD" "$@"
fi

REPO_URL="${CODEX_TURBO_REPO:-https://github.com/mrhwrn0504/codex-turbo.git}"
if ! command -v git >/dev/null 2>&1; then
  echo "Error: git is required for remote installation." >&2
  exit 1
fi

TMP_CLONE="$(mktemp -d)"
trap 'rm -rf "$TMP_CLONE"' EXIT
git clone --depth 1 -- "$REPO_URL" "$TMP_CLONE"
exec node "$TMP_CLONE/plugins/codex-turbo/scripts/install.mjs" "$CMD" "$@"
