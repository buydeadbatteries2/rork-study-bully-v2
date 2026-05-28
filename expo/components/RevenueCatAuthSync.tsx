import React, { useEffect, useRef } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";

export function RevenueCatAuthSync() {
  const { user, session, isAuthLoading } = useAuth();
  const { isReady, loginUser, logoutUser } = useRevenueCat();
  const lastRevenueCatUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    if (isAuthLoading) {
      console.log("[RevenueCatAuthSync] Waiting for auth restoration before syncing RevenueCat");
      return;
    }

    const nextUserId = user?.userId ?? session?.user.id ?? null;

    if (nextUserId && lastRevenueCatUserIdRef.current !== nextUserId) {
      lastRevenueCatUserIdRef.current = nextUserId;
      console.log("[RevenueCatAuthSync] Syncing RevenueCat login for user:", nextUserId);
      void loginUser(nextUserId).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Unknown RevenueCat login error";
        console.log("[RevenueCatAuthSync] RevenueCat background login error:", message);
      });
      return;
    }

    if (!nextUserId && lastRevenueCatUserIdRef.current) {
      console.log("[RevenueCatAuthSync] Clearing RevenueCat user session");
      lastRevenueCatUserIdRef.current = null;
      void logoutUser();
    }
  }, [isAuthLoading, isReady, loginUser, logoutUser, session?.user.id, user?.userId]);

  return null;
}
