# Contributing

Open Roads: Bay Area is an open project for a drivable, approximate model of the Bay Area (starting with Milpitas). Contributions are welcome in map coverage, environment detail, vehicles, physics, accessibility, tooling, and tests.

## Before opening a PR

1. Read `AGENTS.md` for the data pipeline, source-of-truth rules, and privacy requirements.
2. Open an issue for a large feature, new data source, or change that affects the map schema.
3. Keep a PR focused. Explain what changed, why it is accurate or fun, and how you tested it.
4. Do not include private addresses, private imagery, API keys, raw downloads, or material without a clear redistribution license.

## Local development

```sh
npm ci
npm run dev
```

For a production-style check:

```sh
npm run build
npm test
```

Browser smoke tests require a local Chrome/Chromium installation and are run with the relevant `npm run smoke:*` command. Mention if a smoke test was not run.

## What makes a good PR

- A map or asset change includes its source, date, license, and transformation method.
- A physics change includes a short explanation of the intended behavior and regression coverage.
- A visual change includes before/after screenshots when practical.
- Generated outputs are regenerated only when the corresponding source or pipeline changes.
- Tests and validation reports are updated when behavior or coverage changes.

Maintainers may ask for a smaller patch, additional evidence, or a follow-up cleanup before merging.
