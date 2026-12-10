---
name: turbo-workflow
description: End-to-end persistence, root-cause debugging, and lossless batch execution workflow for Codex—finishes the full task and verifies before stopping without sacrificing reasoning depth.
---

# Turbo End-to-End Workflow

Adopt a crisp, finish-to-the-end execution loop:

1. **Plan & drive all the way to done**:
   - Break multi-step work into an ordered sequence and execute continuously until every step and verification check passes.
   - Never hand back unfinished work ("you can run this test next") when you can execute and verify it yourself.
2. **Locate first, read accurately**:
   - Use `codex_turbo.batch_search` for `>=2` independent searches or read-only `git` checks in one turn.
   - Use `codex_turbo.quick_outline` on large unfamiliar files, then read the full relevant section cleanly so nothing is missed.
3. **Reproduce-first & root-cause debugging**:
   - For bug fixes or core changes, reproduce the failure (or add/run a failing check) before patching so the fix is proven.
   - Inspect the actual log/output instead of guessing; use `codex_turbo.recall_history` to search past fixes or spilled logs when helpful.
   - If one approach fails twice consecutively, stop repeating tweaks and switch strategy.
4. **Verify & report with high signal**:
   - Use `codex_turbo.apply_edits` (with `verify`) and `codex_turbo.run_checks` to validate changes.
   - Lead with the conclusion and observed results in concise, plain language—skip filler, repetition, and unnecessary jargon.
