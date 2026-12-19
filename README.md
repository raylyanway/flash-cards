![Core utility test coverage](./coverage-badge.svg)

Run `npm test` to run the full Vitest suite. Run `npm run test:coverage` to
check coverage thresholds and refresh the locally generated badge.

- [ ] check if it possible to send some data in google services
- [ ] compress app if needed
- [ ] think about redesign
- [ ] auto detect from file name what progress I need to import so user don't need to pick card set for what progress is going on
- [ ] add google metrics
- [ ] show available storage size
- [ ] allow import subtitles format
- [ ] allow silent answering (text or select)
- [ ] create tips component which can be shown at the beginning
- [ ] recheck setNow() implementation
- [ ] implement error screen with error interception
- [ ] set second start button at the top part of the screen
- [ ] check is it possible to hide browser's controls while see the app.

## Library courses

The library organizes cards into groups and groups into courses. CSV and
CSV.GZ files under `content/` that contain a `group` column are loaded as
built-in content. Each row's `group` value is used as the group name exactly
as written; files without a `group` column are ignored. Built-in course
membership is defined by group values in `BUILT_IN_COURSES` in `src/DB.ts` and
cannot be edited. A course can also include every group from named source files
(`files`, without `.csv` or `.csv.gz`), and omit specific groups with
`excludeGroups`. Built-in courses without any discovered groups are hidden.

Groups not assigned to a course appear in My Groups. Custom courses can be
renamed, deleted, and edited to move groups between courses. Deleting a course
moves its custom groups to My Groups without deleting cards or progress. CSV
imports into a course create groups there and reject groups that belong to a
different course.

Custom courses can also include built-in groups. Those groups remain available
in their default built-in course or in My Groups when no default course is
assigned, and share their existing progress.

Home lets you select courses for a learning session. Shared groups are studied
once, and each card keeps its own group's progress. Course selection is saved
locally and restored when reopening a learning session.

Existing installations must delete the `flashCardsDB` IndexedDB database before
using the single-version schema. This removes locally stored cards, progress,
courses, and settings; export any data you want to keep first.
