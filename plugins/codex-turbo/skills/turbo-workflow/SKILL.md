---
name: turbo-workflow
description: Quality-first, lossless speedup workflow for Codex using codex_turbo batch tools only when they save round-trips without sacrificing reasoning depth or accuracy.
---

# Turbo Engineering Workflow (Quality First)

1. **Prioritize correctness and reasoning depth**: Never rush complex proofs, research, or debugging to save turns.
2. **Batch only when lossless**:
   - Use `codex_turbo.batch_search` when running `>=2` independent searches or read-only `git` checks in one turn.
   - Use `codex_turbo.apply_edits` for atomic multi-file updates once you have read the exact target lines.
   - Use `codex_turbo.run_checks` for `>=2` independent test/build commands.
   - For careful single-file reading or long-document verification, use normal full/ranged reads so nothing is truncated or missed.
3. **Verify before reporting**: Run targeted checks after edits and report only directly observed results.
