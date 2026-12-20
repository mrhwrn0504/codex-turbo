---
name: align-requirements
description: Ask only for unresolved choices that materially affect the result. Inspect local evidence first and continue independent work. Skip when the user's request is already specific.
---

# Requirement Alignment Gate

Use this lightweight check **only** when a request is genuinely ambiguous or has multiple valid architectural paths (e.g., "refactor this module", "build an auth system"). If the task is already clear and specific, skip asking and start executing immediately.

## How to Align Fast

1. Ask at most **2–3 short, concrete questions** covering only decisions that change the implementation (scope, target behavior, or constraints).
2. Offer a recommended default for each question so the user can reply in one word or line.
3. Once aligned, switch straight to `turbo-workflow` and drive all the way to verified completion.
