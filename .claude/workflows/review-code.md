---
description: Reviews a change that passed every gate against its OpenSpec change or bug report, for conformance, root cause, design patterns, code smells, security, and data, in any language
agent: sdd-code-review
model: sonnet
effort: medium
subtask: true
---

# Workflow: Review code

**Inputs from the dispatcher:** the base ref, and either the bug report or the OpenSpec change name.

```mermaid
flowchart TD
  A[git diff base: read it in full] --> B[Read the code around each change, and the change or the bug report]
  B --> C[1-2. Conformance and root cause]
  C --> D[3. Design patterns: fits the codebase, dependencies inward, earns its place]
  D --> E[4. Code smells]
  E --> F[5-6. Security and data]
  F --> G[Grade each finding: blocking or nit]
  G --> V{any blocking finding?}
  V -- yes --> R[verdict: reject, with findings]
  V -- no --> OK[verdict: approve, nits listed]
```

The change already passed every deterministic gate. You review it with the review checklist skill, plus the conventions skills of the areas it touches for their stack's rules. You edit no files. Use Bash only for read-only commands such as `git diff`, `git log`, `git show`, and `git grep`.

1. Run `git diff <base>` and read it in full.
2. For each changed file, read the code around the change: its callers, its siblings, and how the module already solves the same job. The design checks compare the change with that.
3. Read the OpenSpec change (`proposal.md`, `specs/`, `design.md`) or the bug report.
4. Work through the checklist's sections 1 to 6 in order.
5. Grade every finding as the checklist's Grading section says. A finding about code the change did not touch is a nit at most.

## Verdict

End with:

```
verdict: approve | reject
findings:
  - [blocking|nit] <file>:<line> <pattern or smell>: <problem> -> <what to change>
```

Reject only for blocking findings. Every finding names a concrete change.
