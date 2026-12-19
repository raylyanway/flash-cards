import assert from "node:assert/strict";
import { createServer } from "vite";
import { test } from "vitest";

class MockSpeechSynthesisUtterance {
  text: string;
  lang = "";
  voice: { lang: string } | null = null;
  rate = 1;
  pitch = 1;
  onend = () => {};
  onerror = () => {};

  constructor(text: string) {
    this.text = text;
  }
}

test("speakWord uses the selected Romanian voice", async () => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  const previousWindow = globalThis.window;
  const previousSpeechSynthesis = globalThis.speechSynthesis;
  const previousUtterance = globalThis.SpeechSynthesisUtterance;
  const spoken: MockSpeechSynthesisUtterance[] = [];
  const voices = [{ lang: "ro-RO" }, { lang: "ru-RU" }, { lang: "en-US" }];
  const speechSynthesis = {
    speaking: false,
    pending: false,
    getVoices: () => voices,
    cancel() {},
    speak: (utterance: MockSpeechSynthesisUtterance) => spoken.push(utterance),
  };

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { speechSynthesis },
  });
  Object.defineProperty(globalThis, "speechSynthesis", {
    configurable: true,
    writable: true,
    value: speechSynthesis,
  });
  Object.defineProperty(globalThis, "SpeechSynthesisUtterance", {
    configurable: true,
    writable: true,
    value: MockSpeechSynthesisUtterance,
  });

  try {
    const { speakWord } = await vite.ssrLoadModule("/src/utils/speech.ts");
    speakWord("Bună ziua", "ro-RO");
    assert.equal(spoken[0].lang, "ro-RO");
    assert.equal(spoken[0].voice, voices[0]);

    speakWord("ţară", "ro-RO");
    assert.equal(spoken[1].lang, "ro-RO");
  } finally {
    await vite.close();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousSpeechSynthesis === undefined) {
      delete globalThis.speechSynthesis;
    } else {
      globalThis.speechSynthesis = previousSpeechSynthesis;
    }
    if (previousUtterance === undefined) {
      delete globalThis.SpeechSynthesisUtterance;
    } else {
      globalThis.SpeechSynthesisUtterance = previousUtterance;
    }
  }
});
