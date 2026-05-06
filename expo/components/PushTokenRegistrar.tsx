import { useEffect, useRef } from "react";

import { useAuth } from "@/providers/AuthProvider";
import { registerPushTokenForUser } from "@/lib/pushTokens";

/**
 * Mounted once at the root. Registers the device's Expo push token whenever the
 * authenticated user changes. Safe on web/simulator (no-op).
 */
export function PushTokenRegistrar(): null {
  const { user } = useAuth();
  const lastUserRef = useRef<string | null>(null);

  useEffect(() => {
    const userId = user?.userId ?? null;
    if (!userId) {
      lastUserRef.current = null;
      return;
    }
    if (lastUserRef.current === userId) return;
    lastUserRef.current = userId;
    void registerPushTokenForUser(userId).then((token) => {
      console.log("[PushTokenRegistrar] registration finished, hasToken:", !!token);
    });
  }, [user?.userId]);

  return null;
}
