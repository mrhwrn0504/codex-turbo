---
name: turbo-workflow
description: High-speed, low-token engineering workflow for Codex using codex_turbo batch MCP tools (batch_search, quick_outline, read_slices, apply_edits, run_checks) without sacrificing accuracy.
---

# Turbo Engineering Workflow

Use this discipline on multi-file coding, debugging, and refactoring tasks to eliminate wasted reasoning loops and context bloat while maintaining strict verification quality.

## Core Loop

1. **Locate before reading**:
   - Run `codex_turbo.batch_search` to find all call sites, definitions, and git status in 1 call (pass explicit `cwd`).
   - For unknown files `>800` lines (or `>=3` files `>300` lines), call `codex_turbo.quick_outline` first to get exact line numbers.
   - Fetch only targeted ranges via `codex_turbo.read_slices` (`lineRanges: ["path:start-end"]`).
2. **Define patch & verification standard before editing**:
   - Identify the exact files/symbols to touch and the narrowest command that proves the fix works.
   - Do not spin on unverified hypotheses; if an approach fails twice consecutively, inspect the real error/types and pivot.
3. **Batch edits + inline verify**:
   - Use `codex_turbo.apply_edits` to update multiple hunks or files atomically (`bestEffort: true` when touching `>=3` files) and pass `verify` to run the targeted check immediately.
   - Use `codex_turbo.run_checks` for `>=2` concurrent build/lint/test commands with folded `compact` output.
4. **Report only observed facts**:
   - Never cite unverified file paths, symbol names, or unrun test passes.
