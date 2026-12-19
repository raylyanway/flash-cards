import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import NotificationsProvider from "../../src/hooks/useNotifications/NotificationsProvider";
import useNotifications from "../../src/hooks/useNotifications/useNotifications";

let container: HTMLDivElement;
let root: Root;
let previousActEnvironment: boolean | undefined;

function NotificationControls() {
  const { show, close } = useNotifications();
  const [actionCalled, setActionCalled] = useState(false);

  return createElement(
    "div",
    null,
    createElement(
      "button",
      {
        onClick: () =>
          show("First notification", {
            key: "first",
            severity: "success",
            actionText: "Undo",
            onAction: () => setActionCalled(true),
          }),
      },
      "Show first",
    ),
    createElement(
      "button",
      {
        onClick: () =>
          show("Duplicate notification", {
            key: "first",
            severity: "error",
          }),
      },
      "Show duplicate",
    ),
    createElement(
      "button",
      { onClick: () => show("Second notification", { key: "second" }) },
      "Show second",
    ),
    createElement(
      "button",
      {
        onClick: () => show("Plain notification", { onAction: () => {} }),
      },
      "Show default",
    ),
    createElement("button", { onClick: () => close("second") }, "Close second"),
    createElement("output", null, actionCalled ? "action called" : ""),
  );
}

beforeEach(() => {
  previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  for (const portal of document.body.querySelectorAll(
    '[role="presentation"]',
  )) {
    portal.remove();
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

test("notifications deduplicate, queue, run actions, and close", async () => {
  await act(async () => {
    root.render(
      createElement(
        NotificationsProvider,
        null,
        createElement(NotificationControls),
      ),
    );
  });

  const clickControl = async (label: string) => {
    const button = Array.from(container.querySelectorAll("button")).find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (!button) throw new Error(`Missing control: ${label}`);
    await act(async () => button.click());
  };

  await clickControl("Show first");
  expect(document.body.textContent).toContain("First notification");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await act(async () => container.querySelector("output")?.click());
  expect(document.body.textContent).toContain("First notification");
  await clickControl("Show duplicate");
  expect(document.body.textContent).not.toContain("Duplicate notification");
  await clickControl("Show second");
  expect(document.body.textContent).toContain("2");

  const undo = Array.from(document.body.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === "Undo",
  );
  expect(undo).toBeDefined();
  await act(async () => undo?.click());
  expect(container.textContent).toContain("action called");

  const closeFirst = document.body.querySelector<HTMLButtonElement>(
    'button[aria-label="Close"]',
  );
  expect(closeFirst).toBeDefined();
  await act(async () => closeFirst?.click());
  expect(document.body.textContent).not.toContain("First notification");
  expect(document.body.textContent).toContain("Second notification");

  await clickControl("Close second");
  await clickControl("Show default");
  expect(document.body.textContent).toContain("Plain notification");
  expect(
    Array.from(document.body.querySelectorAll("button")).some(
      (button) => button.textContent?.trim() === "Action",
    ),
  ).toBe(true);
});
