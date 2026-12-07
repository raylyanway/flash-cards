import { CloseRounded, SearchRounded } from "@mui/icons-material";
import {
  Box,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  TextField,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useRef, type ReactNode } from "react";
import { useScrollFades } from "../hooks/useScrollFades";

export function SearchableDialogHeader({
  title,
  titleId,
  searchLabel,
  value,
  onChange,
  open,
  onOpenChange,
  primaryField,
  disabled = false,
}: {
  title: string;
  titleId: string;
  searchLabel: string;
  value: string;
  onChange: (value: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  primaryField?: ReactNode;
  disabled?: boolean;
}) {
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const closeSearch = () => {
    searchToggleRef.current?.focus();
    onChange("");
    onOpenChange(false);
  };

  return (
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
        id={titleId}
        sx={
          open || primaryField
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
        {title}
      </DialogTitle>
      {primaryField && (
        <Box
          hidden={open}
          sx={{
            display: open ? "none" : "block",
            flex: "1 1 auto",
            minWidth: 0,
          }}
        >
          {primaryField}
        </Box>
      )}
      {open && (
        <TextField
          autoFocus
          size="small"
          fullWidth
          placeholder={searchLabel}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
            if (event.key === "Escape") {
              event.stopPropagation();
              closeSearch();
            }
          }}
          slotProps={{
            htmlInput: { "aria-label": searchLabel },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
      )}
      <IconButton
        ref={searchToggleRef}
        sx={{ flexShrink: 0 }}
        aria-label={
          open ? `Close ${searchLabel.toLocaleLowerCase()}` : searchLabel
        }
        title={open ? "Close search" : searchLabel}
        disabled={disabled}
        onClick={() => (open ? closeSearch() : onOpenChange(true))}
      >
        {open ? <CloseRounded /> : <SearchRounded />}
      </IconButton>
    </Box>
  );
}

export function ScrollFadeDialogContent({
  contentKey,
  children,
}: {
  contentKey: string | null;
  children: ReactNode;
}) {
  const scroll = useScrollFades(contentKey);
  return (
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
          content: scroll.edges.top ? '""' : "none",
          top: 0,
          background: (theme) =>
            `linear-gradient(to bottom, ${theme.vars ? `rgba(${theme.vars.palette.primary.mainChannel} / 0.12)` : alpha(theme.palette.primary.main, 0.12)}, transparent)`,
        },
        "&::after": {
          content: scroll.edges.bottom ? '""' : "none",
          bottom: 0,
          background: (theme) =>
            `linear-gradient(to top, ${theme.vars ? `rgba(${theme.vars.palette.primary.mainChannel} / 0.12)` : alpha(theme.palette.primary.main, 0.12)}, transparent)`,
        },
      }}
    >
      <DialogContent
        dividers
        ref={scroll.elementRef}
        onScroll={scroll.updateEdges}
        sx={{
          flex: "1 1 auto",
          minHeight: 0,
          scrollbarWidth: "none",
          msOverflowStyle: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        <Box>{children}</Box>
      </DialogContent>
    </Box>
  );
}
