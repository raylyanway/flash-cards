import {
  AutoStoriesRounded,
  CloseRounded,
  HomeRounded,
  PlayArrowRounded,
  SearchRounded,
  TuneRounded,
} from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import {
  DEFAULT_COURSES,
  getCourseGroupKeys,
  getCourseGroups,
  getGroupOverviewProgress,
  getLibraryCourses,
  UNASSIGNED_COURSE_ID,
} from "../db";
import { useScrollFades } from "../hooks/useScrollFades";
import { useAppStore } from "../store/useAppStore";
import type { CourseGroup, LibraryCourse, ProgressEntry } from "../types";
import { MASTERED_STAGE } from "../utils/cardProgress";

type GroupOverview = { progress: ProgressEntry[] } | { error: true };

export function HomeScreen() {
  const contentOptions = useAppStore((state) => state.contentOptions);
  const selectedCourseIds = useAppStore((state) => state.selectedCourseIds);
  const setSelectedCourseIds = useAppStore(
    (state) => state.setSelectedCourseIds,
  );
  const loadLearningGroups = useAppStore((state) => state.loadLearningGroups);
  const now = useAppStore((state) => state.now);
  const navigate = useNavigate();
  const [userCourses, setUserCourses] = useState<LibraryCourse[]>([]);
  const [assignments, setAssignments] = useState<CourseGroup[]>([]);
  const [overviews, setOverviews] = useState<Record<string, GroupOverview>>({});
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [loadingSession, setLoadingSession] = useState(false);
  const [courseLoadError, setCourseLoadError] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [courseSearchOpen, setCourseSearchOpen] = useState(false);
  const [draftCourseIds, setDraftCourseIds] = useState<string[]>([]);
  const [courseSearch, setCourseSearch] = useState("");
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const courseScroll = useScrollFades(pickerOpen ? courseSearch : null);

  const courses = useMemo<LibraryCourse[]>(
    () => [
      ...DEFAULT_COURSES,
      { id: UNASSIGNED_COURSE_ID, name: "My Groups" },
      ...userCourses,
    ],
    [userCourses],
  );
  const selectedCourses = courses.filter((course) =>
    selectedCourseIds.includes(course.id),
  );
  const hasMissingCourses = selectedCourseIds.some(
    (id) => !courses.some((course) => course.id === id),
  );
  const selectedGroups = useMemo(
    () =>
      getCourseGroupKeys(
        selectedCourseIds,
        contentOptions,
        userCourses,
        assignments,
      ),
    [selectedCourseIds, contentOptions, userCourses, assignments],
  );

  useEffect(() => {
    let active = true;
    Promise.all([getLibraryCourses(), getCourseGroups()])
      .then(([storedCourses, storedAssignments]) => {
        if (!active) return;
        setUserCourses(storedCourses);
        setAssignments(storedAssignments);
        setCourseLoadError(null);
      })
      .catch((loadError: unknown) => {
        if (active)
          setCourseLoadError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load courses.",
          );
      })
      .finally(() => {
        if (active) setCoursesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  useEffect(() => {
    let active = true;
    for (const group of selectedGroups) {
      void getGroupOverviewProgress(group)
        .then((progress) => {
          if (active)
            setOverviews((current) => ({ ...current, [group]: { progress } }));
        })
        .catch(() => {
          if (active)
            setOverviews((current) => ({
              ...current,
              [group]: { error: true },
            }));
        });
    }
    return () => {
      active = false;
    };
  }, [selectedGroups]);

  const startLearning = async () => {
    if (
      loadingSession ||
      courseLoadError ||
      hasMissingCourses ||
      selectedGroups.length === 0
    )
      return;
    setLoadingSession(true);
    setSessionError(null);
    try {
      await loadLearningGroups(selectedGroups);
      navigate("/learn");
    } catch (loadError) {
      setSessionError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to start learning.",
      );
    } finally {
      setLoadingSession(false);
    }
  };

  const openPicker = () => {
    setDraftCourseIds(
      selectedCourseIds.filter((id) =>
        courses.some((course) => course.id === id),
      ),
    );
    setCourseSearch("");
    setCourseSearchOpen(false);
    setPickerOpen(true);
  };

  const filteredCourses = courses.filter((course) =>
    course.name
      .toLocaleLowerCase()
      .includes(courseSearch.trim().toLocaleLowerCase()),
  );
  const loadedEntries = selectedGroups.flatMap((group) => {
    const overview = overviews[group];
    return overview && "progress" in overview ? overview.progress : [];
  });
  const readyCount = loadedEntries.filter(
    (entry) => entry.stage < MASTERED_STAGE && entry.review <= now,
  ).length;
  const overviewLoading = selectedGroups.some((group) => !overviews[group]);
  const overviewError = selectedGroups.some(
    (group) => overviews[group] && "error" in overviews[group],
  );

  return (
    <>
      <PageHeader
        icon={<HomeRounded />}
        title="Study overview"
        description="Your courses and progress."
      />
      {courseLoadError && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button
              color="inherit"
              size="small"
              disabled={coursesLoading}
              onClick={() => {
                setCoursesLoading(true);
                setLoadAttempt((attempt) => attempt + 1);
              }}
            >
              Retry
            </Button>
          }
        >
          {courseLoadError}
        </Alert>
      )}
      {sessionError && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          onClose={() => setSessionError(null)}
        >
          {sessionError}
        </Alert>
      )}
      {!coursesLoading && !courseLoadError && hasMissingCourses && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Some selected courses are no longer available. Update your selection.
        </Alert>
      )}

      <Box
        component="section"
        aria-labelledby="study-session-title"
        sx={{ pb: 3, borderBottom: 1, borderColor: "divider" }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              id="study-session-title"
              component="h2"
              variant="h6"
              sx={{ fontWeight: 700 }}
            >
              Your study session
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {coursesLoading || overviewLoading
                ? "Loading progress..."
                : overviewError
                  ? "Some progress is unavailable"
                  : `${readyCount} cards ready`}
            </Typography>
          </Box>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button
              variant="outlined"
              startIcon={<TuneRounded />}
              disabled={
                coursesLoading || Boolean(courseLoadError) || loadingSession
              }
              onClick={openPicker}
            >
              Choose courses
            </Button>
            <Button
              variant="contained"
              startIcon={
                loadingSession ? (
                  <CircularProgress size={18} color="inherit" />
                ) : (
                  <PlayArrowRounded />
                )
              }
              disabled={
                coursesLoading ||
                Boolean(courseLoadError) ||
                hasMissingCourses ||
                loadingSession ||
                selectedGroups.length === 0
              }
              onClick={() => void startLearning()}
            >
              Start learning
            </Button>
          </Stack>
        </Stack>
      </Box>

      <Box
        component="section"
        aria-labelledby="selected-courses-title"
        sx={{ pt: 3 }}
      >
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 2,
            pb: 1.5,
          }}
        >
          <Typography
            id="selected-courses-title"
            component="h2"
            variant="h6"
            sx={{ fontWeight: 700 }}
          >
            Selected courses
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {selectedCourses.length} selected
          </Typography>
        </Stack>
        {!coursesLoading && selectedCourses.length === 0 ? (
          <Typography
            color="text.secondary"
            sx={{ py: 2, borderTop: 1, borderColor: "divider" }}
          >
            No courses selected.
          </Typography>
        ) : (
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {selectedCourses.map((course) => {
              const groups = getCourseGroupKeys(
                [course.id],
                contentOptions,
                userCourses,
                assignments,
              );
              const isLoading = groups.some((group) => !overviews[group]);
              const hasError = groups.some(
                (group) => overviews[group] && "error" in overviews[group],
              );
              const entries = groups.flatMap((group) => {
                const overview = overviews[group];
                return overview && "progress" in overview
                  ? overview.progress
                  : [];
              });
              const mastered = entries.filter(
                (entry) => entry.stage >= MASTERED_STAGE,
              ).length;
              const ready = entries.filter(
                (entry) => entry.stage < MASTERED_STAGE && entry.review <= now,
              ).length;
              const percent = entries.length
                ? Math.round((mastered / entries.length) * 100)
                : 0;
              return (
                <Box
                  component="li"
                  key={course.id}
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "minmax(0, 1fr) auto",
                      sm: "minmax(0, 1fr) minmax(140px, 0.8fr) auto",
                    },
                    alignItems: "center",
                    columnGap: 2,
                    rowGap: 1,
                    py: 2,
                    borderTop: 1,
                    borderColor: "divider",
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={1.5}
                    sx={{ minWidth: 0, alignItems: "center" }}
                  >
                    <AutoStoriesRounded color="primary" fontSize="small" />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        component="h3"
                        variant="subtitle1"
                        sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
                      >
                        {course.name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {groups.length} group{groups.length === 1 ? "" : "s"}
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack
                    spacing={0.75}
                    sx={{
                      minWidth: 0,
                      gridColumn: { xs: "1 / -1", sm: "auto" },
                      gridRow: { xs: 2, sm: "auto" },
                    }}
                  >
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between", gap: 1 }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {isLoading
                          ? "Loading..."
                          : hasError
                            ? "Progress unavailable"
                            : `${mastered} of ${entries.length} mastered`}
                      </Typography>
                      {!isLoading && !hasError && (
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          {percent}%
                        </Typography>
                      )}
                    </Stack>
                    {!hasError && (
                      <LinearProgress
                        variant={isLoading ? "indeterminate" : "determinate"}
                        value={percent}
                        aria-label={`${course.name} mastered progress`}
                        sx={{ height: 6, borderRadius: 1 }}
                      />
                    )}
                  </Stack>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{
                      whiteSpace: "nowrap",
                      gridColumn: { xs: 2, sm: "auto" },
                      gridRow: { xs: 1, sm: "auto" },
                    }}
                  >
                    {isLoading
                      ? "Loading..."
                      : hasError
                        ? "Unavailable"
                        : `${ready} ready`}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        )}
      </Box>

      <Dialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        aria-labelledby="choose-courses-title"
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 3,
            py: 1.5,
            minHeight: 64,
          }}
        >
          <DialogTitle
            id="choose-courses-title"
            sx={
              courseSearchOpen
                ? {
                    position: "absolute",
                    width: "1px",
                    height: "1px",
                    p: 0,
                    overflow: "hidden",
                    clip: "rect(0, 0, 0, 0)",
                    whiteSpace: "nowrap",
                  }
                : { flex: 1, minWidth: 0, p: 0 }
            }
          >
            Choose courses
          </DialogTitle>
          {courseSearchOpen ? (
            <TextField
              autoFocus
              size="small"
              fullWidth
              placeholder="Search courses"
              value={courseSearch}
              onChange={(event) => setCourseSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  searchToggleRef.current?.focus();
                  setCourseSearch("");
                  setCourseSearchOpen(false);
                }
              }}
              slotProps={{
                htmlInput: { "aria-label": "Search courses" },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRounded fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
          ) : null}
          <IconButton
            ref={searchToggleRef}
            aria-label={
              courseSearchOpen ? "Close course search" : "Search courses"
            }
            title={courseSearchOpen ? "Close search" : "Search courses"}
            onClick={() => {
              if (courseSearchOpen) setCourseSearch("");
              setCourseSearchOpen(!courseSearchOpen);
            }}
          >
            {courseSearchOpen ? <CloseRounded /> : <SearchRounded />}
          </IconButton>
        </Box>
        <Box
          sx={{
            position: "relative",
            display: "flex",
            flex: "1 1 auto",
            minHeight: 0,
            overflow: "hidden",
            "&::before, &::after": {
              position: "absolute",
              zIndex: 1,
              left: 0,
              right: 0,
              height: 24,
              pointerEvents: "none",
              maskImage:
                "linear-gradient(to right, transparent, black 15%, black 85%, transparent)",
            },
            "&::before": {
              content: courseScroll.edges.top ? '""' : "none",
              top: 0,
              background: (theme) =>
                `linear-gradient(to bottom, ${theme.vars ? `rgba(${theme.vars.palette.primary.mainChannel} / 0.12)` : alpha(theme.palette.primary.main, 0.12)}, transparent)`,
            },
            "&::after": {
              content: courseScroll.edges.bottom ? '""' : "none",
              bottom: 0,
              background: (theme) =>
                `linear-gradient(to top, ${theme.vars ? `rgba(${theme.vars.palette.primary.mainChannel} / 0.12)` : alpha(theme.palette.primary.main, 0.12)}, transparent)`,
            },
          }}
        >
          <DialogContent
            dividers
            ref={courseScroll.elementRef}
            onScroll={courseScroll.updateEdges}
            sx={{
              flex: "1 1 auto",
              minHeight: 0,
              scrollbarWidth: "none",
              msOverflowStyle: "none",
              "&::-webkit-scrollbar": { display: "none" },
            }}
          >
            <Box>
              {filteredCourses.length === 0 && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ py: 1 }}
                >
                  No courses match your search.
                </Typography>
              )}
              {filteredCourses.map((course) => {
                const groupCount = getCourseGroupKeys(
                  [course.id],
                  contentOptions,
                  userCourses,
                  assignments,
                ).length;
                return (
                  <FormControlLabel
                    key={course.id}
                    sx={{ display: "flex", alignItems: "flex-start" }}
                    control={
                      <Checkbox
                        checked={draftCourseIds.includes(course.id)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setDraftCourseIds((current) =>
                            checked
                              ? [...current, course.id]
                              : current.filter((id) => id !== course.id),
                          );
                        }}
                      />
                    }
                    label={
                      <Box sx={{ pt: 1 }}>
                        <Typography>{course.name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {groupCount} group{groupCount === 1 ? "" : "s"}
                        </Typography>
                      </Box>
                    }
                  />
                );
              })}
            </Box>
          </DialogContent>
        </Box>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button onClick={() => setPickerOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => {
              setSelectedCourseIds(draftCourseIds);
              setPickerOpen(false);
            }}
          >
            Apply
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
