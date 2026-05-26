import createContextHook from "@nkzw/create-context-hook";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter, useSegments } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { clearStoredAuthSession, getSafeSession, handleRefreshTokenRecovery, isInvalidRefreshTokenError, safeSignOut, supabase } from "@/lib/supabase";
import { signInWithOAuthProvider, type OAuthProvider } from "@/lib/oauth";
import { trpcClient } from "@/lib/trpc";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";

export type UserRole = "Pupil" | "Student" | "Professional" | "Adult";

export type AppVersionType = "school" | "college" | "careers" | "adult";

export type PathClassification = "Middle School" | "High School" | "College Student" | "Professional";

export type GradeLevel = "elementary" | "middle" | "high";

export type CollegeClassification = "Freshman" | "Sophomore" | "Junior" | "Senior" | "Graduate Student";
export type DegreeType = "Certificate" | "Associate" | "Bachelor's" | "Master's" | "Doctoral";
export type CareerLevel = "Entry" | "Mid" | "Senior";
export type WorkArrangement = "Remote" | "On-Site" | "Hybrid";

export type UserProfile = {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
  registeredVersion: AppVersionType;
  avatarUrl?: string;
  firstName?: string;
  lastName?: string;
  collegeName?: string;
  major?: string;
  gradYear?: string;
  timezone?: string;
  gradeLevel?: GradeLevel;
  childAge?: string;
  parentName?: string;
  age?: string;
  extracurriculars?: string;
  parentEmail?: string;
  parentalConsent?: boolean;
  parentEmailVerified?: boolean;
  dateOfBirth?: string;
  employer?: string;
  position?: string;
  yearsActive?: string;
  enterpriseId?: string;
  classification?: CollegeClassification;
  pathClassification?: PathClassification;
  degreeType?: DegreeType;
  minor?: string;
  currentGPA?: string;
  careerLevel?: CareerLevel;
  workArrangement?: WorkArrangement;
  gradeLevelOverride?: GradeLevel;
};

type AuthState = {
  user: UserProfile | null;
  session: Session | null;
  isHydrated: boolean;
  isAuthLoading: boolean;
  signInWithEmailPassword: (params: {
    email: string;
    password: string;
    version: AppVersionType;
  }) => Promise<void>;
  signUpWithEmailPassword: (params: {
    email: string;
    password: string;
    version: AppVersionType;
  }) => Promise<Session | null>;
  sendMagicLink: (params: { email: string }) => Promise<void>;
  signInWithOAuth: (params: { provider: OAuthProvider; version: AppVersionType }) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  saveProfilePatchToSupabase: (patch: Partial<UserProfile>) => Promise<void>;
  saveProfileToSupabase: () => Promise<void>;
  getRoleForVersion: (version: AppVersionType) => UserRole;
  sendParentVerificationOtp: (parentEmail: string) => Promise<void>;
  verifyParentOtp: (parentEmail: string, code: string) => Promise<void>;
  restoreUserFromCurrentSession: () => Promise<UserProfile | null>;
};

function getRoleForVersion(version: AppVersionType): UserRole {
  switch (version) {
    case "school":
      return "Pupil";
    case "college":
      return "Student";
    case "careers":
      return "Professional";
    case "adult":
      return "Adult";
  }
}

const SCHOOL_AGE_MAX = 19;

function calculateAgeFromDOB(dob: string): number {
  const birthDate = new Date(dob);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

export function isSchoolAgeExpired(user: UserProfile | null): boolean {
  if (!user) return false;
  if (user.registeredVersion !== "school") return false;
  if (!user.dateOfBirth) return false;
  const currentAge = calculateAgeFromDOB(user.dateOfBirth);
  return currentAge > SCHOOL_AGE_MAX;
}

const PROFILE_STORAGE_KEY = "sb_profile_v2";
const PARENT_VERIFICATION_DEBOUNCE_MS = 3000;

type SubscriptionAccessCheck = {
  status: "active" | "trial" | "trialing" | "paused" | "cancelled" | "canceled" | "expired" | "inactive" | "missing";
  subscriptionId?: string;
  prePausePlan?: string | null;
  prePauseTier?: string | null;
};

function profileToSupabaseRow(profile: UserProfile): Record<string, unknown> {
  return {
    id: profile.userId,
    email: profile.email,
    display_name: profile.displayName,
    role: profile.role,
    registered_version: profile.registeredVersion,
    avatar_url: profile.avatarUrl ?? null,
    first_name: profile.firstName ?? null,
    last_name: profile.lastName ?? null,
    college_name: profile.collegeName ?? null,
    major: profile.major ?? null,
    minor: profile.minor ?? null,
    grad_year: profile.gradYear ?? null,
    timezone: profile.timezone ?? null,
    grade_level: profile.gradeLevel ?? null,
    grade_level_override: profile.gradeLevelOverride ?? null,
    child_age: profile.childAge ?? null,
    parent_name: profile.parentName ?? null,
    age: profile.age ?? null,
    extracurriculars: profile.extracurriculars ?? null,
    parent_email: profile.parentEmail ?? null,
    parental_consent: profile.parentalConsent ?? null,
    parent_email_verified: profile.parentEmailVerified ?? null,
    date_of_birth: profile.dateOfBirth ?? null,
    employer: profile.employer ?? null,
    position: profile.position ?? null,
    years_active: profile.yearsActive ?? null,
    enterprise_id: profile.enterpriseId ?? null,
    classification: profile.classification ?? null,
    path_classification: profile.pathClassification ?? null,
    degree_type: profile.degreeType ?? null,
    current_gpa: profile.currentGPA ?? null,
    career_level: profile.careerLevel ?? null,
    work_arrangement: profile.workArrangement ?? null,
  };
}

function supabaseRowToProfile(row: Record<string, unknown>): Partial<UserProfile> {
  const registeredVersion = (row.registered_version as AppVersionType) ?? "college";
  return {
    userId: row.id as string,
    email: row.email as string,
    displayName: (row.display_name as string) ?? "",
    role: (row.role as UserRole) ?? "Student",
    registeredVersion,
    avatarUrl: (row.avatar_url as string) ?? undefined,
    firstName: (row.first_name as string) ?? undefined,
    lastName: (row.last_name as string) ?? undefined,
    collegeName: (row.college_name as string) ?? undefined,
    major: (row.major as string) ?? undefined,
    minor: (row.minor as string) ?? undefined,
    gradYear: (row.grad_year as string) ?? undefined,
    timezone: (row.timezone as string) ?? undefined,
    gradeLevel: (row.grade_level as GradeLevel) ?? undefined,
    gradeLevelOverride: (row.grade_level_override as GradeLevel) ?? undefined,
    childAge: (row.child_age as string) ?? undefined,
    parentName: (row.parent_name as string) ?? undefined,
    age: (row.age as string) ?? undefined,
    extracurriculars: (row.extracurriculars as string) ?? undefined,
    parentEmail: (row.parent_email as string) ?? undefined,
    parentalConsent: (row.parental_consent as boolean) ?? undefined,
    parentEmailVerified: (row.parent_email_verified as boolean) ?? undefined,
    dateOfBirth: (row.date_of_birth as string) ?? undefined,
    employer: (row.employer as string) ?? undefined,
    position: (row.position as string) ?? undefined,
    yearsActive: (row.years_active as string) ?? undefined,
    enterpriseId: (row.enterprise_id as string) ?? undefined,
    classification: (row.classification as CollegeClassification) ?? undefined,
    pathClassification: (row.path_classification as PathClassification) ?? undefined,
    degreeType: (row.degree_type as DegreeType) ?? undefined,
    currentGPA: (row.current_gpa as string) ?? undefined,
    careerLevel: (row.career_level as CareerLevel) ?? undefined,
    workArrangement: (row.work_arrangement as WorkArrangement) ?? undefined,
  };
}

export const [AuthProvider, useAuth] = createContextHook<AuthState>(() => {
  const router = useRouter();
  const segments = useSegments();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const signInInFlightRef = useRef<boolean>(false);
  const onboardingRedirectInFlightRef = useRef<boolean>(false);
  const initStartedRef = useRef<boolean>(false);
  // Tracks the most recent successful sign-in. Used to ignore spurious
  // SIGNED_OUT / null-session events that fire from background Supabase
  // refresh-token recovery calls right after the user signs in. Without
  // this, any transient auth blip after login wipes the user and forces
  // them back to the welcome screen — creating a sign-in loop.
  const lastSignedInAtRef = useRef<number>(0);
  // Recovery lock — prevents re-entrant clears when multiple sources
  // emit SIGNED_OUT in quick succession.
  const isClearingAuthRef = useRef<boolean>(false);


  const persistProfile = useCallback(async (nextUser: UserProfile | null) => {
    try {
      await AsyncStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify({ user: nextUser }),
      );
    } catch (e) {
      console.log("[AuthProvider] persist profile error", e);
    }
  }, []);

  const loadProfile = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const raw = await AsyncStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { user: UserProfile | null };
        return parsed.user ?? null;
      }
    } catch (e) {
      console.log("[AuthProvider] load profile error", e);
    }
    return null;
  }, []);

  const fetchSubscriptionAccess = useCallback(async (userId: string): Promise<SubscriptionAccessCheck> => {
    try {
      console.log("[AuthProvider] fetchSubscriptionAccess for", userId);
      const { data, error } = await supabase
        .from("app_subscriptions")
        .select("id, status, free_access, pre_pause_plan, pre_pause_tier, renewal_date, access_until, paused_until")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        console.log("[AuthProvider] fetchSubscriptionAccess error:", error.message, error.code);
        return { status: "missing" };
      }

      if (!data) {
        console.log("[AuthProvider] fetchSubscriptionAccess: no subscription row");
        return { status: "missing" };
      }

      const row = data as { id: string; status: string | null; free_access: boolean | null; pre_pause_plan: string | null; pre_pause_tier: string | null; renewal_date?: string | null; access_until?: string | null; paused_until?: string | null };
      if (row.free_access === true) {
        return { status: "active", subscriptionId: row.id, prePausePlan: row.pre_pause_plan, prePauseTier: row.pre_pause_tier };
      }

      let status = row.status === "active" || row.status === "trial" || row.status === "trialing" || row.status === "cancelled" || row.status === "canceled" || row.status === "expired" || row.status === "inactive"
        ? row.status
        : row.status === "paused"
          ? "inactive"
          : "inactive";

      if (status === "cancelled" || status === "canceled") {
        const periodEnd = row.access_until ?? row.renewal_date ?? null;
        const periodEndMs = periodEnd ? new Date(periodEnd).getTime() : 0;
        status = periodEndMs > 0 && Date.now() <= periodEndMs ? "cancelled" : "expired";
      }

      return {
        status,
        subscriptionId: row.id,
        prePausePlan: row.pre_pause_plan,
        prePauseTier: row.pre_pause_tier,
      };
    } catch (e) {
      console.log("[AuthProvider] fetchSubscriptionAccess exception:", e);
      return { status: "missing" };
    }
  }, []);

  const enforceSubscriptionAccessAfterLogin = useCallback(async (userId: string): Promise<void> => {
    // Subscription gating is handled centrally by DataProvider's paywall effect
    // once auth, profile, RevenueCat customer info, and Supabase subscription
    // sync have all settled. This avoids racing redirects right after login.
    const access = await fetchSubscriptionAccess(userId);
    console.log("[AuthProvider] enforceSubscriptionAccessAfterLogin (no redirect):", access.status);
  }, [fetchSubscriptionAccess]);

  const fetchProfileFromSupabase = useCallback(async (userId: string): Promise<Partial<UserProfile> | null> => {
    try {
      console.log("[AuthProvider] fetchProfileFromSupabase for", userId);
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (error) {
        console.log("[AuthProvider] fetchProfileFromSupabase error:", error.message);
        return null;
      }

      if (data) {
        console.log("[AuthProvider] fetchProfileFromSupabase success, got profile from Supabase");
        return supabaseRowToProfile(data as Record<string, unknown>);
      }
    } catch (e) {
      console.log("[AuthProvider] fetchProfileFromSupabase exception:", e);
    }
    return null;
  }, []);

  const buildProfileFromSession = useCallback(
    (sess: Session, existingProfile: UserProfile | null, version?: AppVersionType): UserProfile => {
      const supabaseUser = sess.user;
      const email = supabaseUser.email ?? "";
      const ver = version ?? existingProfile?.registeredVersion ?? "college";
      return {
        userId: supabaseUser.id,
        email,
        displayName: existingProfile?.displayName ?? supabaseUser.user_metadata?.display_name ?? email.split("@")[0] ?? "User",
        role: existingProfile?.role ?? getRoleForVersion(ver),
        registeredVersion: ver,

        avatarUrl: existingProfile?.avatarUrl,
        firstName: existingProfile?.firstName,
        lastName: existingProfile?.lastName,
        collegeName: existingProfile?.collegeName,
        major: existingProfile?.major,
        gradYear: existingProfile?.gradYear,
        timezone: existingProfile?.timezone,
        gradeLevel: existingProfile?.gradeLevel,
        childAge: existingProfile?.childAge,
        parentName: existingProfile?.parentName,
        age: existingProfile?.age,
        extracurriculars: existingProfile?.extracurriculars,
        parentEmail: existingProfile?.parentEmail,
        parentalConsent: existingProfile?.parentalConsent,
        parentEmailVerified: existingProfile?.parentEmailVerified,
        dateOfBirth: existingProfile?.dateOfBirth,
        employer: existingProfile?.employer,
        position: existingProfile?.position,
        yearsActive: existingProfile?.yearsActive,
        enterpriseId: existingProfile?.enterpriseId,
        classification: existingProfile?.classification,
        pathClassification: existingProfile?.pathClassification,
        degreeType: existingProfile?.degreeType,
        minor: existingProfile?.minor,
        currentGPA: existingProfile?.currentGPA,
        careerLevel: existingProfile?.careerLevel,
        workArrangement: existingProfile?.workArrangement,
        gradeLevelOverride: existingProfile?.gradeLevelOverride,
      };
    },
    [],
  );

  useEffect(() => {
    let isMounted = true;
    if (initStartedRef.current) {
      console.log("[AuthProvider] init already started, skipping duplicate");
      return;
    }
    initStartedRef.current = true;

    const INIT_TIMEOUT_MS = 12000;
    const initTimeout = setTimeout(() => {
      if (isMounted && !isHydrated) {
        console.log("[AuthProvider] init timeout reached, marking hydrated to unblock UI");
        setIsHydrated(true);
      }
    }, INIT_TIMEOUT_MS);

    const initAuth = async () => {
      try {
        const currentSession = await getSafeSession();
        console.log("[AuthProvider] initial session:", currentSession?.user?.email ?? "none");

        if (!isMounted) return;

        if (currentSession) {
          setSession(currentSession);
          const supabaseProfile = await fetchProfileFromSupabase(currentSession.user.id);
          const storedProfile = await loadProfile();
          const mergedExisting = supabaseProfile
            ? { ...storedProfile, ...supabaseProfile } as UserProfile
            : storedProfile;
          const profile = buildProfileFromSession(currentSession, mergedExisting);
          setUser(profile);
          await persistProfile(profile);
        } else {
          setSession(null);
          setUser(null);
        }
      } catch (e) {
        console.log("[AuthProvider] init error", e);
        if (isInvalidRefreshTokenError(e)) {
          console.log("[AuthProvider] Invalid refresh token during init, clearing session");
          await clearStoredAuthSession("Invalid refresh token during init");
          if (isMounted) {
            setUser(null);
            setSession(null);
          }
        }
      } finally {
        if (isMounted) setIsHydrated(true);
        clearTimeout(initTimeout);
      }
    };

    void initAuth();

    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, newSession: Session | null) => {
        console.log("[AuthProvider] auth state change:", event, newSession?.user?.email);
        if (!isMounted) return;

        setSession(newSession);

        if ((event === "TOKEN_REFRESHED" && !newSession) || (event === "SIGNED_OUT")) {
          const reason = event === "TOKEN_REFRESHED"
            ? "TOKEN_REFRESHED with null session"
            : "SIGNED_OUT event received";

          // Ignore spurious SIGNED_OUT events that fire while a sign-in is
          // in-flight or immediately after a successful sign-in. These come
          // from background scope-local signOut calls (refresh-token recovery,
          // RevenueCat, etc.) that incorrectly look like real sign-outs.
          if (signInInFlightRef.current) {
            console.log("[AuthProvider] ignoring", reason, "— sign-in in flight");
            return;
          }
          const msSinceSignIn = Date.now() - lastSignedInAtRef.current;
          if (lastSignedInAtRef.current > 0 && msSinceSignIn < 15_000) {
            console.log("[AuthProvider] ignoring", reason, `— recent sign-in (${msSinceSignIn}ms ago)`);
            return;
          }
          if (isClearingAuthRef.current) {
            console.log("[AuthProvider] ignoring", reason, "— auth clear already in progress");
            return;
          }

          console.log("[AuthProvider]", reason, "— verifying before clearing auth state");
          isClearingAuthRef.current = true;
          setTimeout(() => {
            void (async () => {
              try {
                if (!isMounted) return;
                // Double-check there really is no valid session before wiping
                // the user. This guards against transient scope:"local"
                // signOuts that fire SIGNED_OUT but leave the real session
                // intact.
                const verifySession = await getSafeSession();
                if (verifySession) {
                  console.log("[AuthProvider] verified session still exists — keeping auth state");
                  if (isMounted) setSession(verifySession);
                  return;
                }
                await handleRefreshTokenRecovery(reason);
                if (!isMounted) return;
                setUser(null);
                setSession(null);
                await AsyncStorage.removeItem(PROFILE_STORAGE_KEY);
              } finally {
                isClearingAuthRef.current = false;
              }
            })();
          }, 0);
          return;
        }

        setTimeout(() => {
          void (async () => {
            if (!isMounted) return;

            if (newSession) {
              try {
                const supabaseProfile = await fetchProfileFromSupabase(newSession.user.id);
                const storedProfile = await loadProfile();
                const mergedExisting = supabaseProfile
                  ? { ...storedProfile, ...supabaseProfile } as UserProfile
                  : storedProfile;
                const profile = buildProfileFromSession(newSession, mergedExisting);
                if (!isMounted) return;
                setUser(profile);
                await persistProfile(profile);
              } catch (profileErr) {
                console.log("[AuthProvider] onAuthStateChange profile fetch error:", profileErr);
                if (isInvalidRefreshTokenError(profileErr)) {
                  console.log("[AuthProvider] Invalid refresh token during profile fetch, clearing session");
                  await handleRefreshTokenRecovery("Invalid refresh token in onAuthStateChange profile fetch");
                  if (!isMounted) return;
                  setUser(null);
                  setSession(null);
                  await AsyncStorage.removeItem(PROFILE_STORAGE_KEY);
                }
              }
            }
          })();
        }, 0);
      },
    );

    return () => {
      isMounted = false;
      clearTimeout(initTimeout);
      authSub.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    if (signInInFlightRef.current || onboardingRedirectInFlightRef.current) {
      console.log("[AuthProvider] redirect deferred: auth/onboarding transition in flight");
      return;
    }
    const inAuthGroup = segments?.[0] === "(auth)";

    // If a session exists but the user profile is still loading, do not redirect
    // to welcome. This prevents the splash/welcome flash during login or app
    // resume while profile fetches are in flight.
    if (!user && session && !inAuthGroup) {
      console.log("[AuthProvider] redirect deferred: session exists but profile still loading");
      return;
    }

    if (!user && !inAuthGroup) {
      console.log("[AuthProvider] redirect -> /(auth)/welcome");
      router.replace("/(auth)/welcome");
      return;
    }

    if (user && inAuthGroup) {
      const needsParentVerification =
        user.registeredVersion === "school" &&
        user.age &&
        parseInt(user.age, 10) < 13 &&
        !user.parentEmailVerified;

      const isOnParentVerify = segments?.[1] === "parent-verify";
      const isOnSubscriptionGate = (segments?.[1] as string) === "subscription-gate";
      const isOnOnboardingSample = (segments?.[1] as string) === "onboarding-sample";
      if (isOnOnboardingSample) {
        onboardingRedirectInFlightRef.current = false;
        return;
      }

      if (isOnSubscriptionGate) {
        return;
      }

      if (needsParentVerification && !isOnParentVerify) {
        console.log("[AuthProvider] redirect -> /(auth)/parent-verify");
        router.replace("/(auth)/parent-verify");
        return;
      }

      if (needsParentVerification && isOnParentVerify) {
        return;
      }

      console.log("[AuthProvider] redirect -> /");
      router.replace("/");
    }

    if (user && !inAuthGroup) {
      if (isSchoolAgeExpired(user)) {
        console.log("[AuthProvider] School age user exceeded max age, will sign out");
        Alert.alert(
          "Account Access Expired",
          `Your age now exceeds the maximum allowable age (${SCHOOL_AGE_MAX}) for the School Age Edition. Your access and subscription have been disabled. Please contact support or register for the College Years or Careers edition.`,
          [{
            text: "OK",
            onPress: async () => {
              await safeSignOut("school-age access expired");
              setUser(null);
              setSession(null);
              await AsyncStorage.removeItem(PROFILE_STORAGE_KEY);
            },
          }]
        );
        return;
      }

      const needsParentVerification =
        user.registeredVersion === "school" &&
        user.age &&
        parseInt(user.age, 10) < 13 &&
        !user.parentEmailVerified;

      if (needsParentVerification) {
        console.log("[AuthProvider] redirect -> /(auth)/parent-verify (needs verification)");
        router.replace("/(auth)/parent-verify");
        return;
      }
    }
  }, [isHydrated, router, segments, user, session]);

  const signInWithEmailPassword = useCallback(
    async ({ email, password, version }: { email: string; password: string; version: AppVersionType }): Promise<void> => {
      console.log("[AuthProvider] signInWithEmailPassword", { email, version });
      if (!email || !password) {
        throw new Error("Email and password are required.");
      }

      signInInFlightRef.current = true;

      let signInFailed = false;
      try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        console.log("[AuthProvider] sign in error:", error.message);
        signInFailed = true;
        throw new Error(error.message);
      }

      if (data.session) {
        const supabaseProfile = await fetchProfileFromSupabase(data.session.user.id);
        const storedProfile = await loadProfile();
        const mergedExisting = supabaseProfile
          ? { ...storedProfile, ...supabaseProfile } as UserProfile
          : storedProfile;

        const registeredVersion = mergedExisting?.registeredVersion ?? version;
        console.log("[AuthProvider] User registeredVersion:", registeredVersion, "Attempting version:", version);

        if (registeredVersion !== version) {
          console.log("[AuthProvider] Version mismatch: user registered for", registeredVersion, "but trying to access", version);
          await safeSignOut("sign-in blocked by edition mismatch");
          const versionLabels: Record<AppVersionType, string> = {
            school: "Teen Path",
            college: "College Years",
            careers: "Careers",
            adult: "Adult Path",
          };
          throw new Error(
            `This account is registered for the ${versionLabels[registeredVersion]}. Please select the ${versionLabels[registeredVersion]} to sign in, or create a new account for ${versionLabels[version]}.`
          );
        }

        if (registeredVersion === "school" && mergedExisting?.dateOfBirth) {
          const currentAge = calculateAgeFromDOB(mergedExisting.dateOfBirth);
          if (currentAge > SCHOOL_AGE_MAX) {
            console.log("[AuthProvider] School age user exceeded max age at login, age:", currentAge);
            await safeSignOut("sign-in blocked by school-age max age");
            throw new Error(
              `Your age (${currentAge}) now exceeds the maximum allowable age (${SCHOOL_AGE_MAX}) for the School Age Edition. Your access has been disabled. Please register for the College Years or Careers edition.`
            );
          }
        }

        const profile = buildProfileFromSession(data.session, mergedExisting, version);
        setUser(profile);
        setSession(data.session);
        await persistProfile(profile);
        try {
          await enforceSubscriptionAccessAfterLogin(data.session.user.id);
        } catch (subErr) {
          console.log("[AuthProvider] enforceSubscriptionAccessAfterLogin failed (non-fatal):", subErr);
        }

        // Explicitly navigate after a successful sign-in. The redirect-effect
        // below depends on `signInInFlightRef`, which is a ref and therefore
        // does not trigger a re-render when released — without this, users
        // could remain on the auth stack (e.g. Welcome "Select Your Edition")
        // even though their session and profile are restored.
        const needsParentVerification =
          profile.registeredVersion === "school" &&
          profile.age != null &&
          parseInt(profile.age, 10) < 13 &&
          !profile.parentEmailVerified;

        if (needsParentVerification) {
          console.log("[AuthProvider] post-signIn redirect -> /(auth)/parent-verify");
          router.replace("/(auth)/parent-verify");
        } else {
          console.log("[AuthProvider] post-signIn redirect -> /");
          router.replace("/");
        }
        lastSignedInAtRef.current = Date.now();
      }
      } catch (err) {
        signInFailed = true;
        throw err;
      } finally {
        // Release the redirect lock on the next tick so React processes any
        // pending state updates from sign-in before the route guard re-runs.
        setTimeout(() => {
          signInInFlightRef.current = false;
          console.log("[AuthProvider] signInInFlight released, signInFailed:", signInFailed);
        }, 0);
      }
    },
    [buildProfileFromSession, enforceSubscriptionAccessAfterLogin, fetchProfileFromSupabase, loadProfile, persistProfile, router],
  );

  const signInWithOAuth = useCallback(
    async ({ provider, version }: { provider: OAuthProvider; version: AppVersionType }): Promise<void> => {
      console.log("[AuthProvider] signInWithOAuth", { provider, version });
      signInInFlightRef.current = true;
      try {
        const oauthSession = await signInWithOAuthProvider(provider);
        const supabaseProfile = await fetchProfileFromSupabase(oauthSession.user.id);
        const storedProfile = await loadProfile();
        const mergedExisting = supabaseProfile
          ? { ...storedProfile, ...supabaseProfile } as UserProfile
          : storedProfile;

        const isNewUser = !supabaseProfile;
        const registeredVersion = mergedExisting?.registeredVersion ?? version;

        if (!isNewUser && registeredVersion !== version) {
          console.log("[AuthProvider] OAuth version mismatch:", registeredVersion, "vs", version);
          await safeSignOut("oauth sign-in blocked by edition mismatch");
          const versionLabels: Record<AppVersionType, string> = {
            school: "Teen Path",
            college: "College Years",
            careers: "Careers",
            adult: "Adult Path",
          };
          throw new Error(
            `This account is registered for the ${versionLabels[registeredVersion]}. Please select the ${versionLabels[registeredVersion]} to sign in.`
          );
        }

        const profile = buildProfileFromSession(oauthSession, mergedExisting, registeredVersion);
        setUser(profile);
        setSession(oauthSession);
        await persistProfile(profile);

        if (isNewUser) {
          try {
            const row: Record<string, unknown> = {
              id: oauthSession.user.id,
              email: profile.email,
              display_name: profile.displayName,
              role: profile.role,
              registered_version: profile.registeredVersion,
            };
            console.log("[AuthProvider] OAuth new user, upserting initial profile row");
            const { error: upsertErr } = await supabase.from("profiles").upsert(row, { onConflict: "id" });
            if (upsertErr) {
              console.log("[AuthProvider] OAuth initial profile upsert error:", upsertErr.message);
            }
          } catch (e) {
            console.log("[AuthProvider] OAuth initial profile upsert exception:", e);
          }
        }

        try {
          await enforceSubscriptionAccessAfterLogin(oauthSession.user.id);
        } catch (subErr) {
          console.log("[AuthProvider] OAuth enforceSubscriptionAccessAfterLogin failed (non-fatal):", subErr);
        }

        const needsParentVerification =
          profile.registeredVersion === "school" &&
          profile.age != null &&
          parseInt(profile.age, 10) < 13 &&
          !profile.parentEmailVerified;

        if (needsParentVerification) {
          router.replace("/(auth)/parent-verify");
        } else if (isNewUser) {
          console.log("[AuthProvider] OAuth new user — navigating to onboarding");
          router.replace("/(auth)/onboarding-sample");
        } else {
          router.replace("/");
        }
        lastSignedInAtRef.current = Date.now();
      } finally {
        setTimeout(() => {
          signInInFlightRef.current = false;
        }, 0);
      }
    },
    [buildProfileFromSession, enforceSubscriptionAccessAfterLogin, fetchProfileFromSupabase, loadProfile, persistProfile, router],
  );

  const signUpWithEmailPassword = useCallback(
    async ({ email, password, version }: { email: string; password: string; version: AppVersionType }): Promise<Session | null> => {
      console.log("[AuthProvider] signUpWithEmailPassword", { email, version });
      if (!email || !password) {
        throw new Error("Email and password are required.");
      }

      signInInFlightRef.current = true;
      onboardingRedirectInFlightRef.current = true;

      try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: email.split("@")[0] ?? "User",
            registered_version: version,
          },
        },
      });

      if (error) {
        console.log("[AuthProvider] sign up error:", error.message);
        throw new Error(error.message);
      }

      const resolvedSession = data.session ?? await getSafeSession();
      console.log("[AuthProvider] signUpWithEmailPassword session check", {
        hasSession: Boolean(resolvedSession),
        hasAccessToken: Boolean(resolvedSession?.access_token),
        userId: data.user?.id ?? resolvedSession?.user?.id ?? null,
      });

      const role = getRoleForVersion(version);
      const newProfile: UserProfile = {
        userId: data.user?.id ?? resolvedSession?.user?.id ?? "",
        email,
        displayName: email.split("@")[0] ?? "User",
        role,
        registeredVersion: version,
      };

      if (!newProfile.userId) {
        throw new Error("Account created, but no authenticated session was established. Please try again.");
      }

      setUser(newProfile);
      await persistProfile(newProfile);

      if (resolvedSession) {
        setSession(resolvedSession);
      } else if (data.user) {
        console.log("[AuthProvider] Signup successful but session is still missing after getSafeSession");
      }

      lastSignedInAtRef.current = Date.now();
      return resolvedSession ?? null;
      } catch (err) {
        onboardingRedirectInFlightRef.current = false;
        throw err;
      } finally {
        setTimeout(() => {
          signInInFlightRef.current = false;
          console.log("[AuthProvider] signup sign-in guard released");
        }, 0);
      }
    },
    [persistProfile],
  );

  const sendMagicLink = useCallback(async ({ email }: { email: string }) => {
    console.log("[AuthProvider] sendMagicLink", { email });
    if (!email) throw new Error("Email is required.");

    const { error } = await supabase.auth.signInWithOtp({
      email,
    });

    if (error) {
      console.log("[AuthProvider] magic link error:", error.message);
      throw new Error(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    console.log("[AuthProvider] signOut");
    // Reset the recent-sign-in guard so the auth-state listener will honor
    // the resulting SIGNED_OUT event instead of ignoring it.
    lastSignedInAtRef.current = 0;
    await safeSignOut("manual sign out");
    setUser(null);
    setSession(null);
    await AsyncStorage.removeItem(PROFILE_STORAGE_KEY);
  }, []);

  const deleteAccount = useCallback(async () => {
    console.log("[AuthProvider] deleteAccount: start");
    const currentSession = session ?? await getSafeSession();
    const uid = user?.userId ?? currentSession?.user?.id ?? null;
    if (!uid || !currentSession?.access_token) {
      throw new Error("You must be signed in to delete your account.");
    }

    const { error } = await supabase.rpc("delete_user_account");
    if (error) {
      console.log("[AuthProvider] deleteAccount RPC error:", error.message, error.details, error.hint);
      throw new Error(error.message || "Failed to delete account.");
    }
    console.log("[AuthProvider] deleteAccount RPC ok");

    try {
      await safeSignOut("account deleted");
    } catch (e) {
      console.log("[AuthProvider] deleteAccount signOut error (non-fatal):", e);
    }

    try {
      const keys = await AsyncStorage.getAllKeys();
      const toRemove = keys.filter((k) =>
        k === PROFILE_STORAGE_KEY ||
        k.startsWith("sb_data_v1_") ||
        k.startsWith("sb-") ||
        k.startsWith("focus_lock_") ||
        k.startsWith("theme_")
      );
      if (toRemove.length > 0) {
        await AsyncStorage.multiRemove(toRemove);
      }
    } catch (e) {
      console.log("[AuthProvider] deleteAccount local cleanup error (non-fatal):", e);
    }

    setUser(null);
    setSession(null);
    console.log("[AuthProvider] deleteAccount: complete");
  }, [session, user?.userId]);

  const restoreUserFromCurrentSession = useCallback(async (): Promise<UserProfile | null> => {
    console.log("[AuthProvider] restoreUserFromCurrentSession called");
    const currentSession = await getSafeSession();
    if (!currentSession) {
      console.log("[AuthProvider] restoreUserFromCurrentSession: no active session");
      return null;
    }

    const supabaseProfile = await fetchProfileFromSupabase(currentSession.user.id);
    const storedProfile = await loadProfile();
    const mergedExisting = supabaseProfile
      ? { ...storedProfile, ...supabaseProfile } as UserProfile
      : storedProfile;
    const profile = buildProfileFromSession(currentSession, mergedExisting);
    setSession(currentSession);
    setUser(profile);
    await persistProfile(profile);
    console.log("[AuthProvider] restoreUserFromCurrentSession: restored user", profile.userId);
    return profile;
  }, [buildProfileFromSession, fetchProfileFromSupabase, loadProfile, persistProfile]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      setUser((prev) => {
        const next = prev ? { ...prev, ...patch } : null;
        void persistProfile(next);
        return next;
      });
    },
    [persistProfile],
  );

  const parentVerificationRequestTimestampsRef = useRef<Map<string, number>>(new Map());
  const parentVerificationInFlightRef = useRef<Set<string>>(new Set());

  const sendParentVerificationOtp = useCallback(async (parentEmail: string) => {
    const normalizedParentEmail = parentEmail.trim().toLowerCase();
    const now = Date.now();
    const lastRequestAt = parentVerificationRequestTimestampsRef.current.get(normalizedParentEmail) ?? 0;
    const isDuplicateTap = now - lastRequestAt < PARENT_VERIFICATION_DEBOUNCE_MS;
    const isInFlight = parentVerificationInFlightRef.current.has(normalizedParentEmail);
    const currentSession = session ?? await getSafeSession();
    const authenticatedUserId = user?.userId ?? currentSession?.user?.id ?? null;
    const rawSessionDisplayName = currentSession?.user?.user_metadata?.display_name;
    const fallbackDisplayName = typeof rawSessionDisplayName === "string" && rawSessionDisplayName.trim().length > 0
      ? rawSessionDisplayName
      : undefined;

    console.log("[AuthProvider] sendParentVerificationOtp called", {
      parentEmail: normalizedParentEmail,
      userId: user?.userId ?? null,
      authenticatedUserId,
      isDuplicateTap,
      isInFlight,
      msSinceLastRequest: lastRequestAt > 0 ? now - lastRequestAt : null,
      sessionUserId: currentSession?.user?.id ?? null,
      hasAccessToken: Boolean(currentSession?.access_token),
    });

    if (currentSession && currentSession !== session) {
      setSession(currentSession);
    }

    if (!currentSession?.access_token || !authenticatedUserId) {
      console.log("[AuthProvider] sendParentVerificationOtp blocked: missing authenticated session", {
        hasSession: Boolean(currentSession),
        hasAccessToken: Boolean(currentSession?.access_token),
        sessionUserId: currentSession?.user?.id ?? null,
        profileUserId: user?.userId ?? null,
        authenticatedUserId,
      });
      throw new Error("User not authenticated. Please try again.");
    }

    if (isInFlight) {
      console.log("[AuthProvider] sendParentVerificationOtp skipped: request already in flight for", normalizedParentEmail);
      return;
    }

    if (isDuplicateTap) {
      console.log("[AuthProvider] sendParentVerificationOtp skipped: duplicate request within debounce window for", normalizedParentEmail);
      return;
    }

    parentVerificationRequestTimestampsRef.current.set(normalizedParentEmail, now);
    parentVerificationInFlightRef.current.add(normalizedParentEmail);

    try {
      console.log("[AuthProvider] sendParentVerificationOtp sending single request to backend for", normalizedParentEmail);
      await trpcClient.verification.sendCode.mutate({
        parentEmail: normalizedParentEmail,
        childUserId: authenticatedUserId,
        childName: user?.displayName ?? fallbackDisplayName,
      });
      console.log("[AuthProvider] sendParentVerificationOtp success: exactly one request sent for", normalizedParentEmail);
    } catch (e) {
      console.log("[AuthProvider] sendParentVerificationOtp error:", e);
      const msg = e instanceof Error ? e.message : "Failed to send verification email.";
      throw new Error(msg);
    } finally {
      parentVerificationInFlightRef.current.delete(normalizedParentEmail);
    }
  }, [session, user?.userId, user?.displayName]);

  const verifyParentOtp = useCallback(async (parentEmail: string, code: string) => {
    console.log("[AuthProvider] verifyParentOtp for:", parentEmail);
    const currentSession = session ?? await getSafeSession();
    const authenticatedUserId = user?.userId ?? currentSession?.user?.id ?? null;

    console.log("[AuthProvider] verifyParentOtp session check", {
      profileUserId: user?.userId ?? null,
      sessionUserId: currentSession?.user?.id ?? null,
      authenticatedUserId,
      hasAccessToken: Boolean(currentSession?.access_token),
    });

    if (currentSession && currentSession !== session) {
      setSession(currentSession);
    }

    if (!authenticatedUserId) {
      throw new Error("No authenticated user. Please sign in again.");
    }

    try {
      await trpcClient.verification.verifyCode.mutate({
        parentEmail,
        code,
        childUserId: authenticatedUserId,
      });

      console.log("[AuthProvider] verifyParentOtp: verified successfully");

      if (user) {
        const updatedUser = { ...user, parentEmailVerified: true, parentalConsent: true };
        setUser(updatedUser);
        await persistProfile(updatedUser);
        console.log("[AuthProvider] verifyParentOtp: local state updated");
      } else {
        console.log("[AuthProvider] verifyParentOtp: verification succeeded before user profile hydrated");
      }
    } catch (e) {
      console.log("[AuthProvider] verifyParentOtp error:", e);
      const msg = e instanceof Error ? e.message : "Verification failed.";
      throw new Error(msg);
    }
  }, [persistProfile, session, user]);

  const upsertProfileToSupabase = useCallback(async (profile: UserProfile): Promise<void> => {
    try {
      const row = profileToSupabaseRow(profile);
      const avatarUrl = row.avatar_url;
      const rowSummary = {
        ...row,
        avatar_url: typeof avatarUrl === "string" ? `[string length ${avatarUrl.length}]` : avatarUrl,
      };
      console.log("[AuthProvider] upsertProfileToSupabase: upserting profile for", profile.userId);
      console.log("[AuthProvider] upsertProfileToSupabase: edition =", profile.registeredVersion);
      console.log("[AuthProvider] upsertProfileToSupabase: row data =", JSON.stringify(rowSummary));
      const { error } = await supabase
        .from("profiles")
        .upsert(row, { onConflict: "id" });

      if (error) {
        console.log("[AuthProvider] upsertProfileToSupabase error:", error.message, error.details, error.hint);
        throw new Error(error.message);
      }

      console.log("[AuthProvider] upsertProfileToSupabase: success for edition", profile.registeredVersion);
    } catch (e) {
      console.log("[AuthProvider] upsertProfileToSupabase exception:", e);
      throw e;
    }
  }, []);

  const saveProfilePatchToSupabase = useCallback(async (patch: Partial<UserProfile>) => {
    if (!user) {
      console.log("[AuthProvider] saveProfilePatchToSupabase: no user to save");
      throw new Error("No authenticated user. Please sign in again.");
    }

    const previousUser: UserProfile = user;
    const nextUser: UserProfile = { ...previousUser, ...patch };

    setUser(nextUser);
    await persistProfile(nextUser);

    try {
      await upsertProfileToSupabase(nextUser);
    } catch (error) {
      setUser(previousUser);
      await persistProfile(previousUser);
      throw error;
    }
  }, [persistProfile, upsertProfileToSupabase, user]);

  const saveProfileToSupabase = useCallback(async () => {
    const currentUser = user;
    if (!currentUser) {
      console.log("[AuthProvider] saveProfileToSupabase: no user to save");
      return;
    }

    await upsertProfileToSupabase(currentUser);
  }, [upsertProfileToSupabase, user]);

  const isAuthLoading = !isHydrated;

  return useMemo(
    () => ({
      user,
      session,
      isHydrated,
      isAuthLoading,
      signInWithEmailPassword,
      signUpWithEmailPassword,
      sendMagicLink,
      signInWithOAuth,
      signOut,
      deleteAccount,
      updateProfile,
      saveProfilePatchToSupabase,
      saveProfileToSupabase,
      getRoleForVersion,
      sendParentVerificationOtp,
      verifyParentOtp,
      restoreUserFromCurrentSession,
    }),
    [
      isHydrated,
      isAuthLoading,
      sendMagicLink,
      saveProfilePatchToSupabase,
      saveProfileToSupabase,
      sendParentVerificationOtp,
      restoreUserFromCurrentSession,
      session,
      signInWithEmailPassword,
      signInWithOAuth,
      signOut,
      deleteAccount,
      signUpWithEmailPassword,
      updateProfile,
      user,
      verifyParentOtp,
    ],
  );
});
