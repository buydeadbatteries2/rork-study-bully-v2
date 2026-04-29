import * as z from "zod";
import { createTRPCRouter, publicProcedure } from "../create-context";

const BANNER_ADS_API_KEY = process.env.BANNER_ADS?.trim() ?? "";
const SCHOOL_AGE_AD_ENTITLEMENT_IDS = ["entlbd45f3b45a", "school_age_advertisement"] as const;
const COLLEGE_CAREERS_AD_ENTITLEMENT_IDS = ["entl81e219ee44", "college_and_careers_advertisement"] as const;

type RevenueCatEntitlement = {
  expires_date?: string | null;
};

type RevenueCatSubscriberResponse = {
  subscriber?: {
    entitlements?: Record<string, RevenueCatEntitlement | undefined>;
  };
};

function isEntitlementActive(entitlement: RevenueCatEntitlement | undefined): boolean {
  if (!entitlement) {
    return false;
  }

  const expiresDate = entitlement.expires_date ? new Date(entitlement.expires_date) : null;
  return !expiresDate || expiresDate > new Date();
}

function hasAnyActiveEntitlement(
  entitlements: Record<string, RevenueCatEntitlement | undefined>,
  entitlementIds: readonly string[],
): boolean {
  for (const entitlementId of entitlementIds) {
    if (isEntitlementActive(entitlements[entitlementId])) {
      console.log("[RevenueCatRoute] Matched active entitlement:", entitlementId);
      return true;
    }
  }

  return false;
}

export const revenueCatRouter = createTRPCRouter({
  getAdEntitlements: publicProcedure
    .input(
      z.object({
        userId: z.string().min(1),
      }),
    )
    .query(async ({ input }) => {
      const result = {
        hasSchoolAgeAds: false,
        hasCollegeCareersAds: false,
      };

      if (!BANNER_ADS_API_KEY) {
        console.log("[RevenueCatRoute] No BANNER_ADS API key configured, ads disabled");
        return result;
      }

      try {
        console.log("[RevenueCatRoute] Checking ad entitlements for user:", input.userId);
        const response = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(input.userId)}`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${BANNER_ADS_API_KEY}`,
          },
        });

        if (!response.ok) {
          console.log("[RevenueCatRoute] RevenueCat API error:", response.status, response.statusText);
          return result;
        }

        const data = await response.json() as RevenueCatSubscriberResponse;
        const entitlements = data.subscriber?.entitlements ?? {};

        console.log("[RevenueCatRoute] RevenueCat entitlement keys:", JSON.stringify(Object.keys(entitlements)));
        result.hasSchoolAgeAds = hasAnyActiveEntitlement(entitlements, SCHOOL_AGE_AD_ENTITLEMENT_IDS);
        result.hasCollegeCareersAds = hasAnyActiveEntitlement(entitlements, COLLEGE_CAREERS_AD_ENTITLEMENT_IDS);

        console.log("[RevenueCatRoute] Ad entitlements loaded:", JSON.stringify(result));
        return result;
      } catch (error) {
        console.log("[RevenueCatRoute] Failed to load ad entitlements:", error);
        return result;
      }
    }),
});
