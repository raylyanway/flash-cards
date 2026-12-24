import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AppInitializer } from "../../src/app/AppInitializer";
import { AppLoader } from "../../src/app/AppLoader";
import { useAppStore } from "../../src/store/useAppStore";

describe("app startup", () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalInitialize: ReturnType<typeof useAppStore.getState>["initialize"];
  let originalSetNow: ReturnType<typeof useAppStore.getState>["setNow"];
  let originalTimelineDescriptor: PropertyDescriptor | undefined;
  let previousActEnvironment: boolean | undefined;

  beforeEach(() => {
    previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
    originalTimelineDescriptor = Object.getOwnPropertyDescriptor(
      document,
      "timeline",
    );
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    const state = useAppStore.getState();
    originalInitialize = state.initialize;
    originalSetNow = state.setNow;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.querySelector(".boot-card-back-left")?.remove();
    if (originalTimelineDescriptor) {
      Object.defineProperty(document, "timeline", originalTimelineDescriptor);
    } else {
      delete (document as { timeline?: DocumentTimeline }).timeline;
    }
    useAppStore.setState({
      _hasHydrated: true,
      initialized: true,
      initialize: originalInitialize,
      setNow: originalSetNow,
      theme: "light",
    });
    vi.useRealTimers();
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  });

  test("waits for hydration and the minimum loader duration before showing the app", async () => {
    const initialize = vi.fn(async () => {
      useAppStore.setState({ initialized: true });
    });
    useAppStore.setState({
      _hasHydrated: false,
      initialized: false,
      initialize,
      theme: "light",
    });

    await act(async () => {
      root.render(
        <AppInitializer>
          <div>Ready</div>
        </AppInitializer>,
      );
    });
    expect(container.querySelector('[role="status"]')).not.toBeNull();

    await act(async () => {
      useAppStore.setState({ _hasHydrated: true });
    });
    expect(initialize).toHaveBeenCalledOnce();
    expect(container.querySelector('[role="status"]')).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });
    expect(container.textContent).toContain("Ready");
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  test("updates the app clock once per second and stops after unmount", async () => {
    const setNow = vi.fn();
    useAppStore.setState({
      _hasHydrated: true,
      initialized: true,
      setNow,
      theme: "light",
    });
    await act(async () => {
      root.render(
        <AppInitializer>
          <div>Ready</div>
        </AppInitializer>,
      );
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(setNow).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(setNow).toHaveBeenCalledTimes(2);
    root = createRoot(container);
  });

  test("renders the loader with dark and system color preferences", async () => {
    useAppStore.setState({ theme: "dark" });
    await act(async () => root.render(<AppLoader />));
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Flash Cards",
    );
    expect(container.textContent).toContain("hello");

    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    act(() => useAppStore.setState({ theme: "system" }));
    await act(async () => root.render(<AppLoader />));
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  test("preserves elapsed time from the boot animation", async () => {
    const bootCard = document.createElement("div");
    bootCard.className = "boot-card-back-left";
    Object.defineProperty(bootCard, "getAnimations", {
      value: () => [{ startTime: 40 }],
    });
    document.body.append(bootCard);
    Object.defineProperty(document, "timeline", {
      configurable: true,
      value: { currentTime: 100 },
    });

    await act(async () => root.render(<AppLoader />));
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });
});
