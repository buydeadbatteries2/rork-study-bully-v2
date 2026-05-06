import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";

import { supabase } from "@/lib/supabase";
import { sanitizeEnvValue } from "@/lib/env";

const PROJECT_ID_FALLBACK = "cjkkkc77oww4sr0v9w17y" as const;

function resolveProjectId(): string | undefined {
  const envProjectId = sanitizeEnvValue(process.env.EXPO_PUBLIC_PROJECT_ID);
  if (envProjectId) return envProjectId;
  const easProjectId = (Constants.expoConfig as { extra?: { eas?: { projectId?: string } } } | null)?.extra?.eas?.projectId;
  if (easProjectId && typeof easProjectId === "string") return easProjectId;
  return PROJECT_ID_FALLBACK;
}

/**
 * Register the device's Expo push token for the given user.
 * Safe to call multiple times. No-op on web or non-physical devices.
 */
export async function registerPushTokenForUser(userId: string): Promise<string | null> {
  if (Platform.OS === "web") {
    console.log("[pushTokens] Skipping on web");
    return null;
  }
  if (!Device.isDevice) {
    console.log("[pushTokens] Skipping on simulator/emulator");
    return null;
  }

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== "granted") {
      console.log("[pushTokens] Permission not granted, status:", status);
      return null;
    }

    const projectId = resolveProjectId();
    const tokenResult = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const token = tokenResult?.data ?? null;
    if (!token) {
      console.log("[pushTokens] No token returned");
      return null;
    }
    console.log("[pushTokens] Got Expo push token for", userId, token.slice(0, 24), "...");

    const { error } = await supabase
      .from("user_push_tokens")
      .upsert(
        {
          user_id: userId,
          expo_push_token: token,
          platform: Platform.OS,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "expo_push_token" },
      );

    if (error) {
      console.log("[pushTokens] Upsert error:", error.message, error.code);
      return null;
    }
    return token;
  } catch (e) {
    console.log("[pushTokens] register error:", e);
    return null;
  }
}
