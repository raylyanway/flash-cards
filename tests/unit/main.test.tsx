import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../src/app/App";
import { AppInitializer } from "../../src/app/AppInitializer";

const { render } = vi.hoisted(() => ({ render: vi.fn() }));

vi.mock("react-dom/client", () => ({
  createRoot: vi.fn(() => ({ render })),
}));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    BrowserRouter: ({ children }: { children: React.ReactNode }) => (
      <div data-component="router">{children}</div>
    ),
  };
});
vi.mock("../../src/app/App", () => ({ App: () => null }));
vi.mock("../../src/app/AppInitializer", () => ({
  AppInitializer: ({ children }: { children: React.ReactNode }) => children,
}));

afterEach(() => {
  document.getElementById("root")?.remove();
  render.mockClear();
  vi.clearAllMocks();
});

test("mounts the application under strict mode, routing, and initialization", async () => {
  const appRoot = document.createElement("div");
  appRoot.id = "root";
  document.body.append(appRoot);

  await import("../../src/main");

  expect(createRoot).toHaveBeenCalledWith(appRoot);
  expect(render).toHaveBeenCalledOnce();
  const strictMode = render.mock.calls[0][0] as React.ReactElement<{
    children: React.ReactNode;
  }>;
  expect(strictMode.type).toBe(React.StrictMode);
  const router = strictMode.props.children as React.ReactElement<{
    basename?: string;
    children: React.ReactNode;
  }>;
  expect(router.type).toBe(BrowserRouter);
  expect(router.props.basename).toBe("/");
  const initializer = router.props.children as React.ReactElement<{
    children: React.ReactNode;
  }>;
  expect(initializer.type).toBe(AppInitializer);
  expect((initializer.props.children as React.ReactElement).type).toBe(App);
});
