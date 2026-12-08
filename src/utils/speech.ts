if ("speechSynthesis" in window) {
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => {
    speechSynthesis.getVoices();
  };
}

function getVoice(language: string) {
  const voices = speechSynthesis.getVoices();
  const languageCode = language.split("-")[0].toLowerCase();
  return (
    voices.find(
      (voice) => voice.lang.toLowerCase() === language.toLowerCase(),
    ) ||
    voices.find((voice) => {
      const voiceLanguage = voice.lang.toLowerCase();
      return (
        voiceLanguage === languageCode ||
        voiceLanguage.startsWith(`${languageCode}-`)
      );
    }) ||
    null
  );
}

export function speakWord(
  text: string,
  onEnd?: () => void,
  language = /[\u0400-\u04ff]/u.test(text) ? "ru-RU" : "en-US",
) {
  if (!text || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }

  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
  }
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = getVoice(language);
  let completed = false;
  const finish = () => {
    if (completed) return;
    completed = true;
    onEnd?.();
  };

  if (voice) utterance.voice = voice;
  utterance.lang = language;
  utterance.rate = 0.9;
  utterance.pitch = 1;
  utterance.onend = finish;
  utterance.onerror = finish;
  speechSynthesis.speak(utterance);
}
