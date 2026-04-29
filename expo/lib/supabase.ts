import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session } from "@supabase/supabase-js";
import { Platform } from "react-native";

import { normalizeUrlEnvValue, sanitizeEnvValue } from "@/lib/env";

const webAuthLock = Platform.OS === "web"
  ? async <T,>(
      _name: string,
      _acquireTimeout: number,
      fn: () => Promise<T>,
    ): Promise<T> => {
      return await fn();
    }
  : undefined;

const supabaseUrl = normalizeUrlEnvValue(process.env.EXPO_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = sanitizeEnvValue(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
const APP_NETWORK_ERROR_MESSAGE = "Unable to reach the server right now. Please check your connection and try again.";
const SUPABASE_REQUEST_TIMEOUT_MS = 20000 as const;

function getSupabaseStorageKey(): string {
  try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0] ?? "auth";
    return `sb-${projectRef}-auth-token`;
  } catch (error) {
    console.log("[Supabase] Failed to derive auth storage key, using fallback", error);
    return "supabase.auth.token";
  }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "";
}

export function isNetworkFetchError(error: unknown): boolean {
  const message = getErrorMessage(error).trim().toLowerCase();
  return message === "failed to fetch"
    || message === "typeerror: failed to fetch"
    || message.includes("network request failed")
    || message.includes("load failed")
    || message.includes("fetch failed")
    || message.includes("networkerror")
    || message.includes("network connection was lost");
}

function isRequestTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function normalizeAppError(error: unknown, fallbackMessage: string): Error {
  if (isNetworkFetchError(error)) {
    return new Error(fallbackMessage);
  }

  if (error instanceof Error) {
    return error;
  }

  const message = getErrorMessage(error).trim();
  return new Error(message || fallbackMessage);
}

export function isInvalidRefreshTokenError(error: unknown): boolean {
  const message = getErrorMessage(error).toLowerCase();
  return message.includes("invalid refresh token")
    || message.includes("refresh token not found")
    || message.includes("refresh_token_not_found")
    || message.includes("token is not valid")
    || message.includes("session_not_found")
    || message.includes("invalid claim: missing sub")
    || message.includes("auth session missing")
    || message.includes("user not found");
}

let _refreshTokenRecoveryInProgress = false;

export async function handleRefreshTokenRecovery(reason: string): Promise<void> {
  if (_refreshTokenRecoveryInProgress) {
    console.log("[Supabase] Refresh token recovery already in progress, skipping duplicate for:", reason);
    return;
  }
  _refreshTokenRecoveryInProgress = true;
  console.log("[Supabase] Starting refresh token recovery:", reason);
  try {
    await clearStoredAuthSession(reason);
  } finally {
    _refreshTokenRecoveryInProgress = false;
  }
}

const SUPABASE_AUTH_STORAGE_KEY = getSupabaseStorageKey();

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("[Supabase] Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY");
} else {
  console.log("[Supabase] Using normalized Supabase URL:", supabaseUrl);
}

async function appFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof AbortController === "undefined" || init?.signal) {
    try {
      return await fetch(input, init);
    } catch (error) {
      console.log("[Supabase] Network fetch failed:", error);
      if (isNetworkFetchError(error)) {
        throw new Error(APP_NETWORK_ERROR_MESSAGE);
      }
      throw error;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, SUPABASE_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    console.log("[Supabase] Network fetch failed:", error);
    if (isNetworkFetchError(error) || isRequestTimeoutError(error)) {
      throw new Error(APP_NETWORK_ERROR_MESSAGE);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === "web",
    ...(webAuthLock ? { lock: webAuthLock } : {}),
  },
  global: {
    fetch: appFetch,
  },
});

export async function clearStoredAuthSession(reason: string): Promise<void> {
  console.log("[Supabase] Clearing stored auth session:", reason);

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      console.log("[Supabase] Local sign-out cleanup error:", error.message);
    }
  } catch (error) {
    console.log("[Supabase] Local sign-out cleanup exception:", error);
  }

  try {
    await AsyncStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
  } catch (error) {
    console.log("[Supabase] AsyncStorage auth cleanup error:", error);
  }

  if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
    } catch (error) {
      console.log("[Supabase] localStorage auth cleanup error:", error);
    }
  }
}

export async function getSafeSession(): Promise<Session | null> {
  try {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      console.log("[Supabase] getSession returned error:", error.message);
      if (isInvalidRefreshTokenError(error)) {
        console.log("[Supabase] Invalid refresh token detected in getSession, clearing session");
        await handleRefreshTokenRecovery(`getSession error: ${error.message}`);
        return null;
      }
    }

    if (data.session) {
      const expiresAt = data.session.expires_at;
      const bufferMs = 60_000;
      if (expiresAt && expiresAt * 1000 < Date.now() + bufferMs) {
        console.log("[Supabase] Session expired or expiring soon, attempting refresh");
        try {
          const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
          if (refreshError) {
            console.log("[Supabase] refreshSession error:", refreshError.message);
            if (isInvalidRefreshTokenError(refreshError)) {
              await handleRefreshTokenRecovery(`refreshSession error: ${refreshError.message}`);
              return null;
            }
          }
          return refreshData.session ?? null;
        } catch (refreshErr) {
          console.log("[Supabase] refreshSession exception:", refreshErr);
          if (isInvalidRefreshTokenError(refreshErr)) {
            await handleRefreshTokenRecovery(`refreshSession exception: ${getErrorMessage(refreshErr)}`);
            return null;
          }
          return data.session;
        }
      }
    }

    return data.session ?? null;
  } catch (error) {
    console.log("[Supabase] getSession exception:", error);
    if (isInvalidRefreshTokenError(error)) {
      await handleRefreshTokenRecovery(`getSession exception: ${getErrorMessage(error)}`);
      return null;
    }
    return null;
  }
}

export async function safeSignOut(reason: string): Promise<void> {
  console.log("[Supabase] safeSignOut:", reason);

  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.log("[Supabase] signOut returned error:", error.message);
      await clearStoredAuthSession(`Fallback cleanup after signOut error: ${error.message}`);
    }
  } catch (error) {
    console.log("[Supabase] signOut exception:", error);
    await clearStoredAuthSession(`Fallback cleanup after signOut exception: ${getErrorMessage(error)}`);
  }
}
