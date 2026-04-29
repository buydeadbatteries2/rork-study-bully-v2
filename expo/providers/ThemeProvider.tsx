import createContextHook from "@nkzw/create-context-hook";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useState, ReactNode } from "react";

import { AppTheme, DarkTheme, LightTheme, EDITION_COLORS, EditionType } from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";

type StoredTheme = {
  mode: "light" | "dark";
  custom?: AppTheme;
};

const STORAGE_KEY = "sb_theme_v2";

export const [ThemeProviderBase, useTheme] = createContextHook(() => {
  const [mode, setMode] = useState<"light" | "dark">("light");
  const [custom, setCustom] = useState<AppTheme | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [activeEdition, setActiveEdition] = useState<EditionType>("college");

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!isMounted) return;
        if (raw) {
          const parsed = JSON.parse(raw) as StoredTheme;
          if (parsed.mode === "dark" || parsed.mode === "light") {
            setMode(parsed.mode);
          }
          if (parsed.custom?.colors?.background) {
            setCustom(parsed.custom);
          }
        }
      } catch (e) {
        console.log("[ThemeProvider] hydrate error", e);
      } finally {
        if (isMounted) setIsHydrated(true);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  const theme = useMemo(() => {
    const base = mode === "dark" ? DarkTheme : LightTheme;
    if (custom && mode === "dark") {
      return {
        ...custom,
        name: "custom" as const,
      };
    }
    return base;
  }, [custom, mode]);

  const editionColors = useMemo(() => {
    return EDITION_COLORS[activeEdition];
  }, [activeEdition]);

  const toggleMode = useCallback(() => {
    setMode((m) => (m === "dark" ? "light" : "dark"));
  }, []);

  const save = useCallback(
    async (next: { mode?: "light" | "dark"; custom?: AppTheme | null }) => {
      try {
        const nextMode = next.mode ?? mode;
        const nextCustom = next.custom === undefined ? custom : next.custom;
        setMode(nextMode);
        setCustom(nextCustom ?? null);

        const payload: StoredTheme = {
          mode: nextMode,
          custom: nextCustom ?? undefined,
        };
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch (e) {
        console.log("[ThemeProvider] save error", e);
      }
    },
    [custom, mode],
  );

  const setCustomThemeCb = useCallback((t: AppTheme | null) => save({ custom: t }), [save]);

  return useMemo(() => ({
    theme: theme.colors,
    rawTheme: theme,
    mode,
    custom,
    isHydrated,
    toggleMode,
    save,
    setCustomTheme: setCustomThemeCb,
    activeEdition,
    setActiveEdition,
    editionColors,
  }), [theme, mode, custom, isHydrated, toggleMode, save, setCustomThemeCb, activeEdition, setActiveEdition, editionColors]);
});

function EditionSync({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { appVersion } = useData();
  const { setActiveEdition } = useTheme();

  useEffect(() => {
    if (user?.registeredVersion) {
      console.log("[EditionSync] Setting edition from user:", user.registeredVersion);
      setActiveEdition(user.registeredVersion as EditionType);
    } else {
      console.log("[EditionSync] Setting edition from appVersion:", appVersion);
      setActiveEdition(appVersion as EditionType);
    }
  }, [user?.registeredVersion, appVersion, setActiveEdition]);

  return <>{children}</>;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProviderBase>
      <EditionSync>{children}</EditionSync>
    </ThemeProviderBase>
  );
}
