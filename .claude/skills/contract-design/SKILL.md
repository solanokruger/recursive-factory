---
name: contract-design
description: How the architect writes the contract and splits an OpenSpec change into per-area tasks, covering API notation, boundary types, task size, and parallel order. Template, so adjust it to your stack.
user-invocable: false
---

<!-- factory:template -->
<!-- Adjust the notation and the task rules to your stack, then delete the marker above. -->

# Contract design

## The contract

Write it in the `## Contract` section of the change's `design.md`. It holds everything that crosses an area boundary:

- **HTTP endpoints:** method, path, request and response bodies, status codes, and error shape. _Notation, e.g. TypeScript types or an OpenAPI fragment_
- **Shared types:** in the producing area's language, plus the consumer's mirror when the languages differ.
- **Events or messages:** name, payload, and who publishes and consumes them.
- **Errors:** every error a consumer must handle, with its code.

Nothing that crosses a boundary is left for a specialist to invent.

## Tasks

Rewrite `tasks.md` so every task line starts with its area in brackets:

```
## 1. Backend
- [ ] 1.1 [backend] Add POST /orders/{id}/cancel returning 202 or 409 (criteria: cancel-paid, cancel-shipped)
## 2. Frontend
- [ ] 2.1 [frontend] Cancel button on the order page calls the endpoint and shows the result (criteria: cancel-paid)
```

- One area per task. Each task changes only files under that area's `paths`.
- Two tasks never change the same file, so they run in parallel.
- Each task names the scenarios from the change's specs that it satisfies. Every scenario maps to at least one task.
- _Size, e.g. a task fits one reviewable commit of under ~300 changed lines_

## Order

Add an `## Order` section to `design.md`: which tasks run in parallel, and which wait for another (usually the producer of a contract before its consumer, unless both code against the contract).
