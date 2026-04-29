import { trpcClient } from "@/lib/trpc";

export type AdEntitlementResult = {
  hasSchoolAgeAds: boolean;
  hasCollegeCareersAds: boolean;
};

const DEFAULT_AD_ENTITLEMENTS: AdEntitlementResult = {
  hasSchoolAgeAds: false,
  hasCollegeCareersAds: false,
};

export async function checkAdEntitlements(userId: string): Promise<AdEntitlementResult> {
  if (!userId) {
    console.log("[adEntitlements] No userId provided, ads disabled");
    return DEFAULT_AD_ENTITLEMENTS;
  }

  try {
    console.log("[adEntitlements] Checking entitlements through backend for user:", userId);
    const result = await trpcClient.revenueCat.getAdEntitlements.query({ userId });
    console.log("[adEntitlements] Result:", JSON.stringify(result));
    return result;
  } catch (error) {
    console.log("[adEntitlements] Backend entitlement check failed:", error);
    return DEFAULT_AD_ENTITLEMENTS;
  }
}
