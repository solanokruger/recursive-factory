---
name: bug-reproduction
description: How the bug reproducer turns a report into one failing test per area, including the run command for a single test and Playwright evidence for UI bugs. Template, so fill in your project's commands.
user-invocable: false
---

<!-- factory:template -->
<!-- Fill in the commands for your stacks, then delete the marker above. -->

# Bug reproduction

## Pick the level

- The symptom shows in an API response or a stored value: a backend unit or integration test.
- It shows only in the browser: a Playwright test against the running app (`app` in `factory/config.json`).
- Pick the lowest level that still shows the symptom. It runs faster and points closer to the cause.

## Run one test

The `--run` command given to `factory repro lock` must run only the new test:

- Backend: _e.g. `dotnet test backend --filter "FullyQualifiedName~Orders.CancelTests.Cancel_paid_order_refunds"`_
- Frontend unit: _e.g. `npx jest frontend/src/app/orders/cancel.spec.ts`_
- End-to-end: _e.g. `npx playwright test e2e/cancel-order.spec.ts`_

## Evidence for UI bugs

In a Playwright reproduction, save a screenshot of the wrong state before the failing assertion:

```ts
await page.screenshot({ path: `${process.env.FACTORY_EVIDENCE}/before.png`, fullPage: true });
```

The flow sets `FACTORY_EVIDENCE` to the evidence folder. The same test saves `after.png` once it passes.

## When it won't reproduce

Write down each attempt: the input, the environment, and what you observed. A clear "could not reproduce, here is what I tried" saves the developer more time than a test that fails for the wrong reason.
