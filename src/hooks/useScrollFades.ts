import { useEffect, useState } from "react";

export function getScrollEdges(
  element: Pick<HTMLElement, "scrollHeight" | "clientHeight" | "scrollTop">,
) {
  const canScroll = element.scrollHeight > element.clientHeight + 1;
  return {
    top: canScroll && element.scrollTop > 1,
    bottom:
      canScroll &&
      element.scrollTop + element.clientHeight < element.scrollHeight - 1,
  };
}

export function useScrollFades(contentKey: string | null) {
  const [element, elementRef] = useState<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const updateEdges = () => {
    if (!element) return;

    const { top, bottom } = getScrollEdges(element);
    setEdges((current) =>
      current.top === top && current.bottom === bottom
        ? current
        : { top, bottom },
    );
  };

  useEffect(() => {
    if (!element) return;

    const observer = new ResizeObserver(updateEdges);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", updateEdges, { passive: true });
    updateEdges();

    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", updateEdges);
    };
  }, [contentKey, element]);

  return { elementRef, edges, updateEdges };
}

export function usePageScrollFades() {
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    const updateEdges = () => {
      const element = document.scrollingElement ?? document.documentElement;
      const next = getScrollEdges(element);
      setEdges((current) =>
        current.top === next.top && current.bottom === next.bottom
          ? current
          : next,
      );
    };
    const observer = new ResizeObserver(updateEdges);
    observer.observe(document.body);
    const root = document.getElementById("root");
    if (root) observer.observe(root);
    window.addEventListener("scroll", updateEdges, { passive: true });
    window.addEventListener("resize", updateEdges);
    updateEdges();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", updateEdges);
      window.removeEventListener("resize", updateEdges);
    };
  }, []);

  return edges;
}
