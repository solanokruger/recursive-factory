---
name: frontend-conventions
description: Frontend conventions the frontend specialist and the code reviewer follow, covering stack, layout, components, state, styling, i18n, and accessibility. Template, so replace it with your own rules.
user-invocable: false
---

<!-- factory:template -->
<!-- Replace every section with your team's rules, then delete the marker above. `factory check` warns while it is there. -->

# Frontend conventions

## Stack

- Framework: _e.g. Angular 20 with standalone components and signals_
- Tests: _e.g. Jest or Vitest for units, Playwright for end-to-end_
- Styling: _e.g. SCSS modules, Tailwind, a design system package_

## Layout

- _Where features, shared components, services, and routes live_

## Components

- Small, presentational components take inputs and emit outputs. Containers own data loading.
- _Change detection, control flow syntax, and forms (reactive or template-driven)_

## State and data

- _Signals, a store, or services? Where HTTP calls live and how errors reach the UI_

## Text and i18n

- No hard-coded user-facing text. _The i18n library and key naming_

## Accessibility

- Every interactive element is reachable by keyboard and has an accessible name.
- _Contrast and focus rules_

## Naming

- _File names, selectors, test ids (`data-testid`)_
