---
name: Wagey Verification
description: How to verify a change in the Wagey admin — the lint gate, single-file eslint, what the build does and does not prove, why npm test is a no-op, and which commands must never be run. Load before declaring any change done, or when acting as the verifier.
---

# Verifying a change in this repo

## The gate is lint

```bash
npm run lint                                  # eslint over ./src*/**/*.{js,cjs,mjs,vue}
npx eslint src/pages/AttendancePage.vue       # focused, faster feedback
```

`quasar.config.js` sets `eslint: { warnings: true, errors: true }`, so `eslint-webpack-plugin` runs
inside both `npm run dev` and `npm run build`. **A lint error fails the build** and shows in the dev
overlay. Lint passing is the strongest automated signal this repository has.

- ESLint 9 flat config is `eslint.config.js` (Quasar recommended + `vue/flat/essential` + prettier
  skip-formatting). The legacy root `.eslintrc.js` is **ignored** — editing it changes nothing.
- There is **no CI, no husky, no lint-staged and no PR template**. Lint fires only when someone runs
  it.

## There is no test suite

`npm test` is a **no-op**. It must never be reported as a passing check. Do not plan for, invent, or
scaffold a test framework as part of an unrelated change.

Verification beyond lint is therefore **manual**: run the dev server and exercise the flow, or state
explicitly that it was not run.

## Build

```bash
npm run build        # quasar build -> dist/spa
```

Worth running when the change touches imports, routes, global CSS order, `quasar.config.js` extras, or
anything that only fails at bundle time. Two known facts:

- The build **exits 0** with `mini-css-extract-plugin` `Conflicting order` CSS warnings. They are
  pre-existing noise and are **not** a failure.
- `console.log/debug/trace` are stripped in production; `console.warn/error` are kept.

## Never run

```bash
npm run format     # prettier --write over the whole repo
```

Roughly 150 tracked files are already unformatted, including `package-lock.json`, `package.json`,
`quasar.config.js`, `index.html`, `README.md`, `CLAUDE.md`, `eslint.config.js`, `jsconfig.json`,
`.prettierrc.json` and `.vscode/*`. The glob would rewrite all of them and the `package-lock.json`
churn is not something a focused diff can undo.

Format only what you touched:

```bash
npx prettier --write src/pages/AttendancePage.vue
```

Repo style is `semi: false`, `singleQuote: true`, `printWidth: 100`.

## Other commands that are misleading

- `npm run start` — that is `webpack serve`, **not** production serving, despite the README.
- `npm run serve:prod` — builds then serves `dist/spa` via `server.js` (PORT, default 8000). Real
  production entry point.
- `docker compose -f docker-compose.prod.yml up --build -d` and `fabfile.py` — deployment only; out of
  scope unless the task is explicitly a deploy.
- `git status` prints `LF will be replaced by CRLF` on every add (`core.autocrlf=true` against
  `editorconfig` `end_of_line=lf`). Expected noise; do not "fix" it.

## Smoke checks worth naming in a plan

| Area | Minimal manual check |
|---|---|
| A page under `/app/*` | load it with a company selected, confirm the list renders and the empty state is right |
| A dialog | open, submit, confirm the toast and the refetch |
| A deep link | paste `#/app/attendance?employee=…`, confirm it lands and clears the query |
| A payroll step page | confirm the query is **carried**, not consumed, across refresh |
| Money/time output | confirm ₱ formatting and that an unreadable value is not printed as `0.00` |
| A dev-proxy path | confirm the endpoint is in `quasar.config.js`, because a missing entry 404s only in dev |

## Verdict format

The verifier closes with exactly one of:

- `Verification Verdict: PASS`
- `Verification Verdict: BLOCKED` — with the exact failing command and its first error line

Absence of a test suite is never a blocker. Absence of a lint run is.
