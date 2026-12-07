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

The library organizes cards into groups and groups into courses. Built-in
courses are configured in `DEFAULT_COURSES` in `src/db.ts`; their group keys
refer to `DEFAULT_CONTENT`. Built-in course membership cannot be edited.

Custom groups not assigned to a course appear in My Groups. Custom courses can
be renamed, deleted, and edited to move groups between courses. Deleting a
course moves its custom groups to My Groups without deleting cards or progress. CSV
imports into a course create groups there and reject groups that belong to a
different course.

Custom courses can also include built-in groups. These groups remain in their
built-in courses, share their existing progress, and never appear in My Groups.

Home lets you select courses for a learning session. Shared groups are studied
once, and each card keeps its own group's progress. Course selection is saved
locally and restored when reopening a learning session.

Existing installations must delete the `flashCardsDB` IndexedDB database before
using the single-version schema. This removes locally stored cards, progress,
courses, and settings; export any data you want to keep first.
