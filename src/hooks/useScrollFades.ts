import { useEffect, useRef, useState } from "react";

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
  const elementRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const updateEdges = () => {
    const element = elementRef.current;
    if (!element) return;

    const { top, bottom } = getScrollEdges(element);
    setEdges((current) =>
      current.top === top && current.bottom === bottom
        ? current
        : { top, bottom },
    );
  };

  useEffect(() => {
    const element = elementRef.current;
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
  }, [contentKey]);

  return { elementRef, edges, updateEdges };
}
