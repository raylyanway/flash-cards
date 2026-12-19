import { create } from "zustand";
import { createJSONStorage, persist, StateStorage } from "zustand/middleware";
import {
  db,
  BUILT_IN_COURSES,
  getContentOptions,
  getProgressForGroup,
  initializeGroupContent,
  saveProgressForGroup,
} from "../db";
import type {
  Card,
  ContentOption,
  ProgressMap,
  ThemePreference,
} from "../types";
import {
  DEFAULT_REVIEW_INTERVALS,
  initializeMissingProgress,
} from "../utils/cardProgress";

const dbStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    const row = await db.uiStore.get(name);
    return row?.state ?? null;
  },
  setItem: async (name: string, newValue: string): Promise<void> => {
    await db.uiStore.put({ key: name, state: newValue });
  },
  removeItem: async (name: string): Promise<void> => {
    await db.uiStore.delete(name);
  },
};

const DEFAULT_THEME: ThemePreference = "system";
const DEFAULT_GROUP = "civics";

export type AppState = {
  _hasHydrated: boolean;
  initialized: boolean;
  contentOptions: ContentOption[];
  cards: Card[];
  learningSessionReady: boolean;
  currentCard: Card | null;
  currentGroup: string;
  selectedCourseIds: string[];
  now: number;
  progress: ProgressMap;
  theme: ThemePreference;
  isLeftHanded: boolean;
  autoPronounce: boolean;
  autoPronounceAnswer: boolean;
  textLanguage: string;
  answerLanguage: string;
  autoMode: boolean;
  reverseCards: boolean;
  showHints: boolean;
  reviewIntervals: number[];
  libraryNavOpen: boolean;
};

export type AppActions = {
  initialize: () => Promise<void>;
  loadGroupData: (group: string) => Promise<void>;
  loadLearningGroups: (groups: string[]) => Promise<void>;
  resetLearningSession: () => void;
  refreshContentOptions: (preferredGroup?: string) => Promise<ContentOption[]>;
  setContentOptions: (options: ContentOption[]) => void;
  setCards: (cards: Card[]) => void;
  setCurrentCard: (card: Card | null) => void;
  setCurrentGroup: (group: string) => void;
  setSelectedCourseIds: (courseIds: string[]) => void;
  setNow: (now: number) => void;
  setProgress: (progress: ProgressMap) => Promise<void>;
  setTheme: (theme: ThemePreference) => void;
  setIsLeftHanded: (isLeftHanded: boolean) => void;
  setAutoPronounce: (autoPronounce: boolean) => void;
  setAutoPronounceAnswer: (autoPronounceAnswer: boolean) => void;
  setTextLanguage: (language: string) => void;
  setAnswerLanguage: (language: string) => void;
  setAutoMode: (autoMode: boolean) => void;
  setReverseCards: (reverseCards: boolean) => void;
  setShowHints: (showHints: boolean) => void;
  setReviewIntervals: (reviewIntervals: number[]) => void;
  setLibraryNavOpen: (open: boolean) => void;
  setHasHydrated: (hydrated: boolean) => void;
};

export type AppStore = AppState & AppActions;

const DEFAULT_STATE: AppState = {
  _hasHydrated: false,
  initialized: false,
  contentOptions: [],
  cards: [],
  learningSessionReady: false,
  currentCard: null,
  currentGroup: DEFAULT_GROUP,
  selectedCourseIds: [BUILT_IN_COURSES[0].id],
  now: Date.now(),
  progress: {},
  theme: DEFAULT_THEME,
  isLeftHanded: false,
  autoPronounce: false,
  autoPronounceAnswer: false,
  textLanguage: "en-US",
  answerLanguage: "ru-RU",
  autoMode: false,
  reverseCards: false,
  showHints: true,
  reviewIntervals: DEFAULT_REVIEW_INTERVALS,
  libraryNavOpen: false,
};

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_STATE,

      setHasHydrated: (state) => {
        set({
          _hasHydrated: state,
        });
      },

      initialize: async () => {
        const { currentGroup } = get();
        const contentOptions = await get().refreshContentOptions(currentGroup);

        const groupToLoad = contentOptions.some(
          (option) => option.key === currentGroup,
        )
          ? currentGroup
          : contentOptions[0]?.key || DEFAULT_GROUP;

        await get().loadGroupData(groupToLoad);

        set({
          initialized: true,
        });
      },

      loadGroupData: async (group: string) => {
        const { progress } = get();
        const [storedProgress, loadedCards] = await Promise.all([
          getProgressForGroup(group),
          initializeGroupContent(group),
        ]);
        const nextProgress = initializeMissingProgress(
          loadedCards,
          storedProgress || progress[group] || {},
        );
        await saveProgressForGroup(group, nextProgress);
        set((prev) => ({
          cards: loadedCards,
          learningSessionReady: false,
          currentGroup: group,
          progress: { ...prev.progress, [group]: nextProgress },
        }));
      },

      loadLearningGroups: async (groups: string[]) => {
        const uniqueGroups = [...new Set(groups)];
        if (uniqueGroups.length === 0)
          throw new Error("Select a course with groups to learn.");
        const loaded = await Promise.all(
          uniqueGroups.map(async (group) => {
            const cards = await initializeGroupContent(group);
            const storedProgress = await getProgressForGroup(group);
            const groupProgress = initializeMissingProgress(
              cards,
              storedProgress,
            );
            await saveProgressForGroup(group, groupProgress);
            return { group, cards, groupProgress };
          }),
        );
        set((previous) => ({
          cards: loaded.flatMap(({ group, cards }) =>
            cards.map((card) => ({ ...card, group })),
          ),
          currentCard: null,
          learningSessionReady: true,
          currentGroup: uniqueGroups[0],
          progress: {
            ...previous.progress,
            ...Object.fromEntries(
              loaded.map(({ group, groupProgress }) => [group, groupProgress]),
            ),
          },
        }));
      },

      refreshContentOptions: async (preferredGroup?: string) => {
        const targetGroup = preferredGroup || get().currentGroup;
        const options = await getContentOptions();
        set({ contentOptions: options });
        if (
          !options.some((option) => option.key === targetGroup) &&
          options[0]
        ) {
          set({ currentGroup: options[0].key });
        }
        return options;
      },

      setContentOptions: (contentOptions) => set({ contentOptions }),
      setCards: (cards) => set({ cards }),
      setCurrentCard: (currentCard) => set({ currentCard }),
      setCurrentGroup: (group) => set({ currentGroup: group }),
      resetLearningSession: () =>
        set({ currentCard: null, learningSessionReady: false }),
      setSelectedCourseIds: (selectedCourseIds) =>
        set({ selectedCourseIds, learningSessionReady: false }),
      setNow: (now) => set({ now }),
      setProgress: async (progress) => {
        await Promise.all(
          Object.entries(progress).map(([group, groupProgress]) =>
            saveProgressForGroup(group, groupProgress),
          ),
        );
        set((prev) => ({ progress: { ...prev.progress, ...progress } }));
      },
      setTheme: (theme) => set({ theme }),
      setIsLeftHanded: (isLeftHanded) => set({ isLeftHanded }),
      setAutoPronounce: (autoPronounce) => set({ autoPronounce }),
      setAutoPronounceAnswer: (autoPronounceAnswer) =>
        set({ autoPronounceAnswer }),
      setTextLanguage: (textLanguage) => set({ textLanguage }),
      setAnswerLanguage: (answerLanguage) => set({ answerLanguage }),
      setAutoMode: (autoMode) => set({ autoMode }),
      setReverseCards: (reverseCards) => set({ reverseCards }),
      setShowHints: (showHints) => set({ showHints }),
      setReviewIntervals: (reviewIntervals) => set({ reviewIntervals }),
      setLibraryNavOpen: (libraryNavOpen: boolean) => set({ libraryNavOpen }),
    }),
    {
      name: "global",
      storage: createJSONStorage(() => dbStorage),
      partialize: (state) => ({
        theme: state.theme,
        currentGroup: state.currentGroup,
        selectedCourseIds: state.selectedCourseIds,
        isLeftHanded: state.isLeftHanded,
        autoPronounce: state.autoPronounce,
        autoPronounceAnswer: state.autoPronounceAnswer,
        textLanguage: state.textLanguage,
        answerLanguage: state.answerLanguage,
        autoMode: state.autoMode,
        reverseCards: state.reverseCards,
        showHints: state.showHints,
        reviewIntervals: state.reviewIntervals,
      }),
      version: 1,
      onRehydrateStorage: (state) => () => state.setHasHydrated(true),
    },
  ),
);

export default useAppStore;
