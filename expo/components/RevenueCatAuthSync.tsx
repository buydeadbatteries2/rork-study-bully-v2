import React, { useEffect, useRef } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { useData } from "@/providers/DataProvider";
import { useSubscriptionReconciliation } from "@/hooks/useSubscriptionReconciliation";
import { logSubscriptionDiagnostics, deriveSubscriptionAccess } from "@/hooks/useSubscriptionAccess";
import { REVENUECAT_ENTITLEMENTS } from "@/constants/colors";

/**
 * Syncs RevenueCat login state with Supabase auth state.
 * Also triggers server-side reconciliation when RevenueCat and
 * Supabase disagree on subscription status.
 *
 * In development, logs non-sensitive diagnostics:
 * - authenticated Supabase user ID
 * - RevenueCat current App User ID
 * - active entitlement IDs
 * - entitlement active state
 * - entitlement expiration date
 * - Supabase subscription status
 * - Supabase expiration date
 */
export function RevenueCatAuthSync() {
  const { user, session, isAuthLoading } = useAuth();
  const {
    isReady,
    loginUser,
    logoutUser,
    customerInfo,
    isCustomerInfoFetched,
    getCurrentAppUserId,
  } = useRevenueCat();
  const { subscription } = useData();
  const { reconcileIfDisagreement, reconcileIfStale } = useSubscriptionReconciliation();
  const lastRevenueCatUserIdRef = useRef<string | null>(null);
  const lastDiagnosticsLogRef = useRef<number>(0);

  // Sync RevenueCat login with Supabase auth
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

  // Trigger reconciliation when RC and Supabase disagree
  useEffect(() => {
    if (!isReady || !isCustomerInfoFetched || !user?.userId) return;
    void reconcileIfDisagreement();
  }, [isReady, isCustomerInfoFetched, user?.userId, reconcileIfDisagreement]);

  // Trigger reconciliation when app foregrounds with stale DB record
  useEffect(() => {
    if (!isReady || !isCustomerInfoFetched || !user?.userId) return;
    void reconcileIfStale();
  }, [isReady, isCustomerInfoFetched, user?.userId, reconcileIfStale]);

  // Development-only diagnostics — logs non-sensitive identifiers only
  useEffect(() => {
    if (!__DEV__) return;
    if (!isReady || !isAuthLoading) return;

    const now = Date.now();
    if (now - lastDiagnosticsLogRef.current < 10_000) return;
    lastDiagnosticsLogRef.current = now;

    const supabaseUserId = user?.userId ?? session?.user.id ?? null;
    const access = deriveSubscriptionAccess(customerInfo, subscription, isCustomerInfoFetched);

    // Get RC App User ID (fire and forget — logged when available)
    void getCurrentAppUserId().then((rcAppUserId) => {
      logSubscriptionDiagnostics(supabaseUserId, rcAppUserId, access);
    }).catch(() => {
      logSubscriptionDiagnostics(supabaseUserId, null, access);
    });
  }, [customerInfo, subscription, isCustomerInfoFetched, isReady, isAuthLoading, user?.userId, session?.user.id, getCurrentAppUserId]);

  return null;
}
