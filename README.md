<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="plugins/codex-turbo/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="plugins/codex-turbo/assets/logo.svg" />
    <img src="plugins/codex-turbo/assets/logo.svg" alt="codex-turbo logo" width="68" height="68" />
  </picture>
  <h1>codex-turbo</h1>
  <p><strong>Zero-Dependency Lossless Speedup, Local History Recall, Token Analytics &amp; Self-Healing Plugin for OpenAI Codex</strong></p>
  <p>
    <a href="https://github.com/mrhwrn0504/codex-turbo/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/mrhwrn0504/codex-turbo/ci.yml?style=flat-square&label=CI&labelColor=0F172A" alt="CI" /></a>
    <img src="https://img.shields.io/badge/version-0.4.0-38BDF8?style=flat-square&labelColor=0F172A" alt="Version 0.4.0" />
    <img src="https://img.shields.io/badge/MCP%20tools-9%20in%201-0EA5E9?style=flat-square&labelColor=0F172A" alt="9 MCP Tools" />
    <img src="https://img.shields.io/badge/node-%3E%3D20-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/runtime%20deps-0-38BDF8?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square&labelColor=0F172A" alt="Platforms" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="MIT License" /></a>
  </p>
  <p>
    <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> ·
    <a href="#about-codex-turbo">About</a> ·
    <a href="#features">Features</a> ·
    <a href="#quick-start">Quick Start</a> ·
    <a href="#cli--self-healing-guard">Optimizer CLI</a> ·
    <a href="#faq">FAQ</a> ·
    <a href="CHANGELOG.md">Changelog</a>
  </p>
</div>

---

## About `codex-turbo`

**`codex-turbo`** is a **100% local, zero-dependency, MIT-licensed** native plugin for **OpenAI Codex (CLI & Desktop)**. It never patches Codex binaries and never sends telemetry to external servers.

| Pain Point | How `codex-turbo` Solves It |
| :--- | :--- |
| **Too many turns & token waste** | Consolidates multi-query searches, symbol outlines, multi-file edits, and concurrent test checks into single MCP calls (`<= 8.8 KB` cap) |
| **Speedups hurting reasoning depth** | Preserves full `high` reasoning depth; speeds up execution losslessly and rolls back failed multi-file edits atomically with nearest-line hints |
| **No visibility into tokens & cache** | Offline `usage_stats` parses local rollouts for cumulative tokens, prompt cache hit rate, zero-cache turns, context window %, quota limits & ref API cost |
| **Bloated `~/.codex` disk usage** | Safely removes tagged Rust `target/` & `node_modules/` in worktrees without touching source code, and archives giant old sessions |
| **Startup errors forcing reinstalls** | Pre-launch `repair` / `safe-launch` guard snapshots good state, restores corrupt JSON/TOML from backup, and clears stale locks |
| **Session amnesia & multi-account switching** | `recall_history` searches recent local sessions & spill logs with zero DB overhead; `profile` saves and switches auth/config profiles in 1 command |

```mermaid
flowchart LR
  C["OpenAI Codex (CLI / Desktop)"] --> M["codex_turbo 9-in-1 MCP (<=8.8KB)"]
  M --> P["project_snapshot / diff_summary"]
  M --> S["batch_search / quick_outline / read_slices"]
  M --> E["apply_edits (atomic + drift recovery + verify)"]
  M --> K["run_checks (concurrent + folded errors)"]
  M --> H["recall_history (zero-DB session & spill search)"]
  M --> T["usage_stats (tokens / cache / context / cost)"]
  L["safe-launch / optimizer.mjs"] --> R["Pre-launch Self-Heal · Disk Cleanup · Profile Switcher"]
```

---

## Features

### 1. Nine Composite Local MCP Tools (`codex_turbo`)

| Tool | Purpose | Key Guardrails |
| :--- | :--- | :--- |
| **`project_snapshot`** | Return 2-level tree, git branch/dirty state & project scripts in 1 call | Eliminates 2–3 cold-start exploration turns |
| **`diff_summary`** | Summarize recent commits, working tree status & staged/unstaged diff stats | Fast pre-commit/code review capped at `<= 8.8 KB` |
| **`recall_history`** | Search recent local session transcripts & spilled tool logs by keyword | Zero external DB, 0 idle RAM, capped at `<= 8.8 KB` |
| **`batch_search`** | Run 1–20 `text`, `regex`, `glob`, `fuzzy`, or read-only `git` queries concurrently | `ripgrep`-accelerated + pure Node.js fallback |
| **`quick_outline`** | Map symbol & section line numbers across up to 40 files | Avoids blind full-file context dumps |
| **`read_slices`** | Read targeted line ranges (`path:start-end`) across files in 1 call | Scoped to `cwd`, capped at `<= 8.8 KB` with local spill cache |
| **`apply_edits`** | Atomic multi-file / multi-hunk edits (`create` or `hunks`) + inline `verify` | Atomic rollback, bounded-line drift auto-recovery & nearest-line hints |
| **`run_checks`** | Run up to 12 commands concurrently | Deduplicates repeated log lines (`xN`) & folds noise |
| **`usage_stats`** | Parse local rollout logs for tokens, cache hit rate, context %, quota & ref API cost | 100% offline, supports `USD` / `CNY` |

### 2. End-to-End Execution Workflow (`turbo-workflow` + `AGENTS.global.md`)
- **Finish the whole task in one run**: Keeps driving through implementation, debugging, and verification until done—no half-finished handoffs.
- **Reproduce-first debugging & high-signal reporting**: Reproduces failures before patching, pivots after two failed tries, preserves `high` reasoning depth, and reports concisely in plain language.
- **Verify before reporting**: Runs targeted checks after every final edit and reports only observed results concisely.
- **Align ambiguous requirements (`align-requirements`)**: Asks 2–3 crisp questions only when specs are ambiguous or high-stakes; skips straight to execution when clear.

### 3. Runtime & Disk Optimizer + Startup Self-Healing Guard
- **Safe Disk Cleanup**: Removes only verified Cargo `target/` (`CACHEDIR.TAG`), worktree `node_modules/`, and stale caches without touching uncommitted source files.
- **Pre-Launch Self-Healing (`repair` / `safe-launch`)**: Maintains `.last-good` snapshots of `.codex-global-state.json` and `config.toml`, auto-restores corrupt files from backup, strips broken desktop stubs, and clears stale `.lock` files before launch.
- **Multi-Account / Profile Switcher (`profile`)**: Save, list, and switch `auth.json` + `config.toml` profiles (`profile save|list|use <name>`).

---

## Quick Start

**Requirements:** **Node.js >= 20** (zero npm runtime dependencies). Recommended: [`ripgrep` (`rg`)](https://github.com/BurntSushi/ripgrep).

### Option 1: Native Codex Plugin Marketplace (Recommended)

```bash
codex plugin marketplace add https://github.com/mrhwrn0504/codex-turbo
codex plugin add codex-turbo@codex-turbo
```

### Option 2: Local Clone + Installer

```bash
git clone https://github.com/mrhwrn0504/codex-turbo.git
cd codex-turbo
```

- **Windows (PowerShell)**: `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1`
- **macOS / Linux**: `sh ./install.sh`

### Option 3: Ask an Agent to Install

> Install `codex-turbo` from `https://github.com/mrhwrn0504/codex-turbo` following `docs/INSTALL_AGENT.md`, run `npm test` and `node ./plugins/codex-turbo/scripts/optimizer.mjs status`.

---

## CLI & Self-Healing Guard

```bash
# 1. Inspect ~/.codex disk usage, ripgrep status, and cleanup candidates
node ./plugins/codex-turbo/scripts/optimizer.mjs status

# 2. Inspect cumulative tokens, cache hit rate, context window %, quota limits & ref API cost
node ./plugins/codex-turbo/scripts/optimizer.mjs usage --days 7 --currency USD

# 3. Preview / apply safe cleanup (worktree build caches & stale caches only)
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --dry-run
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --apply

# 4. Run pre-launch self-healing guard (--launch starts Codex after checks pass)
node ./plugins/codex-turbo/scripts/optimizer.mjs repair --launch

# 5. Install concise global AGENTS.md / tune config.toml (backs up config.toml -> config.toml.bak)
node ./plugins/codex-turbo/scripts/optimizer.mjs install-agents
node ./plugins/codex-turbo/scripts/optimizer.mjs tune --slim-plugins
```

On Windows you can double-click [safe-launch.cmd](plugins/codex-turbo/scripts/safe-launch.cmd) (or run [safe-launch.sh](plugins/codex-turbo/scripts/safe-launch.sh) on macOS/Linux) to self-heal and start Codex cleanly.

---

## FAQ

- **Why does Codex Desktop use ~700–900 MB RAM?**
  Codex Desktop runs inside an Electron/Chromium shell; for minimal RAM (~100–150 MB), run `codex` directly in your terminal.
- **Does disabling extra office/chrome plugins break web search?**
  No — Codex's built-in web search runs server-side and does not depend on local Chrome automation plugins.

---

## Tests & License

```bash
npm test
```

Licensed under [MIT](LICENSE).
