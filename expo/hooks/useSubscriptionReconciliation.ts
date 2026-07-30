/**
 * Client-side subscription reconciliation trigger.
 *
 * Calls the server-side reconciliation endpoint to repair Supabase
 * when RevenueCat and Supabase disagree. The server verifies the
 * Supabase JWT and queries RevenueCat using the RC secret key.
 *
 * Triggers:
 * - after RevenueCat login when Supabase and RC disagree
 * - after purchase
 * - after restore
 * - manually from "Restore Purchases"
 * - when app foregrounds and DB record is stale
 */

import { useCallback, useRef } from "react";
import { trpc, trpcClient } from "@/lib/trpc";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { useData } from "@/providers/DataProvider";
import { REVENUECAT_ENTITLEMENTS } from "@/constants/colors";

const RECONCILE_MIN_INTERVAL_MS = 30_000; // 30 seconds
const RECONCILE_STALE_DB_MS = 5 * 60 * 1000; // 5 minutes

export function useSubscriptionReconciliation() {
  const { user } = useAuth();
  const { customerInfo, isCustomerInfoFetched } = useRevenueCat();
  const { subscription, syncSubscriptionFromSupabase } = useData();
  const lastReconcileRef = useRef<number>(0);

  const reconcile = useCallback(async (): Promise<void> => {
    const now = Date.now();
    if (now - lastReconcileRef.current < RECONCILE_MIN_INTERVAL_MS) {
      console.log("[Reconciliation] Skipping — too soon since last reconcile");
      return;
    }
    lastReconcileRef.current = now;

    try {
      console.log("[Reconciliation] Triggering server-side reconciliation");
      const result = await trpcClient.reconciliation.reconcileMySubscription.mutate();
      console.log("[Reconciliation] Result:", {
        success: result.success,
        reconciled: result.reconciled,
        isProActive: result.isProActive,
        tier: result.tier,
        status: result.status,
      });

      if (result.success && user?.userId) {
        // Re-sync from Supabase to pick up the repaired record
        await syncSubscriptionFromSupabase(user.userId);
      }
    } catch (error) {
      console.log("[Reconciliation] Error:", error);
    }
  }, [syncSubscriptionFromSupabase, user?.userId]);

  /**
   * Reconcile when Supabase says expired/inactive but RC has an active entitlement.
   * This is the core repair path for the reported bug.
   */
  const reconcileIfDisagreement = useCallback(async (): Promise<void> => {
    if (!isCustomerInfoFetched || !customerInfo) {
      console.log("[Reconciliation] RC not loaded yet, skipping disagreement check");
      return;
    }

    const rcHasPro = !!customerInfo.entitlements.active[REVENUECAT_ENTITLEMENTS.pro]
      || !!customerInfo.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual];
    const rcHasStarter = !!customerInfo.entitlements.active[REVENUECAT_ENTITLEMENTS.starter];
    const rcHasActiveEntitlement = rcHasPro || rcHasStarter;

    const supabaseLooksExpired = subscription.status === "expired"
      || subscription.status === "inactive";

    if (rcHasActiveEntitlement && supabaseLooksExpired) {
      console.log("[Reconciliation] Disagreement detected: RC active but Supabase expired/inactive — triggering repair");
      await reconcile();
    }
  }, [customerInfo, isCustomerInfoFetched, reconcile, subscription.status]);

  /**
   * Reconcile when the app foregrounds and the DB record hasn't been
   * verified recently (last_verified_at is stale or missing).
   */
  const reconcileIfStale = useCallback(async (): Promise<void> => {
    const now = Date.now();
    const renewalMs = subscription.renewalDate ? new Date(subscription.renewalDate).getTime() : 0;

    // If renewal date is in the past but RC says active, reconcile
    if (renewalMs > 0 && renewalMs < now && isCustomerInfoFetched && customerInfo) {
      const rcHasActive = !!customerInfo.entitlements.active[REVENUECAT_ENTITLEMENTS.pro]
        || !!customerInfo.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual]
        || !!customerInfo.entitlements.active[REVENUECAT_ENTITLEMENTS.starter];
      if (rcHasActive) {
        console.log("[Reconciliation] Stale DB record with past renewal date but RC active — triggering repair");
        await reconcile();
      }
    }
  }, [customerInfo, isCustomerInfoFetched, reconcile, subscription.renewalDate]);

  return {
    reconcile,
    reconcileIfDisagreement,
    reconcileIfStale,
  };
}
