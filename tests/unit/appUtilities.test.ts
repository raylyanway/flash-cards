import { afterEach, describe, expect, test } from "vitest";
import {
  createOne,
  deleteOne,
  getEmployeesStore,
  getMany,
  getOne,
  setEmployeesStore,
  updateOne,
  validate,
} from "../../src/data/employees.ts";
import { DRAWER_WIDTH, MINI_DRAWER_WIDTH } from "../../src/constants.ts";
import mixins from "../../src/mixins.ts";
import { createAppTheme } from "../../src/theme.ts";

const paginationModel = { page: 0, pageSize: 10 };
const emptyFilterModel = { items: [] };
const emptySortModel = [];

describe("app utility modules", () => {
  afterEach(() => localStorage.clear());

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

  test("persists and filters employees using supported operators", async () => {
    const defaults = getEmployeesStore();
    expect(defaults).toHaveLength(3);

    const contains = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: {
        items: [{ field: "name", operator: "contains", value: "per" }],
      },
    });
    expect(contains.items.map(({ name }) => name)).toEqual(["Edward Perry"]);

    const equals = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: {
        items: [{ field: "role", operator: "equals", value: "Finance" }],
      },
    });
    expect(equals.itemCount).toBe(1);

    const startsWith = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: {
        items: [{ field: "name", operator: "startsWith", value: "jose" }],
      },
    });
    expect(startsWith.items[0].name).toBe("Josephine Drake");

    const endsWith = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: {
        items: [{ field: "name", operator: "endsWith", value: "drake" }],
      },
    });
    expect(endsWith.itemCount).toBe(1);

    const greaterThan = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: { items: [{ field: "age", operator: ">", value: 30 }] },
    });
    expect(greaterThan.items[0].age).toBe(36);

    const lessThan = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: { items: [{ field: "age", operator: "<", value: 20 }] },
    });
    expect(lessThan.items[0].age).toBe(19);

    const ignored = await getMany({
      paginationModel,
      sortModel: emptySortModel,
      filterModel: {
        items: [
          { field: "", operator: "contains", value: "ignored" },
          { field: "name", operator: "contains", value: null },
          { field: "name", operator: "unsupported", value: "Edward" },
        ],
      },
    });
    expect(ignored.itemCount).toBe(3);

    setEmployeesStore(defaults);
    expect(getEmployeesStore()).toEqual(defaults);
  });

  test("sorts and paginates employees", async () => {
    const ascending = await getMany({
      paginationModel: { page: 0, pageSize: 2 },
      sortModel: [{ field: "age", sort: "asc" }],
      filterModel: emptyFilterModel,
    });
    expect(ascending.items.map(({ age }) => age)).toEqual([19, 25]);
    expect(ascending.itemCount).toBe(3);

    const descending = await getMany({
      paginationModel: { page: 1, pageSize: 2 },
      sortModel: [
        { field: "age", sort: "desc" },
        { field: "name", sort: "asc" },
      ],
      filterModel: emptyFilterModel,
    });
    expect(descending.items.map(({ age }) => age)).toEqual([19]);
  });

  test("creates, retrieves, updates, deletes, and validates employees", async () => {
    const created = await createOne({
      name: "Riley Smith",
      age: 30,
      joinDate: "2026-01-01T00:00:00.000Z",
      role: "Development",
      isFullTime: true,
    });
    expect(created.id).toBe(4);
    expect(await getOne(created.id)).toEqual(created);

    const updated = await updateOne(created.id, { age: 31 });
    expect(updated.age).toBe(31);
    await expect(getOne(999)).rejects.toThrow("Employee not found");
    await expect(updateOne(999, { age: 20 })).rejects.toThrow(
      "Employee not found",
    );

    await deleteOne(created.id);
    expect(getEmployeesStore()).toHaveLength(3);

    expect(validate({}).issues.map(({ message }) => message)).toEqual([
      "Name is required",
      "Age is required",
      "Join date is required",
      "Role is required",
    ]);
    expect(
      validate({
        name: "Young",
        age: 17,
        joinDate: "2026-01-01",
        role: "Executive",
      }).issues.map(({ message }) => message),
    ).toEqual([
      "Age must be at least 18",
      'Role must be "Market", "Finance" or "Development"',
    ]);
  });
});
