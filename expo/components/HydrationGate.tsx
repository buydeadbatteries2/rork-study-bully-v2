import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";
import { useTheme } from "@/providers/ThemeProvider";

const APP_INIT_TIMEOUT_MS = 8000;

/**
 * Keeps the native splash screen visible until auth, data, theme, and the
 * initial subscription check have fully hydrated. Renders an opaque themed
 * cover on top of the navigator during hydration so users never see a
 * half-empty home page or a paywall flash when reopening the app.
 *
 * Includes a hard timeout so a hung subsystem cannot leave the splash up
 * forever — after the timeout we hide the splash and let the app render
 * with whatever state has loaded.
 */
export function HydrationGate() {
  const { isHydrated: authHydrated, session, user } = useAuth();
  const { isHydrated: dataHydrated, isSubscriptionLoading } = useData();
  const { theme } = useTheme();
  const hiddenRef = useRef<boolean>(false);
  const [timedOut, setTimedOut] = useState<boolean>(false);

  // If signed out, we don't need to wait for subscription state — auth screens
  // are safe to render. If signed in, wait for subscription to settle so we
  // never flash the paywall banner or briefly land on home before paywall.
  const subscriptionReady = !session || !user || !isSubscriptionLoading;
  const ready = (authHydrated && dataHydrated && subscriptionReady) || timedOut;

  useEffect(() => {
    if (ready) return;
    const handle = setTimeout(() => {
      console.log("[HydrationGate] init timeout reached, releasing splash");
      setTimedOut(true);
    }, APP_INIT_TIMEOUT_MS);
    return () => clearTimeout(handle);
  }, [ready]);

  useEffect(() => {
    if (ready && !hiddenRef.current) {
      hiddenRef.current = true;
      console.log("[HydrationGate] app ready — hiding splash", {
        authHydrated,
        dataHydrated,
        subscriptionReady,
        timedOut,
      });
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready, authHydrated, dataHydrated, subscriptionReady, timedOut]);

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
