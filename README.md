# Flash Cards

A browser-based flash-card app for organizing study material and tracking progress.

[![Type-check](https://github.com/raylyanway/flash-cards/actions/workflows/typecheck.yml/badge.svg?branch=master)](https://github.com/raylyanway/flash-cards/actions/workflows/typecheck.yml)
[![Lint](https://github.com/raylyanway/flash-cards/actions/workflows/lint.yml/badge.svg?branch=master)](https://github.com/raylyanway/flash-cards/actions/workflows/lint.yml)
[![Format](https://github.com/raylyanway/flash-cards/actions/workflows/format.yml/badge.svg?branch=master)](https://github.com/raylyanway/flash-cards/actions/workflows/format.yml)
[![Tests](https://github.com/raylyanway/flash-cards/actions/workflows/tests.yml/badge.svg?branch=master)](https://github.com/raylyanway/flash-cards/actions/workflows/tests.yml)
[![Build](https://github.com/raylyanway/flash-cards/actions/workflows/build.yml/badge.svg?branch=master)](https://github.com/raylyanway/flash-cards/actions/workflows/build.yml)
![Application test coverage](./coverage-badge.svg)

## Features

- Study built-in or custom courses; shared groups are studied once, with progress tracked per group.
- Organize cards into groups and courses, and import or export cards and progress as CSV.
- Keep your library and learning progress in this browser.

## Get started

Requires Node.js 22.12+, 24.x, or 26+.

```sh
npm ci
npm start
```

## Content and library

CSV and CSV.GZ files in `content/` are loaded as built-in content when they include a `group` column. Each group name is used as written; built-in course membership is configured in [`src/db.ts`](./src/db.ts).

Unassigned groups appear in **My Groups**. Custom courses can be edited or deleted; deleting one moves its custom groups to My Groups without removing cards or progress. Custom courses can also include built-in groups, sharing their existing progress.

> **Existing installations:** Before using the single-version database schema, delete the `flashCardsDB` IndexedDB database. This removes locally stored cards, progress, courses, and settings. Export any data you want to keep first.

## Development

| Command                 | Description                                              |
| ----------------------- | -------------------------------------------------------- |
| `npm run build`         | Build the production app                                 |
| `npm test`              | Run the full Vitest suite                                |
| `npm run test:coverage` | Check app-wide coverage thresholds and refresh the badge |

## TODO

- [ ] check if it possible to send some data in google services
- [ ] add google metrics
- [ ] show available storage size
- [ ] create tips component which can be shown at the beginning
- [ ] check is it possible to hide browser's controls while see the app
- [ ] fix build warning in terminal
- [ ] speed up app load
- [ ] make card series to not mix up sequence of the cards (dialog, rules, phrases)
- [ ] if hint just simple row show it in the middle aligned with whole front text horizontally
- [ ] save app version in local storage
      and if user refreshes the page notify them
      that they need to delete db and save progress
      if needed
- [ ] upload mp3 audio for cards
- [ ] create reading cards, no back,
      no good / bad answer buttons, only next button
