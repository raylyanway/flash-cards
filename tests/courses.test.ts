import "fake-indexeddb/auto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";
import assert from "node:assert/strict";
import { act, createElement, useCallback, useState } from "react";
import * as library from "../src/db.ts";
import { SearchableDialogHeader } from "../src/components/SearchableDialogParts.tsx";
import { TimedAlert } from "../src/components/TimedAlert.tsx";
import * as scrollFades from "../src/hooks/useScrollFades.ts";
import { useLearningSession } from "../src/hooks/useLearningSession.ts";
import * as cardProgress from "../src/utils/cardProgress.ts";
import { useAppStore } from "../src/store/useAppStore.ts";
import { test } from "vitest";

async function runScenario(name, callback) {
  try {
    await callback();
  } catch (cause) {
    throw new Error(`Integration scenario "${name}" failed`, { cause });
  }
}

function replaceGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
}

class MockSpeechSynthesisUtterance {
  text: string;
  lang = "";
  pitch = 1;
  rate = 1;
  voice: { lang: string } | null = null;
  onend = () => {};
  onerror = () => {};

  constructor(text: string) {
    this.text = text;
  }
}

test("courses preserve and organize library data", async () => {
  const originalFetch = globalThis.fetch;
  const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.startsWith("/content/")) {
      const file = await readFile(resolve(projectRoot, url.slice(1)));
      return new Response(file, {
        headers: {
          "content-type": url.endsWith(".gz") ? "application/gzip" : "text/csv",
        },
      });
    }
    return originalFetch(input, init);
  };
  try {
    const builtInOptions = await library.getContentOptions();
    assert.deepEqual(
      builtInOptions
        .filter((option) => option.isBuiltIn)
        .map(({ key, label }) => [key, label]),
      [
        ["civics", "civics"],
        ["numbers", "numbers"],
        ["Informal Greetings", "Informal Greetings"],
        ["Formal Greetings", "Formal Greetings"],
        ["Exchanging Greetings", "Exchanging Greetings"],
        ["Introducing Yourself Informally", "Introducing Yourself Informally"],
        ["Introducing Yourself Formally", "Introducing Yourself Formally"],
        ["Introducing Other People", "Introducing Other People"],
        ["Real Life Greetings", "Real Life Greetings"],
        ["Real Life Introducing", "Real Life Introducing"],
      ],
    );
    assert.equal(
      builtInOptions.find((option) => option.key === "civics").builtInCourseId,
      "civics",
    );
    assert.equal(
      builtInOptions.find((option) => option.key === "numbers").builtInCourseId,
      undefined,
    );
    assert.deepEqual(
      builtInOptions
        .filter((option) =>
          [
            "Informal Greetings",
            "Formal Greetings",
            "Exchanging Greetings",
            "Introducing Yourself Informally",
            "Introducing Yourself Formally",
            "Introducing Other People",
            "Real Life Greetings",
            "Real Life Introducing",
          ].includes(option.key),
        )
        .map((option) => option.builtInCourseId),
      Array(8).fill("romanian"),
    );
    assert.deepEqual(library.BUILT_IN_COURSES, [
      { id: "civics", name: "Civics", groups: ["civics"] },
      {
        id: "romanian",
        name: "Romanian",
        files: ["romanian"],
      },
    ]);
    assert.deepEqual(library.getBuiltInCoursesWithGroups([]), []);
    assert.deepEqual(
      library
        .getBuiltInCoursesWithGroups(
          builtInOptions.filter(
            (option) => option.builtInCourseId === "romanian",
          ),
        )
        .map((course) => course.id),
      ["romanian"],
    );
    assert.equal(
      library.getBuiltInCourseIdForGroup("numbers", "numbers", [
        {
          id: "numbers-course",
          name: "Numbers",
          groups: [],
          files: ["numbers"],
        },
      ]),
      "numbers-course",
    );
    assert.equal(
      library.getBuiltInCourseIdForGroup("numbers", "numbers", [
        {
          id: "numbers-course",
          name: "Numbers",
          groups: [],
          files: ["numbers"],
          excludeGroups: ["numbers"],
        },
      ]),
      undefined,
    );

    await runScenario(
      "scroll highlights track delayed content and page scrolling",
      async () => {
        const { usePageScrollFades, useScrollFades } = scrollFades;
        const originalWindow = globalThis.window;
        const originalDocument = globalThis.document;
        const originalObserver = globalThis.ResizeObserver;
        const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
        const window = new Window();
        replaceGlobal("window", window);
        replaceGlobal("document", window.document);
        let edges;
        let notifyResize;
        replaceGlobal(
          "ResizeObserver",
          class {
            constructor(callback) {
              notifyResize = callback;
            }
            observe() {}
            disconnect() {}
          },
        );
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        let updateEdges;
        function ScrollContent({ visible }) {
          const scroll = useScrollFades("unchanged");
          edges = scroll.edges;
          updateEdges = scroll.updateEdges;
          const bindElement = useCallback(
            (element) => {
              if (element) {
                Object.defineProperties(element, {
                  scrollHeight: { value: 100, configurable: true },
                  clientHeight: { value: 20, configurable: true },
                });
              }
              scroll.elementRef(element);
            },
            [scroll.elementRef],
          );
          return visible ? createElement("div", { ref: bindElement }) : null;
        }
        let root;
        try {
          const { createRoot } = await import("react-dom/client");
          const container = document.createElement("div");
          document.body.append(container);
          root = createRoot(container);
          await act(async () => {
            root.render(createElement(ScrollContent, { visible: false }));
          });
          await act(async () => updateEdges());
          assert.deepEqual(edges, { top: false, bottom: false });
          await act(async () => {
            root.render(createElement(ScrollContent, { visible: true }));
          });
          assert.deepEqual(edges, { top: false, bottom: true });
          const element = container.firstElementChild;
          element.scrollTop = 80;
          await act(async () => {
            element.dispatchEvent(new Event("scroll"));
          });
          assert.deepEqual(edges, { top: true, bottom: false });
          const documentElement = window.document.documentElement;
          let documentHeight = 100;
          Object.defineProperties(documentElement, {
            scrollHeight: { get: () => documentHeight, configurable: true },
            clientHeight: { value: 20, configurable: true },
            scrollTop: { value: 0, writable: true, configurable: true },
          });
          Object.defineProperty(window.document, "scrollingElement", {
            value: documentElement,
            configurable: true,
          });
          function PageScroll() {
            edges = usePageScrollFades();
            return null;
          }
          await act(async () => {
            root.render(createElement(PageScroll));
          });
          assert.deepEqual(edges, { top: false, bottom: true });
          documentElement.scrollTop = 80;
          await act(async () => {
            window.dispatchEvent(new window.Event("scroll"));
          });
          assert.deepEqual(edges, { top: true, bottom: false });
          documentHeight = 20;
          documentElement.scrollTop = 0;
          await act(async () => {
            notifyResize();
          });
          assert.deepEqual(edges, { top: false, bottom: false });
          Object.defineProperty(window.document, "scrollingElement", {
            value: null,
            configurable: true,
          });
          documentHeight = 100;
          await act(async () => {
            window.dispatchEvent(new window.Event("scroll"));
          });
          assert.deepEqual(edges, { top: false, bottom: true });
        } finally {
          if (root)
            await act(async () => {
              root.unmount();
            });
          globalThis.window = originalWindow;
          globalThis.document = originalDocument;
          globalThis.ResizeObserver = originalObserver;
          globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
          window.close();
        }
      },
    );
    await runScenario(
      "course search header handles keyboard dismissal",
      async () => {
        const originalWindow = globalThis.window;
        const originalDocument = globalThis.document;
        const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
        const window = new Window();
        replaceGlobal("window", window);
        replaceGlobal("document", window.document);
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        let root;
        try {
          const { createRoot } = await import("react-dom/client");
          const { CacheProvider } = await import("@emotion/react");
          const { default: createCache } = await import("@emotion/cache");
          function HeaderHarness() {
            const [open, setOpen] = useState(false);
            const [value, setValue] = useState("group");
            return createElement(
              "form",
              null,
              createElement(SearchableDialogHeader, {
                title: "Add new course",
                titleId: "course-title",
                searchLabel: "Search groups",
                value,
                onChange: setValue,
                open,
                onOpenChange: setOpen,
                primaryField: createElement("input", {
                  "aria-label": "Course name",
                  value: "Example course",
                  readOnly: true,
                }),
              }),
            );
          }
          const container = document.createElement("div");
          document.body.append(container);
          root = createRoot(container);
          await act(async () => {
            root.render(
              createElement(
                CacheProvider,
                {
                  value: createCache({
                    key: "test",
                    container: document.head,
                  }),
                },
                createElement(HeaderHarness),
              ),
            );
          });
          await act(async () => {
            container
              .querySelector<HTMLInputElement>('[aria-label="Search groups"]')
              ?.click();
          });
          const courseName = container.querySelector<HTMLInputElement>(
            'input[aria-label="Course name"]',
          );
          assert.ok(courseName.closest("[hidden]"));
          assert.equal(courseName.value, "Example course");
          const input = container.querySelector<HTMLInputElement>(
            'input[aria-label="Search groups"]',
          );
          assert.ok(input);
          const enter = new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          });
          await act(async () => {
            input.dispatchEvent(enter);
          });
          assert.equal(enter.defaultPrevented, true);
          await act(async () => {
            input.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "Escape",
                bubbles: true,
              }),
            );
          });
          assert.equal(
            container.querySelector('input[aria-label="Search groups"]'),
            null,
          );
          assert.equal(courseName.closest("[hidden]"), null);
          assert.equal(courseName.value, "Example course");
          assert.equal(
            window.document.activeElement.getAttribute("aria-label"),
            "Search groups",
          );
        } finally {
          if (root)
            await act(async () => {
              root.unmount();
            });
          globalThis.window = originalWindow;
          globalThis.document = originalDocument;
          globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
          window.close();
        }
      },
    );
    await runScenario(
      "scroll highlights follow the available content",
      async () => {
        const { getScrollEdges } = scrollFades;
        assert.deepEqual(
          getScrollEdges({ scrollHeight: 100, clientHeight: 20, scrollTop: 0 }),
          { top: false, bottom: true },
        );
        assert.deepEqual(
          getScrollEdges({
            scrollHeight: 100,
            clientHeight: 20,
            scrollTop: 40,
          }),
          { top: true, bottom: true },
        );
        assert.deepEqual(
          getScrollEdges({
            scrollHeight: 100,
            clientHeight: 20,
            scrollTop: 80,
          }),
          { top: true, bottom: false },
        );
        assert.deepEqual(
          getScrollEdges({ scrollHeight: 20, clientHeight: 20, scrollTop: 0 }),
          { top: false, bottom: false },
        );
      },
    );
    await runScenario(
      "alerts close after five seconds or by button",
      async () => {
        const originalWindow = globalThis.window;
        const originalDocument = globalThis.document;
        const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
        const window = new Window();
        replaceGlobal("window", window);
        replaceGlobal("document", window.document);
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        const setTimeout = window.setTimeout.bind(window);
        const clearTimeout = window.clearTimeout.bind(window);
        const timers = [];
        const cleared = [];
        window.setTimeout = (callback, delay, ...args) => {
          if (delay === 5000) {
            const id = 100000 + timers.length;
            timers.push({ id, callback });
            return id;
          }
          return setTimeout(callback, delay, ...args);
        };
        window.clearTimeout = (id) => {
          if (typeof id === "number" && id >= 100000) cleared.push(id);
          else clearTimeout(id);
        };
        let root;
        try {
          const { createRoot } = await import("react-dom/client");
          const { CacheProvider } = await import("@emotion/react");
          const { default: createCache } = await import("@emotion/cache");
          const closeVersions = [];
          function AlertHarness({ version }) {
            const [message, setMessage] = useState("Course name is required");
            return (
              message &&
              createElement(TimedAlert, {
                severity: "error",
                message,
                onClose: () => {
                  closeVersions.push(version);
                  setMessage("");
                },
              })
            );
          }
          const container = document.createElement("div");
          document.body.append(container);
          root = createRoot(container);
          const cache = createCache({
            key: "alert-test",
            container: document.head,
          });
          const renderAlert = (version, key) =>
            createElement(
              CacheProvider,
              { value: cache },
              createElement(AlertHarness, { version, key }),
            );
          await act(async () => {
            root.render(renderAlert(1, "timer"));
          });
          assert.ok(container.querySelector('[aria-label="Close"]'));
          assert.equal(timers.length, 1);
          await act(async () => {
            root.render(renderAlert(2, "timer"));
          });
          assert.equal(timers.length, 1);
          await act(async () => {
            timers[0].callback();
          });
          assert.equal(container.querySelector('[role="alert"]'), null);
          assert.deepEqual(closeVersions, [2]);
          await act(async () => {
            root.render(renderAlert(3, "manual"));
          });
          await act(async () => {
            container
              .querySelector<HTMLButtonElement>('[aria-label="Close"]')
              ?.click();
          });
          assert.equal(container.querySelector('[role="alert"]'), null);
          assert.deepEqual(closeVersions, [2, 3]);
          assert.ok(cleared.includes(timers[1].id));
        } finally {
          if (root)
            await act(async () => {
              root.unmount();
            });
          globalThis.window = originalWindow;
          globalThis.document = originalDocument;
          globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
          window.close();
        }
      },
    );
    await runScenario(
      "sessions distinguish identical words across groups",
      async () => {
        const {
          countSessionStages,
          getNextSessionCard,
          getSessionNextDueTimestamp,
        } = cardProgress;
        const cards = [
          { group: "first", front: "same" },
          { group: "second", front: "same" },
        ];
        const progress = {
          first: { same: { stage: 5, review: 10 } },
          second: { same: { stage: 1, review: 20 } },
        };
        assert.equal(
          getNextSessionCard(cards, progress, "first", 20).group,
          "second",
        );
        assert.equal(getSessionNextDueTimestamp(cards, progress, "first"), 10);
        assert.equal(getNextSessionCard(cards, progress, "first", 5), null);
        assert.equal(
          getNextSessionCard(cards, progress, "first", 10).group,
          "first",
        );
        const counts = countSessionStages(cards, progress, "first");
        assert.equal(counts[1], 1);
        assert.equal(counts[5], 1);
      },
    );
    await runScenario(
      "auto mode reveals and grades cards without interaction",
      async () => {
        const originalWindow = globalThis.window;
        const originalDocument = globalThis.document;
        const originalSpeech = globalThis.speechSynthesis;
        const originalUtterance = globalThis.SpeechSynthesisUtterance;
        const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
        const window = new Window();
        replaceGlobal("window", window);
        replaceGlobal("document", window.document);
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        const spoken: MockSpeechSynthesisUtterance[] = [];
        const voices = [{ lang: "en-US" }, { lang: "ru-RU" }];
        const speech = {
          getVoices: () => voices,
          cancel: () => {},
          speak: (utterance: MockSpeechSynthesisUtterance) =>
            spoken.push(utterance),
        };
        Object.defineProperty(window, "speechSynthesis", {
          configurable: true,
          value: speech,
        });
        replaceGlobal("speechSynthesis", speech);
        replaceGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
        const setTimeout = window.setTimeout.bind(window);
        const clearTimeout = window.clearTimeout.bind(window);
        const timers = new Map();
        let nextTimer = 100000;
        window.setTimeout = (callback, delay, ...args) => {
          if (delay === 3000 || delay === 1600) {
            const id = nextTimer++;
            timers.set(id, { callback, delay });
            return id;
          }
          return setTimeout(callback, delay, ...args);
        };
        window.clearTimeout = (id) => {
          if (typeof id === "number" && id >= 100000) timers.delete(id);
          else clearTimeout(id);
        };
        let root;
        let previousState;
        try {
          const { getSessionNextDueTimestamp } = cardProgress;
          const { createRoot } = await import("react-dom/client");
          previousState = useAppStore.getState();
          useAppStore.setState({
            autoMode: false,
            autoPronounce: false,
            autoPronounceAnswer: true,
            textLanguage: "en-US",
            answerLanguage: "ru-RU",
            currentGroup: "first",
            currentCard: null,
            cards: [
              {
                group: "first",
                front: "same",
                back: "привет",
              },
              { group: "second", front: "same", back: "hello" },
            ],
            progress: {
              first: { same: { stage: 0, review: 0 } },
              second: { same: { stage: 0, review: 0 } },
            },
            setProgress: async (updates) => {
              useAppStore.setState((state) => ({
                progress: { ...state.progress, ...updates },
              }));
            },
          });
          let session;
          function SessionHarness() {
            const cards = useAppStore((state) => state.cards);
            const progress = useAppStore((state) => state.progress);
            session = useLearningSession({
              nextDueTimestamp: getSessionNextDueTimestamp(
                cards,
                progress,
                "first",
              ),
            });
            return null;
          }
          const container = document.createElement("div");
          document.body.append(container);
          root = createRoot(container);
          await act(async () => {
            root.render(createElement(SessionHarness));
          });
          assert.equal(useAppStore.getState().currentCard.group, "first");
          assert.equal(timers.size, 0);
          await act(async () => {
            useAppStore.getState().setAutoMode(true);
          });
          assert.equal(
            [...timers.values()].filter((timer) => timer.delay === 3000).length,
            1,
          );
          const firstTimer = [...timers.keys()][0];
          await act(async () => {
            useAppStore.getState().setNow(Date.now());
          });
          assert.ok(timers.has(firstTimer));
          async function runTimer(delay) {
            const entry = [...timers.entries()].find(
              ([, timer]) => timer.delay === delay,
            );
            assert.ok(entry);
            timers.delete(entry[0]);
            await act(async () => {
              entry[1].callback();
            });
          }
          await runTimer(3000);
          assert.equal(session.answerRevealed, true);
          assert.equal(spoken[0].text, "привет");
          assert.equal(spoken[0].lang, "ru-RU");
          assert.equal(spoken[0].voice, voices[1]);
          assert.equal(session.isSpeaking, true);
          assert.equal(timers.size, 0);
          await act(async () => {
            spoken[0].onend();
          });
          assert.equal(session.isSpeaking, false);
          await runTimer(3000);
          assert.equal(useAppStore.getState().progress.first.same.stage, 1);
          assert.equal(useAppStore.getState().progress.second.same.stage, 0);
          await runTimer(1600);
          assert.equal(useAppStore.getState().currentCard.group, "second");
          assert.equal(session.answerRevealed, false);
          assert.equal(timers.size, 1);
          await act(async () => {
            useAppStore.getState().setAutoMode(false);
          });
          assert.equal(timers.size, 0);
          await act(async () => {
            session.revealAnswer();
          });
          assert.equal(spoken[1].text, "hello");
          assert.equal(spoken[1].lang, "ru-RU");
          assert.equal(spoken[1].voice, voices[1]);
          await act(async () => {
            spoken[1].onend();
          });
          await act(async () => {
            useAppStore.getState().setAutoMode(true);
          });
          assert.equal(timers.size, 1);
          await act(async () => {
            session.stopLearningSession();
          });
          assert.equal(timers.size, 0);
          await act(async () => {
            useAppStore.setState({ reverseCards: true });
            session.pronounceCurrentCard();
          });
          assert.equal(spoken[2].text, "hello");
          assert.equal(spoken[2].lang, "ru-RU");
          await act(async () => {
            spoken[2].onend();
            session.revealAnswer();
          });
          assert.equal(spoken[3].text, "same");
          assert.equal(spoken[3].lang, "en-US");
        } finally {
          if (root)
            await act(async () => {
              root.unmount();
            });
          if (previousState) {
            useAppStore.setState(previousState, true);
          }
          globalThis.window = originalWindow;
          globalThis.document = originalDocument;
          globalThis.speechSynthesis = originalSpeech;
          globalThis.SpeechSynthesisUtterance = originalUtterance;
          globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
          window.close();
        }
      },
    );
    await runScenario("course progress is weighted by card count", async () => {
      const { getLibraryProgress, MASTERED_STAGE } = cardProgress;
      const rows = [
        {
          content: { group: "first", front: "first mastered one" },
          progress: { stage: MASTERED_STAGE, review: 0 },
          isBuiltIn: false,
        },
        {
          content: { group: "first", front: "first mastered two" },
          progress: { stage: MASTERED_STAGE, review: 0 },
          isBuiltIn: false,
        },
        {
          content: { group: "second", front: "second not mastered" },
          progress: { stage: 0, review: 0 },
          isBuiltIn: false,
        },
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
    });
    assert.equal(library.db.verno, 1);
    await library.db.library.add({
      group: "Legacy",
      front: "hello",
      back: "hi",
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
    await assert.rejects(
      library.saveLibraryCourse(null, "   ", []),
      /Course name is required/,
    );

    const firstCourse = await library.saveLibraryCourse(null, "First course", [
      "Legacy",
      "numbers",
    ]);
    assert.deepEqual(await library.getCourseGroups(), [
      { group: "Legacy", courseId: firstCourse },
    ]);
    await library.saveLibraryCourse(firstCourse, "Renamed course", [
      "Legacy",
      "numbers",
    ]);
    assert.equal((await library.getLibraryCourses())[0].name, "Renamed course");
    await library.createLibraryGroup("New group", firstCourse);
    await library.addLibraryCard("New group", "word", "answer");
    assert.ok(
      (await library.getCourseGroups()).some(
        (entry) =>
          entry.group === "New group" && entry.courseId === firstCourse,
      ),
    );
    await runScenario(
      "learning loads unique groups and saves their progress independently",
      async () => {
        await library.addLibraryCard("New group", "hello", "another answer");
        await useAppStore
          .getState()
          .loadLearningGroups(["Legacy", "New group", "Legacy"]);
        const session = useAppStore.getState();
        assert.equal(
          session.cards.filter((card) => card.front === "hello").length,
          2,
        );
        assert.equal(session.progress.Legacy.hello.stage, 5);
        assert.equal(session.progress["New group"].hello.stage, 0);
        assert.equal(session.learningSessionReady, true);
        await session.setProgress({
          "New group": {
            ...session.progress["New group"],
            hello: { stage: 1, review: 456 },
          },
        });
        assert.equal(
          (await library.getProgressForGroup("Legacy")).hello.stage,
          5,
        );
        assert.equal(
          (await library.getProgressForGroup("New group")).hello.stage,
          1,
        );
        const selectedCourses = useAppStore.getState().selectedCourseIds;
        session.setCurrentCard(session.cards[0]);
        session.resetLearningSession();
        assert.equal(useAppStore.getState().learningSessionReady, false);
        assert.equal(useAppStore.getState().currentCard, null);
        assert.deepEqual(
          useAppStore.getState().selectedCourseIds,
          selectedCourses,
        );
        session.setSelectedCourseIds([library.BUILT_IN_COURSES[0].id]);
        assert.equal(useAppStore.getState().learningSessionReady, false);
      },
    );

    const secondCourse = await library.saveLibraryCourse(
      null,
      "Second course",
      ["Legacy", "numbers"],
    );
    assert.equal(
      (await library.getCourseGroups()).find(
        (entry) => entry.group === "Legacy",
      ).courseId,
      secondCourse,
    );
    await assert.rejects(
      library.saveLibraryCourse(library.BUILT_IN_COURSES[0].id, "Changed", []),
      /cannot be changed/,
    );
    assert.ok(
      (await library.getLibraryCourses()).filter((course) =>
        course.builtInGroups.includes("numbers"),
      ).length === 2,
    );
    assert.equal(
      (await library.getCourseGroups()).some(
        (entry) => entry.group === "numbers",
      ),
      false,
    );
    const sharedGroups = library.getCourseGroupKeys(
      [library.BUILT_IN_COURSES[0].id, firstCourse, secondCourse],
      await library.getContentOptions(),
      await library.getLibraryCourses(),
      await library.getCourseGroups(),
    );
    assert.equal(sharedGroups.filter((group) => group === "numbers").length, 1);
    assert.equal(
      library
        .getCourseGroupKeys(
          [library.UNASSIGNED_COURSE_ID],
          await library.getContentOptions(),
          await library.getLibraryCourses(),
          await library.getCourseGroups(),
        )
        .includes("numbers"),
      true,
    );
    await library.db.library.add({
      group: "numbers",
      front: "apple",
      back: "fruit",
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
      ["numbers"],
    );
    assert.ok(
      (await library.getContentOptions()).some(
        (option) => option.key === "numbers" && option.isBuiltIn,
      ),
    );
    assert.equal((await library.getProgressForGroup("numbers")).apple.stage, 7);
    await assert.rejects(
      library.saveLibraryCourse(library.UNASSIGNED_COURSE_ID, "My Groups", [
        "numbers",
      ]),
      /cannot be changed/,
    );
    await assert.rejects(
      library.createLibraryGroup(
        "Invalid group",
        library.BUILT_IN_COURSES[0].id,
      ),
      /cannot be changed/,
    );

    await library.importLibraryRows(
      [{ group: "Imported", card: { front: "cat", back: "animal" } }],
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
          { group: "Fresh", card: { front: "new", back: "new" } },
          { group: "Legacy", card: { front: "hello", back: "changed" } },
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
        .back,
      "hi",
    );

    await library.importLibraryRows(
      [{ group: "Transient", card: { front: "word", back: "answer" } }],
      firstCourse,
    );
    await library.deleteLibraryRows([{ group: "Transient", front: "word" }]);
    assert.equal(
      (await library.getCourseGroups()).some(
        (entry) => entry.group === "Transient",
      ),
      false,
    );
    await library.importLibraryRows(
      [{ group: "Transient", card: { front: "new", back: "answer" } }],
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
      library.deleteLibraryCourse(library.BUILT_IN_COURSES[0].id),
      /cannot be deleted/,
    );
  } finally {
    await library.db.delete();
    globalThis.fetch = originalFetch;
  }
}, 30_000);
