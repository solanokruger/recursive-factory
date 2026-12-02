---
name: test-standards
description: How tests are written and judged in this factory, covering Arrange-Act-Assert, behavior-level assertions, determinism, and naming. Used by the bug reproducer, the specialists, and the test validator. Template, so adjust it to your team's rules.
user-invocable: false
---

<!-- factory:template -->
<!-- The rules below are a working default. Adjust them, add your frameworks and naming, then delete the marker above. -->

# Test standards

## Structure

Every test has three sections in this order, marked with comments when the framework allows:

```
// Arrange   build the inputs and the system under test
// Act       one call to the behavior under test
// Assert    check what a caller or user can observe
```

One act per test. A test that needs two acts is two tests.

## What to assert

- Observable behavior: return values, HTTP status and body, rendered text, persisted state, emitted events.
- Not internals: private methods, the order of internal calls, or a mock's call count as the main assertion.
- Every test can fail. No `assert true`, no comparing a value to itself, no test without an assertion.

## Determinism

- No sleeps. Wait for a condition.
- Fixed clock and seeded randomness.
- No network outside the app under test. Fake or containerize dependencies.
- Tests do not depend on each other's order or leftovers.

## Naming

- _e.g. `Method_State_ExpectedResult` or `should <behavior> when <condition>`_

## Frameworks

- Backend: _e.g. xUnit + FluentAssertions_
- Frontend: _e.g. Jest + Testing Library; Playwright for end-to-end with `@smoke` tags_
