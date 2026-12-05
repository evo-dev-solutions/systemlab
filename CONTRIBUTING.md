# Contributing to SystemLab

Thanks for helping! A few guidelines keep the project healthy.

## Setup

```bash
npm install
npm run dev        # rebuild on change, then serve dist/ with any static server
npm run check      # typecheck, lint, unit tests, build, e2e
```

## Ground rules

- TypeScript strict mode; no `any`; keep non-null assertions to values that are guaranteed by construction.
- No new runtime dependencies without discussion: the bundle has zero runtime dependencies and should stay small.
- Every user-visible feature needs a test (unit in `tests/unit`, flow in `tests/e2e`). E2E tests run fully offline and must
  never hit the network.
- Never invent data: anything estimated must be labelled as such in the UI.
- Keep the UI accessible: keyboard path, ARIA attributes, visible focus.

## Pull requests

1. Fork and create a topic branch.
2. Make focused commits with clear messages (`feat:`, `fix:`, `docs:`…).
3. Run `npm run check`.
4. Describe the change and add a screenshot for visual changes.

By contributing you agree that your contributions are licensed under the MIT License.
