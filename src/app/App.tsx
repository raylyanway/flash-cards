import { Box, CssBaseline, ThemeProvider } from "@mui/material";
import Container from "@mui/material/Container";
import { alpha } from "@mui/material/styles";
import { useMemo } from "react";
import { Navigate, Route, Routes, useMatch } from "react-router-dom";
import { NavBar } from "../components/NavBar";
import DialogsProvider from "../hooks/useDialogs/DialogsProvider";
import NotificationsProvider from "../hooks/useNotifications/NotificationsProvider";
import { usePageScrollFades } from "../hooks/useScrollFades";
import { HomeScreen } from "../screens/HomeScreen";
import { LearnScreen } from "../screens/LearnScreen";
import { LibraryScreen } from "../screens/library/LibraryScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { useAppStore } from "../store/useAppStore";
import { createAppTheme } from "../theme";

export function App() {
  const themePreference = useAppStore((state) => state.theme);
  const isLearning = Boolean(useMatch("/learn"));
  const scrollEdges = usePageScrollFades();

  const mode = useMemo(() => {
    if (themePreference === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }

    return themePreference;
  }, [themePreference]);

  const appTheme = useMemo(() => createAppTheme(mode), [mode]);

  return (
    <ThemeProvider theme={appTheme}>
      <CssBaseline enableColorScheme />
      <Box
        aria-hidden="true"
        sx={{
          position: "fixed",
          inset: 0,
          zIndex: (theme) => theme.zIndex.appBar - 1,
          pointerEvents: "none",
        }}
      >
        <Container maxWidth="md" sx={{ height: "100%" }}>
          <Box
            sx={(theme) => ({
              position: "relative",
              height: "100%",
              "--page-scroll-opacity": 0.18,
              ...theme.applyStyles("dark", { "--page-scroll-opacity": 0.12 }),
              "&::before, &::after": {
                position: "absolute",
                left: 0,
                right: 0,
                height: 24,
                maskImage:
                  "linear-gradient(to right, transparent, black 15%, black 85%, transparent)",
              },
              "&::before": {
                content: scrollEdges.top ? '""' : "none",
                top: 0,
                background: `linear-gradient(to bottom, ${theme.vars ? `rgba(${theme.vars.palette.primary.mainChannel} / var(--page-scroll-opacity))` : alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.12 : 0.18)}, transparent)`,
              },
              "&::after": {
                content: scrollEdges.bottom ? '""' : "none",
                bottom: 0,
                background: `linear-gradient(to top, ${theme.vars ? `rgba(${theme.vars.palette.primary.mainChannel} / var(--page-scroll-opacity))` : alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.12 : 0.18)}, transparent)`,
              },
            })}
          />
        </Container>
      </Box>
      <NotificationsProvider>
        <DialogsProvider>
          {!isLearning && <NavBar />}
          <Container maxWidth="md">
            <Box
              component="main"
              sx={{
                pt: { xs: isLearning ? 2 : 11 },
                pb: { xs: 2 },
              }}
            >
              <Routes>
                <Route path="/" element={<HomeScreen />} />
                <Route path="/learn" element={<LearnScreen />} />
                <Route path="/settings" element={<SettingsScreen />} />
                <Route path="/library" element={<LibraryScreen />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Box>
          </Container>
        </DialogsProvider>
      </NotificationsProvider>
    </ThemeProvider>
  );
}
