import { Platform } from "react-native";
import { router, type Href } from "expo-router";

export function safeCanGoBack(): boolean {
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.history && typeof window.history.length === "number") {
        return window.history.length > 1;
      }
      return false;
    }
    return router.canGoBack();
  } catch (e) {
    console.log("[navigation] safeCanGoBack error", e);
    return false;
  }
}

export function safeBack(fallback: Href = "/(tabs)/(home)" as Href): void {
  try {
    if (safeCanGoBack()) {
      router.back();
      return;
    }
    console.log("[navigation] safeBack: cannot go back, replacing with fallback", fallback);
    router.replace(fallback);
  } catch (e) {
    console.log("[navigation] safeBack error", e);
    try {
      router.replace(fallback);
    } catch (err) {
      console.log("[navigation] safeBack fallback failed", err);
    }
  }
}
