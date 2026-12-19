import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PageHeader } from "../../src/components/PageHeader";
import {
  getStageBadgeColor,
  StatusBadge,
} from "../../src/components/StatusBadge";
import { ALERT_DURATION, TimedAlert } from "../../src/components/TimedAlert";

describe("presentational components", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  async function render(node: React.ReactNode) {
    await act(async () => {
      root.render(node);
    });
  }

  test("renders page headers", async () => {
    await render(
      <PageHeader
        icon={<span>Book</span>}
        title="Library"
        description="Browse cards"
      />,
    );
    expect(container.textContent).toContain("Library");
    expect(container.textContent).toContain("Browse cards");
  });

  test("maps progress stages and renders accessible badges", async () => {
    expect(getStageBadgeColor(0)).toBe("default");
    expect(getStageBadgeColor(1)).toBe("warning");
    expect(getStageBadgeColor(5)).toBe("primary");
    expect(getStageBadgeColor(10)).toBe("secondary");
    expect(getStageBadgeColor(20)).toBe("success");

    await render(
      <StatusBadge
        label="Mastered"
        color="success"
        ariaLabel="Progress: mastered"
      />,
    );
    expect(
      container.querySelector('[aria-label="Progress: mastered"]')?.textContent,
    ).toBe("Mastered");
  });

  test("starts and cancels alert timers based on active message", async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    await render(
      <TimedAlert message="Saved" onClose={onClose} active={false} />,
    );
    await act(async () => vi.advanceTimersByTime(ALERT_DURATION));
    expect(onClose).not.toHaveBeenCalled();

    await render(<TimedAlert message="Saved" onClose={onClose} />);
    await act(async () => vi.advanceTimersByTime(ALERT_DURATION - 1));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
