import "fake-indexeddb/auto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  addLibraryCard,
  createLibraryGroup,
  db,
  getContentOptions,
} from "../../src/db";
import { useAppStore } from "../../src/store/useAppStore";

describe("app store actions", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(async () => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const requestUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const path = new URL(requestUrl, window.location.origin).pathname;
      if (path.startsWith("/content/")) {
        const file = await readFile(resolve(cwd(), path.slice(1)));
        return new Response(file, {
          headers: {
            "content-type": path.endsWith(".gz")
              ? "application/gzip"
              : "text/csv",
          },
        });
      }
      return originalFetch(input, init);
    };
    await db.open();
    await Promise.all(db.tables.map((table) => table.clear()));
    useAppStore.setState({
      _hasHydrated: true,
      initialized: false,
      contentOptions: [],
      cards: [],
      learningSessionReady: false,
      currentCard: null,
      currentGroup: "civics",
      selectedCourseIds: [],
      now: 0,
      progress: {},
      theme: "system",
      isLeftHanded: false,
      autoPronounce: false,
      autoPronounceAnswer: false,
      textLanguage: "en-US",
      answerLanguage: "ru-RU",
      autoMode: false,
      reverseCards: false,
      showHints: true,
      reviewIntervals: [1, 2, 4],
      libraryNavOpen: false,
    });
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    globalThis.fetch = originalFetch;
  });

  test("updates preference and session state through the store actions", () => {
    const store = useAppStore.getState();
    const card = { front: "hello", back: "bonjour" };
    store.setContentOptions([{ key: "greetings", label: "Greetings" }]);
    store.setCards([card]);
    store.setCurrentCard(card);
    store.setCurrentGroup("greetings");
    store.setSelectedCourseIds(["romanian"]);
    store.setNow(123);
    store.setTheme("dark");
    store.setIsLeftHanded(true);
    store.setAutoPronounce(true);
    store.setAutoPronounceAnswer(true);
    store.setTextLanguage("fr-FR");
    store.setAnswerLanguage("en-US");
    store.setAutoMode(true);
    store.setReverseCards(true);
    store.setShowHints(false);
    store.setReviewIntervals([2, 5, 10]);
    store.setLibraryNavOpen(true);

    expect(useAppStore.getState()).toMatchObject({
      contentOptions: [{ key: "greetings", label: "Greetings" }],
      cards: [card],
      currentCard: card,
      currentGroup: "greetings",
      selectedCourseIds: ["romanian"],
      learningSessionReady: false,
      now: 123,
      theme: "dark",
      isLeftHanded: true,
      autoPronounce: true,
      autoPronounceAnswer: true,
      textLanguage: "fr-FR",
      answerLanguage: "en-US",
      autoMode: true,
      reverseCards: true,
      showHints: false,
      reviewIntervals: [2, 5, 10],
      libraryNavOpen: true,
    });

    store.setCurrentCard(card);
    useAppStore.setState({ learningSessionReady: true });
    store.resetLearningSession();
    expect(useAppStore.getState()).toMatchObject({
      currentCard: null,
      learningSessionReady: false,
    });
  });

  test("refreshes content options and loads a custom group into the learning state", async () => {
    await getContentOptions();
    const group = await createLibraryGroup("Store group");
    await addLibraryCard(group, "hello", "bonjour");

    const store = useAppStore.getState();
    const options = await store.refreshContentOptions("missing");
    expect(options.some((option) => option.key === group)).toBe(true);
    expect(useAppStore.getState().currentGroup).toBe(options[0].key);

    await store.loadGroupData(group);
    expect(useAppStore.getState()).toMatchObject({
      cards: [{ front: "hello", back: "bonjour" }],
      currentGroup: group,
      learningSessionReady: false,
      progress: { [group]: { hello: { stage: 0, review: 0 } } },
    });
  });

  test("rejects empty learning selections and loads unique groups", async () => {
    const group = await createLibraryGroup("Study group");
    await addLibraryCard(group, "one", "un");
    await expect(useAppStore.getState().loadLearningGroups([])).rejects.toThrow(
      "Select a course with groups to learn.",
    );

    await useAppStore.getState().loadLearningGroups([group, group]);
    expect(useAppStore.getState()).toMatchObject({
      cards: [{ front: "one", back: "un", group }],
      currentCard: null,
      currentGroup: group,
      learningSessionReady: true,
      progress: { [group]: { one: { stage: 0, review: 0 } } },
    });
  });

  test("initializes the selected group and falls back from an invalid group", async () => {
    await getContentOptions();
    const group = await createLibraryGroup("Startup group");
    await addLibraryCard(group, "hello", "bonjour");
    useAppStore.setState({ currentGroup: group });

    await useAppStore.getState().initialize();
    expect(useAppStore.getState()).toMatchObject({
      initialized: true,
      currentGroup: group,
      cards: [{ front: "hello", back: "bonjour" }],
    });

    useAppStore.setState({ initialized: false, currentGroup: "removed group" });
    await useAppStore.getState().initialize();
    expect(useAppStore.getState().initialized).toBe(true);
    expect(useAppStore.getState().currentGroup).not.toBe("removed group");
  });

  test("persists learning progress and updates hydration state", async () => {
    const group = await createLibraryGroup("Progress group");
    await addLibraryCard(group, "hello", "bonjour");
    const progress = { [group]: { hello: { stage: 2, review: 1 } } };
    await useAppStore.getState().setProgress(progress);

    expect(useAppStore.getState().progress[group].hello).toEqual({
      stage: 2,
      review: 1,
    });
    expect(await db.library.get([group, "hello"])).toMatchObject({
      learningProgress: { stage: 2, review: 1 },
    });
    useAppStore.getState().setHasHydrated(false);
    expect(useAppStore.getState()._hasHydrated).toBe(false);
  });
});
