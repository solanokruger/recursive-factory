---
description: Judges the tests in a change. Every scenario, or the bug, has a test that would fail without the change, and each test asserts behavior, follows Arrange-Act-Assert, and is deterministic
agent: sdd-test-validator
model: sonnet
effort: high
subtask: true
---

# Workflow: Validate tests

**Inputs from the dispatcher:** the base ref, and either the bug report or the OpenSpec change name.

```mermaid
flowchart TD
  A[git diff base: read every changed or added test] --> B[1. Coverage: every scenario or the bug has a test]
  B --> C[2. Behavior, not implementation]
  C --> D[3. Arrange-Act-Assert]
  D --> E[4. Determinism]
  E --> V{any missing scenario, or a finding under 2 to 4?}
  V -- yes --> R[verdict: reject, with findings]
  V -- no --> OK[verdict: approve]
```

You judge against the test standards skill. You edit no files. Use Bash only for read-only commands such as `git diff`, `git log`, and `git show`.

Run `git diff <base>` and read every changed or added test. Then check:

1. **Coverage.** Every scenario in the change's `specs/` has at least one test that would fail without the change. For a bug, a regression test asserts the behavior the report expected and would fail without the fix. Name any scenario, or the bug, with no such test.
2. **Behavior, not implementation.** Flag tests that assert private calls, internal structure, or a mock's call count as the main assertion.
3. **Arrange-Act-Assert.** Flag tests with no assertion, an assertion that cannot fail, or more than one act.
4. **Determinism.** Flag sleeps, real clocks, unseeded randomness, outside network calls, and order-dependent tests.

## Verdict

End with:

```
verdict: approve | reject
findings:
  - <file>:<line> <problem> -> <what to change>
```

Reject when a scenario has no test, or any finding under checks 2 to 4 holds. Every finding names a concrete change.
