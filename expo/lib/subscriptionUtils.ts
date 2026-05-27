import { REVENUECAT_PRODUCT_IDS } from "@/constants/colors";

export type AppVersion = "college" | "careers" | "school" | "adult";
export type SubscriptionTier = "starter" | "pro";
export type EditionSubscriptionPlan = SubscriptionTier;
export type SubscriptionStatus = "active" | "inactive" | "cancelled" | "canceled" | "expired" | "trial" | "trialing";

export type Subscription = {
  plan: EditionSubscriptionPlan;
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  renewalDate?: string;
  cancelledAt?: string;
  accessUntil?: string;
  isFreeTrial?: boolean;
  trialEndsAt?: string;
  trialUsed?: boolean;
  freeAccess?: boolean;
};

export type VersionSubscription = {
  version: AppVersion;
  active: boolean;
  plan: SubscriptionTier;
  startedAt: string;
  expiresAt?: string;
};

export function getSubscriptionTier(plan: SubscriptionTier): SubscriptionTier {
  return plan === "pro" ? "pro" : "starter";
}

export function getSubscriptionEdition(_plan: SubscriptionTier): "school_age" | "college_years" | "careers" {
  return "school_age";
}

export function buildSubscriptionPlan(
  _edition: "school_age" | "college_years" | "careers",
  tier: SubscriptionTier,
): SubscriptionTier {
  return tier;
}

export function appVersionToEdition(version: AppVersion): "school_age" | "college_years" | "careers" {
  switch (version) {
    case "school": return "school_age";
    case "college": return "college_years";
    case "careers": return "careers";
    case "adult": return "college_years";
  }
}

export function formatEditionPlanLabel(plan: SubscriptionTier): string {
  return plan === "pro" ? "Pro" : "Starter";
}

export function getEffectiveSubscriptionStatus(subscription: Subscription, nowMs: number = Date.now()): SubscriptionStatus {
  if (subscription.freeAccess === true) return "active";
  if (subscription.status === "cancelled" || subscription.status === "canceled") {
    const periodEnd = subscription.accessUntil ?? subscription.renewalDate;
    const periodEndMs = periodEnd ? new Date(periodEnd).getTime() : 0;
    return periodEndMs > 0 && nowMs <= periodEndMs ? "cancelled" : "expired";
  }
  if (subscription.status === "trialing") return "expired";
  return subscription.status;
}

export function hasFullSubscriptionAccess(subscription: Subscription): boolean {
  const status = getEffectiveSubscriptionStatus(subscription);
  return status === "active" || status === "trial" || status === "cancelled" || status === "canceled";
}

export function isSubscriptionLocked(subscription: Subscription): boolean {
  const status = getEffectiveSubscriptionStatus(subscription);
  return status === "expired" || status === "inactive" || status === "trialing";
}

export function getProductIdForPlan(version: AppVersion, plan: SubscriptionTier): string | undefined {
  if (version === "school") {
    return plan === "pro" ? REVENUECAT_PRODUCT_IDS.school_pro : REVENUECAT_PRODUCT_IDS.school_starter;
  }
  if (version === "careers") {
    return plan === "pro" ? REVENUECAT_PRODUCT_IDS.careers_pro : REVENUECAT_PRODUCT_IDS.careers_starter;
  }
  return plan === "pro" ? REVENUECAT_PRODUCT_IDS.college_pro : REVENUECAT_PRODUCT_IDS.college_starter;
}
