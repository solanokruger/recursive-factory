---
name: test-standards
description: How tests are written and judged in this factory, in any language - coverage, Arrange-Act-Assert, behavior-level assertions, test doubles, determinism, and naming. Used by the specialists and the test validator. The area conventions skills name each stack's frameworks.
user-invocable: false
---

# Test standards

These rules hold in any language. The framework, runner, and file layout come from the area: its `stack` in `factory/config.json`, its conventions skill, and the tests already in the project. Never bring in a new test framework or library. That is a new dependency, which a developer approves (R10).

## Coverage

- Every behavior the change adds or changes has a test. That covers the expected path and each failure the code handles: invalid input, not found, not allowed, conflict.
- **Feature:** every scenario in the change's specs has at least one test that would fail without the change.
- **Bug:** a regression test asserts the behavior the report expected, fails without the fix, and passes with it.
- Test at the lowest level that shows the behavior. Rules and calculations get unit tests. Code that crosses a boundary, such as a database, an HTTP endpoint, or a queue, gets an integration test. A UI flow gets an end-to-end test when the area has an end-to-end runner.

## Structure: Arrange-Act-Assert

Every test has three sections in this order, separated by a blank line or by comments where the language allows:

```
Arrange   build the inputs and the system under test
Act       one call to the behavior under test
Assert    check what a caller or user can observe
```

- One act per test. A test that needs two acts is two tests.
- No logic in a test: no `if`, no loop that computes the expected value, no try/catch that hides a failure. A table-driven or parameterized test is fine.
- Build test data with the project's builders or factories, and set only the fields the test is about.

## What to assert

- Observable behavior: return values, HTTP status and body, rendered text, persisted state, emitted events or messages.
- Not internals: private methods, the order of internal calls, or a mock's call count as the main assertion.
- Every test can fail. No assertion that is always true, no comparing a value to itself, no test without an assertion.
- Assert exact values where they are known. "Not null" or "no error" alone proves little.

## Test doubles

- Replace only what the test does not own or cannot control: the network, the clock, randomness, other services, and slow or paid resources.
- Prefer a fake, an in-memory version, or a container to a mock that scripts each call.
- Never mock the unit under test, or a type the change itself adds.

## Determinism

- No sleeps. Wait for a condition, with a timeout.
- A fixed clock and seeded randomness.
- No network outside the app under test.
- Tests do not depend on each other's order or leftovers. Each one sets up what it needs and cleans up what it leaves outside memory.

## Naming

A test name states the behavior and the condition, so a failure explains itself: `cancelling a shipped order is refused`, `Cancel_ShippedOrder_Refused`, or `should refuse when the order has shipped`. Follow the casing the project already uses.
