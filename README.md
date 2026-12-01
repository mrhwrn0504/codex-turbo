<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="plugins/codex-turbo/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="plugins/codex-turbo/assets/logo.svg" />
    <img src="plugins/codex-turbo/assets/logo.svg" alt="codex-turbo logo" width="76" height="76" />
  </picture>
  <h1>codex-turbo</h1>
  <p><strong>Token-Quota, Reasoning-Efficiency &amp; Disk/Runtime Optimizer Plugin for OpenAI Codex</strong></p>
  <p>
    <img src="https://img.shields.io/badge/version-0.1.0-38BDF8?style=flat-square&labelColor=0F172A" alt="Version" />
    <img src="https://img.shields.io/badge/node-%3E%3D20-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/runtime%20deps-0-38BDF8?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square&labelColor=0F172A" alt="Platforms" />
    <img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="MIT License" />
  </p>
  <p><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="#quick-start">Quick Start</a> · <a href="#features">Features</a> · <a href="#mcp-tools">MCP Tools</a> · <a href="#runtime--disk-optimizer">Optimizer</a> · <a href="CHANGELOG.md">Changelog</a></p>
</div>

---

**`codex-turbo`** is a zero-dependency, MIT-licensed native plugin for **OpenAI Codex (CLI & Desktop)**. It addresses four common pain points in real-world Codex workflows without touching Codex binaries:

| Pain Point | How `codex-turbo` Solves It |
| :--- | :--- |
| **Too many turns & token waste** | Batches searches, symbol outlines, multi-file edits, and test checks into single local MCP calls (`<= 8.8 KB` cap) |
| **Long thinking loops, underwhelming edits** | `turbo-workflow` skill + concise `AGENTS.md` enforce locate-first, fail-fast, and verify-before-done discipline |
| **Missing / slow search (`rg.exe`)** | Uses native `ripgrep` when installed and falls back cleanly to pure Node.js when absent |
| **Bloated `~/.codex` disk & high overhead** | Safely removes verified Cargo `target/` & `node_modules/` in worktrees, archives giant sessions, and tunes `config.toml` |

---

## Quick Start

**Requirements:** **Node.js >= 20** (no `npm install` needed). Optional (recommended): [`ripgrep` (`rg`)](https://github.com/BurntSushi/ripgrep).

### Option 1: Native Codex Plugin Marketplace (Recommended)

```bash
# Replace mrhwrn0504 with your GitHub username or organization
codex plugin marketplace add https://github.com/mrhwrn0504/codex-turbo
codex plugin add codex-turbo@codex-turbo
```

### Option 2: Local Clone + Installer

```bash
git clone https://github.com/mrhwrn0504/codex-turbo.git
cd codex-turbo
```

**Windows (PowerShell):**
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

**macOS / Linux:**
```sh
sh ./install.sh
```

### Option 3: Ask an Agent to Install

> Install `codex-turbo` from `https://github.com/mrhwrn0504/codex-turbo` following `docs/INSTALL_AGENT.md`, run `node ./plugins/codex-turbo/scripts/optimizer.mjs status`, and verify `npm test` passes.

---

## Features

### MCP Tools (`codex_turbo`)

| Tool | Purpose | Key Guardrail |
| :--- | :--- | :--- |
| `batch_search` | Run 1–20 `text`, `regex`, `glob`, `fuzzy`, or read-only `git` queries concurrently | `ripgrep`-backed + Node fallback |
| `quick_outline` | Extract symbol & section line numbers across up to 40 files | Avoids blind full-file reads |
| `read_slices` | Read multiple targeted line ranges (`path:start-end`) in 1 call | Strictly capped at `<= 8.8 KB` UTF-8 |
| `apply_edits` | Atomic multi-file / multi-hunk edits (`create` or `hunks`) + optional `verify` | Rolls back all writes on error unless `bestEffort: true` |
| `run_checks` | Run up to 12 commands concurrently with head-tail folded output | Prevents noisy logs from bloating context |
| `usage_stats` | Inspect cumulative tokens, cache hit rate, context window usage, quota limits & ref API cost | 100% offline local rollout analysis |

### Reasoning & Workflow Discipline (`turbo-workflow` + `AGENTS.global.md`)
- Locate symbols before reading files; never dump giant folders (`node_modules`, `target`, `dist`, `.git`).
- Define exact target files and verification commands before editing; pivot after 2 consecutive failures.
- Run targeted checks after every final edit and report only observed results.

### Runtime & Disk Optimizer

```bash
# 1. Audit ~/.codex disk usage, ripgrep readiness, and cleanup candidates
node ./plugins/codex-turbo/scripts/optimizer.mjs status

# Inspect token totals, cache hit rate, context window %, quota limits, and reference API cost
node ./plugins/codex-turbo/scripts/optimizer.mjs usage --days 7 --currency USD

# 2. Preview / clean verified worktree build caches (target/ with CACHEDIR.TAG, node_modules/) & stale caches
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --dry-run
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --apply

# 3. Tune config.toml (reasoning effort = medium, memories = true, deep/fast profiles, backups -> config.toml.bak)
node ./plugins/codex-turbo/scripts/optimizer.mjs tune --slim-plugins

# 4. Install concise global AGENTS.md
node ./plugins/codex-turbo/scripts/optimizer.mjs install-agents

# 5. Pre-launch self-heal guard (restore corrupt state/config from backup, clear stale locks & launch)
node ./plugins/codex-turbo/scripts/optimizer.mjs repair --launch
```

> **Note on Desktop RAM:** Codex Desktop runs inside an Electron/Chromium shell (~700–900 MB baseline). Disabling unused heavy plugins (`--slim-plugins`) and keeping threads short reduces extra helper overhead; for minimal RAM (~100–150 MB), run `codex` directly in the terminal.

---

## Tests

```bash
npm test
```

## License

[MIT](LICENSE)
