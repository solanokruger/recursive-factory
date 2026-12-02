---
name: review-checklist
description: What the code reviewer checks after the gates pass, covering conformance, root cause, scope, security, and smells, and how to word findings. Template, so add your team's rules.
user-invocable: false
---

<!-- factory:template -->
<!-- The checks below are a working default. Add your team's rules, then delete the marker above. -->

# Review checklist

The gates already proved build, tests, lint, scope, and the reproduction. Judge only what a reader can.

## Blocking

1. **Conformance.** Feature: the code implements the contract in `design.md` exactly and every scenario in the change's specs. Bug: the fix makes the locked test pass by fixing the cause, not by special-casing the test's input.
2. **Root cause.** No guard, retry, catch-all, or null check that hides a state that should never happen.
3. **Security.** Authorization decided in code, never trusted from input. No secrets or personal data in logs. User input never reaches SQL, shell, HTML, or file paths unescaped.
4. **Data.** Migrations are reversible or say why not. No destructive change without a plan in `design.md`.
5. _Your team's blocking rules_

## Nits

- Duplicated logic, dead code, one-caller wrappers, needless abstraction.
- Misleading names, and comments that restate the code.
- _Your team's style rules that lint does not catch_

## Wording

Each finding names the file and line, the problem, and the concrete change:

```
- [blocking] backend/Orders/CancelHandler.cs:42 refund runs before the status check, so a shipped order is refunded -> check status first
```
