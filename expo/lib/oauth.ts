import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";

WebBrowser.maybeCompleteAuthSession();

export type OAuthProvider = "google" | "apple";

function buildRedirectUri(): string {
  const redirectUri = AuthSession.makeRedirectUri({
    scheme: "rork-app",
    path: "auth/callback",
  });
  console.log("[OAuth] redirectUri:", redirectUri);
  return redirectUri;
}

function parseTokensFromUrl(url: string): { accessToken?: string; refreshToken?: string; errorDescription?: string } {
  try {
    const hashIndex = url.indexOf("#");
    const queryIndex = url.indexOf("?");
    const fragment = hashIndex >= 0 ? url.substring(hashIndex + 1) : "";
    const query = queryIndex >= 0 ? url.substring(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined) : "";

    const collected = new URLSearchParams();
    if (fragment) {
      const fragParams = new URLSearchParams(fragment);
      fragParams.forEach((value, key) => collected.append(key, value));
    }
    if (query) {
      const queryParams = new URLSearchParams(query);
      queryParams.forEach((value, key) => collected.append(key, value));
    }

    return {
      accessToken: collected.get("access_token") ?? undefined,
      refreshToken: collected.get("refresh_token") ?? undefined,
      errorDescription: collected.get("error_description") ?? collected.get("error") ?? undefined,
    };
  } catch (e) {
    console.log("[OAuth] parseTokensFromUrl failed:", e);
    return {};
  }
}

/**
 * Sign in with a Supabase OAuth provider (Google / Apple) using the hosted
 * Supabase callback. Returns the established Session on success.
 */
export async function signInWithOAuthProvider(provider: OAuthProvider): Promise<Session> {
  console.log("[OAuth] signInWithOAuthProvider start:", provider);
  const redirectTo = buildRedirectUri();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: provider === "google"
        ? { access_type: "offline", prompt: "consent" }
        : undefined,
    },
  });

  if (error || !data?.url) {
    console.log("[OAuth] signInWithOAuth error:", error?.message);
    throw new Error(error?.message ?? "Failed to start OAuth flow.");
  }

  console.log("[OAuth] opening auth session URL");
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, {
    showInRecents: false,
    preferEphemeralSession: Platform.OS === "ios",
  });

  console.log("[OAuth] auth session result:", result.type);

  if (result.type !== "success" || !result.url) {
    if (result.type === "cancel" || result.type === "dismiss") {
      throw new Error("Sign-in was cancelled.");
    }
    throw new Error("OAuth flow did not complete.");
  }

  const { accessToken, refreshToken, errorDescription } = parseTokensFromUrl(result.url);
  if (errorDescription) {
    console.log("[OAuth] provider error:", errorDescription);
    throw new Error(errorDescription);
  }

  if (!accessToken || !refreshToken) {
    console.log("[OAuth] missing tokens in redirect URL");
    throw new Error("OAuth tokens were not returned. Please try again.");
  }

  const { data: sessionData, error: setError } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (setError || !sessionData.session) {
    console.log("[OAuth] setSession error:", setError?.message);
    throw new Error(setError?.message ?? "Failed to establish session.");
  }

  console.log("[OAuth] signInWithOAuthProvider success for user:", sessionData.session.user.id);
  return sessionData.session;
}
