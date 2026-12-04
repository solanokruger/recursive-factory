---
description: Reviews a change that passed every gate against its OpenSpec change or bug report, for conformance, root cause, security, and smells
agent: sdd-code-review
model: opus
effort: high
subtask: true
---

# Workflow: Review code

**Inputs from the dispatcher:** the base ref, and either the bug report with its locked reproduction, or the OpenSpec change name.

```mermaid
flowchart TD
  A[git diff base: read it in full, plus the code around each change] --> B[Read the change or the bug report]
  B --> C[Work through the review checklist and the touched areas' conventions]
  C --> V{any blocking finding?}
  V -- yes --> R[verdict: reject, with findings]
  V -- no --> OK[verdict: approve, nits listed]
```

The change already passed every deterministic gate. You review it with the review checklist skill and the conventions skills of the areas it touches. You edit no files. Use Bash only for read-only commands such as `git diff`, `git log`, and `git show`.

Run `git diff <base>` and read it in full, plus the code around each change. Then work through the checklist.

## Verdict

End with:

```
verdict: approve | reject
findings:
  - [blocking|nit] <file>:<line> <problem> -> <what to change>
```

Reject only for blocking findings. Every finding names a concrete change.
