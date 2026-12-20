# Changelog

## v0.4.1 (2026-12-20)

- Stream plain session logs and report source lines. Limit recent files with maxSessions.
- Prioritize failures, retain command tails and respect UTF-8 preview budgets. Set successPreview to false for quiet compact checks.
- Refine workflow prompts and add MCP regression coverage.

## v0.4.0 (2026-12-10)

- **Zero-DB Local History & Spill Search (`recall_history`)**: Inspired by `episodic-memory` and `context-mode`, added a 0-dependency streaming search tool across recent `~/.codex/sessions/*.jsonl(.zst)` transcripts and `~/.codex/cache/codex-turbo/spills/*.log` (`<= 8.8 KB`, zero background DB/RAM overhead).
- **Reproduce-First Debugging & High-Signal Reporting**: Distilled `superpowers`'s reproduce-before-patching discipline and `caveman`'s token-saving high-signal reporting (without robotic phrasing) into `turbo-workflow` and `AGENTS.global.md`.

## v0.3.0 (2026-12-10)

- **Code Review & Diff Summary (`diff_summary`)**: Added 1-call git diff summary tool (recent commits, working tree status, staged/unstaged diff stats capped at `<= 8.8 KB`) for fast pre-commit and PR reviews.
- **Multi-Account / Config Profile Switcher (`optimizer.mjs profile`)**: Added `list | save | use` commands to back up and switch `~/.codex` `auth.json` and `config.toml` profiles safely.
- **Requirement Alignment Skill (`align-requirements`)**: Added lightweight pre-implementation alignment skill (asks 2–3 crisp questions only when requirements are genuinely ambiguous; skips clear tasks).

## v0.2.0 (2026-12-10)

- **Workspace Snapshot Tool (`project_snapshot`)**: Added 1-call workspace snapshot (2-level directory tree, git branch/dirty state, and `package.json`/manifest scripts) to eliminate cold-start exploration turns.
- **Smart Log Deduplication & Spill Cache**: `run_checks` now collapses repeated identical log/warning lines (`xN`) before folding; truncated MCP outputs automatically save full text to `~/.codex/cache/codex-turbo/spills/` (pruning older files >20) with a `Full output saved:` path for targeted slice reads.
- **Resilient `apply_edits`**: Added bounded-line drift auto-recovery and nearest-line hints when `target` does not match.

## v0.1.0 (2026-12-01)

- **Native Codex Plugin & Marketplace Support**: Added `.agents/plugins/marketplace.json`, `.codex-plugin/plugin.json`, and `.mcp.json` (`cwd: "."`) for one-step installation via `codex plugin marketplace add` and `codex plugin add`.
- **Zero-Dependency Batch MCP Server (`codex_turbo`)**: Added `batch_search` (ripgrep-accelerated + Node fallback + read-only git), `quick_outline`, `read_slices`, `apply_edits` (atomic rollback / `bestEffort` + inline `verify`), and `run_checks` with a strict `<= 8.8 KB` UTF-8 inline cap.
- **Reasoning & Delivery Skills**: Added `turbo-workflow` skill and concise `AGENTS.global.md` template to reduce wasted reasoning loops and enforce verification before completion.
- **Cross-Platform Runtime & Disk Optimizer**: Added `runtime-optimizer` skill and `scripts/optimizer.mjs` (`status`, `clean`, `tune`, `install-agents`) to safely remove verified Cargo `target/` / `node_modules/` in Codex worktrees, archive oversized old sessions, and tune `config.toml` (`memories = true`, `medium` default reasoning, `deep`/`fast` profiles).
