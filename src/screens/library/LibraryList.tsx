import {
  AddRounded,
  ArrowBackRounded,
  ChevronRightRounded,
  CloseRounded,
  CollectionsBookmarkRounded,
  CreateNewFolderRounded,
  DeleteOutlineRounded,
  EditRounded,
  FileDownloadRounded,
  FileUploadRounded,
  FolderOutlined,
  RestartAltRounded,
  SearchRounded,
  SortRounded,
  StopRounded,
  TaskAltRounded,
  VolumeUpRounded,
} from "@mui/icons-material";
import { TextField, useMediaQuery } from "@mui/material";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material/styles";
import * as React from "react";
import {
  ScrollFadeDialogContent,
  SearchableDialogHeader,
} from "../../components/SearchableDialogParts";
import { getStageBadgeColor, StatusBadge } from "../../components/StatusBadge";
import { TimedAlert } from "../../components/TimedAlert";
import {
  addLibraryCard,
  createLibraryGroup,
  DEFAULT_CONTENT,
  DEFAULT_COURSES,
  deleteLibraryCourse,
  deleteLibraryRows,
  editLibraryCard,
  getCourseGroups,
  getGroupOverviewProgress,
  getLibraryCourses,
  getLibraryRows,
  importLibraryRows,
  initializeGroupContent,
  saveLibraryCourse,
  UNASSIGNED_COURSE_ID,
} from "../../db";
import { useAppStore } from "../../store/useAppStore";
import type {
  CourseGroup,
  LibraryCourse,
  LibraryRow,
  ProgressMap,
} from "../../types";
import {
  getLibraryProgress,
  getStageName,
  MASTERED_STAGE,
} from "../../utils/cardProgress";
import {
  createCsvFromLibrary,
  downloadCsv,
  parseLibraryCsv,
} from "../../utils/csv";
import { speakWord } from "../../utils/speech";

type SortOrder = "default" | "text-asc" | "text-desc" | "stage";

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "text-asc", label: "Text A–Z" },
  { value: "text-desc", label: "Text Z–A" },
  { value: "stage", label: "By stage" },
];

function LibraryAlert({
  message,
  severity,
  onClose,
}: {
  message: string | null;
  severity: "error" | "success";
  onClose: () => void;
}) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [lastMessage, setLastMessage] = React.useState(message);

  React.useEffect(() => {
    if (message) setLastMessage(message);
  }, [message]);

  return (
    <Collapse
      in={Boolean(message)}
      timeout={reduceMotion ? 0 : 300}
      unmountOnExit
    >
      <TimedAlert
        severity={severity}
        onClose={onClose}
        active={Boolean(message)}
        message={(message ?? lastMessage ?? "").replace(/\.$/, "")}
        sx={{
          mb: 1,
          opacity: message ? 1 : 0,
          transition: reduceMotion ? "none" : "opacity 300ms ease",
        }}
      />
    </Collapse>
  );
}

function getRowKey(row: LibraryRow) {
  return JSON.stringify([row.content.group, row.content.text]);
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formatAnswersForEdit(answers: string | string[] | undefined) {
  return Array.isArray(answers) ? answers.join(" | ") : (answers ?? "");
}

function formatExtraDetails(row: LibraryRow) {
  return Object.entries(row.content)
    .filter(([field]) => !["group", "text", "answers"].includes(field))
    .map(([field, value]) => `${field}: ${formatValue(value)}`)
    .filter((detail) => !detail.endsWith(": "));
}

export function LibraryList() {
  const progress = useAppStore((state) => state.progress);
  const contentOptions = useAppStore((state) => state.contentOptions);
  const currentGroup = useAppStore((state) => state.currentGroup);
  const loadGroupData = useAppStore((state) => state.loadGroupData);
  const setProgress = useAppStore((state) => state.setProgress);
  const refreshContentOptions = useAppStore(
    (state) => state.refreshContentOptions,
  );

  const importInputRef = React.useRef<HTMLInputElement | null>(null);
  const courseNameRef = React.useRef<HTMLInputElement | null>(null);
  const speechIdRef = React.useRef(0);
  const speakingRowRef = React.useRef<string | null>(null);
  const [rows, setRows] = React.useState<LibraryRow[]>([]);
  const [builtInCounts, setBuiltInCounts] = React.useState<
    Record<string, number>
  >({});
  const [courses, setCourses] = React.useState<LibraryCourse[]>([]);
  const [courseGroups, setCourseGroups] = React.useState<CourseGroup[]>([]);
  const [areCoursesLoading, setAreCoursesLoading] = React.useState(true);
  const [selectedCourse, setSelectedCourse] = React.useState<string | null>(
    null,
  );
  const [courseSearch, setCourseSearch] = React.useState("");
  const [isCourseDialogOpen, setIsCourseDialogOpen] = React.useState(false);
  const [isDeleteCourseOpen, setIsDeleteCourseOpen] = React.useState(false);
  const [editingCourse, setEditingCourse] = React.useState<string | null>(null);
  const [courseName, setCourseName] = React.useState("");
  const [courseGroupSearch, setCourseGroupSearch] = React.useState("");
  const [courseGroupSearchOpen, setCourseGroupSearchOpen] =
    React.useState(false);
  const [courseSelection, setCourseSelection] = React.useState<string[]>([]);
  const [courseError, setCourseError] = React.useState<string | null>(null);
  const [isSavingCourse, setIsSavingCourse] = React.useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = React.useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = React.useState(false);
  const [pendingProgressStage, setPendingProgressStage] = React.useState<
    number | null
  >(null);
  const [isCreateGroupOpen, setIsCreateGroupOpen] = React.useState(false);
  const [groupName, setGroupName] = React.useState("");
  const [groupError, setGroupError] = React.useState<string | null>(null);
  const [isCreatingGroup, setIsCreatingGroup] = React.useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = React.useState(false);
  const [editingRow, setEditingRow] = React.useState<LibraryRow | null>(null);
  const [editText, setEditText] = React.useState("");
  const [editAnswers, setEditAnswers] = React.useState("");
  const [editError, setEditError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [isImporting, setIsImporting] = React.useState(false);
  const [isUpdatingSelection, setIsUpdatingSelection] = React.useState(false);
  const [selectedGroup, setSelectedGroup] = React.useState<string | null>(null);
  const [speakingRow, setSpeakingRow] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [groupSearch, setGroupSearch] = React.useState("");
  const [sortOrder, setSortOrder] = React.useState<SortOrder>("default");
  const sortIndex = SORT_OPTIONS.findIndex(
    (option) => option.value === sortOrder,
  );
  const currentSort = SORT_OPTIONS[sortIndex];
  const nextSort = SORT_OPTIONS[(sortIndex + 1) % SORT_OPTIONS.length];
  const [selectedRowKeys, setSelectedRowKeys] = React.useState<Set<string>>(
    new Set(),
  );

  const filteredRows = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const matches = rows.filter((row) => {
      if (row.content.group !== selectedGroup) {
        return false;
      }
      if (!query) return true;
      const answers = Array.isArray(row.content.answers)
        ? row.content.answers
        : [row.content.answers ?? ""];
      return [row.content.text, ...answers].some((value) =>
        value.toLocaleLowerCase().includes(query),
      );
    });
    if (sortOrder === "text-asc" || sortOrder === "text-desc") {
      matches.sort((first, second) => {
        const comparison = first.content.text.localeCompare(
          second.content.text,
          undefined,
          {
            numeric: true,
            sensitivity: "base",
          },
        );
        return sortOrder === "text-asc" ? comparison : -comparison;
      });
    } else if (sortOrder === "stage") {
      matches.sort(
        (first, second) => first.progress.stage - second.progress.stage,
      );
    }
    return matches;
  }, [rows, search, selectedGroup, sortOrder]);
  const allCourses: LibraryCourse[] = [
    ...DEFAULT_COURSES,
    { id: UNASSIGNED_COURSE_ID, name: "My Groups" },
    ...courses,
  ];
  const selectedCourseOption = allCourses.find(
    (course) => course.id === selectedCourse,
  );
  const builtInCourse = DEFAULT_COURSES.find(
    (course) => course.id === selectedCourse,
  );
  const courseForGroup = (group: string) =>
    DEFAULT_COURSES.find((course) => course.groups.some((key) => key === group))
      ?.id ??
    courseGroups.find((entry) => entry.group === group)?.courseId ??
    UNASSIGNED_COURSE_ID;
  const courseHasGroup = (courseId: string | null, group: string) => {
    if (DEFAULT_CONTENT.some((option) => option.key === group)) {
      return (
        DEFAULT_COURSES.some(
          (course) =>
            course.id === courseId &&
            course.groups.some((key) => key === group),
        ) ||
        courses.some(
          (course) =>
            course.id === courseId && course.builtInGroups?.includes(group),
        )
      );
    }
    return courseForGroup(group) === courseId;
  };
  const filteredCourses = allCourses.filter((course) =>
    course.name
      .toLocaleLowerCase()
      .includes(courseSearch.trim().toLocaleLowerCase()),
  );
  const filteredCourseOptions = contentOptions.filter((option) =>
    option.label
      .toLocaleLowerCase()
      .includes(courseGroupSearch.trim().toLocaleLowerCase()),
  );
  const filteredGroups = contentOptions.filter(
    (option) =>
      courseHasGroup(selectedCourse, option.key) &&
      option.label
        .toLocaleLowerCase()
        .includes(groupSearch.trim().toLocaleLowerCase()),
  );
  const selectedGroupOption = contentOptions.find(
    (option) => option.key === selectedGroup,
  );
  const isBuiltInGroup = DEFAULT_CONTENT.some(
    (option) => option.key === selectedGroup,
  );
  const selectedRows = React.useMemo(
    () => rows.filter((row) => selectedRowKeys.has(getRowKey(row))),
    [rows, selectedRowKeys],
  );
  const selectedFilteredCount = filteredRows.filter((row) =>
    selectedRowKeys.has(getRowKey(row)),
  ).length;
  const allFilteredSelected =
    filteredRows.length > 0 && selectedFilteredCount === filteredRows.length;
  const removableRows = selectedRows.filter((row) => !row.isBuiltIn);

  React.useEffect(() => {
    return () => {
      speechIdRef.current += 1;
      if (speakingRowRef.current !== null && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      speakingRowRef.current = null;
    };
  }, [selectedGroup]);

  const togglePronunciation = (row: LibraryRow) => {
    const rowKey = getRowKey(row);
    const speechId = ++speechIdRef.current;
    if (speakingRowRef.current === rowKey) {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      speakingRowRef.current = null;
      setSpeakingRow(null);
      return;
    }
    speakingRowRef.current = rowKey;
    setSpeakingRow(rowKey);
    speakWord(row.content.text, () => {
      if (speechId === speechIdRef.current) {
        speakingRowRef.current = null;
        setSpeakingRow(null);
      }
    });
  };

  const openGroup = async (group: string) => {
    setSelectedGroup(group);
    setSpeakingRow(null);
    setSearch("");
    setSelectedRowKeys(new Set());
    setError(null);
    setMessage(null);
    setIsLoading(true);
    try {
      if (DEFAULT_CONTENT.some((content) => content.key === group)) {
        await initializeGroupContent(group);
      }
      setRows(await getLibraryRows(progress));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load group.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const toggleRowSelection = (row: LibraryRow, checked: boolean) => {
    const key = getRowKey(row);
    setSelectedRowKeys((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const toggleFilteredSelection = (checked: boolean) => {
    setSelectedRowKeys((previous) => {
      const next = new Set(previous);
      for (const row of filteredRows) {
        const key = getRowKey(row);
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };

  React.useEffect(() => {
    let active = true;

    getLibraryRows(progress)
      .then((libraryRows) => {
        if (active) setRows(libraryRows);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error ? loadError.message : String(loadError),
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [progress]);

  React.useEffect(() => {
    let active = true;
    Promise.all([getLibraryCourses(), getCourseGroups()])
      .then(([storedCourses, storedGroups]) => {
        if (active) {
          setCourses(storedCourses);
          setCourseGroups(storedGroups);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error ? loadError.message : String(loadError),
          );
        }
      })
      .finally(() => {
        if (active) setAreCoursesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshCourses = async () => {
    const [storedCourses, storedGroups] = await Promise.all([
      getLibraryCourses(),
      getCourseGroups(),
    ]);
    setCourses(storedCourses);
    setCourseGroups(storedGroups);
  };

  const openCourseDialog = (course: LibraryCourse | null) => {
    setEditingCourse(course?.id ?? null);
    setCourseName(course?.name ?? "");
    setCourseGroupSearch("");
    setCourseGroupSearchOpen(false);
    setCourseSelection(
      course
        ? [
            ...(course.builtInGroups ?? []),
            ...courseGroups
              .filter((entry) => entry.courseId === course.id)
              .map((entry) => entry.group),
          ]
        : [],
    );
    setCourseError(null);
    setIsCourseDialogOpen(true);
  };

  const saveCourse = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSavingCourse) return;
    setIsSavingCourse(true);
    setCourseError(null);
    try {
      await saveLibraryCourse(editingCourse, courseName, courseSelection);
      await refreshCourses();
      setIsCourseDialogOpen(false);
      setMessage(editingCourse ? "Course updated" : "Course created");
    } catch (saveError) {
      setCourseGroupSearchOpen(false);
      setCourseGroupSearch("");
      setCourseError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save course",
      );
      window.requestAnimationFrame(() => courseNameRef.current?.focus());
    } finally {
      setIsSavingCourse(false);
    }
  };

  const removeCourse = async () => {
    if (!selectedCourse || isSavingCourse) return;
    setIsSavingCourse(true);
    try {
      await deleteLibraryCourse(selectedCourse);
      await refreshCourses();
      setIsDeleteCourseOpen(false);
      setSelectedCourse(null);
      setGroupSearch("");
      setError(null);
      setMessage("Course deleted. Custom groups were moved to My Groups.");
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete course.",
      );
      setIsDeleteCourseOpen(false);
    } finally {
      setIsSavingCourse(false);
    }
  };

  React.useEffect(() => {
    let active = true;
    for (const option of DEFAULT_CONTENT) {
      void getGroupOverviewProgress(option.key)
        .then((entries) => {
          if (active) {
            setBuiltInCounts((current) => ({
              ...current,
              [option.key]: entries.length,
            }));
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const exportLibrary = () => {
    try {
      setError(null);
      const rowsToExport =
        selectedRows.length > 0 ? selectedRows : filteredRows;
      if (!rowsToExport.length) {
        setError("No cards to export.");
        return;
      }
      const exportScope = selectedRows.length > 0 ? "selected" : selectedGroup;
      downloadCsv(
        createCsvFromLibrary(rowsToExport),
        `library-${exportScope}-${new Date().toISOString().slice(0, 10)}.csv`,
      );
    } catch (exportError) {
      console.error("Failed to export library rows:", exportError);
      setError("Unable to export cards.");
    }
  };

  const updateSelectedProgress = async (stage: number) => {
    if (selectedRows.length === 0 || isUpdatingSelection) return;
    const isMastering = stage === MASTERED_STAGE;
    setPendingProgressStage(null);
    setError(null);
    setMessage(null);
    setIsUpdatingSelection(true);

    try {
      const nextProgress: ProgressMap = {};
      for (const row of selectedRows) {
        const group = row.content.group;
        if (!nextProgress[group]) {
          nextProgress[group] = Object.fromEntries(
            rows
              .filter((libraryRow) => libraryRow.content.group === group)
              .map((libraryRow) => [
                libraryRow.content.text,
                progress[group]?.[libraryRow.content.text] ??
                  libraryRow.progress,
              ]),
          );
        }
        nextProgress[group][row.content.text] = {
          stage,
          review: 0,
        };
      }

      await setProgress(nextProgress);
      if (nextProgress[currentGroup]) await loadGroupData(currentGroup);
      setRows(
        await getLibraryRows({
          ...progress,
          ...nextProgress,
        }),
      );
      setSelectedRowKeys(new Set());
      setMessage(
        isMastering
          ? `${selectedRows.length} card${selectedRows.length === 1 ? "" : "s"} marked as mastered.`
          : `Reset progress for ${selectedRows.length} selected card${selectedRows.length === 1 ? "" : "s"}.`,
      );
    } catch (progressError) {
      console.error(
        "Failed to update selected library progress:",
        progressError,
      );
      setError(
        progressError instanceof Error
          ? `Unable to ${isMastering ? "mark cards as mastered" : "reset selected progress"}: ${progressError.message}`
          : `Unable to ${isMastering ? "mark cards as mastered" : "reset selected progress"}.`,
      );
    } finally {
      setIsUpdatingSelection(false);
    }
  };

  const createGroup = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isCreatingGroup) return;
    if (!groupName.trim()) {
      setGroupError("Enter a group name");
      return;
    }
    setGroupError(null);
    setIsCreatingGroup(true);
    try {
      if (!selectedCourse) throw new Error("Select a course first.");
      await createLibraryGroup(groupName, selectedCourse);
      await refreshContentOptions(currentGroup);
      await refreshCourses();
      setIsCreateGroupOpen(false);
      setError(null);
      setMessage("Group created");
    } catch (createError) {
      setGroupError(
        createError instanceof Error
          ? createError.message
          : "Unable to create group",
      );
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const openEditDialog = () => {
    if (selectedRows.length !== 1 || selectedRows[0].isBuiltIn) return;
    const row = selectedRows[0];
    setEditingRow(row);
    setEditText(row.content.text);
    setEditAnswers(formatAnswersForEdit(row.content.answers));
    setEditError(null);
  };

  const openAddDialog = () => {
    if (!selectedGroup || isBuiltInGroup) return;
    setEditingRow(null);
    setEditText("");
    setEditAnswers("");
    setEditError(null);
    setIsAddDialogOpen(true);
  };

  const closeCardDialog = () => {
    if (isUpdatingSelection) return;
    setIsAddDialogOpen(false);
    setEditingRow(null);
  };

  const saveEditedCard = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const group = isAddDialogOpen ? selectedGroup : editingRow?.content.group;
    if (!group || isBuiltInGroup || isUpdatingSelection) return;
    if (!isAddDialogOpen && (!editingRow || editingRow.isBuiltIn)) return;
    const text = editText.trim();
    const answers =
      editingRow &&
      editAnswers === formatAnswersForEdit(editingRow.content.answers)
        ? Array.isArray(editingRow.content.answers)
          ? editingRow.content.answers
          : [editingRow.content.answers ?? ""]
        : editAnswers.split("|").map((answer) => answer.trim());
    if (!text || answers.some((answer) => !answer)) {
      setEditError("Enter text and at least one non-empty answer");
      return;
    }

    setEditError(null);
    setIsUpdatingSelection(true);
    try {
      const nextGroupProgress = Object.fromEntries(
        rows
          .filter((row) => row.content.group === group)
          .map((row) => [
            row.content.text,
            progress[group]?.[row.content.text] ?? row.progress,
          ]),
      );
      if (isAddDialogOpen) {
        await addLibraryCard(group, text, answers);
        nextGroupProgress[text] = { stage: 0, review: 0 };
      } else if (editingRow) {
        const cardProgress = nextGroupProgress[editingRow.content.text];
        delete nextGroupProgress[editingRow.content.text];
        nextGroupProgress[text] = cardProgress;
        await editLibraryCard(group, editingRow.content.text, text, answers);
      }
      await setProgress({ [group]: nextGroupProgress });
      if (group === currentGroup) await loadGroupData(group);
      setRows(
        await getLibraryRows({ ...progress, [group]: nextGroupProgress }),
      );
      setSelectedRowKeys(new Set());
      if (isAddDialogOpen) setSearch("");
      setIsAddDialogOpen(false);
      setEditingRow(null);
      setError(null);
      setMessage(isAddDialogOpen ? "Card added" : "Card updated");
    } catch (saveError) {
      setEditError(
        saveError instanceof Error ? saveError.message : "Unable to save card",
      );
    } finally {
      setIsUpdatingSelection(false);
    }
  };

  const removeSelectedRows = async () => {
    if (removableRows.length === 0) return;
    setIsDeleteDialogOpen(false);
    setError(null);
    setMessage(null);
    setIsUpdatingSelection(true);

    try {
      const removedKeys = new Set(removableRows.map(getRowKey));
      const affectedGroups = new Set(
        removableRows.map((row) => row.content.group),
      );
      const nextProgress: ProgressMap = {};
      for (const group of affectedGroups) {
        nextProgress[group] = Object.fromEntries(
          rows
            .filter(
              (row) =>
                row.content.group === group && !removedKeys.has(getRowKey(row)),
            )
            .map((row) => [
              row.content.text,
              progress[group]?.[row.content.text] ?? row.progress,
            ]),
        );
      }

      await deleteLibraryRows(
        removableRows.map((row) => ({
          group: row.content.group,
          text: row.content.text,
        })),
      );
      await setProgress(nextProgress);
      const options = await refreshContentOptions(currentGroup);
      const nextCurrentGroup = options.some(
        (option) => option.key === currentGroup,
      )
        ? currentGroup
        : options[0]?.key;
      if (nextProgress[currentGroup] && nextCurrentGroup) {
        await loadGroupData(nextCurrentGroup);
      }
      setRows(
        await getLibraryRows({
          ...progress,
          ...nextProgress,
        }),
      );
      if (
        selectedGroup &&
        !options.some((option) => option.key === selectedGroup)
      ) {
        setSelectedGroup(null);
        setSpeakingRow(null);
        setSearch("");
      }
      setSelectedRowKeys(new Set());
      const keptBuiltInCount = selectedRows.length - removableRows.length;
      setMessage(
        `Deleted ${removableRows.length} imported card${removableRows.length === 1 ? "" : "s"} and their progress.${keptBuiltInCount > 0 ? ` ${keptBuiltInCount} built-in card${keptBuiltInCount === 1 ? " was" : "s were"} kept.` : ""}`,
      );
    } catch (deleteError) {
      console.error("Failed to remove selected library rows:", deleteError);
      setError(
        deleteError instanceof Error
          ? `Unable to remove selected cards: ${deleteError.message}`
          : "Unable to remove selected cards.",
      );
    } finally {
      setIsUpdatingSelection(false);
    }
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);

    try {
      if (!file.name.toLowerCase().endsWith(".csv")) {
        throw new Error("Please upload a .csv file only.");
      }
      if (isBuiltInGroup) {
        throw new Error("Built-in collections cannot be imported or replaced.");
      }
      const importedRows = parseLibraryCsv(
        await file.text(),
        selectedGroup ?? undefined,
        DEFAULT_CONTENT.map((option) => option.key),
      );
      setIsImporting(true);
      const importedProgress = await importLibraryRows(
        importedRows,
        selectedCourse ?? undefined,
      );
      await refreshCourses();
      await setProgress(importedProgress);
      if (importedRows.some((row) => row.group === currentGroup)) {
        await loadGroupData(currentGroup);
      }
      await refreshContentOptions(currentGroup);
      const nextRows = await getLibraryRows({
        ...progress,
        ...importedProgress,
      });
      setRows(nextRows);
      setSelectedRowKeys(new Set());
      setMessage(
        `${importedRows.length} card${importedRows.length === 1 ? "" : "s"} imported.`,
      );
    } catch (importError) {
      console.error("Failed to import library:", importError);
      setError(
        importError instanceof Error
          ? `Unable to import cards: ${importError.message}`
          : "Unable to import cards.",
      );
    } finally {
      setIsImporting(false);
      event.target.value = "";
    }
  };

  const activeSearch =
    selectedCourse === null
      ? courseSearch
      : selectedGroup === null
        ? groupSearch
        : search;
  const updateSearch = (value: string) => {
    if (selectedCourse === null) setCourseSearch(value);
    else if (selectedGroup === null) setGroupSearch(value);
    else {
      setSearch(value);
      setSelectedRowKeys(new Set());
    }
  };

  return (
    <>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        useFlexGap
        sx={{
          alignItems: { sm: "center" },
          flexWrap: { sm: "wrap", md: "nowrap" },
          justifyContent: "space-between",
          pb: 2,
        }}
      >
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", minWidth: 0 }}
        >
          {selectedCourse !== null && (
            <IconButton
              aria-label={
                selectedGroup !== null ? "Back to groups" : "Back to courses"
              }
              disabled={isLoading || isImporting || isUpdatingSelection}
              onClick={() => {
                if (selectedGroup !== null) setSelectedGroup(null);
                else {
                  setSelectedCourse(null);
                  setGroupSearch("");
                }
                setSpeakingRow(null);
                setSearch("");
                setSelectedRowKeys(new Set());
                setError(null);
                setMessage(null);
              }}
            >
              <ArrowBackRounded />
            </IconButton>
          )}
          <Typography
            component="h2"
            variant="h6"
            sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
          >
            {selectedGroupOption?.label ??
              selectedCourseOption?.name ??
              "Courses"}
          </Typography>
        </Stack>
        <TextField
          size="small"
          label={
            selectedCourse === null
              ? "Search courses"
              : selectedGroup === null
                ? "Search groups"
                : "Search cards"
          }
          placeholder={
            selectedCourse === null
              ? "Course name"
              : selectedGroup === null
                ? "Group name"
                : "Text or answer"
          }
          value={activeSearch}
          onChange={(event) => updateSearch(event.target.value)}
          sx={{
            width: { xs: "100%", sm: "auto" },
            flex: { sm: "1 1 220px" },
            minWidth: { xs: 0, sm: 200 },
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: activeSearch && (
                <InputAdornment position="end">
                  <IconButton
                    aria-label="Clear search"
                    size="small"
                    onClick={() => updateSearch("")}
                  >
                    <CloseRounded fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ),
            },
          }}
        />
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{
            width: { xs: "100%", sm: "auto" },
            flexWrap: "wrap",
            justifyContent: "flex-end",
            ml: { sm: "auto" },
          }}
        >
          {selectedCourse === null && (
            <IconButton
              aria-label="Add new course"
              title="Add new course"
              size="small"
              sx={{
                width: 40,
                height: 40,
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
              }}
              disabled={areCoursesLoading || isLoading}
              onClick={() => openCourseDialog(null)}
            >
              <CreateNewFolderRounded fontSize="small" />
            </IconButton>
          )}
          {selectedCourse !== null &&
            selectedGroup === null &&
            !builtInCourse && (
              <IconButton
                aria-label="Add new group"
                title="Add new group"
                size="small"
                sx={{
                  width: 40,
                  height: 40,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                }}
                disabled={isLoading || isImporting || isUpdatingSelection}
                onClick={() => {
                  setGroupName("");
                  setGroupError(null);
                  setIsCreateGroupOpen(true);
                }}
              >
                <CreateNewFolderRounded fontSize="small" />
              </IconButton>
            )}
          {selectedGroup === null &&
            selectedCourseOption &&
            !builtInCourse &&
            selectedCourse !== UNASSIGNED_COURSE_ID && (
              <>
                <IconButton
                  aria-label="Edit course"
                  title="Edit course"
                  size="small"
                  sx={{
                    width: 40,
                    height: 40,
                    border: 1,
                    borderColor: "divider",
                    borderRadius: 1,
                  }}
                  disabled={isSavingCourse}
                  onClick={() => openCourseDialog(selectedCourseOption)}
                >
                  <EditRounded fontSize="small" />
                </IconButton>
                <IconButton
                  aria-label="Delete course"
                  title="Delete course"
                  size="small"
                  sx={{
                    width: 40,
                    height: 40,
                    border: 1,
                    borderColor: "divider",
                    borderRadius: 1,
                  }}
                  disabled={isSavingCourse}
                  onClick={() => setIsDeleteCourseOpen(true)}
                >
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              </>
            )}
          {selectedRows.length > 0 && (
            <>
              <IconButton
                aria-label="Reset selected progress"
                size="small"
                sx={{
                  width: 40,
                  height: 40,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                }}
                disabled={isImporting || isUpdatingSelection}
                onClick={() => setPendingProgressStage(0)}
              >
                <RestartAltRounded fontSize="small" />
              </IconButton>
              <IconButton
                aria-label="Mark selected cards as mastered"
                size="small"
                sx={{
                  width: 40,
                  height: 40,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                }}
                disabled={isImporting || isUpdatingSelection}
                onClick={() => setPendingProgressStage(MASTERED_STAGE)}
              >
                <TaskAltRounded fontSize="small" />
              </IconButton>
              {!isBuiltInGroup && selectedRows.length === 1 && (
                <IconButton
                  aria-label="Edit selected card"
                  size="small"
                  sx={{
                    width: 40,
                    height: 40,
                    border: 1,
                    borderColor: "divider",
                    borderRadius: 1,
                  }}
                  disabled={isImporting || isUpdatingSelection}
                  onClick={openEditDialog}
                >
                  <EditRounded fontSize="small" />
                </IconButton>
              )}
              {!isBuiltInGroup && (
                <IconButton
                  aria-label="Remove selected cards"
                  size="small"
                  sx={{
                    width: 40,
                    height: 40,
                    border: 1,
                    borderColor: "divider",
                    borderRadius: 1,
                  }}
                  disabled={isImporting || isUpdatingSelection}
                  onClick={() => setIsDeleteDialogOpen(true)}
                >
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              )}
            </>
          )}
          {selectedCourse !== null &&
            selectedRows.length === 0 &&
            !builtInCourse &&
            !isBuiltInGroup && (
              <IconButton
                aria-label="Import CSV"
                size="small"
                sx={{
                  width: 40,
                  height: 40,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                }}
                disabled={isImporting || isUpdatingSelection}
                onClick={() => setIsImportDialogOpen(true)}
              >
                <FileUploadRounded fontSize="small" />
              </IconButton>
            )}
          {selectedGroup !== null &&
            selectedRows.length === 0 &&
            !isBuiltInGroup && (
              <IconButton
                aria-label="Add card"
                size="small"
                sx={{
                  width: 40,
                  height: 40,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                }}
                disabled={isLoading || isImporting || isUpdatingSelection}
                onClick={openAddDialog}
              >
                <AddRounded fontSize="small" />
              </IconButton>
            )}
          <input
            ref={importInputRef}
            type="file"
            hidden
            accept=".csv,text/csv"
            onChange={(event) => void handleImport(event)}
          />
          {selectedRows.length > 0 && (
            <IconButton
              aria-label="Export selected cards"
              size="small"
              sx={{
                width: 40,
                height: 40,
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
              }}
              disabled={isImporting || isUpdatingSelection}
              onClick={exportLibrary}
            >
              <FileDownloadRounded fontSize="small" />
            </IconButton>
          )}
        </Stack>
      </Stack>

      <Dialog
        open={isCourseDialogOpen}
        onClose={() => {
          if (!isSavingCourse) setIsCourseDialogOpen(false);
        }}
        aria-labelledby="course-dialog-title"
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <Box
          component="form"
          noValidate
          onSubmit={(event) => void saveCourse(event)}
          sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
        >
          <SearchableDialogHeader
            title={editingCourse ? "Edit course" : "Add new course"}
            titleId="course-dialog-title"
            searchLabel="Search groups"
            value={courseGroupSearch}
            onChange={setCourseGroupSearch}
            open={courseGroupSearchOpen}
            onOpenChange={setCourseGroupSearchOpen}
            disabled={isSavingCourse}
            primaryField={
              <TextField
                autoFocus
                required
                fullWidth
                size="small"
                label="Course name"
                inputRef={courseNameRef}
                value={courseName}
                disabled={isSavingCourse}
                onChange={(event) => setCourseName(event.target.value)}
              />
            }
          />
          {courseError && (
            <TimedAlert
              severity="error"
              message={courseError.replace(/\.$/, "")}
              onClose={() => setCourseError(null)}
              sx={(theme) => ({
                mx: 3,
                mb: 2,
                flexShrink: 0,
                ...theme.applyStyles("dark", {
                  backgroundColor: theme.vars
                    ? `rgba(${theme.vars.palette.error.mainChannel} / 0.24)`
                    : alpha(theme.palette.error.main, 0.24),
                  color: (theme.vars || theme).palette.text.primary,
                  "& .MuiAlert-icon": {
                    color: (theme.vars || theme).palette.error.main,
                  },
                }),
              })}
            />
          )}
          <ScrollFadeDialogContent
            contentKey={isCourseDialogOpen ? courseGroupSearch : null}
          >
            {contentOptions.length > 0 && (
              <Box>
                {filteredCourseOptions.length === 0 && (
                  <Typography color="text.secondary" variant="body2">
                    No groups match your search.
                  </Typography>
                )}
                {filteredCourseOptions.map((option) => {
                  const isBuiltIn = DEFAULT_CONTENT.some(
                    (content) => content.key === option.key,
                  );
                  const owner = allCourses.find(
                    (course) => course.id === courseForGroup(option.key),
                  );
                  return (
                    <FormControlLabel
                      key={option.key}
                      sx={{ display: "flex", alignItems: "flex-start" }}
                      control={
                        <Checkbox
                          checked={courseSelection.includes(option.key)}
                          disabled={isSavingCourse}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setCourseSelection((current) =>
                              checked
                                ? [...current, option.key]
                                : current.filter(
                                    (group) => group !== option.key,
                                  ),
                            );
                          }}
                        />
                      }
                      label={
                        <Box sx={{ pt: 1 }}>
                          <Typography>{option.label}</Typography>
                          {(isBuiltIn ||
                            (owner && owner.id !== editingCourse)) && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              {isBuiltIn ? "Built-in" : owner?.name}
                            </Typography>
                          )}
                        </Box>
                      }
                    />
                  );
                })}
              </Box>
            )}
          </ScrollFadeDialogContent>
          <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
            <Button
              disabled={isSavingCourse}
              onClick={() => setIsCourseDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={isSavingCourse}>
              {editingCourse ? "Save" : "Create course"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={isDeleteCourseOpen}
        onClose={() => {
          if (!isSavingCourse) setIsDeleteCourseOpen(false);
        }}
        aria-labelledby="delete-course-title"
        aria-describedby="delete-course-description"
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <DialogTitle id="delete-course-title">Delete course?</DialogTitle>
        <DialogContent>
          <Typography id="delete-course-description" color="text.secondary">
            Delete {selectedCourseOption?.name}? Custom groups will move to My
            Groups. Built-in groups will remain unchanged.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button
            autoFocus
            disabled={isSavingCourse}
            onClick={() => setIsDeleteCourseOpen(false)}
          >
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={isSavingCourse}
            onClick={() => void removeCourse()}
          >
            Delete course
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={isCreateGroupOpen}
        onClose={() => {
          if (!isCreatingGroup) setIsCreateGroupOpen(false);
        }}
        aria-labelledby="create-group-title"
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <Box component="form" onSubmit={(event) => void createGroup(event)}>
          <DialogTitle id="create-group-title">Add new group</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {groupError && (
                <TimedAlert
                  severity="error"
                  message={groupError.replace(/\.$/, "")}
                  onClose={() => setGroupError(null)}
                />
              )}
              <TextField
                autoFocus
                required
                fullWidth
                label="Group name"
                value={groupName}
                disabled={isCreatingGroup}
                onChange={(event) => setGroupName(event.target.value)}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
            <Button
              disabled={isCreatingGroup}
              onClick={() => setIsCreateGroupOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={isCreatingGroup}
            >
              Create group
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={isAddDialogOpen || Boolean(editingRow)}
        onClose={closeCardDialog}
        aria-labelledby="edit-card-title"
        maxWidth="sm"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <Box component="form" onSubmit={(event) => void saveEditedCard(event)}>
          <DialogTitle id="edit-card-title">
            {isAddDialogOpen ? "Add card" : "Edit card"}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {editError && (
                <TimedAlert
                  severity="error"
                  message={editError.replace(/\.$/, "")}
                  onClose={() => setEditError(null)}
                />
              )}
              <TextField
                autoFocus
                required
                fullWidth
                multiline
                minRows={2}
                maxRows={6}
                label="Text"
                value={editText}
                disabled={isUpdatingSelection}
                onChange={(event) => setEditText(event.target.value)}
              />
              <TextField
                required
                fullWidth
                multiline
                minRows={2}
                maxRows={6}
                label="Answers"
                helperText="Separate multiple answers with |"
                value={editAnswers}
                disabled={isUpdatingSelection}
                onChange={(event) => setEditAnswers(event.target.value)}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
            <Button disabled={isUpdatingSelection} onClick={closeCardDialog}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={isUpdatingSelection}
            >
              {isAddDialogOpen ? "Add card" : "Save"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={pendingProgressStage !== null}
        onClose={() => setPendingProgressStage(null)}
        aria-labelledby="update-progress-title"
        aria-describedby="update-progress-description"
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <DialogTitle id="update-progress-title" sx={{ pt: 3, pb: 1 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                display: "grid",
                placeItems: "center",
                borderRadius: 1,
                bgcolor: "action.selected",
                color: "primary.main",
                flexShrink: 0,
              }}
            >
              {pendingProgressStage === MASTERED_STAGE ? (
                <TaskAltRounded />
              ) : (
                <RestartAltRounded />
              )}
            </Box>
            <Typography component="span" variant="h6" sx={{ fontWeight: 700 }}>
              {pendingProgressStage === MASTERED_STAGE
                ? "Mark as mastered?"
                : "Reset progress?"}
            </Typography>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Typography id="update-progress-description" color="text.secondary">
            {pendingProgressStage === MASTERED_STAGE
              ? `Mark ${selectedRows.length} selected card${selectedRows.length === 1 ? "" : "s"} as mastered.`
              : `Reset progress for ${selectedRows.length} selected card${selectedRows.length === 1 ? "" : "s"}.`}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button autoFocus onClick={() => setPendingProgressStage(null)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              if (pendingProgressStage !== null) {
                void updateSelectedProgress(pendingProgressStage);
              }
            }}
          >
            {pendingProgressStage === MASTERED_STAGE
              ? "Mark as mastered"
              : "Reset progress"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        aria-labelledby="delete-cards-title"
        aria-describedby={
          removableRows.length > 0 ? "delete-cards-description" : undefined
        }
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2 } } }}
      >
        <DialogTitle id="delete-cards-title" sx={{ pt: 3, pb: 1 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                display: "grid",
                placeItems: "center",
                borderRadius: 1,
                bgcolor: "error.main",
                color: "error.contrastText",
                flexShrink: 0,
              }}
            >
              <DeleteOutlineRounded />
            </Box>
            <Typography component="span" variant="h6" sx={{ fontWeight: 700 }}>
              {removableRows.length === 0
                ? "Built-in cards cannot be removed"
                : "Delete selected cards?"}
            </Typography>
          </Stack>
        </DialogTitle>
        {removableRows.length > 0 && (
          <DialogContent>
            <Typography id="delete-cards-description" color="text.secondary">
              This will permanently delete {removableRows.length} imported card
              {removableRows.length === 1 ? "" : "s"} and their progress.
            </Typography>
            {selectedRows.length > removableRows.length && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 1.5 }}
              >
                Built-in cards in your selection will be kept.
              </Typography>
            )}
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button autoFocus onClick={() => setIsDeleteDialogOpen(false)}>
            {removableRows.length === 0 ? "Close" : "Cancel"}
          </Button>
          {removableRows.length > 0 && (
            <Button
              variant="contained"
              color="error"
              onClick={() => void removeSelectedRows()}
            >
              Delete cards
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog
        open={isImportDialogOpen}
        onClose={() => setIsImportDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        aria-labelledby="import-cards-title"
        slotProps={{
          paper: {
            sx: {
              borderRadius: 2,
              m: { xs: 2, sm: 4 },
              width: { xs: "calc(100% - 32px)", sm: "calc(100% - 64px)" },
            },
          },
        }}
      >
        <DialogTitle
          id="import-cards-title"
          sx={{ px: { xs: 2, sm: 3 }, pt: 3, pb: 1 }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                width: { xs: 32, sm: 40 },
                height: { xs: 32, sm: 40 },
                display: "grid",
                placeItems: "center",
                borderRadius: 1,
                bgcolor: "action.selected",
                color: "primary.main",
                flexShrink: 0,
              }}
            >
              <FileUploadRounded />
            </Box>
            <Typography
              component="span"
              variant="h6"
              sx={{ fontWeight: 700, minWidth: 0, overflowWrap: "anywhere" }}
            >
              Import cards
            </Typography>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ px: { xs: 2, sm: 3 } }}>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Box
              sx={{
                bgcolor: "action.hover",
                borderRadius: 1,
                p: 1.5,
              }}
            >
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 700 }}
              >
                Example
              </Typography>
              <Typography
                component="pre"
                variant="body2"
                sx={{
                  fontFamily: "monospace",
                  mb: 0,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                {selectedGroup
                  ? "text,answers\nhello,hi\ngoodbye,bye|see you"
                  : "group,text,answers\nmy-cards,hello,hi\nmore-cards,goodbye,bye|see you"}
              </Typography>
            </Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ overflowWrap: "anywhere" }}
            >
              {selectedGroup
                ? `CSV requires 'text' and 'answers' columns. The 'group' column is optional; if present, only '${selectedGroup}' rows are imported and other groups are ignored.`
                : "CSV requires group, text and answers. New groups are created, existing cards are updated, and built-in groups are skipped."}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions
          sx={{ px: { xs: 2, sm: 3 }, pb: 3, gap: 1, flexWrap: "wrap" }}
        >
          <Button onClick={() => setIsImportDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            startIcon={<FileUploadRounded />}
            onClick={() => {
              setIsImportDialogOpen(false);
              importInputRef.current?.click();
            }}
          >
            Choose CSV
          </Button>
        </DialogActions>
      </Dialog>

      <LibraryAlert
        message={error}
        severity="error"
        onClose={() => setError(null)}
      />
      <LibraryAlert
        message={message}
        severity="success"
        onClose={() => setMessage(null)}
      />

      {isLoading || areCoursesLoading || isImporting || isUpdatingSelection ? (
        <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
          <CircularProgress aria-label="Loading library" />
        </Box>
      ) : selectedCourse === null ? (
        filteredCourses.length === 0 ? (
          <Typography sx={{ p: 2 }}>No courses match your search.</Typography>
        ) : (
          <List aria-label="Library courses" disablePadding>
            {[
              {
                label: "Built-in",
                courses: filteredCourses.filter((course) =>
                  DEFAULT_COURSES.some((builtIn) => builtIn.id === course.id),
                ),
              },
              {
                label: "Your courses",
                courses: filteredCourses.filter(
                  (course) =>
                    course.id !== UNASSIGNED_COURSE_ID &&
                    !DEFAULT_COURSES.some(
                      (builtIn) => builtIn.id === course.id,
                    ),
                ),
              },
              {
                label: "Other groups",
                courses: filteredCourses.filter(
                  (course) => course.id === UNASSIGNED_COURSE_ID,
                ),
              },
            ].map(
              (section) =>
                section.courses.length > 0 && (
                  <React.Fragment key={section.label}>
                    <ListItem sx={{ px: 1.5, pt: 1.5, pb: 0.5 }}>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ fontWeight: 700 }}
                      >
                        {section.label}
                      </Typography>
                    </ListItem>
                    {section.courses.map((course) => {
                      const courseOptions = contentOptions.filter((option) =>
                        courseHasGroup(course.id, option.key),
                      );
                      const groupCount = courseOptions.length;
                      const courseProgress = getLibraryProgress(
                        courseOptions.map((option) => option.key),
                        rows,
                        builtInCounts,
                        DEFAULT_CONTENT.map((option) => option.key),
                      );
                      return (
                        <React.Fragment key={course.id}>
                          <ListItemButton
                            component="button"
                            type="button"
                            aria-label={`${course.name}, ${groupCount} group${groupCount === 1 ? "" : "s"}${courseProgress ? `, ${courseProgress.progressPercent}% overall progress` : ", progress unavailable"}`}
                            title={
                              courseProgress
                                ? `${courseProgress.progressPercent}% overall progress`
                                : "Progress unavailable"
                            }
                            onClick={() => {
                              setSelectedCourse(course.id);
                              setGroupSearch("");
                              setError(null);
                              setMessage(null);
                            }}
                            sx={{
                              width: "100%",
                              minHeight: 48,
                              px: 1.5,
                              py: 1,
                              gap: 1.5,
                            }}
                          >
                            <CollectionsBookmarkRounded
                              color="primary"
                              fontSize="small"
                            />
                            <Box
                              sx={{
                                flex: 1,
                                minWidth: 0,
                                display: "flex",
                                flexWrap: "wrap",
                                alignItems: "center",
                                columnGap: 1,
                              }}
                            >
                              <Typography
                                sx={{
                                  flex: "1 0 auto",
                                  maxWidth: "100%",
                                  fontWeight: 700,
                                  overflowWrap: "anywhere",
                                }}
                              >
                                {course.name}
                              </Typography>
                              {courseProgress ? (
                                <StatusBadge
                                  color={getStageBadgeColor(
                                    courseProgress.averageStage,
                                  )}
                                  label={`${groupCount} group${groupCount === 1 ? "" : "s"}`}
                                />
                              ) : (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                  sx={{ whiteSpace: "nowrap" }}
                                >
                                  {groupCount} group
                                  {groupCount === 1 ? "" : "s"}
                                </Typography>
                              )}
                            </Box>
                            <ChevronRightRounded color="action" />
                          </ListItemButton>
                          <Divider component="li" />
                        </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                ),
            )}
          </List>
        )
      ) : selectedGroup === null ? (
        filteredGroups.length === 0 && groupSearch.trim() ? (
          <Typography sx={{ p: 2 }}>No groups match your search.</Typography>
        ) : filteredGroups.length === 0 ? (
          <Typography sx={{ p: 2 }}>No groups in this course yet.</Typography>
        ) : (
          <List aria-label="Library groups" disablePadding>
            {[true, false].map((builtIn) => {
              const groups = filteredGroups.filter(
                (option) =>
                  DEFAULT_CONTENT.some(
                    (content) => content.key === option.key,
                  ) === builtIn,
              );
              if (groups.length === 0) return null;
              return (
                <React.Fragment key={builtIn ? "built-in" : "imported"}>
                  <ListItem sx={{ px: 1.5, pt: 1.5, pb: 0.5 }}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ fontWeight: 700 }}
                    >
                      {builtIn ? "Built-in" : "Imported"}
                    </Typography>
                  </ListItem>
                  {groups.map((option) => {
                    const groupProgress = getLibraryProgress(
                      [option.key],
                      rows,
                      builtInCounts,
                      DEFAULT_CONTENT.map((content) => content.key),
                    );
                    return (
                      <React.Fragment key={option.key}>
                        <ListItemButton
                          component="button"
                          type="button"
                          onClick={() => void openGroup(option.key)}
                          aria-label={
                            !groupProgress
                              ? option.label
                              : `${option.label}, ${groupProgress.count} card${groupProgress.count === 1 ? "" : "s"}, ${groupProgress.progressPercent}% overall progress`
                          }
                          title={
                            !groupProgress
                              ? undefined
                              : `${groupProgress.progressPercent}% overall progress`
                          }
                          sx={{
                            width: "100%",
                            minHeight: 48,
                            px: 1.5,
                            py: 1,
                            gap: 1.5,
                          }}
                        >
                          <FolderOutlined color="primary" fontSize="small" />
                          <Box
                            sx={{
                              flex: 1,
                              minWidth: 0,
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              columnGap: 1,
                              rowGap: 0,
                            }}
                          >
                            <Typography
                              sx={{
                                flex: "1 0 auto",
                                maxWidth: "100%",
                                fontWeight: 700,
                                overflowWrap: "anywhere",
                              }}
                            >
                              {option.label}
                            </Typography>
                            {groupProgress && (
                              <StatusBadge
                                color={getStageBadgeColor(
                                  groupProgress.averageStage,
                                )}
                                label={`${groupProgress.count} card${groupProgress.count === 1 ? "" : "s"}`}
                              />
                            )}
                          </Box>
                          <ChevronRightRounded color="action" />
                        </ListItemButton>
                        <Divider component="li" />
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </List>
        )
      ) : rows.length === 0 ? (
        <Typography sx={{ p: 2 }}>
          No library rows yet. Import a CSV file to add content.
        </Typography>
      ) : filteredRows.length === 0 ? (
        <Typography sx={{ p: 2 }}>
          {search.trim()
            ? "No cards match your search."
            : "No cards in this group yet."}
        </Typography>
      ) : (
        <List aria-label="Content library" disablePadding>
          <ListItem
            sx={{
              justifyContent: "space-between",
              px: { xs: 0.5, sm: 1 },
              py: 1,
              gap: 1,
              flexWrap: "wrap",
              borderTop: 1,
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {filteredRows.length} card{filteredRows.length === 1 ? "" : "s"}
              {selectedFilteredCount > 0 &&
                ` · ${selectedFilteredCount} selected`}
            </Typography>
            <Stack
              direction="row"
              spacing={0.5}
              useFlexGap
              sx={{
                ml: "auto",
                maxWidth: "100%",
                flexWrap: "wrap",
                justifyContent: "flex-end",
              }}
            >
              <Button
                size="small"
                startIcon={<SortRounded />}
                aria-label={`Sort: ${currentSort.label}. Next: ${nextSort.label}`}
                onClick={() => setSortOrder(nextSort.value)}
                sx={{ whiteSpace: "nowrap" }}
              >
                Sort: {currentSort.label}
              </Button>
              <Button
                size="small"
                onClick={() => toggleFilteredSelection(!allFilteredSelected)}
                sx={{ whiteSpace: "nowrap" }}
              >
                {allFilteredSelected ? "Deselect all" : "Select all"}
              </Button>
            </Stack>
          </ListItem>
          {filteredRows.map((row) => {
            const answers = formatValue(row.content.answers);
            const extraDetails = formatExtraDetails(row);
            const isSelected = selectedRowKeys.has(getRowKey(row));
            const isSpeaking = speakingRow === getRowKey(row);

            return (
              <React.Fragment key={`${row.content.group}:${row.content.text}`}>
                <ListItem disablePadding>
                  <ListItemButton
                    component="button"
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    aria-label={`Select ${row.content.text}`}
                    selected={isSelected}
                    onClick={() => toggleRowSelection(row, !isSelected)}
                    sx={(theme) => ({
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      px: { xs: 1, sm: 1.5 },
                      py: 1,
                      columnGap: 2,
                      rowGap: 0.5,
                      width: "100%",
                      borderLeft: "3px solid",
                      borderColor: isSelected ? "primary.main" : "transparent",
                      "&.Mui-selected": { bgcolor: "action.selected" },
                      "&.Mui-selected:hover": {
                        bgcolor: theme.palette.action.hover,
                      },
                    })}
                  >
                    <Stack
                      spacing={0.25}
                      sx={{ flex: "1 0 auto", minWidth: 0, maxWidth: "100%" }}
                    >
                      <Typography
                        component="div"
                        variant="subtitle1"
                        sx={{
                          fontWeight: 700,
                          lineHeight: 1.3,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {row.content.text}
                      </Typography>
                      {answers && (
                        <Typography
                          component="div"
                          variant="body2"
                          color="text.secondary"
                          sx={{ overflowWrap: "anywhere" }}
                        >
                          {answers}
                        </Typography>
                      )}
                      {extraDetails.length > 0 && (
                        <Typography
                          component="div"
                          variant="caption"
                          color="text.secondary"
                          sx={{ overflowWrap: "anywhere" }}
                        >
                          {extraDetails.join(" · ")}
                        </Typography>
                      )}
                    </Stack>
                    <StatusBadge
                      color={getStageBadgeColor(row.progress.stage)}
                      label={getStageName(row.progress.stage)}
                      ariaLabel={`Progress: ${getStageName(row.progress.stage)}`}
                    />
                  </ListItemButton>
                  <IconButton
                    aria-label={`${isSpeaking ? "Stop pronunciation of" : "Pronounce"} ${row.content.text}`}
                    title={isSpeaking ? "Stop pronunciation" : "Pronounce text"}
                    onClick={() => togglePronunciation(row)}
                    sx={{ flexShrink: 0, mx: 0.5 }}
                  >
                    {isSpeaking ? <StopRounded /> : <VolumeUpRounded />}
                  </IconButton>
                </ListItem>
                <Divider component="li" />
              </React.Fragment>
            );
          })}
        </List>
      )}
    </>
  );
}
