import createContextHook from "@nkzw/create-context-hook";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { router, useSegments } from "expo-router";
import {
  fetchAllBannerAds,
  fetchBannerAdsByUser,
  fetchAdCountForDate,
  fetchTodayActiveAds,
  fetchTodayAllAds,
  insertBannerAd as insertBannerAdDB,
  fetchReactionsForAds,
  upsertReaction,
  syncBannerAdStatusesForTodayWindow,
  BannerAdRow,
} from "@/lib/bannerAdQueries";
import { getBannerAdTodayKeys, getEffectiveBannerAdStatus, getLocalDateKey, getUtcDateKey } from "@/lib/bannerAdStatus";
import { checkAdEntitlements, type AdEntitlementResult } from "@/lib/adEntitlements";
import { isQuizDueNow, normalizeFrequencyMinutes } from "@/lib/quizSchedule";
import type { PersonaType } from "@/constants/persona-messages";
import { getSafeSession, isInvalidRefreshTokenError, handleRefreshTokenRecovery, supabase } from "@/lib/supabase";
import { REVENUECAT_PRODUCT_IDS, REVENUECAT_ENTITLEMENTS } from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { deriveSubscriptionAccess } from "@/hooks/useSubscriptionAccess";

export type StudySourceType = "homework" | "notes" | "book" | "study_guide" | "spelling_bee";

export type StudySource = {
  id: string;
  title: string;
  type: StudySourceType;
  originalImageUrl: string;
  extractedText: string;
  createdAt: string;
};

export type QuizQuestionType = "multiple_choice" | "true_false" | "fill_in";

export type QuizQuestion = {
  id: string;
  type: QuizQuestionType;
  prompt: string;
  choices?: string[];
  correctAnswer: string;
  rationale: string;
};

export type ScheduleStatus = "active" | "paused" | "stopped";

export type QuizSchedule = {
  id: string;
  frequencyMinutes: number;
  startHour: number;
  endHour: number;
  daysOfWeek: number[];
  snoozedUntil?: string;
  lastFiredAt?: string;
  status: ScheduleStatus;
};

export type Quiz = {
  id: string;
  studySourceId: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  topicFocus?: string;
  questions: QuizQuestion[];
  questionsPerQuiz: number;
  passingThreshold?: number;
  totalAvailableQuestions?: number;
  persona: PersonaType;
  schedule: QuizSchedule;
  createdAt: string;
};

export type AppVersion = "college" | "careers" | "school" | "adult";

export type SubscriptionTier = "starter" | "pro";

export type EditionSubscriptionPlan = SubscriptionTier;

export function getSubscriptionTier(plan: SubscriptionTier): SubscriptionTier {
  return plan === "pro" ? "pro" : "starter";
}

export function getSubscriptionEdition(_plan: SubscriptionTier): "school_age" | "college_years" | "careers" {
  return "school_age";
}

export function buildSubscriptionPlan(
  _edition: "school_age" | "college_years" | "careers",
  tier: SubscriptionTier,
): SubscriptionTier {
  return tier;
}

export function appVersionToEdition(version: AppVersion): "school_age" | "college_years" | "careers" {
  switch (version) {
    case "school": return "school_age";
    case "college": return "college_years";
    case "careers": return "careers";
    case "adult": return "college_years";
  }
}

export function formatEditionPlanLabel(plan: SubscriptionTier): string {
  return plan === "pro" ? "Pro" : "Starter";
}

export type SubscriptionStatus = "active" | "inactive" | "cancelled" | "canceled" | "expired" | "trial" | "trialing";

export type Subscription = {
  plan: EditionSubscriptionPlan;
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  renewalDate?: string;
  cancelledAt?: string;
  accessUntil?: string;
  isFreeTrial?: boolean;
  trialEndsAt?: string;
  trialUsed?: boolean;
  freeAccess?: boolean;
};

export function getEffectiveSubscriptionStatus(subscription: Subscription, nowMs: number = Date.now()): SubscriptionStatus {
  if (subscription.freeAccess === true) return "active";
  if (subscription.status === "cancelled" || subscription.status === "canceled") {
    const periodEnd = subscription.accessUntil ?? subscription.renewalDate;
    const periodEndMs = periodEnd ? new Date(periodEnd).getTime() : 0;
    return periodEndMs > 0 && nowMs <= periodEndMs ? "cancelled" : "expired";
  }
  if (subscription.status === "trialing") return "expired";
  return subscription.status;
}

export function hasFullSubscriptionAccess(subscription: Subscription): boolean {
  const status = getEffectiveSubscriptionStatus(subscription);
  return status === "active" || status === "trial" || status === "cancelled" || status === "canceled";
}

export function isSubscriptionLocked(subscription: Subscription): boolean {
  const status = getEffectiveSubscriptionStatus(subscription);
  return status === "expired" || status === "inactive" || status === "trialing";
}


type SupabaseSubscriptionRecord = {
  plan: string | null;
  tier: string | null;
  status: string | null;
  renewal_date: string | null;
  cancelled_at: string | null;
  access_until: string | null;
  is_free_trial: boolean | null;
  trial_ends_at: string | null;
  trial_used: boolean | null;
  free_access: boolean | null;
};

export type VersionSubscription = {
  version: AppVersion;
  status: "active" | "inactive";
  subscribedAt?: string;
  expiresAt?: string;
};

export type Transaction = {
  id: string;
  amountUsd: number;
  createdAt: string;
  description: string;
  bullyBucks?: number;
};

export type QuizResult = {
  id: string;
  quizId: string;
  score: number;
  total: number;
  completedAt: string;
  timeTakenSeconds?: number;
};

export type GradeLevel = "elementary" | "middle" | "high";

export type EmojiReaction = {
  emoji: string;
  count: number;
};

export type BannerAd = {
  id: string;
  userId: string;
  imageUrl: string;
  linkUrl: string;
  scheduledDate: string;
  createdAt: string;
  status: "pending" | "active" | "completed";
  targetGradeLevel?: GradeLevel;
  targetEdition?: "school" | "college" | "careers" | "adult";
  achievementText?: string;
  userProfileImage?: string;
  userName?: string;
  reactions?: EmojiReaction[];
  parentApprovalName?: string;
};

type BannerAdEdition = BannerAd["targetEdition"];

type PersistedData = {
  studySources: StudySource[];
  quizzes: Quiz[];
  results: QuizResult[];
  subscription: Subscription;
  transactions: Transaction[];
  snoozeCountToday: number;
  snoozeDateKey: string;
  streakCount: number;
  streakLastDateKey?: string;
  appVersion: AppVersion;
  versionSubscriptions: VersionSubscription[];
  hasSelectedPlan: boolean;
  freeAdsUsed: number;
  userAdReactionCounts: Record<string, number>;
  dailyReactionState?: DailyReactionState;
};

export type DailyReactionState = {
  dateKey: string;
  adIdsReactedTo: string[];
  totalReactions: number;
  bonusAwarded: boolean;
};

export const DAILY_REACTION_LIMITS = {
  perAd: 3,
  adsPerDay: 10,
  reactionsPerDay: 10,
  bonusBullyBucks: 1,
} as const;

function normalizeBannerAdEdition(targetEdition: string | null | undefined): BannerAdEdition | undefined {
  switch (targetEdition) {
    case "school":
    case "school_age":
      return "school";
    case "college":
    case "college_years":
      return "college";
    case "careers":
      return "careers";
    case "adult":
      return "adult";
    default:
      return undefined;
  }
}

function toBannerAdRowEdition(targetEdition: BannerAdEdition | undefined): string | undefined {
  switch (targetEdition) {
    case "school":
      return "school_age";
    case "college":
      return "college_years";
    case "careers":
      return "careers";
    case "adult":
      return "adult";
    default:
      return undefined;
  }
}

async function hydrateMissingBannerAdProfiles(rows: BannerAdRow[]): Promise<BannerAdRow[]> {
  const missingProfileUserIds = [...new Set(rows
    .filter((row) => !row.user_profile_image || !row.user_name)
    .map((row) => row.user_id)
    .filter((userId) => !!userId))];

  if (missingProfileUserIds.length === 0) return rows;

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, avatar_url, display_name")
      .in("id", missingProfileUserIds);

    if (error) {
      console.log("[DataProvider] hydrateMissingBannerAdProfiles error:", error.message, error.code);
      return rows;
    }

    const profilesById = new Map<string, { avatar_url?: string | null; display_name?: string | null }>();
    for (const profile of data ?? []) {
      profilesById.set(profile.id as string, {
        avatar_url: profile.avatar_url as string | null,
        display_name: profile.display_name as string | null,
      });
    }

    return rows.map((row) => {
      const profile = profilesById.get(row.user_id);
      if (!profile) return row;
      return {
        ...row,
        user_profile_image: row.user_profile_image ?? profile.avatar_url ?? null,
        user_name: row.user_name ?? profile.display_name ?? null,
      };
    });
  } catch (e) {
    console.log("[DataProvider] hydrateMissingBannerAdProfiles exception:", e);
    return rows;
  }
}

function rowToBannerAd(row: BannerAdRow, reactions: { emoji: string; count: number }[]): BannerAd {
  return {
    id: row.id,
    userId: row.user_id,
    imageUrl: row.image_url,
    linkUrl: row.link_url,
    scheduledDate: row.scheduled_date,
    createdAt: row.created_at,
    status: getEffectiveBannerAdStatus({
      scheduledDate: row.scheduled_date,
      storedStatus: row.status,
      todayKeys: getBannerAdTodayKeys(),
    }) as BannerAd["status"],
    targetGradeLevel: row.target_grade_level as GradeLevel | undefined,
    targetEdition: normalizeBannerAdEdition(row.target_edition),
    achievementText: row.achievement_text ?? undefined,
    userProfileImage: row.user_profile_image ?? undefined,
    userName: row.user_name ?? undefined,
    parentApprovalName: row.parent_approval_name ?? undefined,
    reactions: reactions.length > 0 ? reactions : undefined,
  };
}

const STORAGE_KEY_PREFIX = "sb_data_v1";

function getUserStorageKey(userId: string | null): string {
  if (!userId) return `${STORAGE_KEY_PREFIX}_guest`;
  return `${STORAGE_KEY_PREFIX}_${userId}`;
}

function nowISO() {
  return new Date().toISOString();
}

function dateKey(d: Date) {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function randomId(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}

function createDefaultSubscription(): Subscription {
  return { plan: "starter", tier: "starter", status: "inactive", renewalDate: undefined, freeAccess: false };
}

function createDefaultDailyReactionState(): DailyReactionState {
  return { dateKey: dateKey(new Date()), adIdsReactedTo: [], totalReactions: 0, bonusAwarded: false };
}

function normalizeQuiz(quiz: Quiz | (Omit<Quiz, "persona"> & { persona?: PersonaType })): Quiz {
  return {
    ...quiz,
    persona: quiz.persona ?? "chill",
    schedule: {
      ...quiz.schedule,
      frequencyMinutes: normalizeFrequencyMinutes(quiz.schedule.frequencyMinutes),
    },
  };
}

export const [DataProvider, useData] = createContextHook(() => {
  const { user, isAuthLoading } = useAuth();
  const segments = useSegments();
  const {
    customerInfo: rcCustomerInfo,
    isLoadingCustomerInfo: isLoadingRcCustomerInfo,
    isCustomerInfoFetched: isRcCustomerInfoFetched,
    customerInfoError: rcCustomerInfoError,
  } = useRevenueCat();
  const currentUserId = user?.userId ?? null;
  const prevUserIdRef = useRef<string | null>(null);
  const isSwitchingUserRef = useRef<boolean>(true);
  const hydratedUserIdRef = useRef<string | null>(null);

  const [studySources, setStudySources] = useState<StudySource[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [results, setResults] = useState<QuizResult[]>([]);
  const [subscription, setSubscription] = useState<Subscription>(createDefaultSubscription());
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const [snoozeCountToday, setSnoozeCountToday] = useState<number>(0);
  const [snoozeDateKey, setSnoozeDateKey] = useState<string>(dateKey(new Date()));

  const [streakCount, setStreakCount] = useState<number>(0);
  const [streakLastDateKey, setStreakLastDateKey] = useState<string | undefined>(
    undefined,
  );
  const [bannerAds, setBannerAds] = useState<BannerAd[]>([]);
  const [bannerAdsLoaded, setBannerAdsLoaded] = useState<boolean>(false);
  const [adEntitlements, setAdEntitlements] = useState<AdEntitlementResult>({
    hasSchoolAgeAds: false,
    hasCollegeCareersAds: false,
  });
  const [adEntitlementsLoaded, setAdEntitlementsLoaded] = useState<boolean>(false);
  const [appVersion, setAppVersion] = useState<AppVersion>("college");
  const [versionSubscriptions, setVersionSubscriptions] = useState<VersionSubscription[]>([]);
  const [hasSelectedPlan, setHasSelectedPlan] = useState<boolean>(false);
  const [freeAdsUsed, setFreeAdsUsed] = useState<number>(0);
  const [userAdReactionCounts, setUserAdReactionCounts] = useState<Record<string, number>>({});
  const [dailyReactionState, setDailyReactionState] = useState<DailyReactionState>(createDefaultDailyReactionState());

  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [hasCheckedRemoteSubscription, setHasCheckedRemoteSubscription] = useState<boolean>(false);

  const lastLocalSubscriptionUpdateRef = useRef<number>(0);

  const resetUserOwnedData = useCallback(() => {
    setStudySources([]);
    setQuizzes([]);
    setResults([]);
    setTransactions([]);
    setSubscription(createDefaultSubscription());
    setSnoozeCountToday(0);
    setSnoozeDateKey(dateKey(new Date()));
    setStreakCount(0);
    setStreakLastDateKey(undefined);
    setVersionSubscriptions([]);
    setHasSelectedPlan(false);
    setFreeAdsUsed(0);
    setUserAdReactionCounts({});
    setDailyReactionState(createDefaultDailyReactionState());
    setBannerAds([]);
    setBannerAdsLoaded(false);
    setAdEntitlements({ hasSchoolAgeAds: false, hasCollegeCareersAds: false });
    setAdEntitlementsLoaded(false);
  }, []);

  const persist = useCallback(async (next: PersistedData) => {
    try {
      const key = getUserStorageKey(currentUserId);
      console.log("[DataProvider] persisting data for key:", key);
      await AsyncStorage.setItem(key, JSON.stringify(next));
    } catch (e) {
      console.log("[DataProvider] persist error", e);
    }
  }, [currentUserId]);

  const snapshot = useCallback((): PersistedData => {
    return {
      studySources,
      quizzes,
      results,
      subscription,
      transactions,
      snoozeCountToday,
      snoozeDateKey,
      streakCount,
      streakLastDateKey,
      appVersion,
      versionSubscriptions,
      hasSelectedPlan,
      freeAdsUsed,
      userAdReactionCounts,
      dailyReactionState,
    };
  }, [
    quizzes,
    results,
    snoozeCountToday,
    snoozeDateKey,
    streakCount,
    streakLastDateKey,
    studySources,
    subscription,
    transactions,
    appVersion,
    versionSubscriptions,
    hasSelectedPlan,
    freeAdsUsed,
    userAdReactionCounts,
    dailyReactionState,
  ]);

  const hydrateFromStorage = useCallback(async (userId: string | null) => {
    const key = getUserStorageKey(userId);
    console.log("[DataProvider] hydrating data for key:", key);
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedData;
        setStudySources(parsed.studySources ?? []);
        setQuizzes((parsed.quizzes ?? []).map((quiz) => normalizeQuiz(quiz)));
        setResults(parsed.results ?? []);
        setSubscription(s => {
          const sub = parsed.subscription ?? s;
          const rawPlan = sub.plan as string;
          if (rawPlan && (rawPlan.includes("school_age_") || rawPlan.includes("college_years_") || rawPlan.includes("careers_"))) {
            const tier: SubscriptionTier = rawPlan.endsWith("_pro") ? "pro" : "starter";
            return { ...sub, plan: tier, tier };
          }
          if (!rawPlan) {
            return { ...sub, plan: sub.tier ?? "starter", tier: sub.tier ?? "starter" };
          }
          return sub;
        });
        setTransactions(parsed.transactions ?? []);
        setSnoozeCountToday(parsed.snoozeCountToday ?? 0);
        setSnoozeDateKey(parsed.snoozeDateKey ?? dateKey(new Date()));
        setStreakCount(parsed.streakCount ?? 0);
        setStreakLastDateKey(parsed.streakLastDateKey);
        setAppVersion(parsed.appVersion ?? "college");
        setVersionSubscriptions(parsed.versionSubscriptions ?? []);
        setHasSelectedPlan(parsed.hasSelectedPlan ?? false);
        setFreeAdsUsed(parsed.freeAdsUsed ?? 0);
        setUserAdReactionCounts(parsed.userAdReactionCounts ?? {});
        const today = dateKey(new Date());
        const persistedDaily = parsed.dailyReactionState;
        if (persistedDaily && persistedDaily.dateKey === today) {
          setDailyReactionState(persistedDaily);
        } else {
          setDailyReactionState({ dateKey: today, adIdsReactedTo: [], totalReactions: 0, bonusAwarded: false });
        }
      } else {
        resetUserOwnedData();
        setAppVersion("college");
      }
    } catch (e) {
      console.log("[DataProvider] hydrate error", e);
    }
  }, [resetUserOwnedData]);

  useEffect(() => {
    let isMounted = true;
    isSwitchingUserRef.current = true;
    resetUserOwnedData();
    void (async () => {
      await hydrateFromStorage(currentUserId);
      if (!isMounted) return;
      prevUserIdRef.current = currentUserId;
      hydratedUserIdRef.current = currentUserId;
      isSwitchingUserRef.current = false;
      setIsHydrated(true);
    })();
    return () => {
      isMounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    if (currentUserId === prevUserIdRef.current) return;
    let isMounted = true;
    console.log("[DataProvider] User changed from", prevUserIdRef.current, "to", currentUserId, "- reloading data");
    isSwitchingUserRef.current = true;
    hydratedUserIdRef.current = null;
    prevUserIdRef.current = currentUserId;
    setHasCheckedRemoteSubscription(false);
    resetUserOwnedData();
    void (async () => {
      await hydrateFromStorage(currentUserId);
      if (!isMounted) return;
      hydratedUserIdRef.current = currentUserId;
      isSwitchingUserRef.current = false;
    })();
    return () => {
      isMounted = false;
    };
  }, [currentUserId, isHydrated, hydrateFromStorage, resetUserOwnedData]);

  useEffect(() => {
    if (!isHydrated || !user?.registeredVersion) return;
    const normalizedVersion: AppVersion = user.registeredVersion === "school" ? "school" : "adult";
    if (appVersion === normalizedVersion) return;
    console.log("[DataProvider] Syncing appVersion from authenticated profile", normalizedVersion);
    setAppVersion(normalizedVersion);
  }, [appVersion, isHydrated, user?.registeredVersion]);

  useEffect(() => {
    if (!isHydrated || isSwitchingUserRef.current || hydratedUserIdRef.current !== currentUserId) {
      console.log("[DataProvider] persist skipped during user switch/hydration", {
        isHydrated,
        isSwitchingUser: isSwitchingUserRef.current,
        hydratedUserId: hydratedUserIdRef.current,
        currentUserId,
      });
      return;
    }
    void persist(snapshot());
  }, [currentUserId, isHydrated, persist, snapshot]);



  useEffect(() => {
    const dk = dateKey(new Date());
    if (dk !== snoozeDateKey) {
      setSnoozeDateKey(dk);
      setSnoozeCountToday(0);
    }
  }, [snoozeDateKey]);

  useEffect(() => {
    if (!isHydrated) return;
    const now = Date.now();

    if (subscription.status === "trial" && subscription.trialEndsAt) {
      const trialEnd = new Date(subscription.trialEndsAt).getTime();
      if (now >= trialEnd) {
        console.log("[DataProvider] Free trial expired, marking subscription expired");
        setSubscription((prev) => ({
          ...prev,
          status: "expired",
          isFreeTrial: false,
          trialEndsAt: undefined,
          renewalDate: undefined,
        }));
      }
    }

    if ((subscription.status === "cancelled" || subscription.status === "canceled") && getEffectiveSubscriptionStatus(subscription, now) === "expired") {
      console.log("[DataProvider] Cancelled subscription period ended, marking expired");
      setSubscription((prev) => ({
        ...prev,
        status: "expired",
        isFreeTrial: false,
      }));
    }
  }, [isHydrated, subscription]);

  // Derive authoritative access from RevenueCat + Supabase.
  // RC active entitlement must NOT be blocked by stale Supabase expiration.
  const subscriptionAccess = useMemo(
    () => deriveSubscriptionAccess(rcCustomerInfo, subscription, isRcCustomerInfoFetched),
    [rcCustomerInfo, subscription, isRcCustomerInfoFetched],
  );

  // Derive limits from the authoritative subscription access tier
  // (RC entitlement active => pro limits even if Supabase says expired)
  const plan = subscriptionAccess.activeTier;

  const limits = useMemo(() => {
    if (plan === "pro") {
      return {
        studySourcesPerMonth: Number.POSITIVE_INFINITY,
        quizzesPerMonth: Number.POSITIVE_INFINITY,
        schedules: Number.POSITIVE_INFINITY,
        snoozesPerDay: 10,
      };
    }
    return {
      studySourcesPerMonth: 25,
      quizzesPerMonth: 40,
      schedules: 3,
      snoozesPerDay: 2,
    };
  }, [plan]);

  const addStudySource = useCallback(
    async (input: Omit<StudySource, "id" | "createdAt">) => {
      if (!subscriptionAccess.hasAccess) {
        console.log("[DataProvider] addStudySource BLOCKED — hasAccess=false, effectiveStatus:", subscriptionAccess.effectiveStatus);
        throw new Error("Choose a plan to continue creating study sources.");
      }
      const next: StudySource = {
        id: randomId("src"),
        createdAt: nowISO(),
        ...input,
      };
      console.log("[DataProvider] addStudySource", next.id);
      setStudySources((prev) => [next, ...prev]);
      return next;
    },
    [subscriptionAccess],
  );

  const upsertQuiz = useCallback(async (quiz: Quiz) => {
    if (!subscriptionAccess.hasAccess) {
      console.log("[DataProvider] upsertQuiz BLOCKED — hasAccess=false, effectiveStatus:", subscriptionAccess.effectiveStatus);
      throw new Error("Choose a plan to continue creating quizzes.");
    }
    const normalizedQuiz = normalizeQuiz(quiz);
    console.log("[DataProvider] upsertQuiz", normalizedQuiz.id, "persona:", normalizedQuiz.persona);
    setQuizzes((prev) => {
      const idx = prev.findIndex((q) => q.id === normalizedQuiz.id);
      if (idx === -1) return [normalizedQuiz, ...prev];
      const copy = [...prev];
      copy[idx] = normalizedQuiz;
      return copy;
    });
  }, [subscriptionAccess]);

  const addResult = useCallback(
    async (r: Omit<QuizResult, "id" | "completedAt">) => {
      const next: QuizResult = {
        id: randomId("res"),
        completedAt: nowISO(),
        timeTakenSeconds: r.timeTakenSeconds,
        ...r,
      };
      console.log("[DataProvider] addResult", next);
      setResults((prev) => [next, ...prev]);

      const dk = dateKey(new Date());
      setStreakCount((prev) => {
        const last = streakLastDateKey;
        if (!last) {
          setStreakLastDateKey(dk);
          return 1;
        }
        if (last === dk) return prev;

        const lastDate = new Date(`${last}T00:00:00.000Z`);
        const todayDate = new Date(`${dk}T00:00:00.000Z`);
        const diffDays = Math.round(
          (todayDate.getTime() - lastDate.getTime()) / 86400000,
        );
        if (diffDays === 1) {
          setStreakLastDateKey(dk);
          return prev + 1;
        }
        setStreakLastDateKey(dk);
        return 1;
      });

      return next;
    },
    [streakLastDateKey],
  );

  const waitForSession = useCallback(async (maxAttempts = 5): Promise<boolean> => {
    for (let i = 0; i < maxAttempts; i++) {
      const session = await getSafeSession();
      if (session) {
        console.log("[DataProvider] waitForSession: session found on attempt", i + 1);
        return true;
      }
      console.log("[DataProvider] waitForSession: no session, attempt", i + 1, "of", maxAttempts);
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
    return false;
  }, []);

  const syncSubscriptionFromSupabase = useCallback(async (userId: string) => {
    try {
      console.log("[DataProvider] syncSubscriptionFromSupabase: START for userId:", userId);
      const hasSession = await waitForSession(8);
      if (!hasSession) {
        console.log("[DataProvider] syncSubscriptionFromSupabase: NO session after all retries");
        return false;
      }

      const { data, error } = await supabase
        .from("app_subscriptions")
        .select("plan, tier, status, renewal_date, cancelled_at, access_until, is_free_trial, trial_ends_at, trial_used, free_access")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        console.log("[DataProvider] syncSubscriptionFromSupabase error:", error.message, error.code, error.details, error.hint);
        if (isInvalidRefreshTokenError(error)) {
          console.log("[DataProvider] Invalid refresh token in syncSubscriptionFromSupabase, recovering");
          await handleRefreshTokenRecovery("syncSubscriptionFromSupabase: " + error.message);
        }
        return false;
      }

      if (!data) {
        console.log("[DataProvider] syncSubscriptionFromSupabase: no subscription found for userId:", userId);
        return false;
      }

      const row = data as SupabaseSubscriptionRecord;
      const hasFreeAccess = row.free_access === true;
      const normalizedTier: SubscriptionTier = hasFreeAccess || row.tier === "pro" || row.plan === "pro" ? "pro" : "starter";
      const normalizedStatus: SubscriptionStatus = hasFreeAccess
        ? "active"
        : row.status === "paused"
          ? "inactive"
          : row.status === "inactive" || row.status === "cancelled" || row.status === "canceled" || row.status === "expired" || row.status === "trial" || row.status === "trialing"
            ? row.status
            : "active";

      const sinceLocalUpdateMs = Date.now() - lastLocalSubscriptionUpdateRef.current;
      const recentLocalUpdate = sinceLocalUpdateMs < 30_000;
      const remoteWouldDowngrade = !hasFreeAccess && (normalizedStatus === "inactive" || normalizedStatus === "expired");

      // RevenueCat entitlement check: if RC currently reports an active
      // Pro/Starter entitlement, a stale Supabase "expired" must NOT
      // downgrade the client state. RC is the authoritative access gate.
      const rcHasPro = !!rcCustomerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro]
        || !!rcCustomerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual];
      const rcHasStarter = !!rcCustomerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.starter];
      const rcHasActiveEntitlement = rcHasPro || rcHasStarter;

      setSubscription((prev) => {
        const localHasAccess = prev.freeAccess === true || prev.status === "active" || prev.status === "trial";

        // Skip downgrade when: recent local update + local has access + remote wants to downgrade
        if (recentLocalUpdate && localHasAccess && remoteWouldDowngrade) {
          console.log("[DataProvider] syncSubscriptionFromSupabase: skipping stale remote downgrade after recent local update", {
            sinceLocalUpdateMs,
            localStatus: prev.status,
            remoteStatus: normalizedStatus,
          });
          return prev;
        }

        // Skip downgrade when: RevenueCat currently has an active entitlement
        // but Supabase says expired/inactive (stale webhook / missed renewal)
        if (rcHasActiveEntitlement && remoteWouldDowngrade) {
          console.log("[DataProvider] syncSubscriptionFromSupabase: RC entitlement active, ignoring stale Supabase downgrade", {
            rcHasPro,
            rcHasStarter,
            remoteStatus: normalizedStatus,
            remoteTier: normalizedTier,
          });
          // Preserve the existing local state (which should be active from RC)
          // but update the tier to match RC if Supabase tier is lower
          const rcTier = rcHasPro ? "pro" : "starter";
          if (prev.tier !== rcTier || prev.status !== "active") {
            return { ...prev, tier: rcTier, plan: rcTier, status: "active" };
          }
          return prev;
        }

        return {
          ...prev,
          plan: normalizedTier,
          tier: normalizedTier,
          status: normalizedStatus,
          renewalDate: row.renewal_date ?? undefined,
          cancelledAt: hasFreeAccess ? undefined : row.cancelled_at ?? undefined,
          accessUntil: hasFreeAccess ? undefined : row.access_until ?? undefined,
          isFreeTrial: hasFreeAccess ? false : row.is_free_trial ?? false,
          trialEndsAt: hasFreeAccess ? undefined : row.trial_ends_at ?? undefined,
          trialUsed: row.trial_used ?? prev.trialUsed ?? false,
          freeAccess: hasFreeAccess,
        };
      });

      console.log("[DataProvider] syncSubscriptionFromSupabase: applied subscription", {
        userId,
        tier: normalizedTier,
        status: normalizedStatus,
        freeAccess: hasFreeAccess,
      });
      return true;
    } catch (e) {
      console.log("[DataProvider] syncSubscriptionFromSupabase EXCEPTION:", e);
      if (isInvalidRefreshTokenError(e)) {
        await handleRefreshTokenRecovery("syncSubscriptionFromSupabase exception");
      }
      return false;
    }
  }, [waitForSession, rcCustomerInfo]);

  const saveSubscriptionToSupabase = useCallback(async (
    userId: string,
    tier: SubscriptionTier,
    status: string,
    renewalDate: string | null,
    registeredVersion?: AppVersion,
    _rcCustomerId?: string,
    isFreeTrial?: boolean,
    trialEndsAt?: string,
    extraFields?: Record<string, unknown>,
  ) => {
    try {
      const hasSession = await waitForSession();
      if (!hasSession) {
        console.log("[DataProvider] saveSubscriptionToSupabase: NO active session after retries, cannot write. userId:", userId);
        return false;
      }
      const authSession = await getSafeSession();
      console.log("[DataProvider] saveSubscriptionToSupabase: session active uid:", authSession?.user.id);

      const edition = registeredVersion ? appVersionToEdition(registeredVersion) : null;
      const rcProductId = REVENUECAT_PRODUCT_IDS[tier] ?? null;
      const sessionEmail = authSession?.user.email ?? null;
      const rawSessionDisplayName = authSession?.user.user_metadata?.display_name;
      const sessionDisplayName = typeof rawSessionDisplayName === "string" ? rawSessionDisplayName : null;
      const storedDisplayName = user?.userId === userId ? user.displayName : null;
      const storedEmail = user?.userId === userId ? user.email : null;
      const resolvedUserName = storedDisplayName ?? sessionDisplayName ?? sessionEmail?.split("@")[0] ?? null;
      const resolvedEmail = storedEmail ?? sessionEmail;
      console.log("[DataProvider] saveSubscriptionToSupabase START:", { userId, tier, status, edition, rcProductId, extraFields });

      const { data: existing, error: fetchErr } = await supabase
        .from("app_subscriptions")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();

      if (fetchErr) {
        console.log("[DataProvider] saveSubscriptionToSupabase fetch error:", fetchErr.message, fetchErr.details, fetchErr.hint, fetchErr.code);
      }

      const now = new Date().toISOString();

      const subscriptionPayload: Record<string, unknown> = {
        plan: tier,
        tier,
        status,
        renewal_date: renewalDate,
        edition,
        revenuecat_product_id: rcProductId,
        is_free_trial: isFreeTrial ?? false,
        trial_ends_at: trialEndsAt ?? null,
        trial_used: isFreeTrial ? true : undefined,
        ...(extraFields ?? {}),
        user_name: resolvedUserName,
        email: resolvedEmail,
      };

      Object.keys(subscriptionPayload).forEach((key) => {
        if (subscriptionPayload[key] === undefined) delete subscriptionPayload[key];
      });

      if (existing) {
        console.log("[DataProvider] saveSubscriptionToSupabase: updating existing subscription", existing.id);
        if (tier === "starter") {
          const { data: currentRow, error: currentRowError } = await supabase
            .from("app_subscriptions")
            .select("plan, tier, status, revenuecat_product_id, free_access")
            .eq("id", existing.id)
            .maybeSingle();

          if (currentRowError) {
            console.log("[DataProvider] saveSubscriptionToSupabase current row check error:", currentRowError.message, currentRowError.code);
          }

          const currentSubscription = currentRow as { plan?: string | null; tier?: string | null; status?: string | null; revenuecat_product_id?: string | null; free_access?: boolean | null } | null;
          const currentProductId = currentSubscription?.revenuecat_product_id?.toLowerCase() ?? "";
          const currentLooksPro = currentSubscription?.free_access === true || currentSubscription?.tier === "pro" || currentSubscription?.plan === "pro" || currentProductId.includes("pro");
          const nextLooksInactive = status === "inactive" || status === "cancelled" || status === "canceled" || status === "expired";

          if (currentLooksPro && !nextLooksInactive) {
            console.log("[DataProvider] saveSubscriptionToSupabase: preserving existing Pro subscription from Starter overwrite", {
              existingPlan: currentSubscription?.plan ?? null,
              existingTier: currentSubscription?.tier ?? null,
              existingStatus: currentSubscription?.status ?? null,
              attemptedStatus: status,
              rcProductId,
            });
            return true;
          }
        }
        const { data: updateData, error } = await supabase
          .from("app_subscriptions")
          .update(subscriptionPayload)
          .eq("id", existing.id)
          .select();

        if (error) {
          console.log("[DataProvider] saveSubscriptionToSupabase UPDATE ERROR:", error.message, error.details, error.hint, error.code);
          return false;
        } else {
          console.log("[DataProvider] saveSubscriptionToSupabase: updated successfully");
          return true;
        }
      } else {
        console.log("[DataProvider] saveSubscriptionToSupabase: inserting new subscription");
        const { data: insertData, error } = await supabase
          .from("app_subscriptions")
          .insert({
            user_id: userId,
            ...subscriptionPayload,
            max_devices: tier === "pro" ? 5 : 2,
            free_access: false,
            created_at: now,
          })
          .select();

        if (error) {
          console.log("[DataProvider] saveSubscriptionToSupabase INSERT ERROR:", error.message, error.details, error.hint, error.code);
          return false;
        } else {
          console.log("[DataProvider] saveSubscriptionToSupabase: inserted successfully");
          return true;
        }
      }
    } catch (e) {
      console.log("[DataProvider] saveSubscriptionToSupabase EXCEPTION:", e);
      return false;
    }
  }, [user, waitForSession]);

  const saveTransactionToSupabase = useCallback(async (
    userId: string,
    amountUsd: number,
    description: string,
    rcTransactionId?: string,
  ) => {
    try {
      const hasSession = await waitForSession();
      if (!hasSession) {
        console.log("[DataProvider] saveTransactionToSupabase: NO active session after retries, cannot write. userId:", userId);
        return false;
      }
      const authSession = await getSafeSession();
      console.log("[DataProvider] saveTransactionToSupabase: session active uid:", authSession?.user.id);

      const provider = Platform.OS === "ios" ? "apple" : Platform.OS === "android" ? "google" : "apple";
      const sessionEmail = authSession?.user.email ?? null;
      const rawSessionDisplayName = authSession?.user.user_metadata?.display_name;
      const sessionDisplayName = typeof rawSessionDisplayName === "string" ? rawSessionDisplayName : null;
      const storedDisplayName = user?.userId === userId ? user.displayName : null;
      const storedEmail = user?.userId === userId ? user.email : null;
      const resolvedUserName = storedDisplayName ?? sessionDisplayName ?? sessionEmail?.split("@")[0] ?? null;
      const resolvedEmail = storedEmail ?? sessionEmail;
      console.log("[DataProvider] saveTransactionToSupabase START:", { userId, amountUsd, description, rcTransactionId, provider });
      const now = new Date().toISOString();
      const { data: insertData, error } = await supabase
        .from("app_transactions")
        .insert({
          user_id: userId,
          user_name: resolvedUserName,
          email: resolvedEmail,
          amount_usd: amountUsd,
          description,
          provider,
          currency: "USD",
          created_at: now,
          ...(rcTransactionId ? { external_transaction_id: rcTransactionId } : {}),
        })
        .select();

      if (error) {
        console.log("[DataProvider] saveTransactionToSupabase ERROR:", error.message, error.details, error.hint, error.code);
        return false;
      } else {
        console.log("[DataProvider] saveTransactionToSupabase: success");
        return true;
      }
    } catch (e) {
      console.log("[DataProvider] saveTransactionToSupabase EXCEPTION:", e);
      return false;
    }
  }, [user, waitForSession]);

  const hasSyncedToSupabaseRef = useRef<boolean>(false);
  const [syncTrigger, setSyncTrigger] = useState<number>(0);

  const runSupabaseSync = useCallback(async (userId: string) => {
    try {
      console.log("[DataProvider] runSupabaseSync: START for userId:", userId);

      const hasSession = await waitForSession(8);
      if (!hasSession) {
        console.log("[DataProvider] runSupabaseSync: NO session after all retries");
        return false;
      }

      const activeSession = await getSafeSession();
      console.log("[DataProvider] runSupabaseSync: session active");

      const { data: existingSub, error: subErr } = await supabase
        .from("app_subscriptions")
        .select("id, plan, tier, status")
        .eq("user_id", userId)
        .maybeSingle();

      if (subErr) {
        console.log("[DataProvider] runSupabaseSync: subscription check error:", subErr.message, subErr.code, subErr.details, subErr.hint);
      }

      if (!existingSub && subscription.tier) {
        const canTrustLocalSubscription = rcCustomerInfoError ? hasFullSubscriptionAccess(subscription) : !hasFullSubscriptionAccess(subscription);
        if (!canTrustLocalSubscription) {
          console.log("[DataProvider] blocking subscription access because no active entitlement =", {
            reason: "not pushing cached active subscription to Supabase after successful RevenueCat check",
            localStatus: subscription.status,
            localTier: subscription.tier,
          });
        } else {
          console.log("[DataProvider] runSupabaseSync: no subscription in Supabase, pushing local data", {
            trustedBecauseRevenueCatErrored: !!rcCustomerInfoError,
          });
          const subResult = await saveSubscriptionToSupabase(
            userId,
            subscription.tier,
            subscription.status ?? "active",
            subscription.renewalDate ?? null,
            undefined, undefined,
            subscription.isFreeTrial,
            subscription.trialEndsAt,
            {
              paused_until: null,
              cancelled_at: subscription.cancelledAt ?? null,
              access_until: subscription.accessUntil ?? null,
              pre_pause_plan: null,
              pre_pause_tier: null,
              pause_start_date: null,
              pause_months: null,
              trial_used: subscription.trialUsed ?? false,
            },
          );
          console.log("[DataProvider] runSupabaseSync: subscription push result:", subResult);
        }
      } else if (existingSub) {
        console.log("[DataProvider] runSupabaseSync: subscription already exists in Supabase, id:", existingSub.id);
      }

      const { data: existingTxns, error: txnErr } = await supabase
        .from("app_transactions")
        .select("id")
        .eq("user_id", userId)
        .limit(1);

      if (txnErr) {
        console.log("[DataProvider] runSupabaseSync: transaction check error:", txnErr.message, txnErr.code, txnErr.details, txnErr.hint);
      }

      if ((!existingTxns || existingTxns.length === 0) && transactions.length > 0) {
        console.log("[DataProvider] runSupabaseSync: no transactions in Supabase, pushing", transactions.length, "local transactions");
        for (const txn of transactions) {
          const txnResult = await saveTransactionToSupabase(userId, txn.amountUsd, txn.description);
          console.log("[DataProvider] runSupabaseSync: transaction push result:", txnResult);
        }
      } else {
        console.log("[DataProvider] runSupabaseSync: transactions already in Supabase, count:", existingTxns?.length);
      }

      console.log("[DataProvider] runSupabaseSync: COMPLETE");
      return true;
    } catch (e) {
      console.log("[DataProvider] runSupabaseSync error:", e);
      return false;
    }
  }, [subscription, transactions, saveSubscriptionToSupabase, saveTransactionToSupabase, waitForSession, rcCustomerInfoError]);

  useEffect(() => {
    if (!isHydrated || !currentUserId) return;
    if (hasSyncedToSupabaseRef.current && syncTrigger === 0) return;

    hasSyncedToSupabaseRef.current = true;
    void runSupabaseSync(currentUserId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, currentUserId, syncTrigger]);

  useEffect(() => {
    if (!isHydrated || !currentUserId) return;
    void (async () => {
      try {
        await syncSubscriptionFromSupabase(currentUserId);
      } finally {
        setHasCheckedRemoteSubscription(true);
      }
    })();
  }, [currentUserId, isHydrated, syncTrigger, syncSubscriptionFromSupabase]);

  useEffect(() => {
    if (!isHydrated || !currentUserId) return;

    console.log("[DataProvider] Subscribing to subscription changes for user:", currentUserId);
    const channel = supabase
      .channel(`app-subscriptions-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_subscriptions",
          filter: `user_id=eq.${currentUserId}`,
        },
        (payload) => {
          console.log("[DataProvider] Realtime subscription change received:", payload.eventType);
          void syncSubscriptionFromSupabase(currentUserId);
        },
      )
      .subscribe((status) => {
        console.log("[DataProvider] Subscription realtime channel status:", status);
      });

    return () => {
      console.log("[DataProvider] Removing subscription realtime channel for user:", currentUserId);
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, isHydrated, syncSubscriptionFromSupabase]);

  useEffect(() => {
    if (!isHydrated || isAuthLoading || !currentUserId) return;

    const isInAuthGroup = segments[0] === "(auth)";
    const authScreen = segments[1];
    const isOnSubscriptionGate = isInAuthGroup && authScreen === "subscription-gate";
    const isOnOnboardingFlow = isInAuthGroup && authScreen !== "subscription-gate";

    if (isOnSubscriptionGate) return;

    if (isOnOnboardingFlow) {
      console.log("[DataProvider] paywall skipped: user is still in onboarding/auth flow");
      return;
    }

    if (subscription.freeAccess === true) {
      console.log("[DataProvider] paywall redirect skipped because free_access is true");
      return;
    }

    const cachedHasAccess = hasFullSubscriptionAccess(subscription);

    if (!hasCheckedRemoteSubscription) {
      if (cachedHasAccess) {
        console.log("[DataProvider] paywall deferred: trusting Supabase active subscription while RevenueCat reconnects");
      } else {
        console.log("[DataProvider] paywall redirect deferred: remote subscription not yet checked");
      }
      return;
    }

    if (isLoadingRcCustomerInfo || !isRcCustomerInfoFetched) {
      if (cachedHasAccess) {
        console.log("[DataProvider] paywall deferred: trusting Supabase active subscription while RevenueCat reconnects");
      } else {
        console.log("[DataProvider] paywall redirect deferred: RevenueCat customer info still loading");
      }
      return;
    }

    if (rcCustomerInfoError) {
      console.log("[DataProvider] paywall redirect deferred: RevenueCat customer info errored, trusting cached subscription state", {
        cachedHasAccess,
      });
      if (cachedHasAccess) return;
      console.log("[DataProvider] enforcing paywall redirect");
      router.replace("/(auth)/subscription-gate");
      return;
    }

    if (!rcCustomerInfo) {
      if (cachedHasAccess) {
        console.log("[DataProvider] paywall deferred: trusting Supabase active subscription while RevenueCat reconnects");
      } else {
        console.log("[DataProvider] paywall redirect deferred: RevenueCat customer info still null after fetch");
      }
      return;
    }

    const rcAppUserId = rcCustomerInfo.originalAppUserId ?? null;
    const rcInfoMatchesCurrentUser = rcAppUserId === currentUserId;
    if (!rcInfoMatchesCurrentUser) {
      console.log("[DataProvider] paywall deferred: RevenueCat customerInfo does not match current user", {
        rcAppUserId,
        currentUserId,
        isAnonymousRevenueCatUser: rcAppUserId?.startsWith("$RCAnonymousID:") === true,
      });
      if (cachedHasAccess) {
        console.log("[DataProvider] paywall deferred: trusting Supabase active subscription while RevenueCat reconnects");
      }
      return;
    }

    const activeEntitlements = rcCustomerInfo.entitlements?.active ?? {};
    const activeSubs = rcCustomerInfo.activeSubscriptions ?? [];
    const hasAnyActiveEntitlement = Object.keys(activeEntitlements).length > 0;
    console.log("[DataProvider] active RevenueCat entitlements only =", Object.keys(activeEntitlements));
    console.log("[DataProvider] activeSubscriptions ignored for access =", activeSubs);

    if (hasAnyActiveEntitlement) {
      console.log("[DataProvider] paywall redirect skipped because active entitlement exists");
      return;
    }

    console.log("[DataProvider] blocking subscription access because no active entitlement =", {
      activeSubscriptionsIgnored: activeSubs,
      localStatusIgnored: subscription.status,
      localTierIgnored: subscription.tier,
    });
    console.log("[DataProvider] paywall enforced: current RevenueCat user has no active entitlement");
    console.log("[DataProvider] enforcing paywall redirect");
    router.replace("/(auth)/subscription-gate");
  }, [currentUserId, isAuthLoading, isHydrated, segments, subscription, hasCheckedRemoteSubscription, rcCustomerInfo, isLoadingRcCustomerInfo, isRcCustomerInfoFetched, rcCustomerInfoError]);

  useEffect(() => {
    if (!isHydrated || !currentUserId || !rcCustomerInfo) return;

    const rcAppUserId = rcCustomerInfo.originalAppUserId ?? null;
    if (rcAppUserId !== currentUserId) {
      console.log("[DataProvider] paywall deferred: RevenueCat customerInfo does not match current user", {
        rcAppUserId,
        currentUserId,
        isAnonymousRevenueCatUser: rcAppUserId?.startsWith("$RCAnonymousID:") === true,
      });
      return;
    }

    const activeEntitlements = rcCustomerInfo.entitlements?.active ?? {};
    const activeSubs = rcCustomerInfo.activeSubscriptions ?? [];
    const hasProEntitlement =
      !!activeEntitlements[REVENUECAT_ENTITLEMENTS.pro] ||
      !!activeEntitlements[REVENUECAT_ENTITLEMENTS.pro_annual];
    const hasStarterEntitlement = !!activeEntitlements[REVENUECAT_ENTITLEMENTS.starter];
    const rcTier: SubscriptionTier | null = hasProEntitlement ? "pro" : hasStarterEntitlement ? "starter" : null;

    console.log("[DataProvider] active RevenueCat entitlements only =", Object.keys(activeEntitlements));
    console.log("[DataProvider] activeSubscriptions ignored for access =", activeSubs);

    if (!rcTier) {
      console.log("[DataProvider] blocking subscription access because no active entitlement =", {
        activeSubscriptionsIgnored: activeSubs,
      });
      return;
    }
    if (subscription.tier === rcTier && (subscription.status === "active" || subscription.status === "trial")) return;

    const entitlement = rcTier === "pro"
      ? activeEntitlements[REVENUECAT_ENTITLEMENTS.pro_annual] ?? activeEntitlements[REVENUECAT_ENTITLEMENTS.pro]
      : activeEntitlements[REVENUECAT_ENTITLEMENTS.starter];
    const expirationDate = entitlement?.expirationDate ?? null;

    console.log(
      "[DataProvider] RC indicates active subscription; updating local subscription",
      {
        userId: currentUserId,
        activeEntitlements: Object.keys(activeEntitlements),
        activeSubs,
        rcTier,
        currentTier: subscription.tier,
        currentStatus: subscription.status,
      },
    );

    lastLocalSubscriptionUpdateRef.current = Date.now();
    setSubscription((prev) => ({
      ...prev,
      plan: rcTier,
      tier: rcTier,
      status: "active",
      renewalDate: expirationDate ?? prev.renewalDate,
      cancelledAt: undefined,
      accessUntil: undefined,
      isFreeTrial: false,
      trialEndsAt: undefined,
    }));
    setHasSelectedPlan(true);

    void saveSubscriptionToSupabase(
      currentUserId,
      rcTier,
      "active",
      expirationDate ?? null,
      undefined,
      rcCustomerInfo.originalAppUserId ?? undefined,
      false,
      undefined,
      {
        paused_until: null,
        cancelled_at: null,
        access_until: null,
        cancel_at_period_end: false,
        pause_start_date: null,
        pause_months: null,
        pre_pause_plan: null,
        pre_pause_tier: null,
      },
    );
  }, [isHydrated, currentUserId, rcCustomerInfo, subscription.tier, subscription.status, saveSubscriptionToSupabase]);

  useEffect(() => {
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        console.log("[DataProvider] auth state changed:", event, "— triggering Supabase sync");
        setSyncTrigger((prev) => prev + 1);
      }
    });
    return () => {
      authSub.unsubscribe();
    };
  }, []);

  const setPlan = useCallback(async (
    tier: SubscriptionTier,
    source?: string,
    userId?: string,
    registeredVersion?: AppVersion,
    rcCustomerId?: string,
  ) => {
    // Subscription gate must call setPlan only after RevenueCat confirms the expected entitlement.
    // This method intentionally updates local/Supabase state and must never be used as a purchase bypass.
    console.log("[DataProvider] setPlan START:", { tier, source, userId, registeredVersion, rcCustomerId });
    const renewalDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString();

    let finalStatus: string = "active";
    let isNewProUser = false;
    let trialEndsAtValue: string | undefined;
    const isRevenueCatPurchase = source === "revenuecat";

    lastLocalSubscriptionUpdateRef.current = Date.now();
    setSubscription((prev) => {
      isNewProUser = tier === "pro" && !prev.trialUsed && !isRevenueCatPurchase;
      const trialEndsAt = isNewProUser
        ? new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString()
        : undefined;

      finalStatus = isNewProUser ? "trial" : "active";
      trialEndsAtValue = trialEndsAt;

      return {
        plan: tier,
        tier,
        status: isNewProUser ? "trial" : "active",
        renewalDate,
        cancelledAt: undefined,
        accessUntil: undefined,
        isFreeTrial: isNewProUser,
        trialEndsAt,
        trialUsed: isNewProUser ? true : prev.trialUsed,
      };
    });
    setHasSelectedPlan(true);

    let subSaved = false;
    let txnSaved = false;

    if (userId) {
      console.log("[DataProvider] setPlan: saving subscription to Supabase for userId:", userId);
      subSaved = await saveSubscriptionToSupabase(
        userId, tier, finalStatus, renewalDate, registeredVersion, rcCustomerId,
        isNewProUser, trialEndsAtValue,
        {
          paused_until: null,
          cancelled_at: null,
          access_until: null,
          pause_start_date: null,
          pause_months: null,
          pre_pause_plan: null,
          pre_pause_tier: null,
          free_access: false,
        },
      );
      console.log("[DataProvider] setPlan: subscription save result:", subSaved);
    } else {
      console.log("[DataProvider] setPlan: NO userId provided, skipping Supabase save");
    }

    if (source !== "enterprise") {
      const amount = tier === "pro" ? 5.99 : 2.99;
      const desc = tier === "pro" ? "Pro Upgrade" : "Starter Subscription";
      setTransactions((prev) => [
        {
          id: randomId("txn"),
          amountUsd: amount,
          createdAt: nowISO(),
          description: desc,
        },
        ...prev,
      ]);

      if (userId) {
        console.log("[DataProvider] setPlan: saving transaction to Supabase");
        txnSaved = await saveTransactionToSupabase(userId, amount, desc);
        console.log("[DataProvider] setPlan: transaction save result:", txnSaved);
      }
    }

    if (userId && (!subSaved || !txnSaved)) {
      console.log("[DataProvider] setPlan: some saves failed, scheduling retry sync");
      setTimeout(() => {
        setSyncTrigger((prev) => prev + 1);
      }, 3000);
    }

    console.log("[DataProvider] setPlan COMPLETE for tier:", tier);
  }, [saveSubscriptionToSupabase, saveTransactionToSupabase]);

  const cancelSubscription = useCallback(async () => {
    console.log("[DataProvider] cancelSubscription");
    const now = nowISO();
    const periodEnd = subscription.renewalDate ?? subscription.accessUntil ?? new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString();
    setSubscription((prev) => ({
      ...prev,
      status: "cancelled",
      cancelledAt: now,
      accessUntil: periodEnd,
      isFreeTrial: false,
    }));

    if (currentUserId) {
      console.log("[DataProvider] cancelSubscription: syncing immediate cancellation to Supabase");
      await saveSubscriptionToSupabase(
        currentUserId,
        subscription.tier,
        "cancelled",
        subscription.renewalDate ?? periodEnd,
        undefined, undefined, false, undefined,
        {
          cancelled_at: now,
          access_until: periodEnd,
          cancel_at_period_end: true,
          is_free_trial: false,
        },
      );
    }
  }, [currentUserId, saveSubscriptionToSupabase, subscription]);

  const cancelTrial = useCallback(async () => {
    console.log("[DataProvider] cancelTrial");
    setSubscription((prev) => ({
      ...prev,
      plan: "starter",
      tier: "starter",
      status: "active",
      isFreeTrial: false,
      trialEndsAt: undefined,
    }));

    if (currentUserId) {
      console.log("[DataProvider] cancelTrial: syncing to Supabase");
      await saveSubscriptionToSupabase(
        currentUserId,
        "starter",
        "active",
        null,
        undefined, undefined, false, undefined,
        {
          is_free_trial: false,
          trial_ends_at: null,
        },
      );
    }
  }, [currentUserId, saveSubscriptionToSupabase]);

  const getDueQuiz = useCallback(() => {
    const now = new Date();

    const eligible = quizzes
      .filter((q) => q.schedule.status === "active")
      .filter((q) => isQuizDueNow(q.schedule, now))
      .sort((a, b) => {
        const aLast = a.schedule.lastFiredAt
          ? new Date(a.schedule.lastFiredAt).getTime()
          : 0;
        const bLast = b.schedule.lastFiredAt
          ? new Date(b.schedule.lastFiredAt).getTime()
          : 0;
        return aLast - bLast;
      });

    return eligible[0] ?? null;
  }, [quizzes]);

  const markQuizFired = useCallback(async (quizId: string) => {
    setQuizzes((prev) =>
      prev.map((q) =>
        q.id === quizId
          ? {
              ...q,
              schedule: {
                ...q.schedule,
                lastFiredAt: nowISO(),
              },
            }
          : q,
      ),
    );
  }, []);

  const snoozeQuiz = useCallback(
    async (quizId: string, minutes: number) => {
      const max = limits.snoozesPerDay;
      if (snoozeCountToday >= max) {
        throw new Error(
          "No snoozes left today. Complete the quiz to keep using Study Bully.",
        );
      }
      setSnoozeCountToday((c) => c + 1);
      const until = new Date(Date.now() + minutes * 60000).toISOString();
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === quizId
            ? {
                ...q,
                schedule: {
                  ...q.schedule,
                  snoozedUntil: until,
                },
              }
            : q,
        ),
      );
    },
    [limits.snoozesPerDay, snoozeCountToday],
  );

  const updateScheduleStatus = useCallback(
    async (quizId: string, status: ScheduleStatus) => {
      if (!hasFullSubscriptionAccess(subscription)) {
        throw new Error("Choose a plan to continue scheduling quizzes.");
      }
      console.log("[DataProvider] updateScheduleStatus", quizId, status);
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === quizId
            ? {
                ...q,
                schedule: {
                  ...q.schedule,
                  status,
                  lastFiredAt: status === "stopped" ? undefined : q.schedule.lastFiredAt,
                },
              }
            : q,
        ),
      );
    },
    [subscription],
  );

  const updateQuizSchedule = useCallback(
    async (quizId: string, scheduleUpdate: Partial<QuizSchedule>) => {
      if (!hasFullSubscriptionAccess(subscription)) {
        throw new Error("Choose a plan to continue scheduling quizzes.");
      }
      console.log("[DataProvider] updateQuizSchedule", quizId, scheduleUpdate);
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === quizId
            ? {
                ...q,
                schedule: {
                  ...q.schedule,
                  ...scheduleUpdate,
                },
              }
            : q,
        ),
      );
    },
    [subscription],
  );

  const deleteQuiz = useCallback(
    async (quizId: string) => {
      console.log("[DataProvider] deleteQuiz", quizId);
      setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
    },
    [],
  );

  const loadBannerAds = useCallback(async () => {
    if (!currentUserId) {
      console.log("[DataProvider] loadBannerAds skipped: no authenticated user");
      setBannerAds([]);
      setBannerAdsLoaded(false);
      return;
    }

    try {
      console.log("[DataProvider] loadBannerAds from Supabase for user:", currentUserId);
      setBannerAdsLoaded(false);
      const today = new Date();
      const utcToday = getUtcDateKey(today);
      const localToday = getLocalDateKey(today);
      console.log("[DataProvider] loadBannerAds UTC today:", utcToday, "local today:", localToday);

      try {
        const syncCount = await syncBannerAdStatusesForTodayWindow(today);
        console.log("[DataProvider] syncBannerAdStatusesForTodayWindow updated", syncCount, "ads");
      } catch (syncErr) {
        console.log("[DataProvider] syncBannerAdStatusesForTodayWindow error (non-blocking):", syncErr);
      }

      let rows: BannerAdRow[] = [];

      try {
        rows = await fetchAllBannerAds();
        console.log("[DataProvider] fetchAllBannerAds returned", rows.length, "rows");
        if (rows.length > 0) {
          console.log("[DataProvider] fetchAllBannerAds sample rows:", rows.slice(0, 5).map(r => ({
            id: r.id, status: r.status, scheduled_date: r.scheduled_date,
            target_edition: r.target_edition, user_name: r.user_name,
          })));
        }
      } catch (fetchAllErr) {
        console.log("[DataProvider] fetchAllBannerAds error (will try fallbacks):", fetchAllErr);
      }

      if (rows.length === 0) {
        console.log("[DataProvider] fetchAllBannerAds returned 0 rows, trying fetchTodayAllAds fallback");
        try {
          const todayAllRows = await fetchTodayAllAds([localToday, utcToday]);
          console.log("[DataProvider] fetchTodayAllAds returned", todayAllRows.length, "rows");
          if (todayAllRows.length > 0) {
            rows = todayAllRows;
          }
        } catch (todayAllErr) {
          console.log("[DataProvider] fetchTodayAllAds error:", todayAllErr);
        }
      }

      if (rows.length === 0) {
        console.log("[DataProvider] Still 0 rows, trying fetchTodayActiveAds fallback");
        try {
          const activeRows = await fetchTodayActiveAds(localToday);
          console.log("[DataProvider] fetchTodayActiveAds (local) returned", activeRows.length, "rows");
          if (activeRows.length > 0) {
            rows = activeRows;
          } else if (utcToday !== localToday) {
            const activeRowsUtc = await fetchTodayActiveAds(utcToday);
            console.log("[DataProvider] fetchTodayActiveAds (utc) returned", activeRowsUtc.length, "rows");
            if (activeRowsUtc.length > 0) {
              rows = activeRowsUtc;
            }
          }
        } catch (activeErr) {
          console.log("[DataProvider] fetchTodayActiveAds error:", activeErr);
        }
      }

      if (rows.length === 0) {
        console.log("[DataProvider] WARNING: All banner ad fetch attempts returned 0 rows. Possible RLS issue.");
        console.log("[DataProvider] Please ensure the following SQL has been run in Supabase SQL Editor:");
        console.log("[DataProvider] CREATE POLICY banner_ads_anon_read ON public.banner_ads FOR SELECT TO anon USING (true);");
        console.log("[DataProvider] CREATE POLICY banner_ads_public_read ON public.banner_ads FOR SELECT TO authenticated USING (true);");
      }

      const adIds = rows.map((r) => r.id);
      let allReactions: Awaited<ReturnType<typeof fetchReactionsForAds>> = [];
      try {
        allReactions = adIds.length > 0 ? await fetchReactionsForAds(adIds) : [];
      } catch (reactErr) {
        console.log("[DataProvider] fetchReactionsForAds error (non-blocking):", reactErr);
      }

      const reactionsByAd = new Map<string, { emoji: string; count: number }[]>();
      for (const r of allReactions) {
        const existing = reactionsByAd.get(r.ad_id) ?? [];
        existing.push({ emoji: r.emoji, count: r.count });
        reactionsByAd.set(r.ad_id, existing);
      }

      const hydratedRows = await hydrateMissingBannerAdProfiles(rows);
      const ads = hydratedRows.map((row) => rowToBannerAd(row, reactionsByAd.get(row.id) ?? []));
      setBannerAds(ads);
      setBannerAdsLoaded(true);
      console.log("[DataProvider] loadBannerAds loaded", ads.length, "ads",
        "active:", ads.filter((ad) => ad.status === "active").length,
        "pending:", ads.filter((ad) => ad.status === "pending").length,
        "today(local):", ads.filter((ad) => ad.scheduledDate === localToday).length,
        "today(utc):", ads.filter((ad) => ad.scheduledDate === utcToday).length,
        "school:", ads.filter((ad) => ad.targetEdition === "school").length,
        "college:", ads.filter((ad) => ad.targetEdition === "college").length,
        "careers:", ads.filter((ad) => ad.targetEdition === "careers").length,
        "adult:", ads.filter((ad) => ad.targetEdition === "adult").length,
        "withProfileImage:", ads.filter((ad) => !!ad.userProfileImage).length);
    } catch (e) {
      console.log("[DataProvider] loadBannerAds error:", e);
      setBannerAdsLoaded(true);
    }
  }, [currentUserId]);

  const loadAdEntitlements = useCallback(async (userId: string) => {
    try {
      console.log("[DataProvider] loadAdEntitlements for user:", userId);
      const result = await checkAdEntitlements(userId);
      setAdEntitlements(result);
      setAdEntitlementsLoaded(true);
      console.log("[DataProvider] adEntitlements loaded:", JSON.stringify(result));
    } catch (e) {
      console.log("[DataProvider] loadAdEntitlements error:", e);
      setAdEntitlementsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!isHydrated) return;

    if (!currentUserId) {
      console.log("[DataProvider] banner ads reset: no authenticated user");
      setBannerAds([]);
      setBannerAdsLoaded(false);
      return;
    }

    void loadBannerAds();
  }, [currentUserId, isHydrated, loadBannerAds]);

  const getFreeAdRewardThreshold = useCallback((edition?: "school" | "college" | "careers"): number => {
    if (edition === "school") return 5;
    if (edition === "college" || edition === "careers") return 7;
    return 0;
  }, []);

  const getFreeAdsAvailable = useCallback((userId: string, edition?: "school" | "college" | "careers"): number => {
    const threshold = getFreeAdRewardThreshold(edition);
    if (threshold === 0) return 0;
    const totalPurchased = bannerAds.filter((ad) => ad.userId === userId).length;
    const paidCount = totalPurchased - freeAdsUsed;
    const freeAdsEarned = Math.floor(paidCount / threshold);
    const available = freeAdsEarned - freeAdsUsed;
    console.log("[DataProvider] getFreeAdsAvailable:", { totalPurchased, paidCount, freeAdsEarned, freeAdsUsed, available, threshold, edition });
    return Math.max(0, available);
  }, [bannerAds, freeAdsUsed, getFreeAdRewardThreshold]);

  const getNextFreeAdProgress = useCallback((userId: string, edition?: "school" | "college" | "careers"): { current: number; threshold: number } => {
    const threshold = getFreeAdRewardThreshold(edition);
    if (threshold === 0) return { current: 0, threshold: 0 };
    const totalAds = bannerAds.filter((ad) => ad.userId === userId).length;
    const current = totalAds % threshold;
    return { current, threshold };
  }, [bannerAds, getFreeAdRewardThreshold]);

  const useFreeAd = useCallback(() => {
    console.log("[DataProvider] useFreeAd: incrementing freeAdsUsed from", freeAdsUsed);
    setFreeAdsUsed((prev) => prev + 1);
  }, [freeAdsUsed]);

  const getUserReactionCountForAd = useCallback((adId: string): number => {
    return userAdReactionCounts[adId] ?? 0;
  }, [userAdReactionCounts]);

  const getCurrentDailyReactionState = useCallback((): DailyReactionState => {
    const today = dateKey(new Date());
    if (dailyReactionState.dateKey !== today) {
      return { dateKey: today, adIdsReactedTo: [], totalReactions: 0, bonusAwarded: false };
    }
    return dailyReactionState;
  }, [dailyReactionState]);

  const getDailyReactionStats = useCallback(() => {
    const state = getCurrentDailyReactionState();
    return {
      adsReactedToday: state.adIdsReactedTo.length,
      totalReactionsToday: state.totalReactions,
      maxAdsPerDay: DAILY_REACTION_LIMITS.adsPerDay,
      maxReactionsPerDay: DAILY_REACTION_LIMITS.reactionsPerDay,
      maxPerAd: DAILY_REACTION_LIMITS.perAd,
      bonusAwarded: state.bonusAwarded,
      bonusAmount: DAILY_REACTION_LIMITS.bonusBullyBucks,
    };
  }, [getCurrentDailyReactionState]);

  const getReactionLimitReason = useCallback((adId: string, edition?: "school" | "college" | "careers"): null | "max_per_ad" | "max_ads_today" | "max_reactions_today" => {
    if (edition !== "school") return null;
    const perAd = userAdReactionCounts[adId] ?? 0;
    if (perAd >= DAILY_REACTION_LIMITS.perAd) return "max_per_ad";
    const state = getCurrentDailyReactionState();
    if (state.totalReactions >= DAILY_REACTION_LIMITS.reactionsPerDay) return "max_reactions_today";
    const isNewAd = !state.adIdsReactedTo.includes(adId);
    if (isNewAd && state.adIdsReactedTo.length >= DAILY_REACTION_LIMITS.adsPerDay) return "max_ads_today";
    return null;
  }, [userAdReactionCounts, getCurrentDailyReactionState]);

  const canReactToAd = useCallback((adId: string, edition?: "school" | "college" | "careers"): boolean => {
    return getReactionLimitReason(adId, edition) === null;
  }, [getReactionLimitReason]);

  const addBannerAd = useCallback(
    async (input: Omit<BannerAd, "id" | "createdAt" | "status"> & { targetGradeLevel?: GradeLevel; targetEdition?: "school" | "college" | "careers" | "adult"; achievementText?: string; userProfileImage?: string; userName?: string; pricePerDay: number; isFreeReward?: boolean }) => {
      console.log("[DataProvider] addBannerAd to Supabase, userId:", input.userId, "date:", input.scheduledDate);
      console.log("[DataProvider] addBannerAd input:", JSON.stringify({
        userId: input.userId,
        imageUrl: input.imageUrl ? "(set)" : "(empty)",
        linkUrl: input.linkUrl,
        scheduledDate: input.scheduledDate,
        targetGradeLevel: input.targetGradeLevel,
        targetEdition: input.targetEdition,
        achievementText: input.achievementText,
        userName: input.userName,
        parentApprovalName: input.parentApprovalName,
      }));

      if (!input.userId || input.userId === "anonymous") {
        throw new Error("You must be logged in to purchase ad space.");
      }

      try {
        const row = await insertBannerAdDB({
          user_id: input.userId,
          image_url: input.imageUrl,
          link_url: input.linkUrl,
          scheduled_date: input.scheduledDate,
          status: "pending",
          target_grade_level: input.targetGradeLevel,
          target_edition: toBannerAdRowEdition(input.targetEdition),
          achievement_text: input.achievementText,
          user_profile_image: input.userProfileImage,
          user_name: input.userName,
          parent_approval_name: input.parentApprovalName,
          bully_bucks_cost: input.pricePerDay,
        });

        const newAd = rowToBannerAd(row, []);
        console.log("[DataProvider] addBannerAd success", newAd.id, "isFreeReward:", !!input.isFreeReward);
        setBannerAds((prev) => [newAd, ...prev]);

        if (input.isFreeReward) {
          console.log("[DataProvider] addBannerAd: free reward ad, incrementing freeAdsUsed");
          setFreeAdsUsed((prev) => prev + 1);
          const txnDesc = `Free Reward Ad - ${input.scheduledDate}`;
          setTransactions((prev) => [
            {
              id: randomId("txn"),
              amountUsd: 0,
              createdAt: nowISO(),
              description: txnDesc,
            },
            ...prev,
          ]);
          await saveTransactionToSupabase(input.userId, 0, txnDesc);
        } else {
          const txnDesc = `Ad Space - ${input.scheduledDate}`;
          setTransactions((prev) => [
            {
              id: randomId("txn"),
              amountUsd: input.pricePerDay,
              createdAt: nowISO(),
              description: txnDesc,
            },
            ...prev,
          ]);
          console.log("[DataProvider] addBannerAd: saving transaction to Supabase");
          await saveTransactionToSupabase(input.userId, input.pricePerDay, txnDesc);
        }

        return newAd;
      } catch (e) {
        console.log("[DataProvider] addBannerAd Supabase error:", e);
        throw e;
      }
    },
    [saveTransactionToSupabase],
  );

  const getTodayBannerAds = useCallback(() => {
    const todayKeys = getBannerAdTodayKeys();
    console.log("[DataProvider] getTodayBannerAds: todayKeys=", todayKeys, "total bannerAds=", bannerAds.length);

    const filtered = bannerAds.filter((ad) => {
      const matchesToday = todayKeys.includes(ad.scheduledDate);
      const isNotCompleted = ad.status !== "completed";
      const shouldShow = matchesToday && isNotCompleted;

      if (matchesToday || ad.status === "active") {
        console.log("[DataProvider] getTodayBannerAds candidate:", ad.id, "status=", ad.status, "date=", ad.scheduledDate, "edition=", ad.targetEdition, "matchesToday=", matchesToday, "shouldShow=", shouldShow);
      }
      return shouldShow;
    });

    console.log("[DataProvider] getTodayBannerAds returning", filtered.length, "ads");
    return filtered;
  }, [bannerAds]);

  const getAdCountForDate = useCallback(
    async (date: string) => {
      try {
        const count = await fetchAdCountForDate(date);
        return count;
      } catch (e) {
        console.log("[DataProvider] getAdCountForDate error, falling back to local:", e);
        return bannerAds.filter((ad) => ad.scheduledDate === date).length;
      }
    },
    [bannerAds],
  );

  const getUserBannerAds = useCallback(
    async (userId: string) => {
      try {
        const rows = await fetchBannerAdsByUser(userId);
        const adIds = rows.map((r) => r.id);
        const allReactions = await fetchReactionsForAds(adIds);
        const reactionsByAd = new Map<string, { emoji: string; count: number }[]>();
        for (const r of allReactions) {
          const existing = reactionsByAd.get(r.ad_id) ?? [];
          existing.push({ emoji: r.emoji, count: r.count });
          reactionsByAd.set(r.ad_id, existing);
        }
        const hydratedRows = await hydrateMissingBannerAdProfiles(rows);
        return hydratedRows.map((row) => rowToBannerAd(row, reactionsByAd.get(row.id) ?? []));
      } catch (e) {
        console.log("[DataProvider] getUserBannerAds error, falling back to local:", e);
        return bannerAds.filter((ad) => ad.userId === userId);
      }
    },
    [bannerAds],
  );

  const addReactionToAd = useCallback(
    async (adId: string, emoji: string): Promise<{ bonusEarned: boolean; bonusAmount: number }> => {
      console.log("[DataProvider] addReactionToAd", adId, emoji);
      setUserAdReactionCounts((prev) => ({
        ...prev,
        [adId]: (prev[adId] ?? 0) + 1,
      }));

      let bonusEarned = false;
      setDailyReactionState((prev) => {
        const today = dateKey(new Date());
        const base = prev.dateKey === today
          ? prev
          : { dateKey: today, adIdsReactedTo: [], totalReactions: 0, bonusAwarded: false };
        const adIds = base.adIdsReactedTo.includes(adId)
          ? base.adIdsReactedTo
          : [...base.adIdsReactedTo, adId];
        const totalReactions = base.totalReactions + 1;
        const shouldAwardBonus = !base.bonusAwarded && totalReactions >= DAILY_REACTION_LIMITS.reactionsPerDay;
        if (shouldAwardBonus) bonusEarned = true;
        return {
          dateKey: today,
          adIdsReactedTo: adIds,
          totalReactions,
          bonusAwarded: base.bonusAwarded || shouldAwardBonus,
        };
      });
      setBannerAds((prev) =>
        prev.map((ad) => {
          if (ad.id !== adId) return ad;
          const reactions = ad.reactions ?? [];
          const existing = reactions.find((r) => r.emoji === emoji);
          if (existing) {
            return {
              ...ad,
              reactions: reactions.map((r) =>
                r.emoji === emoji ? { ...r, count: r.count + 1 } : r
              ),
            };
          }
          return {
            ...ad,
            reactions: [...reactions, { emoji, count: 1 }],
          };
        })
      );

      try {
        await upsertReaction(adId, emoji);
        console.log("[DataProvider] addReactionToAd Supabase success");
      } catch (e) {
        console.log("[DataProvider] addReactionToAd Supabase error:", e);
      }

      return { bonusEarned, bonusAmount: DAILY_REACTION_LIMITS.bonusBullyBucks };
    },
    []
  );

  const refreshBannerAds = useCallback(async () => {
    await loadBannerAds();
  }, [loadBannerAds]);

  const hasVersionAccess = useCallback(
    (version: AppVersion, userRegisteredVersion?: AppVersion) => {
      if (userRegisteredVersion === version) {
        return true;
      }
      const sub = versionSubscriptions.find((s) => s.version === version);
      if (!sub) return false;
      if (sub.status !== "active") return false;
      if (sub.expiresAt && new Date(sub.expiresAt) < new Date()) return false;
      return true;
    },
    [versionSubscriptions],
  );

  const subscribeToVersion = useCallback(
    async (version: AppVersion) => {
      console.log("[DataProvider] subscribeToVersion", version);
      const existing = versionSubscriptions.find((s) => s.version === version);
      const now = nowISO();
      const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString();
      
      if (existing) {
        setVersionSubscriptions((prev) =>
          prev.map((s) =>
            s.version === version
              ? { ...s, status: "active" as const, subscribedAt: now, expiresAt }
              : s
          )
        );
      } else {
        setVersionSubscriptions((prev) => [
          ...prev,
          { version, status: "active" as const, subscribedAt: now, expiresAt },
        ]);
      }

      const versionTxnDesc = `${version.charAt(0).toUpperCase() + version.slice(1)} Edition Subscription`;
      setTransactions((prev) => [
        {
          id: randomId("txn"),
          amountUsd: 5.99,
          createdAt: now,
          description: versionTxnDesc,
        },
        ...prev,
      ]);

      if (currentUserId) {
        console.log("[DataProvider] subscribeToVersion: saving transaction to Supabase");
        await saveTransactionToSupabase(currentUserId, 5.99, versionTxnDesc);
      }
    },
    [versionSubscriptions, currentUserId, saveTransactionToSupabase],
  );

  const addTransaction = useCallback(
    async (input: { amountUsd: number; description: string; rcTransactionId?: string; bullyBucks?: number }) => {
      console.log("[DataProvider] addTransaction", input);
      const newTxn: Transaction = {
        id: randomId("txn"),
        amountUsd: input.amountUsd,
        createdAt: nowISO(),
        description: input.description,
        bullyBucks: input.bullyBucks,
      };
      setTransactions((prev) => [newTxn, ...prev]);
      if (currentUserId && input.amountUsd > 0) {
        await saveTransactionToSupabase(currentUserId, input.amountUsd, input.description, input.rcTransactionId);
      }
      return newTxn;
    },
    [currentUserId, saveTransactionToSupabase],
  );

  const cancelVersionSubscription = useCallback(
    async (version: AppVersion) => {
      console.log("[DataProvider] cancelVersionSubscription", version);
      setVersionSubscriptions((prev) =>
        prev.map((s) =>
          s.version === version ? { ...s, status: "inactive" as const } : s
        )
      );
    },
    [],
  );

  const getVersionSubscription = useCallback(
    (version: AppVersion) => {
      return versionSubscriptions.find((s) => s.version === version) ?? null;
    },
    [versionSubscriptions],
  );

  const rcHasActiveEntitlement = useMemo(() => {
    if (!rcCustomerInfo) return false;
    const active = rcCustomerInfo.entitlements?.active ?? {};
    return Object.keys(active).length > 0;
  }, [rcCustomerInfo]);

  // Centralized subscription loading state. UNKNOWN until auth + remote +
  // RevenueCat customer info have all settled at least once.
  const isSubscriptionLoading: boolean =
    !isHydrated ||
    !currentUserId
      ? !isHydrated
      : !hasCheckedRemoteSubscription || isLoadingRcCustomerInfo || !isRcCustomerInfoFetched;

  // hasActiveSubscription is null while UNKNOWN to prevent paywall flashes.
  const hasActiveSubscription: boolean | null = useMemo(() => {
    if (isSubscriptionLoading) return null;
    if (subscription.freeAccess === true) return true;
    if (rcHasActiveEntitlement) return true;
    if (rcCustomerInfoError) {
      // Network error: trust cached local/remote subscription state.
      return hasFullSubscriptionAccess(subscription);
    }
    return false;
  }, [isSubscriptionLoading, subscription, rcHasActiveEntitlement, rcCustomerInfoError]);

  useEffect(() => {
    console.log("[DataProvider] subscription state", {
      isSubscriptionLoading,
      hasActiveSubscription,
      rcHasActiveEntitlement,
      localStatus: subscription.status,
      localTier: subscription.tier,
      freeAccess: subscription.freeAccess,
      rcError: rcCustomerInfoError ? String(rcCustomerInfoError.message ?? rcCustomerInfoError) : null,
    });
  }, [isSubscriptionLoading, hasActiveSubscription, rcHasActiveEntitlement, subscription.status, subscription.tier, subscription.freeAccess, rcCustomerInfoError]);

  return useMemo(() => ({
    isHydrated,
    hasCheckedRemoteSubscription,
    isSubscriptionLoading,
    hasActiveSubscription,
    studySources,
    quizzes,
    results,
    subscription,
    subscriptionAccess,
    transactions,
    limits,
    snoozeCountToday,
    streakCount,

    addStudySource,
    upsertQuiz,
    addResult,
    setPlan,
    syncSubscriptionFromSupabase,

    getDueQuiz,
    markQuizFired,
    snoozeQuiz,
    updateScheduleStatus,
    updateQuizSchedule,

    bannerAds,
    bannerAdsLoaded,
    addBannerAd,
    getTodayBannerAds,
    getAdCountForDate,
    getUserBannerAds,
    refreshBannerAds,

    getFreeAdsAvailable,
    getNextFreeAdProgress,
    useFreeAd,
    getUserReactionCountForAd,
    canReactToAd,
    getReactionLimitReason,
    getDailyReactionStats,
    freeAdsUsed,

    adEntitlements,
    adEntitlementsLoaded,
    loadAdEntitlements,

    cancelSubscription,
    cancelTrial,

    appVersion,
    setAppVersion,

    versionSubscriptions,
    hasVersionAccess,
    subscribeToVersion,
    cancelVersionSubscription,
    getVersionSubscription,

    addReactionToAd,

    deleteQuiz,

    addTransaction,

    hasSelectedPlan,
    setHasSelectedPlan,
  }), [
    isHydrated, hasCheckedRemoteSubscription, isSubscriptionLoading, hasActiveSubscription, studySources, quizzes, results, subscription, subscriptionAccess, transactions,
    limits, snoozeCountToday, streakCount, addStudySource, upsertQuiz,
    addResult, setPlan, syncSubscriptionFromSupabase, getDueQuiz, markQuizFired, snoozeQuiz,
    updateScheduleStatus, updateQuizSchedule, bannerAds, bannerAdsLoaded,
    addBannerAd, getTodayBannerAds, getAdCountForDate, getUserBannerAds,
    refreshBannerAds, getFreeAdsAvailable, getNextFreeAdProgress, useFreeAd,
    getUserReactionCountForAd, canReactToAd, getReactionLimitReason, getDailyReactionStats, freeAdsUsed,
    adEntitlements, adEntitlementsLoaded, loadAdEntitlements,
    cancelSubscription, cancelTrial, appVersion, setAppVersion,
    versionSubscriptions, hasVersionAccess, subscribeToVersion,
    cancelVersionSubscription, getVersionSubscription, addReactionToAd,
    deleteQuiz, hasSelectedPlan, addTransaction,
  ]);
});
