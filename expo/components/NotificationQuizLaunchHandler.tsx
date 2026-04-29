import * as Notifications from "expo-notifications";
import { router, usePathname } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { hasRecentQuizLaunch, recordQuizLaunch } from "@/lib/quizLaunchGuard";
import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";
import { useFocusLock } from "@/providers/FocusLockProvider";

type PendingNotificationRoute = {
  notificationId: string;
  quizId: string;
  isFocusLock: boolean;
};

function parseNotificationRoute(notification: Notifications.Notification): PendingNotificationRoute | null {
  const data = notification.request.content.data as Record<string, unknown> | undefined;
  const quizId = data?.quizId;
  const focusLock = data?.focusLock;

  if (typeof quizId !== "string" || quizId.length === 0) {
    return null;
  }

  return {
    notificationId: notification.request.identifier,
    quizId,
    isFocusLock: focusLock === true,
  };
}

export const NotificationQuizLaunchHandler = React.memo(function NotificationQuizLaunchHandler() {
  const pathname = usePathname();
  const { user, isHydrated: authHydrated } = useAuth();
  const { isHydrated: dataHydrated, quizzes } = useData();
  const { activateLock } = useFocusLock();
  const handledNotificationIdsRef = useRef<Set<string>>(new Set<string>());
  const isProcessingRef = useRef<boolean>(false);
  const [pendingRoute, setPendingRoute] = useState<PendingNotificationRoute | null>(null);

  const clearLastNotificationResponse = useCallback(async () => {
    try {
      await Notifications.clearLastNotificationResponseAsync();
    } catch (error) {
      console.log("[NotificationQuizLaunch] Failed to clear last notification response", {
        error,
      });
    }
  }, []);

  const queueNotificationRoute = useCallback((notification: Notifications.Notification) => {
    const nextRoute = parseNotificationRoute(notification);

    if (!nextRoute) {
      console.log("[NotificationQuizLaunch] Ignoring notification without quiz route", {
        data: notification.request.content.data,
      });
      return;
    }

    if (handledNotificationIdsRef.current.has(nextRoute.notificationId)) {
      console.log("[NotificationQuizLaunch] Skipping handled notification route", nextRoute);
      return;
    }

    console.log("[NotificationQuizLaunch] Queuing notification route", nextRoute);
    setPendingRoute((currentRoute) => {
      if (currentRoute?.notificationId === nextRoute.notificationId) {
        return currentRoute;
      }

      return nextRoute;
    });
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") {
      return;
    }

    let isMounted = true;

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!isMounted || !response?.notification) {
          return;
        }

        console.log("[NotificationQuizLaunch] Restoring last notification response", {
          notificationId: response.notification.request.identifier,
        });
        queueNotificationRoute(response.notification);
      })
      .catch((error) => {
        console.log("[NotificationQuizLaunch] Failed to read last notification response", {
          error,
        });
      });

    const responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
      console.log("[NotificationQuizLaunch] Notification response received", {
        notificationId: response.notification.request.identifier,
      });
      queueNotificationRoute(response.notification);
    });

    return () => {
      isMounted = false;
      responseListener.remove();
    };
  }, [queueNotificationRoute]);

  useEffect(() => {
    if (Platform.OS === "web") {
      return;
    }

    if (!pendingRoute || !authHydrated || !dataHydrated || !user || isProcessingRef.current) {
      return;
    }

    isProcessingRef.current = true;

    void (async () => {
      const { notificationId, quizId, isFocusLock } = pendingRoute;
      const quiz = quizzes.find((item) => item.id === quizId) ?? null;

      if (!quiz) {
        console.log("[NotificationQuizLaunch] Quiz not found for notification route", {
          notificationId,
          quizId,
          isFocusLock,
        });
        handledNotificationIdsRef.current.add(notificationId);
        setPendingRoute(null);
        await clearLastNotificationResponse();
        isProcessingRef.current = false;
        return;
      }

      let targetRoute: "/quiz-time" | "/focus-lock" = "/quiz-time";

      if (isFocusLock) {
        const didActivateLock = activateLock(quizId, true);
        targetRoute = didActivateLock ? "/focus-lock" : "/quiz-time";
      }

      if (hasRecentQuizLaunch(quizId, targetRoute)) {
        console.log("[NotificationQuizLaunch] Prevented duplicate notification navigation", {
          notificationId,
          quizId,
          targetRoute,
          pathname,
        });
      } else {
        console.log("[NotificationQuizLaunch] Navigating from notification", {
          notificationId,
          quizId,
          targetRoute,
          pathname,
        });
        recordQuizLaunch({ quizId, route: targetRoute, source: "notification" });

        if (pathname === targetRoute) {
          router.replace({ pathname: targetRoute, params: { quizId } });
        } else {
          router.push({ pathname: targetRoute, params: { quizId } });
        }
      }

      handledNotificationIdsRef.current.add(notificationId);
      setPendingRoute(null);
      await clearLastNotificationResponse();
      isProcessingRef.current = false;
    })().catch((error) => {
      console.log("[NotificationQuizLaunch] Failed to process notification route", {
        pendingRoute,
        error,
      });
      isProcessingRef.current = false;
    });
  }, [activateLock, authHydrated, clearLastNotificationResponse, dataHydrated, pathname, pendingRoute, quizzes, user]);

  return null;
});
