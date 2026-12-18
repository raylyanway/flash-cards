import type {
  Card,
  ContentMetadata,
  ContentOption,
  ContentRecord,
  CourseGroup,
  LibraryCourse,
  LibraryImportRow,
  LibraryRecord,
  LibraryRow,
  ParsedRow,
  ProgressEntry,
  ProgressMap,
  SettingRecord,
} from "./types";

import { Dexie, type EntityTable } from "dexie";
import { parseCsv } from "./utils/csv";

const db = new Dexie("flashCardsDB") as Dexie & {
  uiStore: EntityTable<{ key: string; state: string }, "key">;
  library: EntityTable<LibraryRecord>;
  contentMetadata: EntityTable<ContentMetadata, "group">;
  settings: EntityTable<SettingRecord, "key">;
  courses: EntityTable<LibraryCourse, "id">;
  courseGroups: EntityTable<CourseGroup, "group">;
};

db.version(1).stores({
  uiStore: "key",
  library: "[group+text], group, text",
  contentMetadata: "group",
  settings: "key",
  courses: "id",
  courseGroups: "group, courseId",
});

export { db };

type BuiltInGroupContent = {
  rows: ParsedRow[];
  courseId?: string;
};

type BuiltInCourse = {
  id: string;
  name: string;
  groups?: readonly string[];
  files?: readonly string[];
  excludeGroups?: readonly string[];
};

export const BUILT_IN_COURSES: readonly BuiltInCourse[] = [
  { id: "civics", name: "Civics", groups: ["civics"] },
  {
    id: "romanian",
    name: "Romanian",
    files: ["romanian"],
  },
];

export function getBuiltInCourseIdForGroup(
  group: string,
  fileName: string,
  courses: readonly BuiltInCourse[] = BUILT_IN_COURSES,
) {
  const matchingCourses = courses.filter(
    (course) =>
      !course.excludeGroups?.includes(group) &&
      (course.groups?.includes(group) === true ||
        course.files?.includes(fileName) === true),
  );
  if (matchingCourses.length > 1) {
    throw new Error(
      `Built-in group '${group}' is assigned to multiple courses.`,
    );
  }
  return matchingCourses[0]?.id;
}

export function getBuiltInCoursesWithGroups(options: ContentOption[]) {
  const courseIds = new Set(
    options
      .filter(
        (option): option is ContentOption & { builtInCourseId: string } =>
          option.isBuiltIn === true && option.builtInCourseId !== undefined,
      )
      .map((option) => option.builtInCourseId),
  );
  return BUILT_IN_COURSES.filter((course) => courseIds.has(course.id));
}

const BUILT_IN_CONTENT_ASSETS = Object.entries(
  import.meta.glob<string>("/content/*", {
    eager: true,
    query: "?url",
    import: "default",
  }),
)
  .filter(([filePath]) => /\.csv(?:\.gz)?$/i.test(filePath))
  .sort(([first], [second]) => first.localeCompare(second));

let builtInContentPromise:
  | Promise<Map<string, BuiltInGroupContent>>
  | undefined;

function toContentRecord(record: LibraryRecord): ContentRecord {
  return Object.fromEntries(
    Object.entries(record).filter(([field]) => field !== "learningProgress"),
  ) as ContentRecord;
}

function sortLibraryRecords(
  records: LibraryRecord[],
  metadata: ContentMetadata[],
) {
  const positions = new Map(
    metadata.map(({ group, cardOrder }) => [
      group,
      new Map((cardOrder ?? []).map((text, index) => [text, index])),
    ]),
  );
  return records.sort((first, second) => {
    if (first.group !== second.group)
      return first.group < second.group ? -1 : 1;
    const order = positions.get(first.group);
    return (
      (order?.get(first.text) ?? Number.MAX_SAFE_INTEGER) -
      (order?.get(second.text) ?? Number.MAX_SAFE_INTEGER)
    );
  });
}

async function getOrderedLibraryRecords() {
  const [records, metadata] = await Promise.all([
    db.library.toArray(),
    db.contentMetadata.toArray(),
  ]);
  return sortLibraryRecords(records, metadata);
}

export async function getContentRows() {
  return (await getOrderedLibraryRecords()).map(toContentRecord);
}

export async function getLibraryRows(
  fallbackProgress: ProgressMap = {},
): Promise<LibraryRow[]> {
  const builtInGroups = await getBuiltInContentByGroup();
  const libraryRecords = await getOrderedLibraryRecords();
  return libraryRecords.map((record) => {
    const content = toContentRecord(record);
    const progress =
      fallbackProgress[content.group]?.[content.text] ??
      record.learningProgress;
    return {
      content,
      progress,
      isBuiltIn: builtInGroups.has(content.group),
    };
  });
}

export async function getProgressForGroup(group: string) {
  const records = await db.library.where("group").equals(group).toArray();
  return Object.fromEntries(
    records.map((record) => [record.text, record.learningProgress]),
  );
}

export async function saveProgressForGroup(
  group: string,
  progress: ProgressMap[string],
) {
  await db.transaction("rw", db.library, async () => {
    const records = await db.library.where("group").equals(group).toArray();
    await db.library.bulkPut(
      records.map((record) => ({
        ...record,
        learningProgress: progress[record.text] ?? record.learningProgress,
      })),
    );
  });
}

function normalizeCardInput(newText: string, answers: string[]) {
  const text = newText.trim();
  const normalizedAnswers = answers.map((answer) => answer.trim());
  if (
    !text ||
    normalizedAnswers.length === 0 ||
    normalizedAnswers.some((answer) => !answer)
  ) {
    throw new Error("Text and at least one non-empty answer are required.");
  }
  return {
    text,
    answers:
      normalizedAnswers.length === 1 ? normalizedAnswers[0] : normalizedAnswers,
  };
}

export async function addLibraryCard(
  group: string,
  newText: string,
  answers: string[],
) {
  await assertNoBuiltInGroups([group], "added to");
  const card = normalizeCardInput(newText, answers);
  await db.transaction("rw", db.library, db.contentMetadata, async () => {
    const metadata = await db.contentMetadata.get(group);
    const records = await db.library.where("group").equals(group).toArray();
    if (records.length === 0 && !metadata) {
      throw new Error("Group not found.");
    }
    if (await db.library.get([group, card.text])) {
      throw new Error("A card with this text already exists in this group.");
    }
    await db.library.add({
      ...card,
      group,
      learningProgress: { stage: 0, review: 0 },
    });
    const existing = sortLibraryRecords(records, metadata ? [metadata] : []);
    await db.contentMetadata.put({
      ...metadata,
      group,
      cardOrder: [...existing.map((record) => record.text), card.text],
    });
  });
}

export async function editLibraryCard(
  group: string,
  originalText: string,
  newText: string,
  answers: string[],
) {
  await assertNoBuiltInGroups([group], "edited");
  const card = normalizeCardInput(newText, answers);

  await db.transaction("rw", db.library, db.contentMetadata, async () => {
    const record = await db.library.get([group, originalText]);
    if (!record) throw new Error("Card not found.");
    if (
      card.text !== originalText &&
      (await db.library.get([group, card.text]))
    ) {
      throw new Error("A card with this text already exists in this group.");
    }
    const updated = {
      ...record,
      ...card,
    };
    if (card.text === originalText) {
      await db.library.put(updated);
    } else {
      const metadata = await db.contentMetadata.get(group);
      const records = await db.library.where("group").equals(group).toArray();
      const order = sortLibraryRecords(records, metadata ? [metadata] : []).map(
        (item) => (item.text === originalText ? card.text : item.text),
      );
      await db.library.add(updated);
      await db.library
        .where("[group+text]")
        .equals([group, originalText])
        .delete();
      await db.contentMetadata.put({ ...metadata, group, cardOrder: order });
    }
  });
}

export async function importLibraryRows(
  rows: LibraryImportRow[],
  courseId?: string,
) {
  await assertNoBuiltInGroups(
    rows.map((row) => row.group),
    "imported or overwritten",
  );

  const progressByGroup: ProgressMap = {};
  const recordsByGroup = new Map<string, Map<string, LibraryRecord>>();
  const pendingRecords = new Map<string, LibraryRecord>();

  await db.transaction(
    "rw",
    db.library,
    db.contentMetadata,
    db.courses,
    db.courseGroups,
    async () => {
      if (
        courseId &&
        courseId !== UNASSIGNED_COURSE_ID &&
        !(await db.courses.get(courseId))
      ) {
        throw new Error("Course not found or cannot be changed.");
      }
      const newGroups = new Set<string>();
      if (courseId) {
        for (const group of new Set(rows.map((row) => row.group))) {
          const exists =
            Boolean(await db.contentMetadata.get(group)) ||
            (await db.library.where("group").equals(group).count()) > 0;
          const assignment = await db.courseGroups.get(group);
          if (
            exists &&
            (assignment?.courseId ?? UNASSIGNED_COURSE_ID) !== courseId
          ) {
            throw new Error(`Group '${group}' belongs to another course.`);
          }
          if (!exists) newGroups.add(group);
        }
      }
      const importedOrder = new Map<string, Set<string>>();
      for (const row of rows) {
        if (!progressByGroup[row.group]) {
          const storedRows = await db.library
            .where("group")
            .equals(row.group)
            .toArray();
          progressByGroup[row.group] = Object.fromEntries(
            storedRows.map((record) => [record.text, record.learningProgress]),
          );
          const metadata = await db.contentMetadata.get(row.group);
          recordsByGroup.set(
            row.group,
            new Map(
              sortLibraryRecords(storedRows, metadata ? [metadata] : []).map(
                (record) => [record.text, record],
              ),
            ),
          );
          importedOrder.set(row.group, new Set());
        }
        importedOrder.get(row.group)!.add(row.card.text);

        const existing = progressByGroup[row.group][row.card.text] ?? {
          stage: 0,
          review: 0,
        };
        progressByGroup[row.group][row.card.text] = {
          ...existing,
          ...row.progress,
        };
        const groupRecords = recordsByGroup.get(row.group)!;
        const record = {
          ...groupRecords.get(row.card.text),
          ...row.card,
          group: row.group,
          learningProgress: progressByGroup[row.group][row.card.text],
        };
        groupRecords.set(row.card.text, record);
        pendingRecords.set(JSON.stringify([row.group, row.card.text]), record);
      }

      await db.library.bulkPut([...pendingRecords.values()]);
      for (const [group, imported] of importedOrder) {
        const metadata = await db.contentMetadata.get(group);
        const existing = [...recordsByGroup.get(group)!.keys()].filter(
          (text) => !imported.has(text),
        );
        await db.contentMetadata.put({
          ...metadata,
          group,
          cardOrder: [...imported, ...existing],
        });
      }
      if (courseId && courseId !== UNASSIGNED_COURSE_ID) {
        await db.courseGroups.bulkPut(
          [...newGroups].map((group) => ({ group, courseId })),
        );
      }
    },
  );

  return progressByGroup;
}

export const UNASSIGNED_COURSE_ID = "my-groups";

export function getCourseGroupKeys(
  courseIds: string[],
  options: ContentOption[],
  courses: LibraryCourse[],
  assignments: CourseGroup[],
) {
  const selected = new Set(courseIds);
  return options
    .filter((option) => {
      if (option.isBuiltIn) {
        return (
          (option.builtInCourseId !== undefined &&
            selected.has(option.builtInCourseId)) ||
          courses.some(
            (course) =>
              selected.has(course.id) &&
              course.builtInGroups?.includes(option.key),
          ) ||
          (option.builtInCourseId === undefined &&
            selected.has(
              assignments.find((entry) => entry.group === option.key)
                ?.courseId ?? UNASSIGNED_COURSE_ID,
            ))
        );
      }
      const owner =
        assignments.find((entry) => entry.group === option.key)?.courseId ??
        UNASSIGNED_COURSE_ID;
      return (
        selected.has(owner) &&
        (owner === UNASSIGNED_COURSE_ID ||
          courses.some((course) => course.id === owner))
      );
    })
    .map((option) => option.key);
}

export async function getLibraryCourses() {
  return db.courses.toArray();
}

export async function getCourseGroups() {
  return db.courseGroups.toArray();
}

export async function saveLibraryCourse(
  id: string | null,
  name: string,
  groups: string[],
) {
  const courseName = name.trim();
  if (!courseName) throw new Error("Course name is required.");
  const builtInGroupKeys = new Set((await getBuiltInContentByGroup()).keys());
  const builtInGroups = groups.filter((group) => builtInGroupKeys.has(group));
  const customGroups = groups.filter((group) => !builtInGroupKeys.has(group));
  const courseId = id ?? crypto.randomUUID();
  if (
    courseId === UNASSIGNED_COURSE_ID ||
    BUILT_IN_COURSES.some((course) => course.id === courseId)
  ) {
    throw new Error("Built-in courses cannot be changed.");
  }

  await db.transaction(
    "rw",
    db.courses,
    db.courseGroups,
    db.library,
    db.contentMetadata,
    async () => {
      if (id && !(await db.courses.get(id))) {
        throw new Error("Course not found.");
      }
      const courses = await db.courses.toArray();
      if (
        [
          ...BUILT_IN_COURSES,
          { id: UNASSIGNED_COURSE_ID, name: "My Groups" },
          ...courses,
        ].some(
          (course) =>
            course.id !== courseId &&
            course.name.toLocaleLowerCase() === courseName.toLocaleLowerCase(),
        )
      ) {
        throw new Error("A course with this name already exists.");
      }
      const availableGroups = new Set(await getUniqueContentGroups());
      if (groups.some((group) => !availableGroups.has(group))) {
        throw new Error("A selected group no longer exists.");
      }
      await db.courses.put({ id: courseId, name: courseName, builtInGroups });
      const previousGroups = await db.courseGroups
        .where("courseId")
        .equals(courseId)
        .toArray();
      const selectedGroups = new Set(customGroups);
      await db.courseGroups.bulkDelete(
        previousGroups
          .filter(({ group }) => !selectedGroups.has(group))
          .map(({ group }) => group),
      );
      await db.courseGroups.bulkPut(
        customGroups.map((group) => ({ group, courseId })),
      );
    },
  );
  return courseId;
}

export async function deleteLibraryCourse(id: string) {
  if (
    id === UNASSIGNED_COURSE_ID ||
    BUILT_IN_COURSES.some((course) => course.id === id)
  ) {
    throw new Error("Built-in courses cannot be deleted.");
  }
  await db.transaction("rw", db.courses, db.courseGroups, async () => {
    if (!(await db.courses.get(id))) throw new Error("Course not found.");
    await db.courseGroups.where("courseId").equals(id).delete();
    await db.courses.delete(id);
  });
}

async function assertNoBuiltInGroups(groups: Iterable<string>, action: string) {
  const builtInGroups = await getBuiltInContentByGroup();
  const attemptedGroups = [
    ...new Set([...groups].filter((group) => builtInGroups.has(group))),
  ];
  if (attemptedGroups.length > 0) {
    throw new Error(
      `Built-in collections cannot be ${action}: ${attemptedGroups.join(", ")}.`,
    );
  }
}

async function getStoreCountForGroup(group: string) {
  return db.library.where("group").equals(group).count();
}

async function decompressOrDecodeBuffer(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return new TextDecoder().decode(buffer);
  }

  if (typeof DecompressionStream === "undefined") {
    throw new Error("Browser does not support gzip decompression.");
  }

  const ds = new DecompressionStream("gzip");
  return new Response(new Blob([buffer]).stream().pipeThrough(ds)).text();
}

async function loadBuiltInContentByGroup() {
  const groups = new Map<string, BuiltInGroupContent>();
  const assets = await Promise.all(
    BUILT_IN_CONTENT_ASSETS.map(async ([filePath, url]) => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to load built-in content file '${filePath}'.`);
      }
      const contentType = response.headers.get("content-type")?.toLowerCase();
      if (contentType?.includes("text/html")) {
        throw new Error(
          `Built-in content file '${filePath}' returned an HTML page.`,
        );
      }
      const csvText = /\.csv\.gz$/i.test(filePath)
        ? await decompressOrDecodeBuffer(await response.arrayBuffer())
        : await response.text();
      return { filePath, csvText };
    }),
  );

  for (const asset of assets) {
    if (!asset) continue;
    const { filePath, csvText } = asset;
    const rows = parseCsv(csvText);
    if (
      rows.length === 0 ||
      !Object.prototype.hasOwnProperty.call(rows[0], "group")
    ) {
      continue;
    }
    const fileName = filePath
      .split("/")
      .pop()!
      .replace(/\.csv(?:\.gz)?$/i, "");

    for (const row of rows) {
      if (typeof row.group !== "string" || !row.group.trim()) {
        throw new Error(
          `Built-in content file '${filePath}' has an invalid group value.`,
        );
      }
      if (!Object.prototype.hasOwnProperty.call(row, "text")) {
        throw new Error(
          `Built-in content file '${filePath}' is missing the 'text' column.`,
        );
      }
      const courseId = getBuiltInCourseIdForGroup(row.group, fileName);
      const group = groups.get(row.group) ?? { rows: [], courseId };
      if (group.courseId && courseId && group.courseId !== courseId) {
        throw new Error(
          `Built-in group '${row.group}' is assigned to multiple courses.`,
        );
      }
      group.courseId ??= courseId;
      group.rows.push(row);
      groups.set(row.group, group);
    }
  }
  return groups;
}

function getBuiltInContentByGroup() {
  if (!builtInContentPromise) {
    builtInContentPromise = loadBuiltInContentByGroup().catch((error) => {
      builtInContentPromise = undefined;
      throw error;
    });
  }
  return builtInContentPromise;
}

async function getBuiltInRowsForGroup(group: string) {
  return (await getBuiltInContentByGroup()).get(group);
}

export async function getGroupOverviewProgress(
  group: string,
): Promise<ProgressEntry[]> {
  const records = await db.library.where("group").equals(group).toArray();
  if (records.length > 0) {
    return records.map((record) => record.learningProgress);
  }
  const content = await getBuiltInRowsForGroup(group);
  return content ? content.rows.map(() => ({ stage: 0, review: 0 })) : [];
}

async function fetchAndSeed(currentGroup: string) {
  const content = await getBuiltInRowsForGroup(currentGroup);
  if (!content) {
    throw new Error(`Built-in group '${currentGroup}' was not found.`);
  }
  const { rows } = content;
  const cardOrder = rows.map((item) => {
    if (typeof item.text !== "string") {
      throw new Error(
        `Built-in group '${currentGroup}' has a non-string text value.`,
      );
    }
    return item.text;
  });

  await db.transaction("rw", db.library, db.contentMetadata, async () => {
    await db.library.bulkPut(
      rows.map((item) => ({
        ...item,
        group: currentGroup,
        learningProgress: { stage: 0, review: 0 },
      })),
    );
    const metadata = await db.contentMetadata.get(currentGroup);
    await db.contentMetadata.put({
      ...metadata,
      group: currentGroup,
      cardOrder,
    });
  });
}

export async function getAllCardsForGroup(
  currentGroup: string,
): Promise<Card[]> {
  const [records, metadata] = await Promise.all([
    db.library.where("group").equals(currentGroup).toArray(),
    db.contentMetadata.get(currentGroup),
  ]);
  return sortLibraryRecords(records, metadata ? [metadata] : []).map(
    toContentRecord,
  );
}

async function deleteContentMetadata(group: string) {
  await db.contentMetadata.delete(group);
}

function deleteContentRecords(group: string) {
  return db.library.where("group").equals(group).delete();
}

export async function deleteContent(group: string) {
  await assertNoBuiltInGroups([group], "deleted");
  await Promise.all([
    deleteContentRecords(group),
    deleteContentMetadata(group),
    db.courseGroups.delete(group),
  ]);
}

export async function deleteLibraryRows(
  rows: Array<{ group: string; text: string }>,
) {
  await assertNoBuiltInGroups(
    rows.map((row) => row.group),
    "deleted",
  );

  await db.transaction(
    "rw",
    db.library,
    db.contentMetadata,
    db.courseGroups,
    async () => {
      await db.library
        .where("[group+text]")
        .anyOf(rows.map(({ group, text }) => [group, text]))
        .delete();
      for (const group of new Set(rows.map((row) => row.group))) {
        const metadata = await db.contentMetadata.get(group);
        const remaining = await db.library
          .where("group")
          .equals(group)
          .toArray();
        if (remaining.length === 0 && !metadata?.importedAt) {
          await db.contentMetadata.delete(group);
          await db.courseGroups.delete(group);
        } else if (metadata?.cardOrder) {
          const remainingTexts = new Set(
            remaining.map((record) => record.text),
          );
          await db.contentMetadata.put({
            ...metadata,
            cardOrder: metadata.cardOrder.filter((text) =>
              remainingTexts.has(text),
            ),
          });
        }
      }
    },
  );
}

export async function getUniqueContentGroups() {
  const groups = new Set((await getBuiltInContentByGroup()).keys());
  const [records, metadata] = await Promise.all([
    db.library.toArray(),
    db.contentMetadata.toArray(),
  ]);
  for (const record of records) {
    if (record.group) groups.add(record.group);
  }
  for (const item of metadata) {
    if (item.group) groups.add(item.group);
  }

  return Array.from(groups);
}

export async function getContentOptions() {
  const storedGroups = await getUniqueContentGroups();
  const optionSet = new Set<string>();
  const options: ContentOption[] = [];
  const builtInContent = await getBuiltInContentByGroup();

  for (const [group, content] of builtInContent) {
    optionSet.add(group);
    options.push({
      key: group,
      label: group,
      isBuiltIn: true,
      ...(content.courseId ? { builtInCourseId: content.courseId } : {}),
    });
  }

  for (const group of storedGroups) {
    if (optionSet.has(group)) continue;
    optionSet.add(group);
    options.push({
      key: group,
      label: group,
      isBuiltIn: false,
    });
  }

  return options;
}

export async function createLibraryGroup(
  name: string,
  courseId = UNASSIGNED_COURSE_ID,
) {
  const group = name.trim();
  if (!group) throw new Error("Group name is required.");
  const normalized = group.toLocaleLowerCase();

  await db.transaction(
    "rw",
    db.library,
    db.contentMetadata,
    db.courses,
    db.courseGroups,
    async () => {
      if (
        courseId !== UNASSIGNED_COURSE_ID &&
        !(await db.courses.get(courseId))
      ) {
        throw new Error("Course not found or cannot be changed.");
      }
      const options = await getContentOptions();
      if (
        options.some(
          (option) =>
            option.key.toLocaleLowerCase() === normalized ||
            option.label.trim().toLocaleLowerCase() === normalized,
        )
      ) {
        throw new Error("A group with this name already exists.");
      }
      await db.contentMetadata.add({
        group,
        importedAt: Date.now(),
      });
      if (courseId !== UNASSIGNED_COURSE_ID) {
        await db.courseGroups.put({ group, courseId });
      }
    },
  );
  return group;
}

export async function importContent(group: string, cards: Card[]) {
  await assertNoBuiltInGroups([group], "imported or replaced");
  await db.transaction("rw", db.library, db.contentMetadata, async () => {
    const existingRows = await db.library
      .where("group")
      .equals(group)
      .toArray();
    const existingProgress = new Map(
      existingRows.map((record) => [record.text, record.learningProgress]),
    );
    await db.library.where("group").equals(group).delete();
    await db.library.bulkPut(
      cards.map((item) => ({
        ...item,
        group,
        learningProgress: existingProgress.get(item.text) ?? {
          stage: 0,
          review: 0,
        },
      })),
    );
    const metadata = await db.contentMetadata.get(group);
    await db.contentMetadata.put({
      ...metadata,
      group,
      cardOrder: cards.map((card) => card.text),
    });
  });
}

export async function initializeGroupContent(currentGroup: string) {
  const groupCount = await getStoreCountForGroup(currentGroup);

  if (groupCount > 0) return getAllCardsForGroup(currentGroup);
  if (!(await getBuiltInContentByGroup()).has(currentGroup)) return [];

  await fetchAndSeed(currentGroup);
  return getAllCardsForGroup(currentGroup);
}

export async function deleteAppDatabase() {
  await db.delete();
}
