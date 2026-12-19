import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ColorModeIconDropdown from "../../src/components/ColorModeIconDropdown";
import { FeatureActionCard } from "../../src/components/FeatureActionCard";
import { MetricCard } from "../../src/components/MetricCard";
import PageContainer from "../../src/components/PageContainer";
import { PageHeader } from "../../src/components/PageHeader";
import { SectionCard } from "../../src/components/SectionCard";
import {
  getStageBadgeColor,
  StatusBadge,
} from "../../src/components/StatusBadge";
import { ALERT_DURATION, TimedAlert } from "../../src/components/TimedAlert";
import { CssVarsProvider, extendTheme } from "@mui/material/styles";
import DashboardSidebarContext from "../../src/context/DashboardSidebarContext";
import DashboardLayout from "../../src/screens/library/DashboardLayout";
import DashboardSidebarDividerItem from "../../src/screens/library/DashboardSidebarDividerItem";
import DashboardSidebarHeaderItem from "../../src/screens/library/DashboardSidebarHeaderItem";
import DashboardSidebarPageItem from "../../src/screens/library/DashboardSidebarPageItem";
import { useAppStore } from "../../src/store/useAppStore";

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
      root.render(<MemoryRouter>{node}</MemoryRouter>);
    });
  }

  test("renders metric sizes and optional section headings", async () => {
    await render(
      <>
        <MetricCard label="Cards" value={12} />
        <MetricCard label="Due" value={3} accent="warning" size="sm" />
        <SectionCard
          title="Overview"
          subtitle="Today"
          action={<button>Open</button>}
        >
          Summary
        </SectionCard>
        <SectionCard>Body only</SectionCard>
      </>,
    );

    expect(container.textContent).toContain("Cards");
    expect(container.textContent).toContain("12");
    expect(container.textContent).toContain("Due");
    expect(container.textContent).toContain("Overview");
    expect(container.textContent).toContain("Today");
    expect(container.textContent).toContain("Summary");
    expect(container.textContent).toContain("Body only");
  });

  test("renders action cards, page headers, and breadcrumb links", async () => {
    const onAction = vi.fn();
    await render(
      <>
        <FeatureActionCard
          icon={<span>Icon</span>}
          accent="secondary"
          title="Import"
          description="Bring in cards"
          actionLabel="Choose file"
          onAction={onAction}
          extra={<input aria-label="File" />}
        />
        <PageHeader
          icon={<span>Book</span>}
          title="Library"
          description="Browse cards"
        />
        <PageContainer
          breadcrumbs={[{ title: "Home", path: "/" }, { title: "Library" }]}
          actions={<button>Refresh</button>}
        >
          Content
        </PageContainer>
      </>,
    );

    expect(container.textContent).toContain("Import");
    expect(container.textContent).toContain("Library");
    expect(container.querySelector('a[href="/"]')?.textContent).toBe("Home");
    expect(container.textContent).toContain("Content");
    const action = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Choose file"),
    );
    await act(async () => action?.click());
    expect(onAction).toHaveBeenCalledOnce();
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

  test("opens the color scheme menu and applies a selected mode", async () => {
    await act(async () => {
      root.render(
        <CssVarsProvider theme={extendTheme()} defaultMode="light">
          <ColorModeIconDropdown aria-label="Toggle color mode" />
        </CssVarsProvider>,
      );
    });

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(
          'button[data-screenshot="toggle-mode"]',
        )
        ?.click(),
    );
    const darkMode = Array.from(
      document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((item) => item.textContent?.trim() === "Dark");
    expect(darkMode).toBeDefined();
    await act(async () => darkMode?.click());
    expect(
      container.querySelector('[data-testid="DarkModeRoundedIcon"]'),
    ).not.toBeNull();
  });
});

describe("library sidebar items", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onPageItemClick = vi.fn();

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    onPageItemClick.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function renderItem(node: React.ReactNode, mini = false) {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <DashboardSidebarContext.Provider
            value={{
              onPageItemClick,
              mini,
              fullyExpanded: !mini,
              fullyCollapsed: mini,
              hasDrawerTransitions: false,
            }}
          >
            {node}
          </DashboardSidebarContext.Provider>
        </MemoryRouter>,
      );
    });
  }

  test("renders headers and dividers only within sidebar context", async () => {
    await renderItem(
      <>
        <DashboardSidebarHeaderItem>Sections</DashboardSidebarHeaderItem>
        <DashboardSidebarDividerItem />
      </>,
    );
    expect(container.textContent).toContain("Sections");
    expect(container.querySelector("hr")).not.toBeNull();
  });

  test("supports ordinary, nested, and mini sidebar navigation items", async () => {
    await renderItem(
      <>
        <DashboardSidebarPageItem id="home" title="Home" href="/home" />
        <DashboardSidebarPageItem
          id="external"
          title="External"
          href="https://example.test"
          selected
        />
        <DashboardSidebarPageItem
          id="reports"
          title="Reports"
          href="/reports"
          defaultExpanded
          nestedNavigation={<div>Nested reports</div>}
        />
      </>,
    );
    expect(container.querySelector('a[href="/home"]')).not.toBeNull();
    expect(
      container
        .querySelector('a[href="https://example.test"]')
        ?.getAttribute("target"),
    ).toBe("_blank");
    expect(container.textContent).toContain("Nested reports");
    const reports = Array.from(
      container.querySelectorAll<HTMLElement>(".MuiListItemButton-root"),
    ).find((item) => item.textContent?.includes("Reports"));
    await act(async () => {
      reports?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(onPageItemClick).toHaveBeenCalledWith("reports", true);
    const home = Array.from(
      container.querySelectorAll<HTMLElement>(".MuiListItemButton-root"),
    ).find((item) => item.textContent?.includes("Home"));
    await act(async () => home?.click());
    expect(onPageItemClick).toHaveBeenCalledWith("home", false);

    await renderItem(
      <DashboardSidebarPageItem
        id="nested"
        title="Nested item"
        href="/nested"
        nestedNavigation={<div>Mini nested content</div>}
      />,
      true,
    );
    expect(container.textContent).toContain("N");
  });

  test("renders the library dashboard and controls its navigation drawer", async () => {
    useAppStore.setState({ libraryNavOpen: true });
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/library"]}>
          <DashboardLayout selectedTable="content" tableNames={["content"]}>
            <div>Table content</div>
          </DashboardLayout>
        </MemoryRouter>,
      );
    });

    expect(container.textContent).toContain("Table content");
    const navigation = document.querySelector(
      'nav[aria-label="Library navigation"]',
    );
    expect(navigation?.textContent).toContain("Main items");
    expect(navigation?.textContent).toContain("Example items");
    const reports = Array.from(
      navigation?.querySelectorAll<HTMLElement>(".MuiListItemButton-root") ??
        [],
    ).find((item) => item.textContent?.includes("Reports"));
    expect(reports).toBeDefined();
    await act(async () => reports?.click());
    expect(navigation?.textContent).toContain("Sales");

    const content = Array.from(
      navigation?.querySelectorAll<HTMLAnchorElement>("a") ?? [],
    ).find((item) => item.textContent?.includes("Content"));
    await act(async () => content?.click());
    expect(useAppStore.getState().libraryNavOpen).toBe(false);
  });
});
