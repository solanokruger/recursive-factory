---
name: contract-design
description: How the architect writes the contract in an OpenSpec change's design.md, covering API notation, boundary types, events, and errors. Template, so adjust it to your stack.
user-invocable: false
---

<!-- factory:template -->
<!-- Adjust the notation to your stack, then delete the marker above. -->

# Contract design

## The contract

Write it in the `## Contract` section of the change's `design.md`. It holds everything that crosses an area boundary:

- **HTTP endpoints:** method, path, request and response bodies, status codes, and error shape. _Notation, e.g. TypeScript types or an OpenAPI fragment_
- **Shared types:** in the producing area's language, plus the consumer's mirror when the languages differ.
- **Events or messages:** name, payload, and who publishes and consumes them.
- **Errors:** every error a consumer must handle, with its code.

Nothing that crosses a boundary is left for a specialist to invent. The task-breakdown skill then splits the change into tasks against this contract.
