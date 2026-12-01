# Agent Installation Guide

For OpenAI Codex, Antigravity, or any local coding agent.

1. Verify `Node.js >= 20` is available (`node -v`).
2. Clone or download this repository, then run:
   - Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File ./install.ps1`
   - macOS / Linux: `sh ./install.sh`
3. Optionally install `ripgrep` (`rg`) for faster code search:
   - Windows: `winget install BurntSushi.ripgrep.MSVC`
   - macOS: `brew install ripgrep`
   - Ubuntu / Debian: `sudo apt-get install ripgrep`
4. Run `node ./plugins/codex-turbo/scripts/optimizer.mjs status` to inspect disk usage and `ripgrep` readiness.
5. Do not delete user source files or uncommitted worktrees; use `clean --dry-run` first.
