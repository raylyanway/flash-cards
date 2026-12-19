import { afterEach, describe, expect, it, vi } from "vitest";

const testWindow = window;
const speechSynthesisDescriptor = Object.getOwnPropertyDescriptor(
  testWindow,
  "speechSynthesis",
);

afterEach(() => {
  if (speechSynthesisDescriptor) {
    Object.defineProperty(
      testWindow,
      "speechSynthesis",
      speechSynthesisDescriptor,
    );
  } else {
    Reflect.deleteProperty(testWindow, "speechSynthesis");
  }
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("speech", () => {
  it("selects an exact or language-matched voice and speaks the card text", async () => {
    const voices = [{ lang: "ro-RO" }, { lang: "ru-RU" }, { lang: "en-US" }];
    const spoken: Array<{
      text: string;
      voice?: { lang: string } | null;
      lang?: string;
      rate?: number;
      pitch?: number;
      onend?: () => void;
      onerror?: () => void;
    }> = [];
    const synthesis = {
      speaking: false,
      pending: false,
      getVoices: vi.fn(() => voices),
      cancel: vi.fn(),
      speak: vi.fn((utterance) => spoken.push(utterance)),
    };
    vi.stubGlobal("speechSynthesis", synthesis);
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: synthesis,
    });

    const { speakWord } = await import("../../src/utils/speech");
    speakWord("Bună", "ro-RO");
    speakWord("Salut", "ru");

    expect(spoken).toHaveLength(2);
    expect(spoken[0]).toMatchObject({
      text: "Bună",
      lang: "ro-RO",
      voice: voices[0],
      rate: 0.9,
      pitch: 1,
    });
    expect(spoken[1].voice).toBe(voices[1]);
    expect(synthesis.getVoices).toHaveBeenCalled();
  });

  it("cancels overlapping speech and calls completion once", async () => {
    const utterances: Array<{ onend?: () => void; onerror?: () => void }> = [];
    const synthesis = {
      speaking: true,
      pending: false,
      getVoices: () => [],
      cancel: vi.fn(),
      speak: (utterance: (typeof utterances)[number]) =>
        utterances.push(utterance),
    };
    vi.stubGlobal("speechSynthesis", synthesis);
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: synthesis,
    });
    const onEnd = vi.fn();

    const { speakWord } = await import("../../src/utils/speech");
    speakWord("Hello", "en-US", onEnd);
    utterances[0].onend?.();
    utterances[0].onerror?.();

    expect(synthesis.cancel).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("finishes immediately for empty text or unsupported speech", async () => {
    const onEnd = vi.fn();
    vi.stubGlobal("window", {});
    vi.stubGlobal("speechSynthesis", undefined);

    const { speakWord } = await import("../../src/utils/speech");
    speakWord("", "en-US", onEnd);
    expect(onEnd).toHaveBeenCalledOnce();

    speakWord("Hello", "en-US", onEnd);
    expect(onEnd).toHaveBeenCalledTimes(2);
  });
});
