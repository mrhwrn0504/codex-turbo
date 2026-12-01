---
name: runtime-optimizer
description: Diagnose and optimize OpenAI Codex runtime memory, disk bloat (worktree Cargo target / node_modules, stale caches, oversized sessions), ripgrep readiness, and config.toml reasoning/memories tuning.
---

# Codex Runtime & Disk Optimizer

Run the bundled cross-platform Node.js optimizer (`scripts/optimizer.mjs` inside the `codex-turbo` plugin directory) to inspect and safely optimize Codex without touching user source code.

## Commands

Run all commands from the `codex-turbo` plugin root (or pass `--codex-home <path>`):

1. **Inspect runtime disk usage, `ripgrep` readiness, and cleanup candidates**:
   ```bash
   node ./scripts/optimizer.mjs status
   ```

   To inspect cumulative tokens, cache hit rate, context window usage, quota limits, and reference API cost:
   ```bash
   node ./scripts/optimizer.mjs usage --days 7 --currency CNY
   ```

2. **Preview safe disk cleanup (dry-run by default)**:
   ```bash
   node ./scripts/optimizer.mjs clean --dry-run
   ```

3. **Apply safe cleanup (removes verified `CACHEDIR.TAG` Rust `target/` & `node_modules/` in `~/.codex/worktrees`, plus stale `.tmp`/old catalog caches)**:
   ```bash
   node ./scripts/optimizer.mjs clean --apply
   # Add --archive-sessions --archive-dir /path/to/archive to move sessions >50MB & >7d old
   ```

4. **Tune `config.toml` (`model_reasoning_effort = "medium"`, `[features] memories = true`, `deep`/`fast` profiles; backs up to `config.toml.bak`)**:
   ```bash
   node ./scripts/optimizer.mjs tune
   # Add --slim-plugins to disable heavy optional bundled plugins (office/chrome/cua)
   ```

5. **Install concise global `AGENTS.md` template**:
   ```bash
   node ./scripts/optimizer.mjs install-agents
   ```

6. **Run pre-launch self-healing guard (restores corrupt JSON/TOML from backup, cleans stale locks)**:
   ```bash
   node ./scripts/optimizer.mjs repair --launch
   ```
