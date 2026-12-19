import { describe, expect, it } from "vitest";
import {
  DEFAULT_REVIEW_INTERVALS,
  MASTERED_STAGE,
  countSessionStages,
  countStages,
  formatReviewWait,
  getAnswerText,
  getCardSides,
  getCompletePercent,
  getLibraryProgress,
  getNextDueTimestamp,
  getNextReviewLabel,
  getNextSessionCard,
  getSessionCardProgress,
  getSessionNextDueTimestamp,
  getStageName,
  gradeProgress,
  initializeMissingProgress,
} from "../../src/utils/cardProgress";
import type {
  Card,
  GroupProgress,
  LibraryRow,
  ProgressMap,
} from "../../src/types";

describe("card progress", () => {
  it("counts library cards and clamps their stages", () => {
    const rows = [
      {
        content: { group: "custom", front: "one" },
        progress: { stage: -1, review: 0 },
        isBuiltIn: false,
      },
      {
        content: { group: "custom", front: "two" },
        progress: { stage: MASTERED_STAGE + 1, review: 0 },
        isBuiltIn: false,
      },
      {
        content: { group: "other", front: "three" },
        progress: { stage: 5, review: 0 },
        isBuiltIn: false,
      },
    ] satisfies LibraryRow[];

    expect(getLibraryProgress(["custom"], rows, {}, [])).toEqual({
      count: 2,
      averageStage: MASTERED_STAGE / 2,
      progressPercent: 50,
    });
    expect(
      getLibraryProgress(["builtin"], [], { builtin: 3 }, ["builtin"]),
    ).toEqual({
      count: 3,
      averageStage: 0,
      progressPercent: 0,
    });
    expect(
      getLibraryProgress(["missing"], [], {}, ["missing"]),
    ).toBeUndefined();
    expect(getLibraryProgress([], [], {}, [])).toEqual({
      count: 0,
      averageStage: 0,
      progressPercent: 0,
    });
  });

  it("grades correct and incorrect answers with bounded stages and review times", () => {
    const start = { stage: 0, review: 10 };
    expect(gradeProgress(start, true, 100)).toEqual({
      stage: 1,
      review: 100 + DEFAULT_REVIEW_INTERVALS[0],
    });
    expect(gradeProgress({ stage: 2, review: 10 }, false, 100)).toEqual({
      stage: 1,
      review: 100 + DEFAULT_REVIEW_INTERVALS[0],
    });
    expect(
      gradeProgress({ stage: MASTERED_STAGE, review: 10 }, true, 100),
    ).toEqual({ stage: MASTERED_STAGE, review: 0 });
    expect(gradeProgress(start, true, 100, [42])).toEqual({
      stage: 1,
      review: 142,
    });
  });

  it("initializes missing front progress without replacing existing entries", () => {
    const existing = { known: { stage: 3, review: 20 } };
    const next = initializeMissingProgress(
      [{ front: "known" }, { front: "new" }],
      existing,
    );
    expect(next).toEqual({
      known: { stage: 3, review: 20 },
      new: { stage: 0, review: 0 },
    });
    expect(existing).toEqual({ known: { stage: 3, review: 20 } });
  });

  it("formats stage names using configured intervals", () => {
    expect(getStageName(0)).toBe("New");
    expect(getStageName(MASTERED_STAGE)).toBe("Mastered");
    expect(getStageName(1)).toBe("1m");
    expect(getStageName(2, [90_000, 3_661_000])).toBe("1h 1m 1s");
    expect(getStageName(MASTERED_STAGE + 1)).toBe("Unknown");
  });

  it("gets front and back card sides in either direction", () => {
    const card = { front: "Bună", back: "Hello" };
    expect(getAnswerText(card)).toBe("Hello");
    expect(getAnswerText({ front: "Bună" })).toBe("Bună");
    expect(getCardSides(card, false)).toEqual({
      prompt: "Bună",
      answer: "Hello",
    });
    expect(getCardSides(card, true)).toEqual({
      prompt: "Hello",
      answer: "Bună",
    });
  });

  it("counts valid stages and ignores out-of-range values", () => {
    const progress: GroupProgress = {
      fresh: { stage: 0, review: 0 },
      learned: { stage: 2, review: 0 },
      mastered: { stage: MASTERED_STAGE, review: 0 },
      invalid: { stage: MASTERED_STAGE + 1, review: 0 },
      negative: { stage: -1, review: 0 },
    };
    const counts = countStages(progress);
    expect(counts[0]).toBe(1);
    expect(counts[2]).toBe(1);
    expect(counts[MASTERED_STAGE]).toBe(1);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(3);
  });

  it("uses a fallback group and counts progress across a session", () => {
    const card = { front: "hello" };
    const progress: ProgressMap = {
      fallback: {
        hello: { stage: 2, review: 100 },
      },
    };
    expect(getSessionCardProgress(card, progress, "fallback")).toEqual({
      stage: 2,
      review: 100,
    });
    expect(
      countSessionStages([card, { front: "missing" }], progress, "fallback")[2],
    ).toBe(1);
  });

  it("selects the earliest-stage due card and finds the next review time", () => {
    const cards: Card[] = [
      { group: "g", front: "later" },
      { group: "g", front: "not-due" },
      { group: "g", front: "earlier" },
      { group: "g", front: "mastered" },
    ];
    const progress: ProgressMap = {
      g: {
        later: { stage: 3, review: 50 },
        "not-due": { stage: 0, review: 200 },
        earlier: { stage: 1, review: 10 },
        mastered: { stage: MASTERED_STAGE, review: 0 },
      },
    };

    expect(getNextSessionCard(cards, progress, "g", 100)?.front).toBe(
      "earlier",
    );
    expect(getNextSessionCard(cards, progress, "g", 5)).toBeNull();
    expect(getSessionNextDueTimestamp(cards, progress, "g")).toBe(10);
    expect(
      getSessionNextDueTimestamp(
        [{ group: "g", front: "mastered" }],
        progress,
        "g",
      ),
    ).toBeNull();
  });

  it("calculates completion and next-due values", () => {
    const cards: Card[] = [{ front: "one" }, { front: "two" }];
    const progress: GroupProgress = {
      one: { stage: MASTERED_STAGE, review: 0 },
      two: { stage: 1, review: 300 },
    };
    expect(getCompletePercent(cards, progress)).toBe(50);
    expect(getCompletePercent([], progress)).toBe(0);
    expect(getNextDueTimestamp(cards, progress)).toBe(300);
    expect(getNextDueTimestamp(cards, { one: progress.one })).toBeNull();
  });

  it("formats wait durations and next-review labels", () => {
    expect(formatReviewWait(-1)).toBe("0 sec");
    expect(formatReviewWait(1)).toBe("1 sec");
    expect(formatReviewWait(60_000)).toBe("1 min");
    expect(formatReviewWait(90_000)).toBe("1 min 30 sec");
    expect(formatReviewWait(86_400_000 + 3_600_000)).toBe("1 day 1 hr");
    expect(getNextReviewLabel({}, 100)).toBe("Ready now");
    expect(
      getNextReviewLabel(
        {
          due: { stage: 0, review: 50_000 },
          later: { stage: 1, review: 61_000 },
          mastered: { stage: MASTERED_STAGE, review: 200 },
        },
        50,
      ),
    ).toBe("50 sec");
  });
});
