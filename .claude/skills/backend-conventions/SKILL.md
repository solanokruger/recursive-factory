---
name: backend-conventions
description: Backend conventions the backend specialist and the code reviewer follow, covering stack, layout, patterns, errors, data access, and security. Template, so replace it with your own rules.
user-invocable: false
---

<!-- factory:template -->
<!-- Replace every section with your team's rules, then delete the marker above. `factory check` warns while it is there. -->

# Backend conventions

## Stack

- Language and framework: _e.g. C# 13, .NET 10, ASP.NET Core minimal APIs_
- Data access: _e.g. EF Core 10 with PostgreSQL_
- Tests: _e.g. xUnit, FluentAssertions, Testcontainers for integration tests_

## Layout

- _Where endpoints, domain, application services, and infrastructure live_
- _One folder per module or feature, or per layer?_

## Patterns

- Validate input at the boundary (endpoint or handler). Trust types inside.
- Keep business rules in the domain, free of framework types.
- _Mediator or plain services? Result types or exceptions?_

## Errors

- _How errors reach the client, e.g. RFC 9457 problem details_
- Never swallow an exception. Log it once, where it is handled.

## Data

- _Migrations: how to create and name them, and who applies them_
- _Transactions and concurrency rules_

## Security

- Authorization is decided in code, never by the caller's input.
- Never log secrets or personal data.
- _Auth scheme, roles, and policies_

## Naming

- _Casing, suffixes (Service, Handler, Dto), test names_
