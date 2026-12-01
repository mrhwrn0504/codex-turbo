# Changelog

## v0.1.0 (2026-12-01)

- **Native Codex Plugin & Marketplace Support**: Added `.agents/plugins/marketplace.json`, `.codex-plugin/plugin.json`, and `.mcp.json` (`cwd: "."`) for one-step installation via `codex plugin marketplace add` and `codex plugin add`.
- **Zero-Dependency Batch MCP Server (`codex_turbo`)**: Added `batch_search` (ripgrep-accelerated + Node fallback + read-only git), `quick_outline`, `read_slices`, `apply_edits` (atomic rollback / `bestEffort` + inline `verify`), and `run_checks` with a strict `<= 8.8 KB` UTF-8 inline cap.
- **Reasoning & Delivery Skills**: Added `turbo-workflow` skill and concise `AGENTS.global.md` template to reduce wasted reasoning loops and enforce verification before completion.
- **Cross-Platform Runtime & Disk Optimizer**: Added `runtime-optimizer` skill and `scripts/optimizer.mjs` (`status`, `clean`, `tune`, `install-agents`) to safely remove verified Cargo `target/` / `node_modules/` in Codex worktrees, archive oversized old sessions, and tune `config.toml` (`memories = true`, `medium` default reasoning, `deep`/`fast` profiles).
