import { describe, expect, test } from "vitest";
import { DRAWER_WIDTH, MINI_DRAWER_WIDTH } from "../../src/constants.ts";
import mixins from "../../src/mixins.ts";
import { createAppTheme } from "../../src/theme.ts";

describe("app utility modules", () => {
  test("creates light and dark application themes", () => {
    const light = createAppTheme("light");
    const dark = createAppTheme("dark");

    expect(light.palette.primary.main).not.toBe(dark.palette.primary.main);
    expect(light.palette.background.default).not.toBe(
      dark.palette.background.default,
    );
    expect(DRAWER_WIDTH).toBe(240);
    expect(MINI_DRAWER_WIDTH).toBe(90);
  });

  test("respects reduced-motion preferences when creating drawer styles", () => {
    const theme = createAppTheme("light");
    theme.motion.reducedMotion = "never";
    const animated = mixins(true, "width")(theme);
    expect(animated.transition).not.toBe("none");
    expect(animated["@media (prefers-reduced-motion: reduce)"].transition).toBe(
      animated.transition,
    );

    theme.motion.reducedMotion = "system";
    const systemReduced = mixins(false, "width")(theme);
    expect(systemReduced.transition).not.toBe("none");
    expect(
      systemReduced["@media (prefers-reduced-motion: reduce)"].transition,
    ).toBe("none");

    theme.motion.reducedMotion = "always";
    const alwaysReduced = mixins(true, "width")(theme);
    expect(alwaysReduced.transition).toBe("none");
    expect(
      alwaysReduced["@media (prefers-reduced-motion: reduce)"].transition,
    ).toBe("none");
  });
});
