import "fake-indexeddb/auto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "../../src/app/App";
import { db, getContentOptions } from "../../src/db";
import { useAppStore } from "../../src/store/useAppStore";
import {
  DEFAULT_REVIEW_INTERVALS,
  MASTERED_STAGE,
} from "../../src/utils/cardProgress";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

function asHTMLElement(element: Element | null | undefined) {
  if (element == null) return null;
  if (!(element instanceof HTMLElement)) {
    throw new Error("Expected an HTML element.");
  }
  return element;
}

async function setFieldValue(labelText: string, value: string) {
  const label = Array.from(document.body.querySelectorAll("label")).find(
    (candidate) => candidate.textContent?.trim().startsWith(labelText),
  );
  const fieldId = label?.getAttribute("for");
  const field = fieldId
    ? document.getElementById(fieldId)
    : document.querySelector(`[aria-label="${labelText}"]`);
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  )) {
    throw new Error(`Missing input field: ${labelText}`);
  }
  const prototype =
    field instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLTextAreaElement.prototype;
  const valueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (!valueSetter) throw new Error(`Missing value setter: ${labelText}`);
  await act(async () => {
    valueSetter.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function uploadFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [file],
  });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
}

describe("app screens", () => {
  let container: HTMLDivElement;
  let root: Root;
  let previousActEnvironment: boolean | undefined;
  let originalFetch: typeof globalThis.fetch;
  let originalSpeechSynthesis: SpeechSynthesis | undefined;
  const originalLoadLearningGroups = useAppStore.getState().loadLearningGroups;

  beforeEach(async () => {
    previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = globalThis.fetch;
    originalSpeechSynthesis = window.speechSynthesis;
    globalThis.fetch = async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.startsWith("/content/")) {
        const file = await readFile(resolve(cwd(), url.slice(1)));
        return new Response(file, {
          headers: {
            "content-type": url.endsWith(".gz")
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
      initialized: true,
      contentOptions: [],
      cards: [],
      loadLearningGroups: originalLoadLearningGroups,
      learningSessionReady: false,
      currentCard: null,
      currentGroup: "civics",
      selectedCourseIds: [],
      progress: {},
      theme: "light",
      isLeftHanded: false,
      autoPronounce: false,
      autoPronounceAnswer: false,
      textLanguage: "en-US",
      answerLanguage: "ru-RU",
      autoMode: false,
      reverseCards: false,
      showHints: true,
      reviewIntervals: DEFAULT_REVIEW_INTERVALS,
      libraryNavOpen: false,
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
    globalThis.fetch = originalFetch;
    if (originalSpeechSynthesis) {
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: originalSpeechSynthesis,
      });
    } else {
      delete (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
    }
    window.sessionStorage.removeItem("flash-cards-database-reset");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function renderRoute(path: string) {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  test("home screen opens the course picker and handles an empty selection", async () => {
    await renderRoute("/");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(container.textContent).toContain("Study overview");
    expect(container.textContent).toContain("No courses selected.");

    const chooseCourses = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.includes("Choose courses"));
    expect(chooseCourses).toBeDefined();
    await act(async () => chooseCourses?.click());
    expect(document.body.textContent).toContain("Choose courses");
    expect(document.body.textContent).toContain("My Groups");

    const cancel = Array.from(document.body.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Cancel",
    );
    await act(async () => {
      cancel?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  test("home retries after course storage fails", async () => {
    const readCourses = vi
      .spyOn(db.courses, "toArray")
      .mockRejectedValueOnce(new Error("Course storage failed"))
      .mockRejectedValueOnce("Unexpected storage error");
    await renderRoute("/");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(container.textContent).toContain("Course storage failed");

    const closeAlert = document.querySelector(
      '[role="alert"] button[aria-label="Close"]',
    );
    expect(closeAlert).not.toBeNull();
    await act(async () => asHTMLElement(closeAlert)?.click());
    expect(container.textContent).not.toContain("Course storage failed");

    const retryAfterClose = Array.from(
      container.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Retry loading courses");
    expect(retryAfterClose).toBeDefined();
    await act(async () => {
      asHTMLElement(retryAfterClose)?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(container.textContent).toContain("Unable to load courses");

    const retry = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Retry loading courses",
    );
    readCourses.mockRestore();
    await act(async () => {
      asHTMLElement(retry)?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(container.textContent).not.toContain("Course storage failed");
  });

  test("home screen filters and applies course selections and reports start errors", async () => {
    useAppStore.setState({
      contentOptions: [
        {
          key: "civics",
          label: "Civics",
          isBuiltIn: true,
          builtInCourseId: "civics",
        },
      ],
      selectedCourseIds: ["removed-course"],
    });
    const originalLoadLearningGroups =
      useAppStore.getState().loadLearningGroups;
    const loadLearningGroups = vi
      .fn()
      .mockRejectedValue(new Error("Unable to load selected groups"));
    useAppStore.setState({ loadLearningGroups });
    await renderRoute("/");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(container.textContent).toContain(
      "Some selected courses are no longer available",
    );

    const chooseCourses = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.includes("Choose courses"));
    await act(async () => chooseCourses?.click());
    const civicsLabel = Array.from(
      document.body.querySelectorAll("label"),
    ).find((label) => label.textContent?.includes("Civics"));
    const civicsCheckbox = civicsLabel?.querySelector("input");
    expect(civicsCheckbox).not.toBeNull();
    await act(async () => civicsCheckbox?.click());
    const applyCourses = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Apply");
    await act(async () => applyCourses?.click());
    expect(useAppStore.getState().selectedCourseIds).toEqual(["civics"]);
    expect(container.textContent).toContain("Civics");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const startLearning = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Start learning"),
    );
    expect(startLearning?.hasAttribute("disabled")).toBe(false);
    await act(async () => {
      startLearning?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(loadLearningGroups).toHaveBeenCalledWith(["civics"]);
    expect(container.textContent).toContain("Unable to load selected groups");
    await act(async () => {
      useAppStore.setState({
        loadLearningGroups: originalLoadLearningGroups,
      });
    });
  });

  test("system theme follows the operating system color preference", async () => {
    const mediaQuery = {
      matches: true,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
    const observedModes: boolean[] = [];
    const matchMedia = vi.fn(() => {
      observedModes.push(mediaQuery.matches);
      return mediaQuery;
    });
    vi.stubGlobal("matchMedia", matchMedia);
    useAppStore.setState({ theme: "system" });

    await renderRoute("/settings");
    await act(async () => {
      mediaQuery.matches = false;
      useAppStore.setState({ theme: "light" });
    });
    await act(async () => useAppStore.setState({ theme: "system" }));

    expect(matchMedia).toHaveBeenCalledWith("(prefers-color-scheme: dark)");
    expect(observedModes).toContain(true);
    expect(observedModes).toContain(false);
  });

  test("app scroll indicators update when the page is scrolled", async () => {
    const originalScrollingElement = Object.getOwnPropertyDescriptor(
      document,
      "scrollingElement",
    );
    Object.defineProperty(document, "scrollingElement", {
      configurable: true,
      value: { scrollHeight: 1000, clientHeight: 500, scrollTop: 100 },
    });
    container.id = "root";

    try {
      await renderRoute("/");
      await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
      await act(async () => {
        window.dispatchEvent(new Event("scroll"));
      });
      expect(container.textContent).toContain("Study overview");
    } finally {
      if (originalScrollingElement) {
        Object.defineProperty(
          document,
          "scrollingElement",
          originalScrollingElement,
        );
      } else {
        Reflect.deleteProperty(document, "scrollingElement");
      }
    }
  });

  test("settings screen updates the show-hints preference", async () => {
    await renderRoute("/settings");

    expect(container.textContent).toContain("Settings");
    expect(container.textContent).toContain("Automatically pronounce front");
    expect(container.textContent).toContain("Automatically pronounce back");

    const hintLabel = Array.from(container.querySelectorAll("label")).find(
      (label) => label.textContent?.includes("Show hints"),
    );
    const hintInput = hintLabel?.querySelector("input");
    expect(hintInput).toBeDefined();
    await act(async () => hintInput?.click());
    expect(useAppStore.getState().showHints).toBe(false);

    for (const [labelText, property] of [
      ["Left-handed mode", "isLeftHanded"],
      ["Show answers first", "reverseCards"],
      ["Automatically pronounce front", "autoPronounce"],
      ["Automatically pronounce back", "autoPronounceAnswer"],
      ["Automatically change cards", "autoMode"],
    ] as const) {
      const label = Array.from(container.querySelectorAll("label")).find(
        (candidate) => candidate.textContent?.includes(labelText),
      );
      const input = label?.querySelector("input");
      expect(input).toBeDefined();
      await act(async () => asHTMLElement(input)?.click());
      expect(useAppStore.getState()[property]).toBe(true);
    }

    const darkTheme = container.querySelector(
      'button[aria-label="Dark theme"]',
    );
    expect(darkTheme).not.toBeNull();
    await act(async () => asHTMLElement(darkTheme)?.click());
    expect(darkTheme?.getAttribute("aria-pressed")).toBe("true");

    const editIntervals = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Edit intervals"),
    );
    await act(async () => asHTMLElement(editIntervals)?.click());
    expect(document.body.textContent).toContain("Review intervals");

    await setFieldValue("Stage 1 interval", "0");
    const saveIntervals = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Save");
    expect(saveIntervals).toBeDefined();
    await act(async () => asHTMLElement(saveIntervals)?.click());
    expect(document.body.textContent).toContain(
      "Enter a whole number greater than zero for each interval",
    );
    const closeIntervalError = document.querySelector(
      '[role="alert"] button[aria-label="Close"]',
    );
    await act(async () => asHTMLElement(closeIntervalError)?.click());

    const resetDefaults = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Reset defaults");
    await act(async () => asHTMLElement(resetDefaults)?.click());
    const intervalUnit = document
      .querySelector('[aria-label="Stage 1 interval unit"]')
      ?.closest('[role="combobox"]');
    expect(intervalUnit).not.toBeNull();
    await act(async () => {
      intervalUnit?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const hours = Array.from(document.body.querySelectorAll("li")).find(
      (option) => option.textContent?.trim() === "hours",
    );
    expect(hours).toBeDefined();
    await act(async () => hours?.click());
    expect(saveIntervals).toBeDefined();
    await act(async () => {
      saveIntervals?.click();
    });
    expect(useAppStore.getState().reviewIntervals[0]).toBe(3_600_000);
    await vi.waitFor(() => {
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    });
    const editIntervalsAgain = Array.from(
      container.querySelectorAll("button"),
    ).find((button) => button.textContent?.includes("Edit intervals"));
    await act(async () => editIntervalsAgain?.click());
    const cancelIntervals = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Cancel");
    await act(async () => cancelIntervals?.click());
    await vi.waitFor(() => {
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    });
    const reopenIntervals = Array.from(
      container.querySelectorAll("button"),
    ).find((button) => button.textContent?.includes("Edit intervals"));
    await act(async () => reopenIntervals?.click());
    await act(async () => {
      document
        .querySelector('[aria-labelledby="review-intervals-title"]')
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
    });
    await vi.waitFor(() => {
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    });
  });

  test("loads installed speech voices and shows the database reset notice", async () => {
    let voicesChanged: EventListenerOrEventListenerObject | undefined;
    const getVoices = vi.fn(() => [{ lang: "de-DE" }, { lang: "" }]);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices,
        addEventListener: (
          _type: string,
          listener: EventListenerOrEventListenerObject,
        ) => {
          voicesChanged = listener;
        },
        removeEventListener: vi.fn(),
      },
    });
    window.sessionStorage.setItem("flash-cards-database-reset", "1");
    await renderRoute("/settings");

    expect(getVoices).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("App database deleted");
    const closeNotice = container.querySelector(
      '[role="alert"] button[aria-label="Close"]',
    );
    expect(closeNotice).not.toBeNull();
    await act(async () => {
      asHTMLElement(closeNotice)?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(container.textContent).not.toContain("App database deleted");
    const textLanguage = Array.from(container.querySelectorAll("input")).find(
      (input) => input.getAttribute("aria-label") === "Text language",
    );
    expect(textLanguage).not.toBeNull();
    const openLanguageOptions = Array.from(
      container.querySelectorAll("button"),
    ).find((button) => button.getAttribute("aria-label") === "Open");
    expect(openLanguageOptions).toBeDefined();
    await act(async () => asHTMLElement(openLanguageOptions)?.click());
    const german = Array.from(
      document.body.querySelectorAll('[role="option"]'),
    ).find((option) => option.textContent?.includes("de-DE"));
    expect(german).toBeDefined();
    await act(async () => asHTMLElement(german)?.click());
    expect(useAppStore.getState().textLanguage).toBe("de-DE");

    await act(async () => {
      if (typeof voicesChanged === "function") {
        voicesChanged(new Event("voiceschanged"));
      } else {
        voicesChanged?.handleEvent(new Event("voiceschanged"));
      }
    });
  });

  test("ignores unavailable session storage when loading settings", async () => {
    const getItem = vi
      .spyOn(window.sessionStorage, "getItem")
      .mockImplementation(() => {
        throw new Error("storage is unavailable");
      });
    await renderRoute("/settings");
    expect(container.textContent).toContain("Settings");
    expect(container.textContent).not.toContain("App database deleted");
    getItem.mockRestore();
  });

  test("honors database deletion confirmation and reports deletion errors", async () => {
    const confirmDelete = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirmDelete);
    const deleteDatabase = vi
      .spyOn(db, "delete")
      .mockRejectedValue(new Error("database is in use"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await renderRoute("/settings");
    const deleteButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Delete database",
    );
    expect(deleteButton).toBeDefined();
    await act(async () => deleteButton?.click());
    expect(confirmDelete).toHaveBeenCalledOnce();
    expect(deleteDatabase).not.toHaveBeenCalled();

    confirmDelete.mockReturnValue(true);
    await act(async () => {
      deleteButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(deleteDatabase).toHaveBeenCalledOnce();
    expect(container.textContent).toContain(
      "Could not delete the database. Close other tabs and try again.",
    );
  });

  test("reloads after deleting the database and falls back when storage fails", async () => {
    const reload = vi.fn();
    const deleteDatabase = vi.spyOn(db, "delete").mockResolvedValue(undefined);
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
    vi.stubGlobal("location", { reload });
    await renderRoute("/settings");

    const deleteButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Delete database",
    );
    await act(async () => {
      deleteButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(deleteDatabase).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
    expect(window.sessionStorage.getItem("flash-cards-database-reset")).toBe(
      "1",
    );

    vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("storage is unavailable");
    });
    await act(async () => {
      deleteButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(deleteDatabase).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  test("navigation drawer changes routes and starts a learning session", async () => {
    await renderRoute("/settings");
    const menuButton = container.querySelector(
      'button[aria-label="Menu button"]',
    );
    expect(menuButton).not.toBeNull();
    await act(async () => asHTMLElement(menuButton)?.click());

    const homeItem = Array.from(
      document.body.querySelectorAll('[role="menuitem"]'),
    ).find((item) => item.textContent?.trim() === "Home");
    expect(homeItem).toBeDefined();
    await act(async () => asHTMLElement(homeItem)?.click());
    expect(container.textContent).toContain("Study overview");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Menu button"]')
        ?.click(),
    );
    const settingsItem = Array.from(
      document.body.querySelectorAll('[role="menuitem"]'),
    ).find((item) => item.textContent?.trim() === "Settings");
    expect(settingsItem).toBeDefined();
    await act(async () => asHTMLElement(settingsItem)?.click());

    await act(async () => {
      useAppStore.setState({
        currentCard: { front: "previous", back: "stale" },
        learningSessionReady: true,
      });
    });
    const startLearning = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Start learning"),
    );
    expect(startLearning).toBeDefined();
    await act(async () => startLearning?.click());
    expect(useAppStore.getState().currentCard).toBeNull();
    expect(useAppStore.getState().learningSessionReady).toBe(false);
    expect(container.textContent).toContain(
      "Select a course with groups to learn.",
    );
  });

  test("learning screen reports when no courses can be restored", async () => {
    await renderRoute("/learn");

    expect(container.textContent).toContain(
      "Select a course with groups to learn.",
    );
    expect(container.textContent).toContain("Back to home");
  });

  test("learning screen distinguishes empty and fully mastered sessions", async () => {
    useAppStore.setState({
      learningSessionReady: true,
      cards: [],
      currentCard: null,
    });
    await renderRoute("/learn");
    expect(container.textContent).toContain("No cards yet");
    expect(container.textContent).toContain("No cards in selected courses");

    await act(async () => {
      useAppStore.setState({
        learningSessionReady: true,
        cards: [{ group: "civics", front: "question", back: "answer" }],
        currentCard: null,
        progress: {
          civics: {
            question: { stage: MASTERED_STAGE, review: Date.now() },
          },
        },
      });
    });
    await renderRoute("/learn");
    expect(container.textContent).toContain("Great job!");
    expect(container.textContent).toContain("All cards mastered");
  });

  test("learning screen supports reversed, left-handed cards and correct grading", async () => {
    const card = {
      group: "civics",
      front: "prompt",
      back: "answer",
      hint: { "0": "clue" },
    };
    useAppStore.setState({
      learningSessionReady: true,
      cards: [card],
      currentCard: card,
      currentGroup: "civics",
      reverseCards: true,
      isLeftHanded: true,
      progress: { civics: { prompt: { stage: 0, review: 0 } } },
    });
    await renderRoute("/learn");

    expect(container.textContent).toContain("answer");
    expect(container.textContent).not.toContain("clue");
    const showAnswer = container.querySelector(
      'button[aria-label="Show answer"]',
    );
    await act(async () => asHTMLElement(showAnswer)?.click());
    expect(container.textContent).toContain("prompt");

    const correct = container.querySelector('button[aria-label="Correct"]');
    await act(async () => {
      asHTMLElement(correct)?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(container.textContent).toContain("Correct");
    expect(useAppStore.getState().progress.civics.prompt.stage).toBe(1);
  });

  test("home starts a session and reveals the current card answer", async () => {
    useAppStore.setState({
      contentOptions: await getContentOptions(),
      selectedCourseIds: ["romanian"],
      currentGroup: "Informal Greetings",
    });
    await renderRoute("/");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));

    const startLearning = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Start learning"),
    );
    expect(startLearning?.disabled).toBe(false);
    await act(async () => {
      startLearning?.click();
      await new Promise((resolve) => setTimeout(resolve, 500));
    });

    const currentCard = useAppStore.getState().currentCard;
    expect(currentCard).not.toBeNull();
    expect(
      container.querySelector('button[aria-label="Stop learning"]'),
    ).not.toBeNull();
    expect(container.textContent).toContain(currentCard?.front);

    const showAnswer = container.querySelector(
      'button[aria-label="Show answer"]',
    );
    expect(showAnswer).not.toBeNull();
    await act(async () => asHTMLElement(showAnswer)?.click());
    expect(container.textContent).toContain(currentCard?.back);

    const incorrect = container.querySelector('button[aria-label="Incorrect"]');
    expect(incorrect).not.toBeNull();
    await act(async () => {
      asHTMLElement(incorrect)?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    if (!currentCard?.group) {
      throw new Error("The current card must belong to a group.");
    }
    expect(
      useAppStore.getState().progress[currentCard.group][currentCard.front],
    ).toBeDefined();

    const stopLearning = container.querySelector(
      'button[aria-label="Stop learning"]',
    );
    await act(async () => asHTMLElement(stopLearning)?.click());
    expect(container.textContent).toContain("Study overview");
  });

  test("library screen lists built-in course groups", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    useAppStore.setState({ contentOptions: await getContentOptions() });
    await renderRoute("/library");

    expect(container.textContent).toContain("Study library");
    expect(container.textContent).toContain("Courses");
    expect(container.textContent).toContain("Romanian");

    const romanianCourse = Array.from(
      container.querySelectorAll('button[aria-label^="Romanian,"]'),
    )[0];
    expect(romanianCourse).toBeDefined();
    await act(async () => asHTMLElement(romanianCourse)?.click());
    expect(container.textContent).toContain("Built-in");

    const groupButton = container.querySelector(
      'button[aria-label^="Informal Greetings"]',
    );
    expect(groupButton).not.toBeNull();
    await act(async () => {
      asHTMLElement(groupButton)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(
      container.querySelector('[aria-label="Content library"]'),
    ).not.toBeNull();
    const builtInFileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(builtInFileInput).not.toBeNull();
    await uploadFile(
      builtInFileInput!,
      new File(["front,back\ninvalid,import"], "cards.csv"),
    );
    expect(container.textContent).toContain(
      "Unable to import cards: Built-in collections cannot be imported or replaced",
    );

    const firstCard = container.querySelector('button[aria-label^="Select "]');
    expect(firstCard).not.toBeNull();
    await act(async () => asHTMLElement(firstCard)?.click());
    const markAsMastered = Array.from(
      container.querySelectorAll("button"),
    ).find((button) =>
      button.getAttribute("aria-label")?.includes("Mark selected cards"),
    );
    expect(markAsMastered).toBeDefined();
    await act(async () => asHTMLElement(markAsMastered)?.click());
    const confirmMastered = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Mark as mastered");
    expect(confirmMastered).toBeDefined();
    await act(async () => asHTMLElement(confirmMastered)?.click());
    await vi.waitFor(() => {
      expect(container.textContent).toContain("1 card marked as mastered");
    });

    const backToGroups = container.querySelector(
      'button[aria-label="Back to groups"]',
    );
    await act(async () => asHTMLElement(backToGroups)?.click());
    const backToCourses = container.querySelector(
      'button[aria-label="Back to courses"]',
    );
    await act(async () => asHTMLElement(backToCourses)?.click());

    const myGroups = container.querySelector(
      'button[aria-label^="My Groups,"]',
    );
    expect(myGroups).not.toBeNull();
    await act(async () => asHTMLElement(myGroups)?.click());
    const addGroup = container.querySelector(
      'button[aria-label="Add new group"]',
    );
    expect(addGroup).not.toBeNull();
    await act(async () => asHTMLElement(addGroup)?.click());
    await setFieldValue("Group name", "Personal");
    const createGroup = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Create group");
    expect(createGroup).toBeDefined();
    await act(async () => {
      createGroup?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Group created");

    const personalGroup = container.querySelector(
      'button[aria-label^="Personal"]',
    );
    expect(personalGroup).not.toBeNull();
    await act(async () => asHTMLElement(personalGroup)?.click());
    const addCard = container.querySelector('button[aria-label="Add card"]');
    expect(addCard).not.toBeNull();
    await act(async () => asHTMLElement(addCard)?.click());
    const addCardForm = document
      .querySelector('[aria-labelledby="edit-card-title"]')
      ?.querySelector("form");
    await act(async () =>
      addCardForm?.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
    expect(document.body.textContent).toContain("Enter front and back");
    await setFieldValue("Front", "hello");
    await setFieldValue("Back", "bonjour");
    const addCardSubmit = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Add card");
    expect(addCardSubmit).toBeDefined();
    await act(async () => {
      asHTMLElement(addCardSubmit)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Card added");
    expect(container.textContent).toContain("hello");
    expect(container.textContent).toContain("bonjour");
    const addDuplicate = container.querySelector(
      'button[aria-label="Add card"]',
    );
    await act(async () => asHTMLElement(addDuplicate)?.click());
    await setFieldValue("Front", "hello");
    await setFieldValue("Back", "duplicate");
    const duplicateSubmit = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Add card");
    await act(async () => {
      asHTMLElement(duplicateSubmit)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(document.body.textContent).toContain(
      "A card with this front already exists in this group",
    );
    const cancelCard = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Cancel");
    await act(async () => {
      asHTMLElement(cancelCard)?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    const addAnotherCard = container.querySelector(
      'button[aria-label="Add card"]',
    );
    await act(async () => asHTMLElement(addAnotherCard)?.click());
    await setFieldValue("Front", "world");
    await setFieldValue("Back", "monde");
    const submitAnotherCard = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Add card");
    await act(async () => {
      asHTMLElement(submitAnotherCard)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("world");
    await act(async () => useAppStore.setState({ currentGroup: "Personal" }));

    await setFieldValue("Search cards", "not present");
    expect(container.textContent).toContain("No cards match your search.");
    const clearSearch = container.querySelector(
      'button[aria-label="Clear search"]',
    );
    await act(async () => asHTMLElement(clearSearch)?.click());

    const helloCard = container.querySelector(
      'button[aria-label="Select hello"]',
    );
    expect(helloCard).not.toBeNull();
    await act(async () => asHTMLElement(helloCard)?.click());
    const editCard = container.querySelector(
      'button[aria-label="Edit selected card"]',
    );
    expect(editCard).not.toBeNull();
    await act(async () => asHTMLElement(editCard)?.click());
    await setFieldValue("Front", "hello edited");
    await setFieldValue("Back", "bonjour edited");
    const saveCard = Array.from(document.body.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Save",
    );
    await act(async () => {
      asHTMLElement(saveCard)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Card updated");
    expect(container.textContent).toContain("hello edited");

    for (let index = 0; index < 3; index += 1) {
      const sortButton = container.querySelector('button[aria-label^="Sort:"]');
      await act(async () => asHTMLElement(sortButton)?.click());
    }
    const selectAll = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Select all",
    );
    await act(async () => asHTMLElement(selectAll)?.click());
    expect(container.textContent).toContain("2 selected");
    const createObjectUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:library-export");
    const exportSelected = container.querySelector(
      'button[aria-label="Export selected cards"]',
    );
    await act(async () => asHTMLElement(exportSelected)?.click());
    expect(createObjectUrl).toHaveBeenCalledOnce();
    const deselectAll = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Deselect all",
    );
    await act(async () => asHTMLElement(deselectAll)?.click());
    expect(container.textContent).not.toContain("2 selected");

    const editedCard = container.querySelector(
      'button[aria-label="Select hello edited"]',
    );
    await act(async () => asHTMLElement(editedCard)?.click());
    const resetProgress = container.querySelector(
      'button[aria-label="Reset selected progress"]',
    );
    await act(async () => asHTMLElement(resetProgress)?.click());
    const confirmReset = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Reset progress");
    await act(async () => {
      asHTMLElement(confirmReset)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain(
      "Reset progress for 1 selected card",
    );

    const editedCardAfterReset = container.querySelector(
      'button[aria-label="Select hello edited"]',
    );
    await act(async () => asHTMLElement(editedCardAfterReset)?.click());
    const removeSelected = container.querySelector(
      'button[aria-label="Remove selected cards"]',
    );
    await act(async () => asHTMLElement(removeSelected)?.click());
    const confirmDelete = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Delete cards");
    await act(async () => {
      asHTMLElement(confirmDelete)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Deleted 1 imported card");

    const importCsv = container.querySelector(
      'button[aria-label="Import CSV"]',
    );
    expect(importCsv).not.toBeNull();
    await act(async () => asHTMLElement(importCsv)?.click());
    const chooseCsv = Array.from(document.body.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Choose CSV",
    );
    await act(async () => asHTMLElement(chooseCsv)?.click());
    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await uploadFile(
      fileInput!,
      new File(["front,back\nbad,card"], "wrong.txt"),
    );
    expect(container.textContent).toContain(
      "Unable to import cards: Please upload a .csv file only",
    );
    await uploadFile(
      fileInput!,
      new File(
        [
          'front,back,tags,metadata,note\nmerci,thanks,"[""greeting"",""polite""]","{""source"":""csv""}",',
        ],
        "cards.csv",
      ),
    );
    expect(container.textContent).toContain("1 card imported");
    expect(container.textContent).toContain("merci");
    expect(container.textContent).toContain("tags: greeting, polite");
    expect(container.textContent).toContain('metadata: {"source":"csv"}');

    const utterances: Array<{
      text: string;
      onend: (() => void) | null;
      onerror: (() => void) | null;
    }> = [];
    class FakeUtterance {
      lang = "";
      rate = 1;
      pitch = 1;
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;

      constructor(public text: string) {
        utterances.push(this);
      }
    }
    const speech = {
      speaking: false,
      pending: false,
      cancel: vi.fn(),
      getVoices: () => [],
      speak: vi.fn(),
    };
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", speech);
    const pronounceMerci = container.querySelector(
      'button[aria-label="Pronounce merci"]',
    );
    await act(async () => asHTMLElement(pronounceMerci)?.click());
    expect(
      container.querySelector(
        'button[aria-label="Stop pronunciation of merci"]',
      ),
    ).not.toBeNull();
    await act(async () => {
      asHTMLElement(
        container.querySelector(
          'button[aria-label="Stop pronunciation of merci"]',
        ),
      )?.click();
    });
    expect(speech.cancel).toHaveBeenCalledOnce();

    await act(async () => {
      asHTMLElement(
        container.querySelector('button[aria-label="Pronounce merci"]'),
      )?.click();
    });
    speech.speaking = true;
    await act(async () => {
      asHTMLElement(
        container.querySelector('button[aria-label="Pronounce world"]'),
      )?.click();
    });
    expect(speech.cancel).toHaveBeenCalledTimes(2);
    await act(async () => utterances[1].onend?.());
    expect(
      container.querySelector(
        'button[aria-label="Stop pronunciation of world"]',
      ),
    ).not.toBeNull();
    await act(async () => utterances[2].onerror?.());
    expect(
      container.querySelector('button[aria-label="Pronounce world"]'),
    ).not.toBeNull();
  });

  test("library reports export and CSV parsing failures", async () => {
    await db.contentMetadata.put({
      group: "Coverage group",
      importedAt: Date.now(),
    });
    await db.library.add({
      group: "Coverage group",
      front: "coverage front",
      back: "coverage back",
      learningProgress: { stage: 0, review: 0 },
    });
    useAppStore.setState({ contentOptions: await getContentOptions() });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await renderRoute("/library");

    const myGroups = container.querySelector(
      'button[aria-label^="My Groups,"]',
    );
    await act(async () => asHTMLElement(myGroups)?.click());
    const group = container.querySelector(
      'button[aria-label^="Coverage group"]',
    );
    await act(async () => {
      asHTMLElement(group)?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    const card = container.querySelector(
      'button[aria-label="Select coverage front"]',
    );
    await act(async () => asHTMLElement(card)?.click());
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      throw new Error("Downloads are unavailable");
    });
    const exportSelected = container.querySelector(
      'button[aria-label="Export selected cards"]',
    );
    await act(async () => asHTMLElement(exportSelected)?.click());
    expect(container.textContent).toContain("Unable to export cards");

    await act(async () => asHTMLElement(card)?.click());
    const importCsv = container.querySelector(
      'button[aria-label="Import CSV"]',
    );
    await act(async () => asHTMLElement(importCsv)?.click());
    const chooseCsv = Array.from(document.body.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Choose CSV",
    );
    await act(async () => asHTMLElement(chooseCsv)?.click());
    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]');
    await uploadFile(
      fileInput!,
      new File(["word,answer\nfoo,bar"], "invalid.csv"),
    );
    expect(container.textContent).toContain(
      "Unable to import cards: Validation Error: The CSV file is missing the required 'front' column",
    );
  });

  test("library surfaces database query failures", async () => {
    vi.spyOn(db.library, "toArray").mockRejectedValue(
      new Error("Library storage is unavailable"),
    );
    await renderRoute("/library");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(container.textContent).toContain("Library storage is unavailable");
  });

  test("library stringifies unknown course-loading errors", async () => {
    vi.spyOn(db.courses, "toArray").mockRejectedValue(
      "Course storage is unavailable",
    );
    await renderRoute("/library");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(container.textContent).toContain("Course storage is unavailable");
  });

  test("library reports a group-loading error after its initial load succeeds", async () => {
    await db.contentMetadata.put({
      group: "Recoverable group",
      importedAt: Date.now(),
    });
    await db.library.add({
      group: "Recoverable group",
      front: "saved front",
      back: "saved back",
      learningProgress: { stage: 0, review: 0 },
    });
    const storedRows = await db.library.toArray();
    useAppStore.setState({ contentOptions: await getContentOptions() });
    vi.spyOn(db.library, "toArray")
      .mockResolvedValueOnce(storedRows)
      .mockRejectedValueOnce(new Error("Group rows failed to load"));
    await renderRoute("/library");

    const myGroups = container.querySelector(
      'button[aria-label^="My Groups,"]',
    );
    await act(async () => asHTMLElement(myGroups)?.click());
    const group = container.querySelector(
      'button[aria-label^="Recoverable group"]',
    );
    await act(async () => asHTMLElement(group)?.click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(container.textContent).toContain("Group rows failed to load");
  });

  test("creates, edits, and deletes a course while preserving its groups", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    useAppStore.setState({ contentOptions: await getContentOptions() });
    await renderRoute("/library");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    await setFieldValue("Search courses", "missing course");
    expect(container.textContent).toContain("No courses match your search.");
    await act(async () => {
      asHTMLElement(
        container.querySelector('button[aria-label="Clear search"]'),
      )?.click();
    });
    const addCourse = container.querySelector(
      'button[aria-label="Add new course"]',
    );
    expect(addCourse).not.toBeNull();
    await act(async () => asHTMLElement(addCourse)?.click());
    await setFieldValue("Course name", "Civics");
    const createCourse = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Create course");
    await act(async () => createCourse?.click());
    expect(document.body.textContent).toContain(
      "A course with this name already exists",
    );

    await setFieldValue("Course name", "Study plan");
    const civicsGroupCheckbox = Array.from(
      document.body.querySelectorAll("label"),
    )
      .find((label) => label.textContent?.includes("civics"))
      ?.querySelector("input");
    expect(civicsGroupCheckbox).toBeDefined();
    await act(async () => civicsGroupCheckbox?.click());
    await act(async () => civicsGroupCheckbox?.click());
    await act(async () => {
      createCourse?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Course created");

    const course = container.querySelector('button[aria-label^="Study plan,"]');
    expect(course).not.toBeNull();
    await act(async () => asHTMLElement(course)?.click());
    expect(container.textContent).toContain("No groups in this course yet.");
    await setFieldValue("Search groups", "missing group");
    expect(container.textContent).toContain("No groups match your search.");
    await act(async () => {
      asHTMLElement(
        container.querySelector('button[aria-label="Clear search"]'),
      )?.click();
    });
    const addGroup = container.querySelector(
      'button[aria-label="Add new group"]',
    );
    await act(async () => asHTMLElement(addGroup)?.click());
    const groupForm = document
      .querySelector('[aria-labelledby="create-group-title"]')
      ?.querySelector("form");
    await act(async () =>
      groupForm?.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
    expect(document.body.textContent).toContain("Enter a group name");
    await setFieldValue("Group name", "Vocabulary");
    const createGroup = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Create group");
    await act(async () => {
      asHTMLElement(createGroup)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Group created");

    const backToCourses = container.querySelector(
      'button[aria-label="Back to courses"]',
    );
    await act(async () => asHTMLElement(backToCourses)?.click());
    const studyPlan = container.querySelector(
      'button[aria-label^="Study plan,"]',
    );
    await act(async () => asHTMLElement(studyPlan)?.click());
    const editCourse = container.querySelector(
      'button[aria-label="Edit course"]',
    );
    await act(async () => asHTMLElement(editCourse)?.click());
    await setFieldValue("Search groups", "not a group");
    expect(document.body.textContent).toContain("No groups match your search.");
    await act(async () => {
      asHTMLElement(
        document
          .querySelector('[aria-labelledby="course-dialog-title"]')
          ?.querySelector('button[aria-label="Clear search"]'),
      )?.click();
    });
    const vocabularyCheckbox = Array.from(
      document.body.querySelectorAll("label"),
    )
      .find((label) => label.textContent?.includes("Vocabulary"))
      ?.querySelector("input");
    expect(vocabularyCheckbox).toBeDefined();
    await act(async () => asHTMLElement(vocabularyCheckbox)?.click());
    await act(async () => asHTMLElement(vocabularyCheckbox)?.click());
    await setFieldValue("Course name", "Romanian");
    const saveCourse = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Save");
    await act(async () => {
      asHTMLElement(saveCourse)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(document.body.textContent).toContain(
      "A course with this name already exists",
    );

    await setFieldValue("Course name", "My Study Plan");
    await act(async () => {
      asHTMLElement(saveCourse)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Course updated");

    const deleteCourse = container.querySelector(
      'button[aria-label="Delete course"]',
    );
    await act(async () => asHTMLElement(deleteCourse)?.click());
    const confirmDelete = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Delete course");
    await act(async () => {
      asHTMLElement(confirmDelete)?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain(
      "Course deleted. Custom groups were moved to My Groups",
    );
    const myGroups = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("My Groups"),
    );
    await act(async () => asHTMLElement(myGroups)?.click());
    expect(container.textContent).toContain("Vocabulary");
  });
});
