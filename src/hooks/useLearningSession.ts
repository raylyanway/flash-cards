import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useAppStore } from "../store/useAppStore";
import {
  getCardSides,
  getNextSessionCard,
  getSessionCardProgress,
  gradeProgress,
} from "../utils/cardProgress";
import { speakWord } from "../utils/speech";

type UseLearningSessionParams = {
  nextDueTimestamp: number | null;
};

const ANSWER_DISPLAY_DELAY = 1_600;
const AUTO_STEP_DELAY = 3_000;
const AUTO_PRONOUNCE_DELAY = 350;

export function useLearningSession({
  nextDueTimestamp,
}: UseLearningSessionParams) {
  const cards = useAppStore((state) => state.cards);
  const currentCard = useAppStore((state) => state.currentCard);
  const now = useAppStore((state) => state.now);
  const currentGroup = useAppStore((state) => state.currentGroup);
  const progress = useAppStore((state) => state.progress);
  const autoMode = useAppStore((state) => state.autoMode);
  const setCurrentCard = useAppStore((state) => state.setCurrentCard);
  const setProgress = useAppStore((state) => state.setProgress);
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [resultClass, setResultClass] = useState<"" | "correct" | "wrong">("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const pronunciationTimerRef = useRef<number | null>(null);
  const progressRef = useRef(progress);
  const cardsRef = useRef(cards);
  const sessionActiveRef = useRef(false);
  const gradingRef = useRef(false);
  const speechIdRef = useRef(0);

  const stopSpeaking = useCallback(() => {
    speechIdRef.current += 1;
    if (pronunciationTimerRef.current !== null) {
      window.clearTimeout(pronunciationTimerRef.current);
      pronunciationTimerRef.current = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, []);

  const startSpeaking = useCallback((text: string, language: string) => {
    const speechId = ++speechIdRef.current;
    setIsSpeaking(true);
    speakWord(text, language, () => {
      if (speechId === speechIdRef.current) setIsSpeaking(false);
    });
  }, []);

  const selectNextCard = useCallback(() => {
    if (!sessionActiveRef.current) return;
    const nextCard = getNextSessionCard(
      cardsRef.current,
      progressRef.current,
      currentGroup,
      Date.now(),
    );
    stopSpeaking();
    setAnswerRevealed(false);
    setResultClass("");
    gradingRef.current = false;
    setCurrentCard(nextCard);
    if (nextCard && useAppStore.getState().autoPronounce) {
      setIsSpeaking(true);
      pronunciationTimerRef.current = window.setTimeout(() => {
        pronunciationTimerRef.current = null;
        if (sessionActiveRef.current) {
          const state = useAppStore.getState();
          const sides = getCardSides(nextCard, state.reverseCards);
          startSpeaking(
            sides.prompt,
            state.reverseCards ? state.answerLanguage : state.textLanguage,
          );
        }
      }, AUTO_PRONOUNCE_DELAY);
    }
  }, [currentGroup, setCurrentCard, startSpeaking, stopSpeaking]);

  useEffect(() => {
    progressRef.current = progress;
    cardsRef.current = cards;
  }, [cards, progress]);

  useEffect(() => {
    if (currentCard) return;
    if (nextDueTimestamp !== null && nextDueTimestamp <= now) selectNextCard();
  }, [currentCard, nextDueTimestamp, now, selectNextCard]);

  useEffect(() => {
    sessionActiveRef.current = true;
    selectNextCard();
    return () => {
      sessionActiveRef.current = false;
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      stopSpeaking();
    };
  }, [selectNextCard, stopSpeaking]);

  const stopLearningSession = () => {
    sessionActiveRef.current = false;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    stopSpeaking();
  };

  const pronounceCurrentCard = () => {
    if (!currentCard) return;
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    const state = useAppStore.getState();
    const sides = getCardSides(currentCard, state.reverseCards);
    startSpeaking(
      sides.prompt,
      state.reverseCards ? state.answerLanguage : state.textLanguage,
    );
  };

  const revealAnswer = () => {
    stopSpeaking();
    setAnswerRevealed(true);
    const state = useAppStore.getState();
    if (currentCard && state.autoPronounceAnswer) {
      const sides = getCardSides(currentCard, state.reverseCards);
      startSpeaking(
        sides.answer,
        state.reverseCards ? state.textLanguage : state.answerLanguage,
      );
    }
  };

  const gradeAnswer = async (correct: boolean) => {
    if (!currentCard || !answerRevealed || gradingRef.current) return;
    const group = currentCard.group ?? currentGroup;
    const currentProgress = getSessionCardProgress(
      currentCard,
      progressRef.current,
      currentGroup,
    );
    if (!currentProgress) return;
    gradingRef.current = true;
    const nextProgress = {
      ...progressRef.current[group],
      [currentCard.front]: gradeProgress(
        currentProgress,
        correct,
        Date.now(),
        useAppStore.getState().reviewIntervals,
      ),
    };
    progressRef.current = { ...progressRef.current, [group]: nextProgress };
    setResultClass(correct ? "correct" : "wrong");
    await setProgress({ [group]: nextProgress });
    if (sessionActiveRef.current) {
      transitionTimerRef.current = window.setTimeout(
        selectNextCard,
        ANSWER_DISPLAY_DELAY,
      );
    }
  };

  const runAutoStep = useEffectEvent(() => {
    if (!sessionActiveRef.current) return;
    if (answerRevealed) void gradeAnswer(true);
    else revealAnswer();
  });

  useEffect(() => {
    if (!autoMode || !currentCard || resultClass || isSpeaking) return;
    autoTimerRef.current = window.setTimeout(runAutoStep, AUTO_STEP_DELAY);
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, [autoMode, currentCard, answerRevealed, resultClass, isSpeaking]);

  return {
    answerRevealed,
    resultClass,
    isSpeaking,
    gradeAnswer,
    pronounceCurrentCard,
    revealAnswer,
    stopLearningSession,
  };
}
