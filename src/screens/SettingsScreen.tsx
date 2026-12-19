import {
  AutoStoriesRounded,
  DarkModeRounded,
  DeleteOutlineRounded,
  DevicesRounded,
  LightModeRounded,
  PaletteRounded,
  RecordVoiceOverRounded,
  RestartAltRounded,
  SettingsRounded,
  StorageRounded,
} from "@mui/icons-material";

import {
  Box,
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useColorScheme } from "@mui/material/styles";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PageHeader } from "../components/PageHeader";
import { ScrollFadeDialogContent } from "../components/SearchableDialogParts";
import { TimedAlert } from "../components/TimedAlert";
import { deleteAppDatabase } from "../db";
import { useAppStore } from "../store/useAppStore";
import type { ThemePreference } from "../types";
import { DEFAULT_REVIEW_INTERVALS } from "../utils/cardProgress";

const INTERVAL_UNITS = [
  { value: "days", milliseconds: 86_400_000 },
  { value: "hours", milliseconds: 3_600_000 },
  { value: "minutes", milliseconds: 60_000 },
  { value: "seconds", milliseconds: 1_000 },
] as const;

type IntervalUnit = (typeof INTERVAL_UNITS)[number]["value"];
type IntervalDraft = { value: string; unit: IntervalUnit };

const speechLanguageNames = new Intl.DisplayNames(["en"], {
  type: "language",
});

function getSpeechLanguageLabel(language: string) {
  const name = speechLanguageNames.of(language);
  return name ? `${name} (${language})` : language;
}

function SpeechLanguagePicker({
  label,
  language,
  options,
  onChange,
}: {
  label: string;
  language: string;
  options: string[];
  onChange: (language: string) => void;
}) {
  return (
    <Autocomplete
      options={options}
      value={language}
      getOptionLabel={getSpeechLanguageLabel}
      onChange={(_, selected) => {
        if (selected) onChange(selected);
      }}
      renderInput={(params) => (
        <TextField {...params} size="small" label={label} />
      )}
    />
  );
}

function makeIntervalDraft(intervals: readonly number[]): IntervalDraft[] {
  return intervals.map((interval) => {
    const unit =
      INTERVAL_UNITS.find((option) => interval % option.milliseconds === 0) ??
      INTERVAL_UNITS[3];
    return { value: String(interval / unit.milliseconds), unit: unit.value };
  });
}

function SettingsSection({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <Box
      component="section"
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", sm: "180px minmax(0, 1fr)" },
        gap: { xs: 2, sm: 3 },
        py: { xs: 3, sm: 4 },
        borderTop: 1,
        borderColor: "divider",
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            display: "grid",
            placeItems: "center",
            borderRadius: 1,
            bgcolor: "action.selected",
            color: "primary.main",
            flexShrink: 0,
          }}
        >
          {icon}
        </Box>
        <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
      </Stack>
      <Box sx={{ minWidth: 0 }}>{children}</Box>
    </Box>
  );
}

export function SettingsScreen() {
  const { mode, setMode } = useColorScheme();
  const isLeftHanded = useAppStore((state) => state.isLeftHanded);
  const setIsLeftHanded = useAppStore((state) => state.setIsLeftHanded);
  const autoPronounce = useAppStore((state) => state.autoPronounce);
  const setAutoPronounce = useAppStore((state) => state.setAutoPronounce);
  const autoPronounceAnswer = useAppStore((state) => state.autoPronounceAnswer);
  const setAutoPronounceAnswer = useAppStore(
    (state) => state.setAutoPronounceAnswer,
  );
  const textLanguage = useAppStore((state) => state.textLanguage);
  const setTextLanguage = useAppStore((state) => state.setTextLanguage);
  const answerLanguage = useAppStore((state) => state.answerLanguage);
  const setAnswerLanguage = useAppStore((state) => state.setAnswerLanguage);
  const autoMode = useAppStore((state) => state.autoMode);
  const setAutoMode = useAppStore((state) => state.setAutoMode);
  const reverseCards = useAppStore((state) => state.reverseCards);
  const setReverseCards = useAppStore((state) => state.setReverseCards);
  const showHints = useAppStore((state) => state.showHints);
  const setShowHints = useAppStore((state) => state.setShowHints);
  const reviewIntervals = useAppStore((state) => state.reviewIntervals);
  const setReviewIntervals = useAppStore((state) => state.setReviewIntervals);
  const [intervalDialogOpen, setIntervalDialogOpen] = useState(false);
  const [intervalDraft, setIntervalDraft] = useState<IntervalDraft[]>([]);
  const [intervalError, setIntervalError] = useState<string | null>(null);
  const [databaseAlert, setDatabaseAlert] = useState<{
    severity: "success" | "error";
    message: string;
  } | null>(null);
  const [availableVoiceLanguages, setAvailableVoiceLanguages] = useState<
    string[]
  >([]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const updateVoiceLanguages = () => {
      setAvailableVoiceLanguages(
        Array.from(
          new Set(
            window.speechSynthesis
              .getVoices()
              .map((voice) => voice.lang)
              .filter(Boolean),
          ),
        ),
      );
    };
    updateVoiceLanguages();
    window.speechSynthesis.addEventListener(
      "voiceschanged",
      updateVoiceLanguages,
    );
    return () =>
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        updateVoiceLanguages,
      );
  }, []);

  const speechLanguageOptions = useMemo(
    () =>
      Array.from(
        new Set([
          "en-US",
          "ru-RU",
          textLanguage,
          answerLanguage,
          ...availableVoiceLanguages,
        ]),
      ).sort((first, second) =>
        getSpeechLanguageLabel(first).localeCompare(
          getSpeechLanguageLabel(second),
        ),
      ),
    [answerLanguage, availableVoiceLanguages, textLanguage],
  );

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("flash-cards-database-reset")) {
        window.sessionStorage.removeItem("flash-cards-database-reset");
        setDatabaseAlert({
          severity: "success",
          message: "App database deleted.",
        });
      }
    } catch {
      return;
    }
  }, []);

  const handleDeleteDatabase = async () => {
    const confirmed = confirm(
      "Delete the saved app database? This will remove all stored progress and content data in IndexedDB.",
    );
    if (!confirmed) return;

    try {
      await deleteAppDatabase();
      try {
        window.sessionStorage.setItem("flash-cards-database-reset", "1");
      } catch {
        location.reload();
        return;
      }
      location.reload();
    } catch (error) {
      console.error("Unable to delete database:", error);
      setDatabaseAlert({
        severity: "error",
        message:
          "Could not delete the database. Close other tabs and try again.",
      });
    }
  };

  return (
    <>
      <PageHeader
        icon={<SettingsRounded />}
        title="Settings"
        description="Adjust the experience to fit your device and your study habits."
      />
      {databaseAlert && (
        <TimedAlert
          severity={databaseAlert.severity}
          message={databaseAlert.message}
          onClose={() => setDatabaseAlert(null)}
          sx={{ mb: 2 }}
        />
      )}

      <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
        <SettingsSection title="Appearance" icon={<PaletteRounded />}>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 1.5 }}>
            Theme
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={mode ?? "system"}
            onChange={(_, value: ThemePreference | null) => {
              if (value) setMode(value);
            }}
            aria-label="Theme"
            sx={{ maxWidth: 420 }}
          >
            <ToggleButton value="system" aria-label="System theme">
              <DevicesRounded fontSize="small" sx={{ mr: 1 }} />
              System
            </ToggleButton>
            <ToggleButton value="light" aria-label="Light theme">
              <LightModeRounded fontSize="small" sx={{ mr: 1 }} />
              Light
            </ToggleButton>
            <ToggleButton value="dark" aria-label="Dark theme">
              <DarkModeRounded fontSize="small" sx={{ mr: 1 }} />
              Dark
            </ToggleButton>
          </ToggleButtonGroup>
        </SettingsSection>
        <SettingsSection title="Learning" icon={<AutoStoriesRounded />}>
          <Stack
            divider={<Box sx={{ borderTop: 1, borderColor: "divider" }} />}
          >
            <FormControlLabel
              labelPlacement="start"
              sx={{ m: 0, py: 1, justifyContent: "space-between", gap: 2 }}
              control={
                <Switch
                  checked={isLeftHanded}
                  onChange={(event) => setIsLeftHanded(event.target.checked)}
                />
              }
              label="Left-handed mode"
            />
            <FormControlLabel
              labelPlacement="start"
              sx={{ m: 0, py: 1, justifyContent: "space-between", gap: 2 }}
              control={
                <Switch
                  checked={reverseCards}
                  onChange={(event) => setReverseCards(event.target.checked)}
                />
              }
              label="Show answers first"
            />
            <FormControlLabel
              labelPlacement="start"
              sx={{ m: 0, py: 1, justifyContent: "space-between", gap: 2 }}
              control={
                <Switch
                  checked={showHints}
                  onChange={(event) => setShowHints(event.target.checked)}
                />
              }
              label="Show hints"
            />
            <FormControlLabel
              labelPlacement="start"
              sx={{ m: 0, py: 1, justifyContent: "space-between", gap: 2 }}
              control={
                <Switch
                  checked={autoPronounce}
                  onChange={(event) => setAutoPronounce(event.target.checked)}
                />
              }
              label="Automatically pronounce new cards"
            />
            <FormControlLabel
              labelPlacement="start"
              sx={{ m: 0, py: 1, justifyContent: "space-between", gap: 2 }}
              control={
                <Switch
                  checked={autoPronounceAnswer}
                  onChange={(event) =>
                    setAutoPronounceAnswer(event.target.checked)
                  }
                />
              }
              label="Automatically pronounce answers"
            />
            <FormControlLabel
              labelPlacement="start"
              sx={{ m: 0, py: 1, justifyContent: "space-between", gap: 2 }}
              control={
                <Switch
                  checked={autoMode}
                  onChange={(event) => setAutoMode(event.target.checked)}
                />
              }
              label="Automatically change cards"
            />
          </Stack>
        </SettingsSection>
        <SettingsSection title="Speech" icon={<RecordVoiceOverRounded />}>
          <Stack spacing={2} sx={{ maxWidth: 520 }}>
            <Typography variant="body2" color="text.secondary">
              Choose the voice language for card front and back separately.
              Available choices depend on the voices installed on this device.
            </Typography>
            <SpeechLanguagePicker
              label="Text language"
              language={textLanguage}
              options={speechLanguageOptions}
              onChange={setTextLanguage}
            />
            <SpeechLanguagePicker
              label="Answer language"
              language={answerLanguage}
              options={speechLanguageOptions}
              onChange={setAnswerLanguage}
            />
          </Stack>
        </SettingsSection>
        <SettingsSection title="Review intervals" icon={<AutoStoriesRounded />}>
          <Button
            variant="outlined"
            onClick={() => {
              setIntervalDraft(makeIntervalDraft(reviewIntervals));
              setIntervalError(null);
              setIntervalDialogOpen(true);
            }}
          >
            Edit intervals
          </Button>
        </SettingsSection>
        <SettingsSection title="Data" icon={<StorageRounded />}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            Delete database
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Removes saved progress and stored content data. Content files are
            not affected.
          </Typography>
          <Button
            variant="outlined"
            color="error"
            startIcon={<DeleteOutlineRounded />}
            onClick={handleDeleteDatabase}
            sx={{ mt: 2 }}
          >
            Delete database
          </Button>
        </SettingsSection>
      </Box>
      <Dialog
        open={intervalDialogOpen}
        onClose={() => setIntervalDialogOpen(false)}
        aria-labelledby="review-intervals-title"
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <Box
          component="form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const intervals = intervalDraft.map((item) => {
              const value = Number(item.value);
              const unit = INTERVAL_UNITS.find(
                (option) => option.value === item.unit,
              )!;
              return Number.isSafeInteger(value) && value > 0
                ? value * unit.milliseconds
                : NaN;
            });
            if (
              intervals.length !== DEFAULT_REVIEW_INTERVALS.length ||
              intervals.some(
                (interval) =>
                  !Number.isSafeInteger(interval) ||
                  interval > 3_153_600_000_000,
              )
            ) {
              setIntervalError(
                "Enter a whole number greater than zero for each interval, up to 100 years.",
              );
              return;
            }
            setReviewIntervals(intervals);
            setIntervalDialogOpen(false);
          }}
          sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
        >
          <DialogTitle id="review-intervals-title">
            Review intervals
          </DialogTitle>
          {intervalError && (
            <TimedAlert
              severity="error"
              message={intervalError}
              onClose={() => setIntervalError(null)}
              sx={{ mx: 3, mb: 2 }}
            />
          )}
          <ScrollFadeDialogContent
            contentKey={intervalDialogOpen ? "review-intervals" : null}
          >
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Changes apply to future reviews.
            </Typography>
            <Stack spacing={1.5}>
              {intervalDraft.map((item, index) => (
                <Box
                  key={index}
                  sx={{
                    display: "grid",
                    gridTemplateColumns:
                      "auto minmax(0, 1fr) minmax(110px, 1fr)",
                    alignItems: "center",
                    gap: 1,
                  }}
                >
                  <Typography variant="body2" sx={{ width: 65 }}>
                    Stage {index + 1}
                  </Typography>
                  <TextField
                    size="small"
                    type="number"
                    value={item.value}
                    slotProps={{
                      htmlInput: {
                        min: 1,
                        step: 1,
                        "aria-label": `Stage ${index + 1} interval`,
                      },
                    }}
                    onChange={(event) => {
                      const value = event.target.value;
                      setIntervalDraft((current) =>
                        current.map((entry, entryIndex) =>
                          entryIndex === index ? { ...entry, value } : entry,
                        ),
                      );
                    }}
                  />
                  <TextField
                    select
                    size="small"
                    value={item.unit}
                    slotProps={{
                      select: {
                        inputProps: {
                          "aria-label": `Stage ${index + 1} interval unit`,
                        },
                      },
                    }}
                    onChange={(event) => {
                      const unit = event.target.value as IntervalUnit;
                      setIntervalDraft((current) =>
                        current.map((entry, entryIndex) =>
                          entryIndex === index ? { ...entry, unit } : entry,
                        ),
                      );
                    }}
                  >
                    {INTERVAL_UNITS.map((unit) => (
                      <MenuItem key={unit.value} value={unit.value}>
                        {unit.value}
                      </MenuItem>
                    ))}
                  </TextField>
                </Box>
              ))}
            </Stack>
          </ScrollFadeDialogContent>
          <DialogActions sx={{ px: 3, py: 2, gap: 1, flexWrap: "wrap" }}>
            <Button
              startIcon={<RestartAltRounded />}
              onClick={() => {
                setIntervalDraft(makeIntervalDraft(DEFAULT_REVIEW_INTERVALS));
                setIntervalError(null);
              }}
              sx={{ mr: "auto" }}
            >
              Reset defaults
            </Button>
            <Button onClick={() => setIntervalDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained">
              Save
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
