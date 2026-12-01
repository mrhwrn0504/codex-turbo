# Codex Turbo Global Engineering & Efficiency Rules

## 1. Fast, High-Quality Execution
- **Locate before reading**: Never read huge unknown files blindly. Use `codex_turbo.quick_outline` or `codex_turbo.batch_search` to pinpoint exact line numbers, then read only the needed blocks.
- **Define target & check first**: Before editing, identify (a) exact files/symbols, (b) minimal patch, and (c) exact verification command.
- **Stop spinning on dead ends**: If one approach fails twice consecutively, stop retrying minor tweaks; inspect the real error/types and pivot or ask with concrete blockers.
- **Verify before reporting**: Always run the narrowest relevant test, typecheck, or build command after your final edit and report only directly observed results.
- **One task, one thread**: Start a fresh session after finishing an independent task to prevent session rollout bloat and Electron RAM growth.

## 2. `codex_turbo` Batch MCP Routing (`<=8.8 KB` Inline Cap)
| Task | Preferred Tool | Notes |
| :--- | :--- | :--- |
| Map symbols/sections in large files (`>800` lines or `>=3` `>300`-line files) | `codex_turbo.quick_outline` | Up to 40 files |
| Read multiple small targeted ranges (`<=150` lines total) | `codex_turbo.read_slices` | `lineRanges: ["path:start-end"]` |
| Run `>=2` text/regex/glob/fuzzy/read-only `git` queries | `codex_turbo.batch_search` | Pass explicit `cwd`; ripgrep-backed |
| Apply `>=2` hunks, multi-file edits, or edit + `verify` | `codex_turbo.apply_edits` | `create` XOR `hunks`; omit bounds on unique blocks |
| Run `>=2` independent build/lint/test commands | `codex_turbo.run_checks` | Compact head-tail folded output |

## 3. Memory & Disk Hygiene
- Exclude `target/`, `node_modules/`, `dist/`, `build/`, `.next/`, `.git/`, and multi-MB logs from recursive scans.
- Never dump thousands of log lines or redundant screenshots into the main thread.
- Run `$runtime-optimizer` periodically to clean stale worktree build artifacts (`target/`, `node_modules/`) and archive oversized sessions.
