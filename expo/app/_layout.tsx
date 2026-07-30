import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useRef } from "react";
import { LogBox, Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthProvider } from "@/providers/AuthProvider";
import { DataProvider } from "@/providers/DataProvider";
import { FocusLockProvider } from "@/providers/FocusLockProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { QuizGateOverlay } from "@/providers/QuizGateOverlay";
import { AppWelcomeAudioHandler } from "@/components/AppWelcomeAudioHandler";
import { HydrationGate } from "@/components/HydrationGate";
import { FocusLockOverlayTrigger } from "@/components/FocusLockOverlayTrigger";
import { NotificationPersonaAudioHandler } from "@/components/NotificationPersonaAudioHandler";
import { NotificationQuizLaunchHandler } from "@/components/NotificationQuizLaunchHandler";
import { PushTokenRegistrar } from "@/components/PushTokenRegistrar";
import { RevenueCatProvider } from "@/providers/RevenueCatProvider";
import { BattleProvider } from "@/providers/BattleProvider";
import { BullyBucksProvider } from "@/providers/BullyBucksProvider";
import { SoundSettingsContext } from "@/providers/SoundSettingsProvider";
import { RevenueCatAuthSync } from "@/components/RevenueCatAuthSync";
import { SubscriptionLifecycleBanner } from "@/components/SubscriptionLifecycleBanner";
import { trpc, trpcClient } from "@/lib/trpc";

void SplashScreen.preventAutoHideAsync();

LogBox.ignoreLogs([
  "The action 'GO_BACK' was not handled by any navigator",
]);

if (typeof console !== "undefined") {
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string" && first.includes("The action 'GO_BACK' was not handled by any navigator")) {
      return;
    }
    originalWarn.apply(console, args as []);
  };
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string" && first.includes("The action 'GO_BACK' was not handled by any navigator")) {
      return;
    }
    originalError.apply(console, args as []);
  };
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1 },
  },
});

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerBackTitle: "Back" }}>
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="modal" options={{ presentation: "transparentModal", headerShown: false, animation: "none", contentStyle: { backgroundColor: "transparent" } }} />
      <Stack.Screen
        name="quiz-time"
        options={{ presentation: "transparentModal", headerShown: false }}
      />
      <Stack.Screen
        name="focus-lock"
        options={{ presentation: "fullScreenModal", headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen name="focus-lock-settings" />
      <Stack.Screen name="battle-challenge" />
      <Stack.Screen name="battle-play" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="notification-persona-settings" />
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}

export default function RootLayout() {
  const notificationListener = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    if (Platform.OS !== "web") {
      notificationListener.current = Notifications.addNotificationReceivedListener((notification) => {
        console.log("[RootLayout] Notification received:", notification);
        const data = notification.request.content.data;
        if (data?.focusLock && data?.quizId) {
          console.log("[RootLayout] Focus Lock notification received for quiz:", data.quizId);
        }
      });

    }

    return () => {
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
    };
  }, []);

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={styles.flex}>
          <RevenueCatProvider>
            <AuthProvider>
              <DataProvider>
                <RevenueCatAuthSync />
                <BattleProvider>
                  <BullyBucksProvider>
                  <FocusLockProvider>
                    <SoundSettingsContext>
                      <ThemeProvider>
                        <View style={styles.flex}>
                          <RootLayoutNav />
                          <QuizGateOverlay />
                          <SubscriptionLifecycleBanner />
                          <FocusLockOverlayTrigger />
                          <AppWelcomeAudioHandler />
                          <NotificationQuizLaunchHandler />
                          <PushTokenRegistrar />
                          <NotificationPersonaAudioHandler />
                          <HydrationGate />
                        </View>
                      </ThemeProvider>
                    </SoundSettingsContext>
                  </FocusLockProvider>
                  </BullyBucksProvider>
                </BattleProvider>
              </DataProvider>
            </AuthProvider>
          </RevenueCatProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </trpc.Provider>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});
