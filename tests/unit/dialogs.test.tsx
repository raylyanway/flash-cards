import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import DialogsProvider from "../../src/hooks/useDialogs/DialogsProvider";
import { useDialogs } from "../../src/hooks/useDialogs/useDialogs";

let container: HTMLDivElement;
let root: Root;
let previousActEnvironment: boolean | undefined;

function DialogControls() {
  const dialogs = useDialogs();
  const [result, setResult] = useState("");

  return createElement(
    "div",
    null,
    createElement(
      "button",
      {
        onClick: () =>
          void dialogs
            .alert("Alert message", {
              title: "Alert title",
              okText: "Acknowledge",
            })
            .then(() => setResult("alert closed")),
      },
      "Open alert",
    ),
    createElement(
      "button",
      {
        onClick: () =>
          void dialogs
            .confirm("Confirm message", {
              title: "Confirm title",
              severity: "warning",
              onClose: async (confirmed) =>
                setResult(confirmed ? "confirmed" : "cancelled"),
            })
            .then((confirmed) =>
              setResult(confirmed ? "resolved true" : "resolved false"),
            ),
      },
      "Open confirmation",
    ),
    createElement(
      "button",
      {
        onClick: () =>
          void dialogs
            .prompt("Prompt message", { title: "Prompt title" })
            .then((value) => setResult(value ?? "prompt cancelled")),
      },
      "Open prompt",
    ),
    createElement(
      "button",
      { onClick: () => void dialogs.alert("Default alert") },
      "Open default alert",
    ),
    createElement(
      "button",
      { onClick: () => void dialogs.confirm("Default confirmation") },
      "Open default confirmation",
    ),
    createElement("output", null, result),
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

test("alert, confirmation, and prompt dialogs resolve their results", async () => {
  await act(async () => {
    root.render(
      createElement(
        DialogsProvider,
        { unmountAfter: 0 },
        createElement(DialogControls),
      ),
    );
  });

  const findButton = (label: string, scope: ParentNode = document.body) =>
    Array.from(scope.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === label,
    );
  const getDialog = () => {
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]');
    if (!dialog) throw new Error("Expected a dialog to be open.");
    return dialog;
  };

  await act(async () => findButton("Open alert")?.click());
  const alertDialog = getDialog();
  expect(alertDialog?.textContent).toContain("Alert message");
  await act(async () => findButton("Acknowledge", alertDialog)?.click());
  expect(container.textContent).toContain("alert closed");

  await act(async () => findButton("Open confirmation")?.click());
  const confirmDialog = getDialog();
  expect(confirmDialog?.textContent).toContain("Confirm message");
  await act(async () => findButton("Cancel", confirmDialog)?.click());
  expect(container.textContent).toContain("resolved false");

  await act(async () => findButton("Open confirmation")?.click());
  const confirmAgain = getDialog();
  await act(async () => findButton("Ok", confirmAgain)?.click());
  expect(container.textContent).toContain("resolved true");

  await act(async () => findButton("Open prompt")?.click());
  const promptDialog = getDialog();
  const input = promptDialog.querySelector<HTMLInputElement>("input");
  if (!input) throw new Error("Expected the prompt dialog to have an input.");
  const valueSetter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    valueSetter?.call(input, "Mira");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => findButton("Ok", promptDialog)?.click());
  expect(container.textContent).toContain("Mira");

  await act(async () => findButton("Open default alert")?.click());
  const defaultAlert = getDialog();
  expect(defaultAlert.textContent).toContain("Alert");
  expect(defaultAlert.textContent).toContain("Default alert");
  await act(async () => findButton("Ok", defaultAlert)?.click());

  await act(async () => findButton("Open default confirmation")?.click());
  const defaultConfirmation = getDialog();
  expect(defaultConfirmation.textContent).toContain("Confirm");
  expect(defaultConfirmation.textContent).toContain("Default confirmation");
  await act(async () => findButton("Cancel", defaultConfirmation)?.click());
});
