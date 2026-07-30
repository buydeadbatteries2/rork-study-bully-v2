/**
 * Centralized subscription access derived from RevenueCat CustomerInfo
 * (authoritative for client access) combined with the Supabase subscription
 * record (for backend enforcement and reporting).
 *
 * Pro access is determined by the RevenueCat entitlement being active:
 *   customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]
 * or the pro_annual entitlement. A stale Supabase expiration date must NOT
 * cause an active RevenueCat subscriber to be treated as expired.
 *
 * This is the single source of truth for client-side subscription access.
 * All UI components and data gates should use subscriptionAccess.hasAccess
 * instead of the legacy hasFullSubscriptionAccess(subscription) helper.
 */

import { useMemo } from "react";
import type { CustomerInfo } from "react-native-purchases";
import { REVENUECAT_ENTITLEMENTS } from "@/constants/colors";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { useData, type Subscription, type SubscriptionTier } from "@/providers/DataProvider";
import {
  getEffectiveSubscriptionStatus,
  hasFullSubscriptionAccess as supabaseHasAccess,
} from "@/lib/subscriptionUtils";

export type SubscriptionAccessState = {
  /** True when the RevenueCat Pro or Pro Annual entitlement is currently active. */
  isProActive: boolean;
  /** True when the RevenueCat Starter entitlement is currently active. */
  isStarterActive: boolean;
  /** True when any RevenueCat subscription entitlement is active. */
  hasActiveEntitlement: boolean;
  /** True when free_access is granted in Supabase (admin/promo). */
  hasFreeAccess: boolean;
  /** True when the user should be allowed to create study sources / quizzes. */
  hasAccess: boolean;
  /** Derived tier: "pro" if pro entitlement active, "starter" if starter active, else from Supabase. */
  activeTier: SubscriptionTier;
  /** Entitlement ID that is currently active (pro, pro_annual, or starter). */
  entitlementId: string | null;
  /** Product identifier from the active entitlement. */
  productIdentifier: string | null;
  /** Expiration date from RevenueCat entitlement (ISO string) or Supabase fallback. */
  expirationDate: string | null;
  /** Whether the subscription will renew (not cancelled). */
  willRenew: boolean;
  /** RevenueCat original app user ID. */
  ownershipType: string | null;
  /** Store source ("app_store", "play_store", etc.) from active entitlement. */
  store: string | null;
  /** ISO timestamp of the last time this state was computed. */
  lastCheckedAt: string;
  /** The raw Supabase subscription record. */
  supabaseSubscription: Subscription;
  /** The raw RevenueCat CustomerInfo (or null if not loaded). */
  customerInfo: CustomerInfo | null;
  /** True if RevenueCat CustomerInfo has been fetched at least once. */
  isCustomerInfoLoaded: boolean;
  /** Effective status considering both RC and Supabase. */
  effectiveStatus: "active" | "inactive" | "cancelled" | "canceled" | "expired" | "trial" | "trialing";
};

/**
 * Pure function that derives the authoritative subscription access state
 * from RevenueCat CustomerInfo and the Supabase subscription record.
 *
 * Can be called outside React (e.g., inside DataProvider's callbacks).
 */
export function deriveSubscriptionAccess(
  customerInfo: CustomerInfo | null,
  subscription: Subscription,
  isCustomerInfoLoaded = false,
): SubscriptionAccessState {
  const now = new Date().toISOString();

  const proEntitlement = customerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro] ?? null;
  const proAnnualEntitlement = customerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual] ?? null;
  const starterEntitlement = customerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.starter] ?? null;

  const isProActive = !!proEntitlement || !!proAnnualEntitlement;
  const isStarterActive = !!starterEntitlement;
  const hasActiveEntitlement = isProActive || isStarterActive;
  const hasFreeAccess = subscription.freeAccess === true;

  // Determine the primary active entitlement (pro_annual > pro > starter)
  const primaryEntitlement = proAnnualEntitlement ?? proEntitlement ?? starterEntitlement ?? null;

  // Determine activeTier:
  // - RC Pro active => "pro"
  // - RC Starter active => "starter"
  // - Admin free_access that unlocks Pro => preserve its intended tier
  // - RC loaded with no active entitlement and no admin free access => "starter" (hasAccess will be false)
  // - RC not loaded or unavailable => use cached Supabase tier (don't prematurely revoke)
  let activeTier: SubscriptionTier;
  if (isProActive) {
    activeTier = "pro";
  } else if (isStarterActive) {
    activeTier = "starter";
  } else if (hasFreeAccess) {
    // Admin free_access legitimately unlocks access — preserve the intended tier
    activeTier = subscription.tier ?? "pro";
  } else if (isCustomerInfoLoaded) {
    // RC has been fetched and confirms no active entitlement, and no admin
    // free access — don't keep returning a stale Supabase Pro tier.
    activeTier = "starter";
  } else {
    // RC not loaded or temporarily unavailable — use valid cached Supabase
    // state without prematurely revoking access.
    activeTier = subscription.tier ?? "starter";
  }

  const entitlementId = primaryEntitlement?.productIdentifier
    ? (proAnnualEntitlement ? REVENUECAT_ENTITLEMENTS.pro_annual : proEntitlement ? REVENUECAT_ENTITLEMENTS.pro : starterEntitlement ? REVENUECAT_ENTITLEMENTS.starter : null)
    : null;

  const productIdentifier = primaryEntitlement?.productIdentifier ?? null;
  const expirationDate = primaryEntitlement?.expirationDate
    ?? subscription.renewalDate
    ?? null;

  // willRenew: true when RC entitlement is active and not cancelled,
  // or when Supabase says active/cancelled-but-in-period
  const supabaseStatus = getEffectiveSubscriptionStatus(subscription);
  const willRenew = hasActiveEntitlement
    ? !customerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro]?.unsubscribeDetectedAt
      && !customerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual]?.unsubscribeDetectedAt
    : supabaseStatus === "active";

  const ownershipType = customerInfo?.originalAppUserId ?? null;
  const store = primaryEntitlement?.store ?? null;

  // Determine hasAccess: RC active entitlement OR Supabase free_access OR
  // Supabase says active/trial/cancelled-in-period (but only trust Supabase
  // downgrade when RC has been loaded and confirms no entitlement)
  const supabaseAccess = supabaseHasAccess(subscription);
  const hasAccess = hasActiveEntitlement || hasFreeAccess || (isCustomerInfoLoaded && !hasActiveEntitlement ? false : supabaseAccess);

  // Effective status: RC active => "active", else derive from Supabase
  let effectiveStatus: SubscriptionAccessState["effectiveStatus"];
  if (hasActiveEntitlement || hasFreeAccess) {
    effectiveStatus = "active";
  } else if (isCustomerInfoLoaded && !hasActiveEntitlement) {
    // RC has been checked and confirms no active entitlement
    effectiveStatus = supabaseStatus === "active" ? "expired" : supabaseStatus;
  } else {
    effectiveStatus = supabaseStatus;
  }

  return {
    isProActive,
    isStarterActive,
    hasActiveEntitlement,
    hasFreeAccess,
    hasAccess,
    activeTier,
    entitlementId,
    productIdentifier,
    expirationDate,
    willRenew,
    ownershipType,
    store,
    lastCheckedAt: now,
    supabaseSubscription: subscription,
    customerInfo,
    isCustomerInfoLoaded,
    effectiveStatus,
  };
}

/**
 * Hook that combines RevenueCat CustomerInfo and Supabase subscription
 * into a single authoritative subscription access state.
 *
 * Must be used inside both RevenueCatProvider and DataProvider.
 */
export function useSubscriptionAccess(): SubscriptionAccessState {
  const { customerInfo, isCustomerInfoFetched } = useRevenueCat();
  const { subscription } = useData();

  return useMemo(
    () => deriveSubscriptionAccess(customerInfo, subscription, isCustomerInfoFetched),
    [customerInfo, subscription, isCustomerInfoFetched],
  );
}

/**
 * Development-only diagnostics log for subscription state.
 * Logs only non-sensitive identifiers — never emails or tokens.
 */
export function logSubscriptionDiagnostics(
  supabaseUserId: string | null,
  rcAppUserId: string | null,
  access: SubscriptionAccessState,
): void {
  if (!__DEV__) return;
  console.log("[SubscriptionAccess] diagnostics", {
    supabaseUserId,
    rcAppUserId,
    isProActive: access.isProActive,
    isStarterActive: access.isStarterActive,
    hasActiveEntitlement: access.hasActiveEntitlement,
    hasFreeAccess: access.hasFreeAccess,
    hasAccess: access.hasAccess,
    activeTier: access.activeTier,
    entitlementId: access.entitlementId,
    productIdentifier: access.productIdentifier,
    expirationDate: access.expirationDate,
    willRenew: access.willRenew,
    effectiveStatus: access.effectiveStatus,
    supabaseStatus: getEffectiveSubscriptionStatus(access.supabaseSubscription),
    supabaseTier: access.supabaseSubscription.tier,
    supabaseRenewalDate: access.supabaseSubscription.renewalDate ?? null,
    isCustomerInfoLoaded: access.isCustomerInfoLoaded,
    lastCheckedAt: access.lastCheckedAt,
  });
}
