import createContextHook from "@nkzw/create-context-hook";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { AppState, Platform } from "react-native";
import Purchases, {
  type CustomerInfo,
  type PurchasesPackage,
  type PurchasesStoreProduct,
  LOG_LEVEL,
} from "react-native-purchases";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  REVENUECAT_AD_PACKAGE_IDS,
  REVENUECAT_AD_PRODUCT_IDS,
  REVENUECAT_ENTITLEMENTS,
  REVENUECAT_OFFERING,
  REVENUECAT_PACKAGE_IDS,
  REVENUECAT_PRODUCT_IDS,
} from "@/constants/colors";
import { getSafeSession, isNetworkFetchError, supabase } from "@/lib/supabase";

type RevenueCatOfferings = Awaited<ReturnType<typeof Purchases.getOfferings>>;

function getRCApiKey(): string {
  if (__DEV__ || Platform.OS === "web") {
    return process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY ?? "";
  }
  return (
    Platform.select({
      ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
      android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      default: process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY,
    }) ?? ""
  );
}

function normalizeRevenueCatError(error: unknown, fallbackMessage: string): Error {
  if (isNetworkFetchError(error)) {
    return new Error(fallbackMessage);
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error(fallbackMessage);
}

function isRevenueCatUnconfiguredError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  return message.includes("no singleton instance") || message.includes("configure purchases");
}

function isUnsupportedRevenueCatWebOperationError(error: unknown, operationName: string): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  return message.includes(`${operationName.toLowerCase()} is not supported on web platform`) || message.includes("not supported on web platform");
}

function isWebRevenueCatEnvironment(): boolean {
  return Platform.OS === "web" || typeof window !== "undefined";
}

function getAvailableProductIds(offerings: RevenueCatOfferings | null | undefined): string[] {
  if (!offerings) {
    return [];
  }

  const productIds = new Set<string>();
  for (const offering of Object.values(offerings.all)) {
    if (!offering?.availablePackages) {
      continue;
    }

    for (const pkg of offering.availablePackages) {
      productIds.add(pkg.product.identifier);
    }
  }

  return [...productIds];
}

function addLookupIdentifiers(target: Set<string>, values: Array<string | undefined>): void {
  for (const value of values) {
    const normalizedValue = value?.trim();
    if (normalizedValue) {
      target.add(normalizedValue);
    }
  }
}

function getProductLookupIdentifiers(productId: string): string[] {
  const identifiers = new Set<string>([productId]);

  const starterLookupIds = [
    REVENUECAT_PRODUCT_IDS.starter,
    REVENUECAT_PACKAGE_IDS.starter,
    process.env.EXPO_PUBLIC_REVENUECAT_STARTER_TEST_PRODUCT_ID ?? "starter_monthly",
    process.env.EXPO_PUBLIC_REVENUECAT_STARTER_IOS_PRODUCT_ID ?? "study_bully_starter_plan_basic",
    process.env.EXPO_PUBLIC_REVENUECAT_STARTER_ANDROID_PRODUCT_ID,
    "starter_monthly",
    "study_bully_starter_plan_basic",
    "study_bully_starter",
    "$rc_monthly",
    "test_monthly_starter",
  ];
  if (starterLookupIds.includes(productId)) {
    addLookupIdentifiers(identifiers, starterLookupIds);
  }

  const proLookupIds = [
    REVENUECAT_PRODUCT_IDS.pro,
    REVENUECAT_PACKAGE_IDS.pro,
    process.env.EXPO_PUBLIC_REVENUECAT_PRO_TEST_PRODUCT_ID ?? "pro_monthly",
    process.env.EXPO_PUBLIC_REVENUECAT_PRO_IOS_PRODUCT_ID ?? "stuby_bully_pro_plan",
    process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANDROID_PRODUCT_ID,
    "pro_monthly",
    "stuby_bully_pro_plan",
    "study_bully_pro",
    "Monthly_Pro",
    "monthly",
  ];
  if (proLookupIds.includes(productId)) {
    addLookupIdentifiers(identifiers, proLookupIds);
  }

  const proAnnualLookupIds = [
    REVENUECAT_PRODUCT_IDS.pro_annual,
    REVENUECAT_PACKAGE_IDS.pro_annual,
    process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_TEST_PRODUCT_ID ?? "pro_annual_test",
    process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_IOS_PRODUCT_ID ?? "study_bully_pro_annual_plan",
    process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_ANDROID_PRODUCT_ID,
    "pro_annual_test",
    "study_bully_pro_annual_plan",
    "study_bully_pro_annual",
    "pro annual plan",
    "pro_annual",
  ];
  if (proAnnualLookupIds.includes(productId)) {
    addLookupIdentifiers(identifiers, proAnnualLookupIds);
  }

  const schoolAdLookupIds = [
    REVENUECAT_AD_PRODUCT_IDS.school,
    REVENUECAT_AD_PACKAGE_IDS.school,
    process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_TEST_PRODUCT_ID ?? "school_ads",
    process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_IOS_PRODUCT_ID ?? "school_banner_placement",
    process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_ANDROID_PRODUCT_ID,
    "school_ads",
    "school_banner_placement",
    "school_age_banner_ads",
    "school_age_banner",
    "school age ads",
    "school_age_advertisement",
    "school_age_ad_space",
    "school_advertisement",
    "school_ad_space",
    "school",
  ];
  if (schoolAdLookupIds.includes(productId)) {
    addLookupIdentifiers(identifiers, schoolAdLookupIds);
  }

  const adultAdLookupIds = [
    REVENUECAT_AD_PRODUCT_IDS.college,
    REVENUECAT_AD_PRODUCT_IDS.careers,
    REVENUECAT_AD_PACKAGE_IDS.college,
    REVENUECAT_AD_PACKAGE_IDS.careers,
    process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_TEST_PRODUCT_ID ?? "adult_ads",
    process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_TEST_PRODUCT_ID ?? "adult_ads",
    process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_IOS_PRODUCT_ID ?? "adult_banner_placement",
    process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_IOS_PRODUCT_ID ?? "adult_banner_placement",
    process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_ANDROID_PRODUCT_ID,
    process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_ANDROID_PRODUCT_ID,
    "adult_ads",
    "adult_banner_placement",
    "adult_banner_ads",
    "college_banner_ads",
    "college career ads",
    "college_and_careers_advertisement",
    "college_advertisement",
    "college_ad_space",
    "college",
    "careers_advertisement",
    "careers_ad_space",
    "careers",
  ];
  if (adultAdLookupIds.includes(productId)) {
    addLookupIdentifiers(identifiers, adultAdLookupIds);
  }

  return [...identifiers];
}

function isAdvertisementProductLookup(productId: string): boolean {
  const normalizedProductId = productId.toLowerCase();
  const knownAdLookupIds = new Set<string>(
    [
      ...getProductLookupIdentifiers(REVENUECAT_AD_PRODUCT_IDS.school),
      ...getProductLookupIdentifiers(REVENUECAT_AD_PRODUCT_IDS.college),
      ...getProductLookupIdentifiers(REVENUECAT_AD_PRODUCT_IDS.careers),
    ].map((value) => value.toLowerCase()),
  );

  return (
    knownAdLookupIds.has(normalizedProductId) ||
    normalizedProductId.includes("advertisement") ||
    normalizedProductId.includes("ad_") ||
    normalizedProductId.includes("ads_") ||
    normalizedProductId.includes("banner")
  );
}

function isProSubscriptionIdentifier(identifier: string | null | undefined): boolean {
  const normalizedIdentifier = identifier?.trim().toLowerCase() ?? "";
  if (!normalizedIdentifier) {
    return false;
  }

  const proLookupIds = new Set<string>(
    [
      ...getProductLookupIdentifiers(REVENUECAT_PRODUCT_IDS.pro),
      ...getProductLookupIdentifiers(REVENUECAT_PRODUCT_IDS.pro_annual),
    ].map((value) => value.toLowerCase()),
  );

  return (
    proLookupIds.has(normalizedIdentifier) ||
    normalizedIdentifier.includes("pro") ||
    normalizedIdentifier.includes("annual")
  );
}

function getCustomerInfoExpirationDate(info: CustomerInfo, productId: string | null): string | null {
  if (!productId) {
    return null;
  }

  const expirationDates = info.allExpirationDates as Record<string, string | null | undefined> | undefined;
  return expirationDates?.[productId] ?? null;
}

const apiKey = getRCApiKey();

let didBootstrapRevenueCat = false;

async function ensureRevenueCatConfigured(): Promise<boolean> {
  if (!apiKey) {
    console.warn("[RevenueCat] No API key found, purchases will not work");
    return false;
  }

  try {
    const isConfigured = await Purchases.isConfigured();
    console.log("[RevenueCat] isConfigured:", isConfigured);
    if (!isConfigured) {
      console.log("[RevenueCat] SDK not configured, configuring now");
      Purchases.configure({ apiKey });
    }

    if (__DEV__) {
      await Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    }

    return true;
  } catch (error) {
    console.log("[RevenueCat] Failed to verify configuration, forcing configure", error);

    try {
      Purchases.configure({ apiKey });
      if (__DEV__) {
        await Purchases.setLogLevel(LOG_LEVEL.DEBUG);
      }
      return true;
    } catch (configureError) {
      console.log("[RevenueCat] Forced configure failed", configureError);
      return false;
    }
  }
}

async function runRevenueCatOperation<T>(
  operationName: string,
  operation: () => Promise<T>,
): Promise<T> {
  await ensureRevenueCatConfigured();

  try {
    return await operation();
  } catch (error) {
    if (!isRevenueCatUnconfiguredError(error)) {
      throw error;
    }

    console.log("[RevenueCat] SDK lost connection during", operationName, "retrying after reconfigure");
    const didReconnect = await ensureRevenueCatConfigured();
    if (!didReconnect) {
      throw error;
    }

    return operation();
  }
}

async function refreshRevenueCatCaches(): Promise<void> {
  if (isWebRevenueCatEnvironment()) {
    console.log("[RevenueCat] Skipping invalidateCustomerInfoCache in web runtime and relying on query refetch");
    return;
  }

  try {
    await runRevenueCatOperation("invalidateCustomerInfoCache", async () => {
      await Purchases.invalidateCustomerInfoCache();
    });
  } catch (error) {
    if (isUnsupportedRevenueCatWebOperationError(error, "invalidateCustomerInfoCache")) {
      console.log("[RevenueCat] invalidateCustomerInfoCache is unavailable in this runtime, skipping cache invalidation");
      return;
    }

    throw error;
  }
}

function bootstrapRevenueCat(): void {
  if (didBootstrapRevenueCat) {
    return;
  }

  didBootstrapRevenueCat = true;
  void ensureRevenueCatConfigured();
}

bootstrapRevenueCat();

export const [RevenueCatProvider, useRevenueCat] = createContextHook(() => {
  const queryClient = useQueryClient();
  const isReady = !!apiKey;

  const customerInfoQuery = useQuery({
    queryKey: ["revenuecat", "customerInfo"],
    queryFn: async () => {
      try {
        console.log("[RevenueCat] Fetching customer info");
        const info = await runRevenueCatOperation("getCustomerInfo", async () => Purchases.getCustomerInfo());
        console.log("[RevenueCat] Customer info:", JSON.stringify(info.entitlements.active));
        return info;
      } catch (error) {
        const normalizedError = normalizeRevenueCatError(
          error,
          "Unable to reach RevenueCat right now. Please check your connection and try again.",
        );
        console.log("[RevenueCat] Customer info fetch error:", normalizedError.message, error);
        throw normalizedError;
      }
    },
    enabled: isReady,
    staleTime: 1000 * 60 * 5,
    retry: 2,
    retryDelay: (attempt: number) => Math.min(1000 * 2 ** attempt, 4000),
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: async () => {
      try {
        console.log("[RevenueCat] Fetching offerings");
        const offerings = await runRevenueCatOperation("getOfferings", async () => Purchases.getOfferings());
        console.log("[RevenueCat] Offerings:", JSON.stringify(Object.keys(offerings.all)));
        console.log("[RevenueCat] Available products:", JSON.stringify(getAvailableProductIds(offerings)));
        return offerings;
      } catch (error) {
        const normalizedError = normalizeRevenueCatError(
          error,
          "Unable to load purchase options right now. Please check your connection and try again.",
        );
        console.log("[RevenueCat] Offerings fetch error:", normalizedError.message, error);
        throw normalizedError;
      }
    },
    enabled: isReady,
    staleTime: 1000 * 60 * 10,
    retry: false,
  });

  const fetchUserIdentity = useCallback(async (userId: string): Promise<{ userName: string | null; email: string | null }> => {
    let profileUserName: string | null = null;
    let profileEmail: string | null = null;

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, email")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        console.log("[RevenueCat] fetchUserIdentity profile error:", error.message, error.code);
      }

      const profile = data as { display_name?: string | null; email?: string | null } | null;
      profileUserName = profile?.display_name?.trim() ? profile.display_name : null;
      profileEmail = profile?.email ?? null;
    } catch (error) {
      console.log("[RevenueCat] fetchUserIdentity profile exception:", error);
    }

    const session = await getSafeSession();
    const sessionMatchesUser = session?.user.id === userId;
    const rawSessionDisplayName = sessionMatchesUser ? session?.user.user_metadata?.display_name : null;
    const sessionUserName = typeof rawSessionDisplayName === "string" && rawSessionDisplayName.trim().length > 0
      ? rawSessionDisplayName
      : null;
    const sessionEmail = sessionMatchesUser ? session?.user.email ?? null : null;

    return {
      userName: profileUserName ?? sessionUserName ?? profileEmail?.split("@")[0] ?? sessionEmail?.split("@")[0] ?? null,
      email: profileEmail ?? sessionEmail,
    };
  }, []);

  const purchaseMutation = useMutation({
    mutationFn: async (pkg: PurchasesPackage) => {
      try {
        console.log("[RevenueCat] Purchasing package:", pkg.identifier, "product:", pkg.product.identifier, "offering:", pkg.offeringIdentifier);
        const { customerInfo } = await runRevenueCatOperation("purchasePackage", async () => Purchases.purchasePackage(pkg));
        console.log("[RevenueCat] Package purchase completed, active entitlements:", JSON.stringify(Object.keys(customerInfo.entitlements.active)));
        return customerInfo;
      } catch (error) {
        console.log("[RevenueCat] Package purchase raw error:", JSON.stringify(error, Object.getOwnPropertyNames(error as object)));
        const errorMessage = error instanceof Error ? error.message : String(error);
        if (errorMessage.toLowerCase().includes("receipt") || errorMessage.toLowerCase().includes("invalid")) {
          throw new Error(
            "Purchase Failed: The receipt could not be validated. This usually means the App Store Shared Secret is not configured in RevenueCat. Please contact support.",
          );
        }
        throw normalizeRevenueCatError(
          error,
          "Unable to complete the purchase right now. Please check your connection and try again.",
        );
      }
    },
    onSuccess: (customerInfo) => {
      console.log("[RevenueCat] Purchase successful, updating customer info cache");
      queryClient.setQueryData(["revenuecat", "customerInfo"], customerInfo);
      void syncCustomerInfoToSupabase(customerInfo);
    },
    onError: (error: Error) => {
      console.log("[RevenueCat] Purchase error:", error.message);
    },
  });

  const purchaseStoreProductMutation = useMutation({
    mutationFn: async (product: PurchasesStoreProduct) => {
      try {
        console.log("[RevenueCat] Purchasing store product:", product.identifier, "category:", product.productCategory, "price:", product.price);
        const { customerInfo } = await runRevenueCatOperation("purchaseStoreProduct", async () => Purchases.purchaseStoreProduct(product));
        console.log("[RevenueCat] Store product purchase completed, active entitlements:", JSON.stringify(Object.keys(customerInfo.entitlements.active)));
        return customerInfo;
      } catch (error) {
        console.log("[RevenueCat] Store product purchase raw error:", JSON.stringify(error, Object.getOwnPropertyNames(error as object)));
        const errorMessage = error instanceof Error ? error.message : String(error);
        if (errorMessage.toLowerCase().includes("receipt") || errorMessage.toLowerCase().includes("invalid")) {
          throw new Error(
            "Purchase Failed: The receipt could not be validated. This usually means the App Store Shared Secret is not configured in RevenueCat. Please contact support.",
          );
        }
        throw normalizeRevenueCatError(
          error,
          "Unable to complete the purchase right now. Please check your connection and try again.",
        );
      }
    },
    onSuccess: (customerInfo) => {
      console.log("[RevenueCat] Store product purchase successful, updating customer info cache");
      queryClient.setQueryData(["revenuecat", "customerInfo"], customerInfo);
      void syncCustomerInfoToSupabase(customerInfo);
    },
    onError: (error: Error) => {
      console.log("[RevenueCat] Store product purchase error:", error.message);
    },
  });

  const findPackageByProductId = useCallback(
    (
      productId: string,
      offerings: RevenueCatOfferings | null | undefined,
      preferredOfferingId?: string,
    ): PurchasesPackage | null => {
      if (!offerings) {
        return null;
      }

      const candidateOfferings = [
        preferredOfferingId ? offerings.all[preferredOfferingId] : null,
        offerings.current,
        ...Object.values(offerings.all),
      ];

      const lookupIdentifiers = getProductLookupIdentifiers(productId);

      for (const offering of candidateOfferings) {
        if (!offering?.availablePackages) {
          continue;
        }

        const targetPackage = offering.availablePackages.find((pkg) => {
          return lookupIdentifiers.includes(pkg.product.identifier) || lookupIdentifiers.includes(pkg.identifier);
        }) ?? null;
        if (targetPackage) {
          console.log(
            "[RevenueCat] Matched product",
            productId,
            "lookupIdentifiers:",
            lookupIdentifiers,
            "to package",
            targetPackage.identifier,
            "storeProduct:",
            targetPackage.product.identifier,
            "in offering",
            offering.identifier,
          );
          return targetPackage;
        }
      }

      return null;
    },
    [],
  );

  const findStoreProductByProductId = useCallback(
    async (productId: string): Promise<PurchasesStoreProduct | null> => {
      const lookupIdentifiers = getProductLookupIdentifiers(productId);
      const categories = isAdvertisementProductLookup(productId)
        ? [Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION, Purchases.PRODUCT_CATEGORY.SUBSCRIPTION]
        : [Purchases.PRODUCT_CATEGORY.SUBSCRIPTION, Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION];

      for (const category of categories) {
        try {
          console.log(
            "[RevenueCat] Directly fetching store products for",
            productId,
            "lookupIdentifiers:",
            lookupIdentifiers,
            "category:",
            category,
          );
          const products = await runRevenueCatOperation(
            `getProducts:${productId}:${category}`,
            async () => Purchases.getProducts(lookupIdentifiers, category),
          );
          console.log(
            "[RevenueCat] Direct product lookup results for",
            productId,
            "category:",
            category,
            "products:",
            products.map((product) => product.identifier),
          );
          const targetProduct = products.find((product) => lookupIdentifiers.includes(product.identifier)) ?? null;
          if (targetProduct) {
            console.log(
              "[RevenueCat] Matched direct store product",
              productId,
              "to",
              targetProduct.identifier,
              "category:",
              targetProduct.productCategory,
            );
            return targetProduct;
          }
        } catch (error) {
          console.log(
            "[RevenueCat] Direct product lookup failed for",
            productId,
            "category:",
            category,
            error,
          );
        }
      }

      return null;
    },
    [],
  );

  const purchasePackage = useCallback(
    async (pkg: PurchasesPackage): Promise<CustomerInfo> => {
      return purchaseMutation.mutateAsync(pkg);
    },
    [purchaseMutation],
  );

  const purchaseProduct = useCallback(
    async (productId: string, preferredOfferingId?: string): Promise<CustomerInfo> => {
      if (!isReady) {
        throw new Error("Payments are unavailable right now. Please try again in a moment.");
      }

      if (!productId) {
        throw new Error("This product is not configured for purchase.");
      }

      const latestOfferings = offeringsQuery.data ?? (await offeringsQuery.refetch()).data ?? null;
      const isSubscriptionOfferingPurchase = preferredOfferingId === REVENUECAT_OFFERING;
      const subscriptionOffering = isSubscriptionOfferingPurchase ? latestOfferings?.all[REVENUECAT_OFFERING] ?? null : null;
      const availableSubscriptionPackages = subscriptionOffering?.availablePackages ?? [];
      const targetPackage = findPackageByProductId(productId, latestOfferings, preferredOfferingId);

      if (isSubscriptionOfferingPurchase) {
        console.log("[RevenueCat] subscription offering =", subscriptionOffering?.identifier ?? null);
        console.log("[RevenueCat] available subscription packages =", availableSubscriptionPackages.map((pkg) => ({
          identifier: pkg.identifier,
          productIdentifier: pkg.product.identifier,
        })));
        console.log("[RevenueCat] requested productId =", productId);
        console.log("[RevenueCat] matched package identifier =", targetPackage?.identifier ?? null);
        console.log("[RevenueCat] matched package product identifier =", targetPackage?.product.identifier ?? null);
      }

      if (targetPackage) {
        return purchaseMutation.mutateAsync(targetPackage);
      }

      if (isSubscriptionOfferingPurchase) {
        console.log("[RevenueCat] direct product fallback blocked for subscription =", productId);
        throw new Error("This subscription is not configured in the RevenueCat subscription offering.");
      }

      const directStoreProduct = await findStoreProductByProductId(productId);
      if (directStoreProduct) {
        return purchaseStoreProductMutation.mutateAsync(directStoreProduct);
      }

      const availableProductIds = getAvailableProductIds(latestOfferings);
      console.log("[RevenueCat] Unable to find product in offerings or direct product lookup:", productId, "lookupIdentifiers:", getProductLookupIdentifiers(productId), "available:", availableProductIds);
      if (isAdvertisementProductLookup(productId)) {
        throw new Error(
          availableProductIds.length > 0
            ? `Ad purchases are not configured in RevenueCat for this store yet. Available products: ${availableProductIds.join(", ")}`
            : "Ad purchases are unavailable right now because no RevenueCat products are available.",
        );
      }
      throw new Error(
        availableProductIds.length > 0
          ? `This purchase is not configured in RevenueCat yet. Available products: ${availableProductIds.join(", ")}`
          : "No RevenueCat products are available right now.",
      );
    },
    [findPackageByProductId, findStoreProductByProductId, isReady, offeringsQuery, purchaseMutation, purchaseStoreProductMutation],
  );

  const restoreMutation = useMutation({
    mutationFn: async () => {
      try {
        console.log("[RevenueCat] Restoring purchases");
        const customerInfo = await runRevenueCatOperation("restorePurchases", async () => Purchases.restorePurchases());
        return customerInfo;
      } catch (error) {
        throw normalizeRevenueCatError(
          error,
          "Unable to restore purchases right now. Please check your connection and try again.",
        );
      }
    },
    onSuccess: (customerInfo) => {
      console.log("[RevenueCat] Restore successful");
      queryClient.setQueryData(["revenuecat", "customerInfo"], customerInfo);
      void syncCustomerInfoToSupabase(customerInfo);
    },
    onError: (error: Error) => {
      console.log("[RevenueCat] Restore error:", error.message);
    },
  });

  const reconnectRevenueCat = useCallback(async () => {
    if (!isReady) {
      console.log("[RevenueCat] reconnect skipped because SDK is not ready");
      return;
    }

    console.log("[RevenueCat] Reconnecting SDK and refreshing caches");
    const didEnsureConnection = await ensureRevenueCatConfigured();
    if (!didEnsureConnection) {
      console.log("[RevenueCat] reconnect failed because SDK could not be configured");
      return;
    }

    try {
      await refreshRevenueCatCaches();
    } catch (error) {
      console.log("[RevenueCat] Cache refresh failed during reconnect:", error);
    }

    await Promise.allSettled([customerInfoQuery.refetch(), offeringsQuery.refetch()]);
  }, [customerInfoQuery, isReady, offeringsQuery]);

  const syncCustomerInfoToSupabase = useCallback(async (info: CustomerInfo, userId?: string) => {
    const targetUserId = userId ?? info.originalAppUserId;
    if (!targetUserId) {
      console.log("[RevenueCat] syncToSupabase: no userId available, skipping");
      return;
    }

    try {
      const activeEntitlements = Object.keys(info.entitlements.active);
      const activeSubscriptions = info.activeSubscriptions ?? [];
      const proAnnualEntitlement = info.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual];
      const proEntitlement = info.entitlements.active[REVENUECAT_ENTITLEMENTS.pro];
      const starterEntitlement = info.entitlements.active[REVENUECAT_ENTITLEMENTS.starter];
      const subscriptionEntitlement = proAnnualEntitlement ?? proEntitlement ?? starterEntitlement;
      console.log(
        "[RevenueCat] syncToSupabase: userId=",
        targetUserId,
        "entitlements=",
        activeEntitlements,
        "subscriptions=",
        activeSubscriptions,
        "subscriptionProduct=",
        subscriptionEntitlement?.productIdentifier ?? null,
      );

      const { userName, email } = await fetchUserIdentity(targetUserId);

      const { data: existing } = await supabase
        .from("app_subscriptions")
        .select("id, free_access, status, renewal_date, access_until, paused_until, tier, plan")
        .eq("user_id", targetUserId)
        .maybeSingle();

      const existingSubscription = existing as { id: string; free_access?: boolean | null; status?: string | null; renewal_date?: string | null; access_until?: string | null; paused_until?: string | null; tier?: string | null; plan?: string | null } | null;
      const hasFreeAccess = existingSubscription?.free_access === true;

      console.log("[RevenueCat] activeSubscriptions ignored for access", activeSubscriptions);
      const hasProEntitlement = !!proEntitlement || !!proAnnualEntitlement;
      const hasStarterEntitlement = !!starterEntitlement;
      const entitlementTier: "starter" | "pro" | null = hasProEntitlement ? "pro" : hasStarterEntitlement ? "starter" : null;
      const existingTier = existingSubscription?.tier === "starter" ? "starter" : "pro";
      const tier: "starter" | "pro" = entitlementTier ?? existingTier;

      console.log("[RevenueCat] entitlement tier =", entitlementTier);
      console.log(
        "[RevenueCat] syncToSupabase: tier determination:",
        "hasFreeAccess=", hasFreeAccess,
        "hasExisting=", !!existingSubscription,
        "hasProEntitlement=", hasProEntitlement,
        "hasStarterEntitlement=", hasStarterEntitlement,
        "resolvedTier=", tier,
      );

      const existingStatus = existingSubscription?.status ?? null;
      const periodEndMs = existingSubscription?.access_until || existingSubscription?.renewal_date
        ? new Date(existingSubscription.access_until ?? existingSubscription.renewal_date ?? "").getTime()
        : 0;
      const isCancelledStillInPeriod = (existingStatus === "cancelled" || existingStatus === "canceled") && periodEndMs > 0 && Date.now() <= periodEndMs;
      const status = hasFreeAccess || entitlementTier !== null
        ? "active"
        : isCancelledStillInPeriod
          ? "cancelled"
          : periodEndMs > 0 && Date.now() > periodEndMs
            ? "expired"
            : "inactive";
      if (!hasFreeAccess && entitlementTier === null) {
        console.log("[RevenueCat] no active entitlement, not activating subscription");
      }
      const proAnnualPurchaseDate = proAnnualEntitlement?.originalPurchaseDate ?? proAnnualEntitlement?.latestPurchaseDate ?? null;
      const proAnnualRenewalDate = proAnnualPurchaseDate
        ? new Date(new Date(proAnnualPurchaseDate).getTime() + 365 * 24 * 60 * 60 * 1000).toISOString()
        : null;
      const productId = subscriptionEntitlement?.productIdentifier ?? (info.activeSubscriptions ?? [])[0] ?? null;
      const expirationDate = proAnnualRenewalDate ?? subscriptionEntitlement?.expirationDate ?? getCustomerInfoExpirationDate(info, productId);
      const now = new Date().toISOString();
      const payload: Record<string, unknown> = {
        plan: tier,
        tier,
        status,
        max_devices: tier === "pro" ? 5 : 2,
        user_name: userName,
        email,
      };

      if (status === "active") {
        payload.paused_until = null;
        payload.cancelled_at = null;
        payload.access_until = null;
        payload.cancel_at_period_end = false;
        payload.pause_start_date = null;
        payload.pause_months = null;
        payload.pre_pause_plan = null;
        payload.pre_pause_tier = null;
      }
      if (expirationDate) {
        payload.renewal_date = expirationDate;
      }
      if (productId) {
        payload.revenuecat_product_id = productId;
      }

      if (existingSubscription) {
        const { error } = await supabase
          .from("app_subscriptions")
          .update(payload)
          .eq("id", existingSubscription.id);

        if (error) {
          console.log("[RevenueCat] syncToSupabase UPDATE error:", error.message, error.code);
        } else {
          console.log("[RevenueCat] syncToSupabase: updated subscription for", targetUserId);
        }
      } else {
        const hasAnyActiveEntitlement = Object.keys(info.entitlements.active).length > 0;

        if (!hasAnyActiveEntitlement && !hasFreeAccess) {
          console.log("[RevenueCat] no active entitlement, not activating subscription");
          console.log("[RevenueCat] syncToSupabase: skipping INSERT for new user with no active entitlements", targetUserId);
        } else {
          const { error } = await supabase
            .from("app_subscriptions")
            .insert({
              user_id: targetUserId,
              ...payload,
              max_devices: tier === "pro" ? 5 : 2,
              free_access: false,
              created_at: now,
            });

          if (error) {
            console.log("[RevenueCat] syncToSupabase INSERT error:", error.message, error.code);
          } else {
            console.log("[RevenueCat] syncToSupabase: inserted new subscription for", targetUserId, "as", tier);
          }
        }
      }
    } catch (e) {
      console.log("[RevenueCat] syncToSupabase exception:", e);
    }
  }, [fetchUserIdentity]);

  const lastSyncRef = useRef<number>(0);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    void reconnectRevenueCat();

    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        console.log("[RevenueCat] App became active, refreshing RevenueCat state");
        void reconnectRevenueCat();
      }
    });

    const listener = Purchases.addCustomerInfoUpdateListener((info) => {
      console.log("[RevenueCat] Customer info updated via listener");
      console.log("[RevenueCat] Active entitlements:", JSON.stringify(Object.keys(info.entitlements.active)));
      queryClient.setQueryData(["revenuecat", "customerInfo"], info);

      const now = Date.now();
      if (now - lastSyncRef.current > 5000) {
        lastSyncRef.current = now;
        void syncCustomerInfoToSupabase(info);
      }
    });

    return () => {
      appStateSubscription.remove();
      const sub = listener as unknown as { remove?: () => void };
      if (sub && typeof sub.remove === "function") {
        sub.remove();
      }
    };
  }, [isReady, queryClient, reconnectRevenueCat, syncCustomerInfoToSupabase]);

  const hasEntitlement = useCallback(
    (entitlementId: string): boolean => {
      const info = customerInfoQuery.data;
      if (!info) return false;
      return !!info.entitlements.active[entitlementId];
    },
    [customerInfoQuery.data],
  );

  const getCurrentAppUserId = useCallback(async (): Promise<string | null> => {
    const configured = await ensureRevenueCatConfigured();
    if (!configured) {
      console.log("[RevenueCat] current App User ID unavailable: SDK not configured");
      return null;
    }

    try {
      const appUserId = await Purchases.getAppUserID();
      console.log("[RevenueCat] current App User ID =", appUserId);
      return appUserId ?? null;
    } catch (error) {
      console.log("[RevenueCat] current App User ID error:", error);
      return null;
    }
  }, []);

  const loginUser = useCallback(
    async (userId: string): Promise<CustomerInfo> => {
      if (!isReady) {
        throw new Error("Payments are unavailable right now. Please try again in a moment.");
      }
      console.log("[RevenueCat] loginUser requested userId =", userId);
      try {
        console.log("[RevenueCat] loginUser: logging in without pre-logout");
        const { customerInfo } = await runRevenueCatOperation("logIn", async () => Purchases.logIn(userId));
        const currentAppUserId = await getCurrentAppUserId();
        console.log("[RevenueCat] loginUser current App User ID after login =", currentAppUserId);
        console.log("[RevenueCat] loginUser originalAppUserId =", customerInfo.originalAppUserId);
        console.log("[RevenueCat] loginUser aliases/original may differ; current App User ID is the authority");

        if (currentAppUserId !== userId) {
          console.log("[RevenueCat] warning: current App User ID does not match Supabase user after login, continuing anyway", {
            requestedUserId: userId,
            currentAppUserId,
            originalAppUserId: customerInfo.originalAppUserId,
          });
        }

        console.log("[RevenueCat] Login successful, active entitlements:", JSON.stringify(Object.keys(customerInfo.entitlements.active)));
        queryClient.setQueryData(["revenuecat", "customerInfo"], customerInfo);
        await syncCustomerInfoToSupabase(customerInfo, userId);
        return customerInfo;
      } catch (error) {
        const normalizedError = normalizeRevenueCatError(
          error,
          "Unable to connect your account to RevenueCat right now. Please try again.",
        );
        console.log("[RevenueCat] Login error:", normalizedError.message, error);
        throw normalizedError;
      }
    },
    [getCurrentAppUserId, isReady, queryClient, syncCustomerInfoToSupabase],
  );

  const logoutUser = useCallback(async () => {
    if (!isReady) return;
    console.log("[RevenueCat] Logging out user");
    try {
      const customerInfo = await runRevenueCatOperation("logOut", async () => Purchases.logOut());
      queryClient.setQueryData(["revenuecat", "customerInfo"], customerInfo);
    } catch (error) {
      const normalizedError = normalizeRevenueCatError(
        error,
        "Unable to disconnect RevenueCat right now. Please try again.",
      );
      console.log("[RevenueCat] Logout error:", normalizedError.message, error);
    }
  }, [isReady, queryClient]);

  return useMemo(() => ({
    isReady,
    customerInfo: customerInfoQuery.data ?? null,
    isLoadingCustomerInfo: customerInfoQuery.isLoading,
    isCustomerInfoFetched: customerInfoQuery.isFetched,
    customerInfoError: customerInfoQuery.error ?? null,
    offerings: offeringsQuery.data ?? null,
    isLoadingOfferings: offeringsQuery.isLoading,
    purchasePackage,
    purchaseProduct,
    isPurchasing: purchaseMutation.isPending || purchaseStoreProductMutation.isPending,
    purchaseError: purchaseMutation.error ?? purchaseStoreProductMutation.error,
    restorePurchases: restoreMutation.mutateAsync,
    isRestoring: restoreMutation.isPending,
    hasEntitlement,
    loginUser,
    logoutUser,
    getCurrentAppUserId,
    reconnectRevenueCat,
    refetchCustomerInfo: customerInfoQuery.refetch,
  }), [
    isReady,
    customerInfoQuery.data,
    customerInfoQuery.isLoading,
    customerInfoQuery.isFetched,
    customerInfoQuery.error,
    offeringsQuery.data,
    offeringsQuery.isLoading,
    purchasePackage,
    purchaseProduct,
    purchaseMutation.isPending,
    purchaseMutation.error,
    purchaseStoreProductMutation.isPending,
    purchaseStoreProductMutation.error,
    restoreMutation.mutateAsync,
    restoreMutation.isPending,
    hasEntitlement,
    loginUser,
    logoutUser,
    getCurrentAppUserId,
    reconnectRevenueCat,
    customerInfoQuery.refetch,
  ]);
});
