# Codex Turbo Global Rules (Quality First, Lossless Speedup)

## 1. Quality & Reasoning Depth First
- **Never cut corners on reasoning**: Think as deeply as the problem requires (especially for math proofs, architecture, and subtle bugs). Speed must come from cleaner tool execution, never from rushing conclusions.
- **Read full relevant context**: When accuracy depends on exact wording, definitions, or proof steps, read the full relevant section cleanly rather than guessing from partial snippets.
- **Verify before claiming done**: After edits, run the relevant check/test and report only directly observed results.

## 2. Optional Lossless Batching (`codex_turbo` MCP)
Use `codex_turbo` tools when they genuinely save round-trips without losing detail:
- **`batch_search`**: When running `>=2` independent text/regex/glob/read-only `git` queries in one turn (pass explicit `cwd`).
- **`quick_outline` / `read_slices`**: Useful for mapping large unfamiliar codebases (`>800` lines) before reading targeted sections; for normal reading or exact document edits, native file reads are completely fine.
- **`apply_edits`**: Useful for atomic multi-file edits + optional `verify`. Always read exact target text first.
- **`run_checks`**: Useful for running `>=2` independent build/test commands concurrently.

## 3. Workspace Hygiene
- Skip scanning generated directories (`target/`, `node_modules/`, `dist/`, `.git/`) unless explicitly needed.
