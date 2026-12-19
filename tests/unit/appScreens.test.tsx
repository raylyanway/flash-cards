import "fake-indexeddb/auto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { App } from "../../src/app/App";
import { db, getContentOptions } from "../../src/db";
import { useAppStore } from "../../src/store/useAppStore";

async function setFieldValue(labelText: string, value: string) {
  const label = Array.from(document.body.querySelectorAll("label")).find(
    (candidate) => candidate.textContent?.trim().startsWith(labelText),
  );
  const fieldId = label?.getAttribute("for");
  const field = fieldId ? document.getElementById(fieldId) : null;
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

describe("app screens", () => {
  let container: HTMLDivElement;
  let root: Root;
  let previousActEnvironment: boolean | undefined;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(async () => {
    previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.startsWith("/content/")) {
        const file = await readFile(resolve(process.cwd(), url.slice(1)));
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
      learningSessionReady: false,
      currentCard: null,
      currentGroup: "civics",
      selectedCourseIds: [],
      progress: {},
      theme: "light",
      showHints: true,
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

    const editIntervals = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Edit intervals"),
    );
    await act(async () => editIntervals?.click());
    expect(document.body.textContent).toContain("Review intervals");

    const resetDefaults = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Reset defaults");
    await act(async () => resetDefaults?.click());
    const saveIntervals = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Save");
    expect(saveIntervals).toBeDefined();
    await act(async () => {
      saveIntervals?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  test("navigation drawer changes routes and starts a learning session", async () => {
    await renderRoute("/settings");
    const menuButton = container.querySelector(
      'button[aria-label="Menu button"]',
    );
    expect(menuButton).not.toBeNull();
    await act(async () => menuButton?.click());

    const homeItem = Array.from(
      document.body.querySelectorAll('[role="menuitem"]'),
    ).find((item) => item.textContent?.trim() === "Home");
    expect(homeItem).toBeDefined();
    await act(async () => homeItem?.click());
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
    await act(async () => settingsItem?.click());

    useAppStore.setState({
      currentCard: { front: "previous", back: "stale" },
      learningSessionReady: true,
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
    await act(async () => showAnswer?.click());
    expect(container.textContent).toContain(currentCard?.back);

    const incorrect = container.querySelector('button[aria-label="Incorrect"]');
    expect(incorrect).not.toBeNull();
    await act(async () => {
      incorrect?.click();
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
    await act(async () => stopLearning?.click());
    expect(container.textContent).toContain("Study overview");
  });

  test("library screen lists built-in course groups", async () => {
    useAppStore.setState({ contentOptions: await getContentOptions() });
    await renderRoute("/library");

    expect(container.textContent).toContain("Study library");
    expect(container.textContent).toContain("Courses");
    expect(container.textContent).toContain("Romanian");

    const romanianCourse = Array.from(
      container.querySelectorAll('button[aria-label^="Romanian,"]'),
    )[0];
    expect(romanianCourse).toBeDefined();
    await act(async () => romanianCourse?.click());
    expect(container.textContent).toContain("Built-in");

    const groupButton = container.querySelector(
      'button[aria-label^="Informal Greetings"]',
    );
    expect(groupButton).not.toBeNull();
    await act(async () => {
      groupButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(
      container.querySelector('[aria-label="Content library"]'),
    ).not.toBeNull();

    const firstCard = container.querySelector('button[aria-label^="Select "]');
    expect(firstCard).not.toBeNull();
    await act(async () => firstCard?.click());
    const markAsMastered = Array.from(
      container.querySelectorAll("button"),
    ).find((button) =>
      button.getAttribute("aria-label")?.includes("Mark selected cards"),
    );
    expect(markAsMastered).toBeDefined();
    await act(async () => markAsMastered?.click());
    const confirmMastered = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Mark as mastered");
    expect(confirmMastered).toBeDefined();
    await act(async () => {
      confirmMastered?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("1 card marked as mastered");

    const backToGroups = container.querySelector(
      'button[aria-label="Back to groups"]',
    );
    await act(async () => backToGroups?.click());
    const backToCourses = container.querySelector(
      'button[aria-label="Back to courses"]',
    );
    await act(async () => backToCourses?.click());

    const myGroups = container.querySelector(
      'button[aria-label^="My Groups,"]',
    );
    expect(myGroups).not.toBeNull();
    await act(async () => myGroups?.click());
    const addGroup = container.querySelector(
      'button[aria-label="Add new group"]',
    );
    expect(addGroup).not.toBeNull();
    await act(async () => addGroup?.click());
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
    await act(async () => personalGroup?.click());
    const addCard = container.querySelector('button[aria-label="Add card"]');
    expect(addCard).not.toBeNull();
    await act(async () => addCard?.click());
    await setFieldValue("Front", "hello");
    await setFieldValue("Back", "bonjour");
    const addCardSubmit = Array.from(
      document.body.querySelectorAll("button"),
    ).find((button) => button.textContent?.trim() === "Add card");
    expect(addCardSubmit).toBeDefined();
    await act(async () => {
      addCardSubmit?.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(container.textContent).toContain("Card added");
    expect(container.textContent).toContain("hello");
    expect(container.textContent).toContain("bonjour");
  });
});
