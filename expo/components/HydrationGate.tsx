import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";
import { useTheme } from "@/providers/ThemeProvider";

/**
 * Keeps the native splash screen visible until auth, data, and theme have
 * fully hydrated. Renders an opaque themed cover on top of the navigator
 * during hydration so users never see a half-empty "basic" home page when
 * reopening the app.
 */
export function HydrationGate() {
  const { isHydrated: authHydrated } = useAuth();
  const { isHydrated: dataHydrated } = useData();
  const { theme } = useTheme();
  const hiddenRef = useRef<boolean>(false);

  const ready = authHydrated && dataHydrated;

  useEffect(() => {
    if (ready && !hiddenRef.current) {
      hiddenRef.current = true;
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (ready) return null;

  return (
    <View
      pointerEvents="none"
      style={[styles.cover, { backgroundColor: theme?.background ?? "#FAFAF9" }]}
    />
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFillObject,
  },
});
