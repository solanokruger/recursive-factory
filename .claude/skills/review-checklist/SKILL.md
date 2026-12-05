---
name: review-checklist
description: What the code reviewer checks after the gates pass, in any language - conformance, root cause, design patterns, code smells, security, and data - and how to word and grade findings. The area conventions skills add each stack's rules on top.
user-invocable: false
---

# Review checklist

The gates already proved that the code builds, the tests pass, the linter is clean, and every file is in scope. Judge what only a reader can. These checks hold in any language. The conventions skill of each touched area adds its stack's rules, and wins where the two disagree.

Read the whole diff first, then the code around each change: its callers, its siblings, and the module it lives in. A change can only follow or break the codebase's design if you know that design.

## 1. Conformance

- **Feature:** the code implements the contract in `design.md` exactly, and every scenario in the change's specs. Nothing the specs do not ask for.
- **Bug:** the fix makes its regression test pass by fixing the cause, not by special-casing the test's input.

## 2. Root cause

No guard, retry, catch-all, default value, or null check that hides a state that should never happen. A guard is a fix only when the state it handles is legitimate.

## 3. Design patterns

Judge whether the structure fits the problem and the codebase. Name the pattern in the finding.

- **Follow the codebase.** A change uses the patterns the touched module already uses for the same job: the same layering, the same way to reach data, raise errors, and wire dependencies. A new pattern needs a reason the old one cannot meet, written in `design.md` or the PR.
- **Dependencies point inward.** Business rules do not depend on frameworks, databases, HTTP, or UI. Adapters depend on the core, never the reverse. A layer is never skipped, for example a handler or UI reaching the database directly where the module has a repository or service.
- **One responsibility per unit.** A function, class, or module that does two jobs, such as parsing and deciding, or deciding and persisting, is split where the jobs separate.
- **The pattern earns its place.** Flag a pattern with nothing to vary: an interface with one implementation and no test seam, a factory that builds one type, a strategy with one strategy, an event bus between two functions that could call each other.
- **The pattern is missing where the code asks for it.** The same conditional on a type or status repeated in several places wants a table, a state machine, or polymorphism. Construction logic copied in several places wants one constructor or builder.
- **Composition over inheritance.** Flag inheritance used only to share code, and hierarchies deeper than the domain needs.
- **State is owned.** Global or shared mutable state, singletons that hold data, and hidden caches each need an owner and a reason.
- **Boundaries validate.** Input from users, files, and other systems is parsed and validated where it enters. Inside, the code trusts its own types.

## 4. Code smells

Name the smell and the concrete change. The sizes below are signals to look closer, not limits.

| Smell | Signal | Usual change |
| --- | --- | --- |
| Duplicated code | The same logic in two places in the change, or copied from existing code | Extract it, or reuse what exists |
| Long function | More than about 40 lines, or more than one level of abstraction | Extract the steps with names |
| Deep nesting | More than 3 levels of `if` or loops | Guard clauses, extract the inner block |
| Long parameter list | More than about 4 parameters, or several that always travel together | A parameter object or a domain type |
| Boolean flag parameter | A flag that switches what a function does | Two functions |
| Large class or module | Many unrelated fields or methods | Split by responsibility |
| Feature envy | A function that mostly uses another object's data | Move it to that object |
| Primitive obsession | Ids, money, emails, or statuses as bare strings and numbers | A small domain type or enum |
| Magic values | Unnamed literals with meaning | A named constant or configuration |
| Shotgun surgery | One change forces edits in many unrelated places | Gather the knowledge in one place |
| Speculative generality | Parameters, hooks, or abstractions nothing uses yet | Delete them |
| Middle man | A wrapper with one caller that only forwards | Inline it |
| Dead code | Unused functions, branches, imports, or commented-out code | Delete it |
| Swallowed error | An empty catch, or an error logged and dropped | Handle it, or let it propagate |
| Misleading name | A name that says something other than what the code does | Rename it |
| Comment that restates the code | A comment that says what the next line does | Delete it, or make the code say it |

## 5. Security

- Authorization is decided in code, never trusted from the caller's input.
- No secrets or personal data in logs, errors, or responses.
- User input never reaches a query, a shell, HTML, or a file path unescaped.

## 6. Data

- Migrations are reversible, or `design.md` says why not.
- No destructive change without a plan in `design.md`.
- Concurrent writers cannot corrupt shared data: there is a transaction, a constraint, or a lock where two writers can meet.

## Grading

- **Blocking:** anything under 1, 2, 5, or 6. Under 3, a broken dependency direction, a skipped layer, or a pattern that contradicts the codebase. Under 4, duplicated logic, a swallowed error, or a smell that hides a bug.
- **Nit:** every other design or smell finding. List it and approve.
- Judge only what the change adds or touches. Name a smell that was already there as a nit at most, and only when the change makes it worse.

## Wording

Each finding names the file and line, the pattern or smell, the problem, and the concrete change:

```
- [blocking] orders/cancel.ts:42 skipped layer: the handler queries the database directly, the module reads orders through OrderRepository -> use OrderRepository.get
- [nit] orders/price.py:18 magic value: 0.15 is the tax rate -> name it TAX_RATE
```
