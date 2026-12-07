import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("courses preserve and organize library data", async (context) => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: "custom",
  });
  const library = await vite.ssrLoadModule("/src/db.ts");
  try {
    await context.test(
      "course progress is weighted by card count",
      async () => {
        const { getLibraryProgress, MASTERED_STAGE } = await vite.ssrLoadModule(
          "/src/utils/cardProgress.ts",
        );
        const rows = [
          { content: { group: "first" }, progress: { stage: MASTERED_STAGE } },
          { content: { group: "first" }, progress: { stage: MASTERED_STAGE } },
          { content: { group: "second" }, progress: { stage: 0 } },
        ];
        assert.deepEqual(
          getLibraryProgress(
            ["first", "second", "unopened"],
            rows,
            { unopened: 4 },
            ["unopened"],
          ),
          {
            count: 7,
            averageStage: (MASTERED_STAGE * 2) / 7,
            progressPercent: 28,
          },
        );
        assert.equal(
          getLibraryProgress(["unopened"], rows, {}, ["unopened"]),
          undefined,
        );
        assert.deepEqual(getLibraryProgress([], rows, {}, []), {
          count: 0,
          averageStage: 0,
          progressPercent: 0,
        });
      },
    );
    assert.equal(library.db.verno, 1);
    await library.db.library.add({
      group: "Legacy",
      text: "hello",
      answers: "hi",
      learningProgress: { stage: 5, review: 123 },
    });
    assert.deepEqual(await library.getCourseGroups(), []);
    assert.deepEqual((await library.getLibraryRows())[0].progress, {
      stage: 5,
      review: 123,
    });
    assert.ok(
      (await library.getContentOptions()).some(
        (option) => option.key === "Legacy",
      ),
    );

    const firstCourse = await library.saveLibraryCourse(null, "First course", [
      "Legacy",
    ]);
    assert.deepEqual(await library.getCourseGroups(), [
      { group: "Legacy", courseId: firstCourse },
    ]);
    await library.saveLibraryCourse(firstCourse, "Renamed course", [
      "Legacy",
      "food",
    ]);
    assert.equal((await library.getLibraryCourses())[0].name, "Renamed course");
    await library.createLibraryGroup("New group", firstCourse);
    await library.addLibraryCard("New group", "word", ["answer"]);
    assert.ok(
      (await library.getCourseGroups()).some(
        (entry) =>
          entry.group === "New group" && entry.courseId === firstCourse,
      ),
    );

    const secondCourse = await library.saveLibraryCourse(
      null,
      "Second course",
      ["Legacy", "food"],
    );
    assert.equal(
      (await library.getCourseGroups()).find(
        (entry) => entry.group === "Legacy",
      ).courseId,
      secondCourse,
    );
    await assert.rejects(
      library.saveLibraryCourse(library.DEFAULT_COURSES[0].id, "Changed", []),
      /cannot be changed/,
    );
    assert.ok(
      (await library.getLibraryCourses()).filter((course) =>
        course.builtInGroups.includes("food"),
      ).length === 2,
    );
    assert.equal(
      (await library.getCourseGroups()).some((entry) => entry.group === "food"),
      false,
    );
    await library.db.library.add({
      group: "food",
      text: "apple",
      answers: "fruit",
      learningProgress: { stage: 7, review: 123 },
    });
    await library.saveLibraryCourse(firstCourse, "Renamed course", [
      "New group",
    ]);
    const storedCourses = await library.getLibraryCourses();
    assert.deepEqual(
      storedCourses.find((course) => course.id === firstCourse).builtInGroups,
      [],
    );
    assert.deepEqual(
      storedCourses.find((course) => course.id === secondCourse).builtInGroups,
      ["food"],
    );
    assert.ok(library.DEFAULT_COURSES[0].groups.includes("food"));
    assert.equal((await library.getProgressForGroup("food")).apple.stage, 7);
    await assert.rejects(
      library.saveLibraryCourse(library.UNASSIGNED_COURSE_ID, "My Groups", [
        "food",
      ]),
      /cannot be changed/,
    );
    await assert.rejects(
      library.createLibraryGroup(
        "Invalid group",
        library.DEFAULT_COURSES[0].id,
      ),
      /cannot be changed/,
    );

    await library.importLibraryRows(
      [{ group: "Imported", card: { text: "cat", answers: "animal" } }],
      firstCourse,
    );
    assert.ok(
      (await library.getCourseGroups()).some(
        (entry) => entry.group === "Imported" && entry.courseId === firstCourse,
      ),
    );
    await assert.rejects(
      library.importLibraryRows(
        [
          { group: "Fresh", card: { text: "new", answers: "new" } },
          { group: "Legacy", card: { text: "hello", answers: "changed" } },
        ],
        firstCourse,
      ),
      /belongs to another course/,
    );
    assert.equal(
      (await library.getContentRows()).some((row) => row.group === "Fresh"),
      false,
    );
    assert.equal(
      (await library.getContentRows()).find((row) => row.group === "Legacy")
        .answers,
      "hi",
    );

    await library.importLibraryRows(
      [{ group: "Transient", card: { text: "word", answers: "answer" } }],
      firstCourse,
    );
    await library.deleteLibraryRows([{ group: "Transient", text: "word" }]);
    assert.equal(
      (await library.getCourseGroups()).some(
        (entry) => entry.group === "Transient",
      ),
      false,
    );
    await library.importLibraryRows(
      [{ group: "Transient", card: { text: "new", answers: "answer" } }],
      library.UNASSIGNED_COURSE_ID,
    );
    assert.equal(
      (await library.getCourseGroups()).some(
        (entry) => entry.group === "Transient",
      ),
      false,
    );

    await library.deleteLibraryCourse(firstCourse);
    assert.ok(
      (await library.getContentRows()).some((row) => row.group === "New group"),
    );
    assert.ok(
      (await library.getContentRows()).some((row) => row.group === "Imported"),
    );
    assert.equal(
      (await library.getCourseGroups()).some(
        (entry) => entry.courseId === firstCourse,
      ),
      false,
    );
    await assert.rejects(
      library.deleteLibraryCourse(library.DEFAULT_COURSES[0].id),
      /cannot be deleted/,
    );
  } finally {
    await library.db.delete();
    await vite.close();
  }
});
