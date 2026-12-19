import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCsvFromCards,
  createCsvFromLibrary,
  createCsvFromProgress,
  downloadCsv,
  parseCsv,
  parseLibraryCsv,
} from "../../src/utils/csv";
import type { LibraryRow } from "../../src/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CSV export", () => {
  it("exports cards with their front, back, and JSON metadata", () => {
    const csv = createCsvFromCards([
      {
        group: "ignored",
        front: "Bună",
        back: "Hello",
        hint: { "0": "буна" },
      },
    ]);

    expect(csv).toBe('front,back,hint\r\nBună,Hello,"{""0"":""буна""}"');
  });

  it("exports card progress with defaults for cards without saved progress", () => {
    const csv = createCsvFromProgress(
      { greetings: { Bună: { stage: 2, review: 123 } } },
      [
        { group: "greetings", front: "Bună" },
        { group: "greetings", front: "Salut" },
      ],
    );

    expect(csv).toBe("front,stage,review\r\nBună,2,123\r\nSalut,0,0");
  });

  it("exports library rows with extra fields and progress", () => {
    const rows: LibraryRow[] = [
      {
        content: {
          group: "greetings",
          front: "Bună",
          back: "Hello",
          hint: { "0": "буна" },
        },
        progress: { stage: 1, review: 60 },
        isBuiltIn: false,
      },
    ];

    expect(createCsvFromLibrary(rows)).toBe(
      'group,front,back,stage,review,hint\r\ngreetings,Bună,Hello,1,60,"{""0"":""буна""}"',
    );
  });

  it("downloads CSV content and revokes its object URL", () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:test");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    downloadCsv("front,back", "cards.csv");

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(click).toHaveBeenCalledOnce();
    expect(document.querySelector('a[download="cards.csv"]')).toBeNull();
  });
});

describe("CSV import", () => {
  it("parses JSON hints and progress into library card data", () => {
    const [row] = parseLibraryCsv(
      'group,front,back,hint,stage,review\r\ngreetings,Bună,Hello,"{""0"":""буна""}",2,123',
    );

    expect(row).toEqual({
      group: "greetings",
      card: {
        group: "greetings",
        front: "Bună",
        back: "Hello",
        hint: { "0": "буна" },
      },
      progress: { stage: 2, review: 123 },
    });
  });

  it("imports only the requested group and skips malformed rows in other groups", () => {
    const rows = parseLibraryCsv(
      "group,front,back\r\nother,ignored,ignored,extra\r\nselected,keep,kept",
      "selected",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].group).toBe("selected");
    expect(rows[0].card.front).toBe("keep");
  });

  it("reports malformed rows when they belong to the requested group", () => {
    expect(() =>
      parseLibraryCsv(
        "group,front,back\r\nselected,word,answer,unexpected",
        "selected",
      ),
    ).toThrow("Failed to parse CSV");
    expect(() => parseLibraryCsv("group,front,back\r\n")).toThrow(
      "CSV file is empty or missing a header row",
    );
    expect(() => parseLibraryCsv("front\r\nword", "selected")).toThrow(
      "missing the required 'back' column",
    );
  });

  it("filters excluded groups and reports when nothing remains", () => {
    expect(() =>
      parseLibraryCsv("group,front,back\r\nskip,word,answer", undefined, [
        "skip",
      ]),
    ).toThrow("CSV contains no importable rows.");
  });

  it("requires headers and non-empty front and back values", () => {
    expect(() => parseLibraryCsv("group,front\r\ng,hello")).toThrow(
      "missing the required 'back' column",
    );
    expect(() => parseLibraryCsv("group,front,back\r\ng,,answer")).toThrow(
      "must include a group and front",
    );
    expect(() => parseLibraryCsv("group,front,back\r\ng,hello, ")).toThrow(
      "must include a non-empty back",
    );
  });

  it("rejects malformed hints and invalid progress values", () => {
    expect(() =>
      parseLibraryCsv('group,front,back,hint\r\ng,word,answer,"{""0"":2}"'),
    ).toThrow("invalid hint");
    expect(() =>
      parseLibraryCsv("group,front,back,stage\r\ng,word,answer,-1"),
    ).toThrow("invalid stage value");
    expect(() =>
      parseLibraryCsv("group,front,back,review\r\ng,word,answer,1.5"),
    ).toThrow("invalid review value");
    expect(() =>
      parseLibraryCsv(`group,front,back,stage\r\ng,word,answer,${16}`),
    ).toThrow("invalid stage value");
  });

  it("accepts valid progress and retains malformed optional JSON as text", () => {
    const [row] = parseLibraryCsv(
      'group,front,back,metadata,stage,review\r\ng,word,answer,"{broken",15,0',
    );
    expect(row).toEqual({
      group: "g",
      card: {
        group: "g",
        front: "word",
        back: "answer",
        metadata: "{broken",
      },
      progress: { stage: 15, review: 0 },
    });
    expect(
      parseLibraryCsv("group,front,back,hint\r\ng,word,answer,[]")[0].card,
    ).toEqual({ group: "g", front: "word", back: "answer", hint: [] });
    expect(() =>
      parseLibraryCsv(
        "group,front,back,stage\r\ng,word,answer,9007199254740992",
      ),
    ).toThrow("invalid stage value");
  });

  it("handles raw JSON and pipe-delimited cells and validates raw CSV", () => {
    expect(parseCsv('front,hint,tags\r\nword,"{""0"":""wurd""}",a|b')).toEqual([
      { front: "word", hint: { "0": "wurd" }, tags: ["a", "b"] },
    ]);
    expect(parseCsv('front,hint\r\nword,"{broken"')[0].hint).toBe("{broken");
    expect(() => parseCsv("front,back\r\n")).toThrow(
      "empty or missing a header row",
    );
    expect(() => parseCsv("front,back\r\nword,answer,extra")).toThrow(
      "Failed to parse CSV",
    );
    expect(() =>
      parseCsv("front,back\r\nword,answer", { requiredHeaders: ["group"] }),
    ).toThrow("missing the required 'group' column");
  });
});
