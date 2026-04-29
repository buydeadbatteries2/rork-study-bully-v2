import React, { useEffect, useRef } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";

export function RevenueCatAuthSync() {
  const { user, session } = useAuth();
  const { isReady, loginUser, logoutUser } = useRevenueCat();
  const lastRevenueCatUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    const nextUserId = user?.userId ?? session?.user.id ?? null;

    if (nextUserId && lastRevenueCatUserIdRef.current !== nextUserId) {
      lastRevenueCatUserIdRef.current = nextUserId;
      console.log("[RevenueCatAuthSync] Syncing RevenueCat login for user:", nextUserId);
      void loginUser(nextUserId);
      return;
    }

    if (!nextUserId && lastRevenueCatUserIdRef.current) {
      console.log("[RevenueCatAuthSync] Clearing RevenueCat user session");
      lastRevenueCatUserIdRef.current = null;
      void logoutUser();
    }
  }, [isReady, loginUser, logoutUser, session?.user.id, user?.userId]);

  return null;
}
