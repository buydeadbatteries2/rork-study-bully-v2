import { router, useSegments } from "expo-router";
import React, { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { useFocusLock } from "@/providers/FocusLockProvider";

export function FocusLockOverlayTrigger() {
  const { settings, lockState, activateLock } = useFocusLock();
  const segments = useSegments();
  const hasNavigatedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!settings.enabled) return;
    if (!lockState.isLockActive) {
      hasNavigatedRef.current = false;
      return;
    }

    const isOnFocusLock = segments.includes("focus-lock" as never);
    if (isOnFocusLock) {
      hasNavigatedRef.current = true;
      return;
    }

    if (!hasNavigatedRef.current && lockState.activeQuizId) {
      hasNavigatedRef.current = true;
      console.log("[FocusLockOverlayTrigger] Lock active, navigating to focus-lock screen");
      router.push({ pathname: "/focus-lock", params: { quizId: lockState.activeQuizId } });
    }
  }, [settings.enabled, lockState.isLockActive, lockState.activeQuizId, segments]);

  useEffect(() => {
    if (Platform.OS === "web" || !settings.enabled) return;

    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data;
      if (data?.focusLock && data?.quizId && typeof data.quizId === "string") {
        console.log("[FocusLockOverlayTrigger] Focus lock notification received, activating lock for:", data.quizId);
        if (!lockState.isLockActive) {
          activateLock(data.quizId, false);
        }
      }
    });

    return () => sub.remove();
  }, [settings.enabled, lockState.isLockActive, activateLock]);

  return null;
}
