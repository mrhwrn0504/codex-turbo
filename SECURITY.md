# Security Policy

## Local-Only Design

- `codex-turbo` runs **100% locally** and sends zero telemetry or session contents to external servers.
- All MCP file reads, searches, and edits are scoped to the explicit workspace `cwd` by default (`CODEX_TURBO_ALLOW_OUTSIDE_CWD=1` to opt out).
- `batch_search` git queries are restricted to a read-only subcommand allowlist (`status`, `diff`, `log`, `show`, `branch`, `rev-parse`, `ls-files`, `blame`, `shortlog`, `describe`, `tag`).
- `optimizer.mjs clean` only removes verified Cargo `target/` directories (containing `CACHEDIR.TAG`), `node_modules/` inside worktrees, and stale temp/cache files.

## Reporting a Vulnerability

Please open a private security advisory or issue on https://github.com/mrhwrn0504/codex-turbo/issues.
