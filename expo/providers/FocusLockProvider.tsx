import createContextHook from "@nkzw/create-context-hook";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { SchedulableTriggerInputTypes } from "expo-notifications";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";
import { getPersonaNotificationContentSync } from "@/lib/notificationContent";
import { getEffectiveQuizPersona } from "@/constants/personas";

export type FocusLockSettings = {
  enabled: boolean;
  restrictedApps: string[];
  unlockDurationMinutes: number;
  retryAllowed: boolean;
  maxRetries: number;
  passingScore: number;
  gracePeriodMinutes: number;
};

export type FocusLockEvent = {
  id: string;
  quizId: string;
  scheduledNotificationTime: string;
  notificationOpened: boolean;
  quizStartTime?: string;
  quizCompletionTime?: string;
  passFailResult?: "pass" | "fail";
  unlockDurationUsed?: number;
  missed: boolean;
  retriesUsed: number;
  createdAt: string;
};

export type FocusLockState = {
  isLockActive: boolean;
  activeQuizId: string | null;
  activeEventId: string | null;
  lockActivatedAt: string | null;
  graceEndTime: string | null;
  questionsAnswered: number;
  totalQuestions: number;
  currentScore: number;
};

type PersistedFocusLock = {
  settings: FocusLockSettings;
  events: FocusLockEvent[];
  lockState: FocusLockState;
  scheduledNotificationIds: Record<string, string>;
};

const DEFAULT_SETTINGS: FocusLockSettings = {
  enabled: false,
  restrictedApps: [],
  unlockDurationMinutes: 30,
  retryAllowed: true,
  maxRetries: 2,
  passingScore: 75,
  gracePeriodMinutes: 2,
};

const DEFAULT_LOCK_STATE: FocusLockState = {
  isLockActive: false,
  activeQuizId: null,
  activeEventId: null,
  lockActivatedAt: null,
  graceEndTime: null,
  questionsAnswered: 0,
  totalQuestions: 0,
  currentScore: 0,
};

const STORAGE_KEY = "sb_focus_lock_v1";

const COMMON_APPS = [
  { id: "instagram", name: "Instagram", icon: "camera" },
  { id: "tiktok", name: "TikTok", icon: "play" },
  { id: "snapchat", name: "Snapchat", icon: "ghost" },
  { id: "youtube", name: "YouTube", icon: "play-circle" },
  { id: "twitter", name: "X (Twitter)", icon: "hash" },
  { id: "facebook", name: "Facebook", icon: "facebook" },
  { id: "reddit", name: "Reddit", icon: "message-circle" },
  { id: "discord", name: "Discord", icon: "message-square" },
  { id: "twitch", name: "Twitch", icon: "tv" },
  { id: "spotify", name: "Spotify", icon: "music" },
  { id: "netflix", name: "Netflix", icon: "film" },
  { id: "games", name: "Games (All)", icon: "gamepad-2" },
  { id: "messages", name: "Messages", icon: "message-circle" },
  { id: "whatsapp", name: "WhatsApp", icon: "phone" },
];

export { COMMON_APPS };

const MOTIVATIONAL_MESSAGES = [
  "You've got this! Knock it out!",
  "Knowledge is power. Let's go!",
  "One quiz closer to greatness!",
  "Stay focused. Stay sharp.",
  "Champions study hard!",
  "Your future self will thank you!",
  "Brain gains incoming!",
  "Crush this quiz like a boss!",
  "No shortcuts to success!",
  "Show this quiz who's boss!",
];

export function getRandomMotivationalMessage(): string {
  return MOTIVATIONAL_MESSAGES[Math.floor(Math.random() * MOTIVATIONAL_MESSAGES.length)];
}

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}

export const [FocusLockProvider, useFocusLock] = createContextHook(() => {
  const { user } = useAuth();
  const { quizzes, subscription } = useData();
  const currentUserId = user?.userId ?? null;

  const [settings, setSettings] = useState<FocusLockSettings>(DEFAULT_SETTINGS);
  const [events, setEvents] = useState<FocusLockEvent[]>([]);
  const [lockState, setLockState] = useState<FocusLockState>(DEFAULT_LOCK_STATE);
  const [scheduledNotificationIds, setScheduledNotificationIds] = useState<Record<string, string>>({});
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  const appStateRef = useRef(AppState.currentState);
  const scheduledNotificationIdsRef = useRef<Record<string, string>>({});

  const getStorageKey = useCallback(() => {
    return currentUserId ? `${STORAGE_KEY}_${currentUserId}` : `${STORAGE_KEY}_guest`;
  }, [currentUserId]);

  const persist = useCallback(async () => {
    try {
      const key = getStorageKey();
      const data: PersistedFocusLock = { settings, events, lockState, scheduledNotificationIds };
      await AsyncStorage.setItem(key, JSON.stringify(data));
      console.log("[FocusLock] Persisted data for key:", key);
    } catch (e) {
      console.log("[FocusLock] Persist error:", e);
    }
  }, [settings, events, lockState, scheduledNotificationIds, getStorageKey]);

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const key = getStorageKey();
        const raw = await AsyncStorage.getItem(key);
        if (raw && isMounted) {
          const parsed = JSON.parse(raw) as PersistedFocusLock;
          setSettings(parsed.settings ?? DEFAULT_SETTINGS);
          setEvents(parsed.events ?? []);
          setLockState(parsed.lockState ?? DEFAULT_LOCK_STATE);
          setScheduledNotificationIds(parsed.scheduledNotificationIds ?? {});
          console.log("[FocusLock] Hydrated from storage, lock active:", parsed.lockState?.isLockActive);
        }
      } catch (e) {
        console.log("[FocusLock] Hydrate error:", e);
      } finally {
        if (isMounted) setIsHydrated(true);
      }
    })();
    return () => { isMounted = false; };
  }, [getStorageKey]);

  useEffect(() => {
    if (!isHydrated) return;
    void persist();
  }, [isHydrated, persist]);

  useEffect(() => {
    scheduledNotificationIdsRef.current = scheduledNotificationIds;
  }, [scheduledNotificationIds]);

  const tier = subscription.tier;
  const isPro = tier === "pro";
  const maxQuestions = useMemo(() => tier === "pro" ? 10 : 7, [tier]);

  const updateSettings = useCallback(async (patch: Partial<FocusLockSettings>) => {
    if (!isPro && patch.enabled) {
      console.log("[FocusLock] Cannot enable Focus Lock - Pro subscription required");
      return;
    }
    console.log("[FocusLock] updateSettings:", patch);
    setSettings(prev => ({ ...prev, ...patch }));
  }, [isPro]);

  const scheduleQuizNotifications = useCallback(async () => {
    if (Platform.OS === "web") {
      console.log("[FocusLock] Skipping notification scheduling on web");
      return;
    }

    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      const { status: newStatus } = await Notifications.requestPermissionsAsync();
      if (newStatus !== "granted") {
        console.log("[FocusLock] Notification permission not granted");
        return;
      }
    }

    const existingIds = Object.values(scheduledNotificationIdsRef.current);
    for (const id of existingIds) {
      try {
        await Notifications.cancelScheduledNotificationAsync(id);
      } catch (e) {
        console.log("[FocusLock] Cancel notification error:", e);
      }
    }

    if (!settings.enabled) {
      console.log("[FocusLock] Focus lock disabled, cleared all notifications");
      setScheduledNotificationIds({});
      return;
    }

    const activeQuizzes = quizzes.filter(q => q.schedule.status === "active");
    const newIds: Record<string, string> = {};

    for (const quiz of activeQuizzes) {
      const { daysOfWeek, startHour, frequencyMinutes } = quiz.schedule;

      for (const day of daysOfWeek) {
        try {
          const personaContent = getPersonaNotificationContentSync({
              quizTitle: quiz.title,
              persona: getEffectiveQuizPersona(quiz.persona, subscription.tier === "pro"),
            });
          const notifId = await Notifications.scheduleNotificationAsync({
            content: {
              title: personaContent.title,
              body: personaContent.body,
              data: {
                quizId: quiz.id,
                focusLock: true,
                type: "focus_lock_quiz",
              },
              sound: "default",
              priority: Notifications.AndroidNotificationPriority.HIGH,
            },
            trigger: {
              type: SchedulableTriggerInputTypes.WEEKLY,
              weekday: day === 0 ? 1 : day + 1,
              hour: startHour,
              minute: 0,
            } as Notifications.WeeklyTriggerInput,
          });

          const key = `${quiz.id}_${day}_${startHour}`;
          newIds[key] = notifId;
          console.log("[FocusLock] Scheduled persona notification for quiz:", quiz.title, "day:", day, "hour:", startHour, "body:", personaContent.body);
        } catch (e) {
          console.log("[FocusLock] Schedule notification error for quiz:", quiz.id, e);
        }
      }

      if (frequencyMinutes > 0 && frequencyMinutes < 1440) {
        const { endHour } = quiz.schedule;
        const effectiveEnd = endHour <= startHour ? endHour + 24 : endHour;
        const totalMinutes = (effectiveEnd - startHour) * 60;
        const intervals = Math.floor(totalMinutes / frequencyMinutes);

        for (let i = 1; i <= Math.min(intervals, 8); i++) {
          const offsetMinutes = i * frequencyMinutes;
          const triggerHour = (startHour + Math.floor(offsetMinutes / 60)) % 24;
          const triggerMinute = offsetMinutes % 60;

          for (const day of daysOfWeek) {
            try {
              const personaContent = getPersonaNotificationContentSync({
              quizTitle: quiz.title,
              persona: getEffectiveQuizPersona(quiz.persona, subscription.tier === "pro"),
            });
              const notifId = await Notifications.scheduleNotificationAsync({
                content: {
                  title: personaContent.title,
                  body: personaContent.body,
                  data: {
                    quizId: quiz.id,
                    focusLock: true,
                    type: "focus_lock_quiz",
                  },
                  sound: "default",
                  priority: Notifications.AndroidNotificationPriority.HIGH,
                },
                trigger: {
                  type: SchedulableTriggerInputTypes.WEEKLY,
                  weekday: day === 0 ? 1 : day + 1,
                  hour: triggerHour,
                  minute: triggerMinute,
                } as Notifications.WeeklyTriggerInput,
              });

              const key = `${quiz.id}_${day}_${triggerHour}_${triggerMinute}_repeat${i}`;
              newIds[key] = notifId;
            } catch (e) {
              console.log("[FocusLock] Schedule repeat notification error:", e);
            }
          }
        }
      }
    }

    setScheduledNotificationIds(newIds);
    console.log("[FocusLock] Scheduled", Object.keys(newIds).length, "persona notifications total");
  }, [settings.enabled, quizzes, subscription.tier]);

  useEffect(() => {
    if (!isHydrated) return;
    void scheduleQuizNotifications();
  }, [isHydrated, scheduleQuizNotifications]);

  const activateLock = useCallback((quizId: string, fromNotification: boolean): boolean => {
    if (!isPro) {
      console.log("[FocusLock] Cannot activate lock - Pro subscription required");
      return false;
    }
    console.log("[FocusLock] Activating lock for quiz:", quizId, "fromNotification:", fromNotification);

    const quiz = quizzes.find(q => q.id === quizId);
    if (!quiz) {
      console.log("[FocusLock] Quiz not found:", quizId);
      return false;
    }

    const questionsCount = Math.min(quiz.questions.length, maxQuestions);
    const now = new Date().toISOString();
    const graceEnd = new Date(Date.now() + settings.gracePeriodMinutes * 60000).toISOString();

    const eventId = randomId("fle");
    const newEvent: FocusLockEvent = {
      id: eventId,
      quizId,
      scheduledNotificationTime: now,
      notificationOpened: fromNotification,
      missed: false,
      retriesUsed: 0,
      createdAt: now,
    };

    setEvents(prev => [newEvent, ...prev.slice(0, 99)]);

    setLockState({
      isLockActive: true,
      activeQuizId: quizId,
      activeEventId: eventId,
      lockActivatedAt: now,
      graceEndTime: graceEnd,
      questionsAnswered: 0,
      totalQuestions: questionsCount,
      currentScore: 0,
    });

    console.log("[FocusLock] Lock activated, event:", eventId, "questions:", questionsCount);
    return true;
  }, [isPro, quizzes, maxQuestions, settings.gracePeriodMinutes]);

  const updateQuizProgress = useCallback((questionsAnswered: number, currentScore: number) => {
    setLockState(prev => ({
      ...prev,
      questionsAnswered,
      currentScore,
    }));
  }, []);

  const completeQuiz = useCallback((score: number, total: number, timeTakenSeconds: number) => {
    const passed = total > 0 && (score / total) * 100 >= settings.passingScore;
    const now = new Date().toISOString();

    console.log("[FocusLock] Quiz completed, score:", score, "/", total, "passed:", passed);

    setEvents(prev => prev.map(e =>
      e.id === lockState.activeEventId
        ? {
            ...e,
            quizCompletionTime: now,
            passFailResult: passed ? "pass" as const : "fail" as const,
            unlockDurationUsed: timeTakenSeconds,
          }
        : e
    ));

    if (passed) {
      setLockState(DEFAULT_LOCK_STATE);
      console.log("[FocusLock] Lock deactivated after passing quiz");
      return { passed: true, canRetry: false };
    }

    const currentEvent = events.find(e => e.id === lockState.activeEventId);
    const retriesUsed = (currentEvent?.retriesUsed ?? 0) + 1;
    const canRetry = settings.retryAllowed && retriesUsed < settings.maxRetries;

    setEvents(prev => prev.map(e =>
      e.id === lockState.activeEventId
        ? { ...e, retriesUsed }
        : e
    ));

    if (!canRetry) {
      console.log("[FocusLock] No retries left, unlocking temporarily for", settings.unlockDurationMinutes, "minutes");
      setLockState(prev => ({
        ...prev,
        isLockActive: false,
      }));

      if (Platform.OS !== "web") {
        void Notifications.scheduleNotificationAsync({
          content: {
            title: "Focus Lock Re-engaging",
            body: "Your temporary unlock period has ended. Complete your quiz to stay unlocked.",
            data: { quizId: lockState.activeQuizId ?? "", focusLock: true, type: "focus_lock_relock" },
            sound: "default",
          },
          trigger: {
            type: SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: settings.unlockDurationMinutes * 60,
          } as Notifications.TimeIntervalTriggerInput,
        }).catch(e => console.log("[FocusLock] Re-lock notification error:", e));
      }

      return { passed: false, canRetry: false };
    }

    setLockState(prev => ({
      ...prev,
      questionsAnswered: 0,
      currentScore: 0,
    }));

    console.log("[FocusLock] Failed but can retry, retries used:", retriesUsed);
    return { passed: false, canRetry: true };
  }, [settings, lockState.activeEventId, lockState.activeQuizId, events]);

  const markEventQuizStarted = useCallback(() => {
    const now = new Date().toISOString();
    setEvents(prev => prev.map(e =>
      e.id === lockState.activeEventId
        ? { ...e, quizStartTime: now }
        : e
    ));
  }, [lockState.activeEventId]);

  const markEventNotificationOpened = useCallback(() => {
    setEvents(prev => prev.map(e =>
      e.id === lockState.activeEventId
        ? { ...e, notificationOpened: true }
        : e
    ));
  }, [lockState.activeEventId]);

  const deactivateLock = useCallback(() => {
    console.log("[FocusLock] Force deactivating lock");
    setLockState(DEFAULT_LOCK_STATE);
  }, []);

  const getEventStats = useCallback(() => {
    const total = events.length;
    const completed = events.filter(e => e.quizCompletionTime).length;
    const passed = events.filter(e => e.passFailResult === "pass").length;
    const failed = events.filter(e => e.passFailResult === "fail").length;
    const missed = events.filter(e => e.missed).length;
    const notificationOpened = events.filter(e => e.notificationOpened).length;

    return { total, completed, passed, failed, missed, notificationOpened };
  }, [events]);

  useEffect(() => {
    if (!isHydrated || !settings.enabled || !lockState.isLockActive) return;

    const sub = AppState.addEventListener("change", (nextAppState) => {
      if (appStateRef.current.match(/inactive|background/) && nextAppState === "active") {
        if (lockState.isLockActive) {
          console.log("[FocusLock] App returned to foreground, lock still active");
        }
      }
      appStateRef.current = nextAppState;
    });

    return () => sub.remove();
  }, [isHydrated, settings.enabled, lockState.isLockActive]);

  return useMemo(() => ({
    settings,
    lockState,
    events,
    isHydrated,
    maxQuestions,
    updateSettings,
    activateLock,
    updateQuizProgress,
    completeQuiz,
    markEventQuizStarted,
    markEventNotificationOpened,
    deactivateLock,
    getEventStats,
    scheduleQuizNotifications,
  }), [
    settings,
    lockState,
    events,
    isHydrated,
    maxQuestions,
    updateSettings,
    activateLock,
    updateQuizProgress,
    completeQuiz,
    markEventQuizStarted,
    markEventNotificationOpened,
    deactivateLock,
    getEventStats,
    scheduleQuizNotifications,
  ]);
});
