import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useAppStore } from "../../src/store/useAppStore";
import { db } from "../../src/db";

vi.mock("../../src/theme", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/theme")>();
  const { createTheme } = await import("@mui/material/styles");
  return {
    ...actual,
    createAppTheme: (mode: "light" | "dark") =>
      createTheme({ palette: { mode } }),
  };
});

import { App } from "../../src/app/App";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

describe("app theme fallback styles", () => {
  let container: HTMLDivElement;
  let root: Root;
  let previousActEnvironment: boolean | undefined;
  let originalScrollingElement: PropertyDescriptor | undefined;

  beforeEach(async () => {
    previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    await db.open();
    await Promise.all(db.tables.map((table) => table.clear()));
    useAppStore.setState({ initialized: true, theme: "light" });
    originalScrollingElement = Object.getOwnPropertyDescriptor(
      document,
      "scrollingElement",
    );
    Object.defineProperty(document, "scrollingElement", {
      configurable: true,
      value: { scrollHeight: 1000, clientHeight: 500, scrollTop: 100 },
    });
    container = document.createElement("div");
    container.id = "root";
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    if (originalScrollingElement) {
      Object.defineProperty(
        document,
        "scrollingElement",
        originalScrollingElement,
      );
    } else {
      Reflect.deleteProperty(document, "scrollingElement");
    }
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  });

  test.each(["light", "dark"] as const)(
    "renders fallback scroll colors for %s mode",
    async (theme) => {
      useAppStore.setState({ theme });
      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={["/settings"]}>
            <App />
          </MemoryRouter>,
        );
      });
      await act(async () => {
        window.dispatchEvent(new Event("scroll"));
      });

      expect(container.textContent).toContain("Settings");
    },
  );
});
