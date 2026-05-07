import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Check, Crown, Rocket, Shield, Sparkles, Star, ArrowLeft } from "lucide-react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { getSafeSession } from "@/lib/supabase";
import {
  EDITION_COLORS,
  EDITION_CONFIG,
  REVENUECAT_ENTITLEMENTS,
  REVENUECAT_PRODUCT_IDS,
  REVENUECAT_OFFERING,
} from "@/constants/colors";
import { useButtonSound } from "@/hooks/useButtonSound";
import { safeCanGoBack } from "@/lib/navigation";

type PlanOption = "starter" | "pro" | "pro_annual";

function formatSubscriptionGateDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "the scheduled date";
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

function formatPlanName(plan: string): string {
  return plan === "pro" ? "Pro" : "Starter";
}

const BASE_PLAN_DETAILS = {
  starter: {
    name: "Starter",
    price: "$2.99",
    priceSubtext: "/month",
    icon: Rocket,
    features: [
      "25 study sources per month",
      "40 captures per month",
      "40 quizzes per month",
      "3 active schedules",
      "3 images per quiz",
      "2 snoozes per day",
      "AI-powered quiz generation",
      "Light/Dark themes",
    ],
  },
  pro: {
    name: "Pro Monthly",
    price: "$5.99",
    priceSubtext: "/month",
    icon: Crown,
    features: [
      "100 study sources per month",
      "100 captures per month",
      "Unlimited quizzes",
      "Unlimited schedules",
      "10 images per quiz",
      "10 snoozes per day",
      "AI Counselor (10/day, 310/month)",
      "Custom theme generator",
      "Advanced analytics & streaks",
      "Priority support",
      "7-day free trial",
    ],
  },
  pro_annual: {
    name: "Pro Annual",
    price: "$59.99",
    priceSubtext: "/year",
    icon: Sparkles,
    features: [
      "100 study sources per month",
      "100 captures per month",
      "Unlimited quizzes",
      "Unlimited schedules",
      "10 images per quiz",
      "10 snoozes per day",
      "AI Counselor (10/day, 310/month)",
      "Custom theme generator",
      "Advanced analytics & streaks",
      "Priority support",
      "Save ~16% vs monthly",
      "7-day free trial",
    ],
  },
} as const;

function getPlanDetails(version: string) {
  const proFeatures: string[] = [...BASE_PLAN_DETAILS.pro.features];
  const proAnnualFeatures: string[] = [...BASE_PLAN_DETAILS.pro_annual.features];
  proFeatures.splice(proFeatures.length - 2, 0, "Daily progress PDF");
  proAnnualFeatures.splice(proAnnualFeatures.length - 2, 0, "Daily progress PDF");
  return {
    starter: { ...BASE_PLAN_DETAILS.starter, features: [...BASE_PLAN_DETAILS.starter.features] as string[] },
    pro: {
      ...BASE_PLAN_DETAILS.pro,
      features: proFeatures,
    },
    pro_annual: {
      ...BASE_PLAN_DETAILS.pro_annual,
      features: proAnnualFeatures,
    },
  };
}

export default function SubscriptionGateScreen() {
  const { theme, mode } = useTheme();
  const { user, session, isAuthLoading, restoreUserFromCurrentSession } = useAuth();
  const { appVersion, subscription, setPlan, setHasSelectedPlan, syncSubscriptionFromSupabase } = useData();
  const { purchaseProduct, isPurchasing, isReady: rcReady, customerInfo, hasEntitlement, restorePurchases, refetchCustomerInfo, isLoadingCustomerInfo, isCustomerInfoFetched } = useRevenueCat();

  const [selectedPlan, setSelectedPlan] = useState<PlanOption>("pro_annual");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const { playTap, playSelect, playSuccess } = useButtonSound();

  const PLAN_DETAILS = useMemo(() => getPlanDetails(appVersion), [appVersion]);

  const editionColor = EDITION_COLORS[appVersion].primary;
  const editionTextColor = EDITION_COLORS[appVersion].textOnPrimary;
  const editionConfig = EDITION_CONFIG[appVersion];

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  const currentEntitlementForPlan = useCallback((plan: PlanOption): boolean => {
    const entitlementId = REVENUECAT_ENTITLEMENTS[plan];
    return hasEntitlement(entitlementId);
  }, [hasEntitlement]);

  const isCurrentlyProSubscriber = useMemo(() => {
    return hasEntitlement(REVENUECAT_ENTITLEMENTS.pro) || hasEntitlement(REVENUECAT_ENTITLEMENTS.pro_annual);
  }, [hasEntitlement]);

  const showStatusCard = useMemo(() => {
    return (
      subscription.status === "cancelled" ||
      subscription.status === "canceled"
    );
  }, [subscription.status]);

  const currentStatusLabel = useMemo(() => {
    if (subscription.status === "cancelled" || subscription.status === "canceled") return "Cancelling";
    return subscription.status.charAt(0).toUpperCase() + subscription.status.slice(1);
  }, [subscription.status]);

  const currentPlanLabel = useMemo(() => formatPlanName(subscription.tier), [subscription.tier]);

  const statusBannerText = useMemo(() => {
    if ((subscription.status === "cancelled" || subscription.status === "canceled") && (subscription.accessUntil ?? subscription.renewalDate)) {
      return `Ends on ${formatSubscriptionGateDate(subscription.accessUntil ?? subscription.renewalDate ?? "")}`;
    }
    if (subscription.status === "expired" || subscription.status === "inactive") {
      return "Choose a plan to continue";
    }
    return "Full access is active";
  }, [subscription.accessUntil, subscription.renewalDate, subscription.status]);

  const detectActiveTier = useCallback((info: { entitlements: { active: Record<string, unknown> }; activeSubscriptions?: string[] } | null | undefined): "starter" | "pro" | null => {
    if (!info) return null;
    const active = info.entitlements?.active ?? {};
    const hasPro = !!active[REVENUECAT_ENTITLEMENTS.pro] || !!active[REVENUECAT_ENTITLEMENTS.pro_annual] || (info.activeSubscriptions ?? []).some((s) => s.toLowerCase().includes("pro"));
    const hasStarter = !!active[REVENUECAT_ENTITLEMENTS.starter] || (info.activeSubscriptions ?? []).some((s) => s.toLowerCase().includes("starter"));
    if (hasPro) return "pro";
    if (hasStarter) return "starter";
    return null;
  }, []);

  const confirmTierMismatch = useCallback(async (selectedTier: "starter" | "pro", existingTier: "starter" | "pro"): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      const selectedLabel = selectedTier === "pro" ? "Pro" : "Starter";
      const existingLabel = existingTier === "pro" ? "Pro" : "Starter";
      const manageUrl = Platform.OS === "ios" ? "https://apps.apple.com/account/subscriptions" : Platform.OS === "android" ? "https://play.google.com/store/account/subscriptions" : null;
      Alert.alert(
        "Existing Subscription Found",
        `Your ${Platform.OS === "ios" ? "Apple ID" : "Google account"} already has an active ${existingLabel} subscription (possibly from a previous account on this device). You can continue with ${existingLabel} access, or cancel the existing subscription first to subscribe to ${selectedLabel}.`,
        [
          {
            text: "Manage Subscriptions",
            onPress: () => {
              if (manageUrl) {
                void Linking.openURL(manageUrl);
              }
              resolve(false);
            },
          },
          {
            text: `Continue with ${existingLabel}`,
            style: "default",
            onPress: () => resolve(true),
          },
        ],
        { cancelable: false },
      );
    });
  }, []);

  const reactivateAccess = useCallback(async (tierForPlan: "starter" | "pro", rcCustomerId?: string): Promise<void> => {
    let authenticatedUserId = user?.userId ?? session?.user.id ?? null;
    console.log("[SubscriptionGate] reactivateAccess", { authenticatedUserId, tierForPlan, appVersion, rcCustomerId, isAuthLoading });

    if (!authenticatedUserId) {
      console.log("[SubscriptionGate] reactivateAccess: no in-memory user, attempting to restore session from storage");
      try {
        const restoredProfile = await restoreUserFromCurrentSession();
        if (restoredProfile?.userId) {
          authenticatedUserId = restoredProfile.userId;
        } else {
          const safeSession = await getSafeSession();
          authenticatedUserId = safeSession?.user.id ?? null;
        }
        console.log("[SubscriptionGate] reactivateAccess: post-restore authenticatedUserId =", authenticatedUserId);
      } catch (restoreErr) {
        console.log("[SubscriptionGate] reactivateAccess: session restore error", restoreErr);
      }
    }

    if (!authenticatedUserId) {
      console.log("[SubscriptionGate] reactivateAccess: still no authenticated user after restore");
      router.replace("/(auth)/welcome");
      throw new Error("Please sign in to manage your subscription.");
    }

    await setPlan(tierForPlan, "revenuecat", authenticatedUserId, appVersion, rcCustomerId);
    setHasSelectedPlan(true);

    const latestCustomerInfo = await refetchCustomerInfo();
    const activeEntitlements = latestCustomerInfo.data?.entitlements.active ?? {};
    const activeSubscriptions = latestCustomerInfo.data?.activeSubscriptions ?? [];
    const hasLatestPro = !!activeEntitlements[REVENUECAT_ENTITLEMENTS.pro] || !!activeEntitlements[REVENUECAT_ENTITLEMENTS.pro_annual] || activeSubscriptions.some((identifier) => identifier.toLowerCase().includes("pro"));
    const resolvedTier: "starter" | "pro" = tierForPlan === "pro" || hasLatestPro ? "pro" : "starter";
    const resolvedCustomerId = latestCustomerInfo.data?.originalAppUserId ?? rcCustomerId;
    console.log("[SubscriptionGate] resolved post-purchase tier", { resolvedTier, activeEntitlements: Object.keys(activeEntitlements), activeSubscriptions });

    if (resolvedTier !== tierForPlan || resolvedCustomerId !== rcCustomerId) {
      await setPlan(resolvedTier, "revenuecat", authenticatedUserId, appVersion, resolvedCustomerId);
    }

    void syncSubscriptionFromSupabase(authenticatedUserId);
    router.replace("/");
  }, [appVersion, refetchCustomerInfo, session?.user.id, setHasSelectedPlan, setPlan, syncSubscriptionFromSupabase, user?.userId]);

  const onConfirm = useCallback(async () => {
    try {
      setIsLoading(true);
      const rcProductId = REVENUECAT_PRODUCT_IDS[selectedPlan];
      const expectedEntitlementId = REVENUECAT_ENTITLEMENTS[selectedPlan];

      if (isAuthLoading) {
        console.log("[SubscriptionGate] onConfirm blocked: auth still restoring");
        throw new Error("Restoring your account. Please try again in a moment.");
      }

      if (!rcReady || isLoadingCustomerInfo || !isCustomerInfoFetched) {
        console.log("[SubscriptionGate] onConfirm blocked: RevenueCat not ready", { rcReady, isLoadingCustomerInfo, isCustomerInfoFetched });
        throw new Error("Payments are unavailable right now. Please try again in a moment.");
      }

      if (!rcProductId) {
        throw new Error("This plan is not configured for purchase yet.");
      }

      const tierForPlan: "starter" | "pro" = selectedPlan === "starter" ? "starter" : "pro";
      const isCurrentlyAnnualSubscriber = hasEntitlement(REVENUECAT_ENTITLEMENTS.pro_annual);

      if (selectedPlan === "starter" && (isCurrentlyProSubscriber || isCurrentlyAnnualSubscriber)) {
        console.log("[SubscriptionGate] Pro user trying to downgrade to Starter, opening subscription management");
        if (Platform.OS === "ios") {
          await Linking.openURL("https://apps.apple.com/account/subscriptions");
        } else if (Platform.OS === "android") {
          await Linking.openURL("https://play.google.com/store/account/subscriptions");
        }
        Alert.alert(
          "Manage Subscription",
          "To downgrade to the Starter plan, please cancel your current Pro subscription from your device's subscription settings. Your Pro access will continue until the end of the current billing period, then you can subscribe to Starter.",
        );
        return;
      }

      console.log("[SubscriptionGate] Checking existing entitlements before purchase");
      let existingCustomerInfo = customerInfo;

      if (!existingCustomerInfo) {
        console.log("[SubscriptionGate] No cached customer info, refetching");
        try {
          const refetchResult = await refetchCustomerInfo();
          existingCustomerInfo = refetchResult.data ?? null;
        } catch (refetchErr) {
          console.log("[SubscriptionGate] Refetch customer info failed:", refetchErr);
        }
      }

      const alreadyHasEntitlement = !!existingCustomerInfo?.entitlements.active[expectedEntitlementId];
      console.log("[SubscriptionGate] Already has entitlement?", alreadyHasEntitlement, "for:", expectedEntitlementId);

      if (alreadyHasEntitlement) {
        console.log("[SubscriptionGate] User already has entitlement, skipping purchase and setting plan directly");
        const rcCustomerId = existingCustomerInfo?.originalAppUserId ?? undefined;
        await reactivateAccess(tierForPlan, rcCustomerId);
        return;
      }

      const existingActiveTier = detectActiveTier(existingCustomerInfo);
      if (existingActiveTier && existingActiveTier !== tierForPlan) {
        console.log("[SubscriptionGate] Tier mismatch detected, existing:", existingActiveTier, "selected:", tierForPlan);
        const shouldContinue = await confirmTierMismatch(tierForPlan, existingActiveTier);
        if (!shouldContinue) {
          return;
        }
        const rcCustomerId = existingCustomerInfo?.originalAppUserId ?? undefined;
        await reactivateAccess(existingActiveTier, rcCustomerId);
        return;
      }

      try {
        console.log("[SubscriptionGate] Restoring purchases to check for existing subscriptions");
        const restoredInfo = await restorePurchases();
        const restoredHasEntitlement = !!restoredInfo?.entitlements.active[expectedEntitlementId];
        console.log("[SubscriptionGate] Restore result - has entitlement?", restoredHasEntitlement);

        if (restoredHasEntitlement) {
          console.log("[SubscriptionGate] Restored entitlement found, setting plan directly");
          const rcCustomerId = restoredInfo?.originalAppUserId ?? undefined;
          await reactivateAccess(tierForPlan, rcCustomerId);
          return;
        }

        const restoredActiveTier = detectActiveTier(restoredInfo ?? null);
        if (restoredActiveTier && restoredActiveTier !== tierForPlan) {
          console.log("[SubscriptionGate] Restored tier mismatch, existing:", restoredActiveTier, "selected:", tierForPlan);
          const shouldContinue = await confirmTierMismatch(tierForPlan, restoredActiveTier);
          if (!shouldContinue) {
            return;
          }
          const rcCustomerId = restoredInfo?.originalAppUserId ?? undefined;
          await reactivateAccess(restoredActiveTier, rcCustomerId);
          return;
        }
      } catch (restoreErr) {
        console.log("[SubscriptionGate] Restore check failed (non-critical):", restoreErr);
      }

      console.log("[SubscriptionGate] Purchasing RC product:", rcProductId, "from offering:", REVENUECAT_OFFERING);
      const purchasedInfo = await purchaseProduct(rcProductId, REVENUECAT_OFFERING);
      const rcCustomerId = purchasedInfo.originalAppUserId;
      const hasExpectedEntitlement = !!purchasedInfo.entitlements.active[expectedEntitlementId];

      console.log("[SubscriptionGate] RC purchase successful, customerId:", rcCustomerId);
      console.log("[SubscriptionGate] RC active entitlements:", JSON.stringify(purchasedInfo.entitlements.active));
      console.log("[SubscriptionGate] RC active subscriptions:", JSON.stringify(purchasedInfo.activeSubscriptions));

      if (!hasExpectedEntitlement) {
        const anyActiveEntitlement = Object.keys(purchasedInfo.entitlements.active);
        const purchasedActiveSubscription = purchasedInfo.activeSubscriptions?.find((identifier) => identifier === rcProductId || identifier.toLowerCase().includes(selectedPlan === "starter" ? "starter" : "pro"));
        if (anyActiveEntitlement.length > 0 || purchasedActiveSubscription) {
          console.log("[SubscriptionGate] Expected entitlement not found but billing is active:", { anyActiveEntitlement, purchasedActiveSubscription }, "- proceeding anyway");
          await reactivateAccess(tierForPlan, rcCustomerId);
          return;
        }
        throw new Error("Purchase completed, but the selected subscription entitlement was not activated.");
      }

      console.log("[SubscriptionGate] Reactivating purchased subscription access", { appVersion, rcCustomerId });
      await reactivateAccess(tierForPlan, rcCustomerId);
      console.log("[SubscriptionGate] Plan set, navigating to app");
    } catch (e) {
      console.log("[SubscriptionGate] Error:", e);
      const msg = e instanceof Error ? e.message : "Failed to set plan. Try again.";

      if (msg.includes("cancelled") || msg.includes("PURCHASE_CANCELLED")) {
        return;
      }

      if (msg.toLowerCase().includes("already") || msg.toLowerCase().includes("subscribed") || msg.toLowerCase().includes("current subscriber")) {
        console.log("[SubscriptionGate] Detected 'already subscribed' error, attempting to restore and grant plan");
        try {
          const restoredInfo = await restorePurchases();
          const expectedEntitlementId = REVENUECAT_ENTITLEMENTS[selectedPlan];
          const restoredHasEntitlement = !!restoredInfo?.entitlements.active[expectedEntitlementId];
          const restoredActiveTier = detectActiveTier(restoredInfo ?? null);

          if (restoredHasEntitlement) {
            console.log("[SubscriptionGate] Restored matching entitlement, granting plan");
            const rcCustomerId = restoredInfo?.originalAppUserId ?? undefined;
            await reactivateAccess(tierForPlan, rcCustomerId);
            return;
          }

          if (restoredActiveTier && restoredActiveTier !== tierForPlan) {
            console.log("[SubscriptionGate] Restored tier mismatch after error, existing:", restoredActiveTier);
            const shouldContinue = await confirmTierMismatch(tierForPlan, restoredActiveTier);
            if (!shouldContinue) {
              return;
            }
            const rcCustomerId = restoredInfo?.originalAppUserId ?? undefined;
            await reactivateAccess(restoredActiveTier, rcCustomerId);
            return;
          }
        } catch (restoreErr) {
          console.log("[SubscriptionGate] Restore after already-subscribed error failed:", restoreErr);
        }
      }

      Alert.alert("Error", msg);
    } finally {
      setIsLoading(false);
    }
  }, [selectedPlan, rcReady, customerInfo, hasEntitlement, isCurrentlyProSubscriber, restorePurchases, refetchCustomerInfo, purchaseProduct, reactivateAccess, detectActiveTier, confirmTierMismatch, isAuthLoading, isLoadingCustomerInfo, isCustomerInfoFetched]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          style={styles.backArrow}
          onPress={() => {
            playTap();
            if (safeCanGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)/(home)');
            }
          }}
          activeOpacity={0.7}
          testID="subscriptionBackBtn"
        >
          <ArrowLeft color={theme.text} size={24} />
        </TouchableOpacity>

        <View style={styles.header}>
          {showStatusCard && (
            <View style={[styles.statusCard, { backgroundColor: theme.surface, borderColor: theme.border }]} testID="subscriptionStatusCard">
              <Text style={[styles.statusEyebrow, { color: theme.muted }]}>Current subscription</Text>
              <View style={styles.statusRow}>
                <Text style={[styles.statusPlan, { color: theme.text }]}>{currentPlanLabel}</Text>
                <View style={[styles.statusPill, { backgroundColor: editionColor + "20" }]}>
                  <Text style={[styles.statusPillText, { color: editionColor }]}>{currentStatusLabel}</Text>
                </View>
              </View>
              <Text style={[styles.statusCopy, { color: theme.text2 }]}>{statusBannerText}</Text>
              <View style={styles.lifecycleButtons}>
                {(subscription.status === "cancelled" || subscription.status === "canceled") && (
                  <TouchableOpacity
                    style={[styles.lifecycleBtn, { borderColor: editionColor, flex: 1 }]}
                    onPress={() => { playSuccess(); void onConfirm(); }}
                    testID="reactivateSubscriptionBtn"
                  >
                    <Text style={[styles.lifecycleBtnText, { color: editionColor }]}>Reactivate</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
          <View style={[styles.iconCircle, { backgroundColor: editionColor + "20" }]}>
            <Shield color={editionColor} size={32} />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>Choose Your Plan</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            Select a subscription to access {editionConfig.label}
          </Text>
        </View>

        <View style={styles.plansContainer}>
          {(["starter", "pro", "pro_annual"] as PlanOption[]).map((planKey) => {
            const plan = PLAN_DETAILS[planKey];
            const isSelected = selectedPlan === planKey;
            const PlanIcon = plan.icon;

            return (
              <TouchableOpacity
                key={planKey}
                style={[
                  styles.planCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: isSelected ? editionColor : theme.border,
                    borderWidth: isSelected ? 2 : 1,
                  },
                ]}
                onPress={() => {
                  playSelect();
                  setSelectedPlan(planKey);
                }}
                activeOpacity={0.7}
                testID={`plan-${planKey}`}
              >
                {planKey === "pro_annual" && (
                  <View style={[styles.popularBadge, { backgroundColor: editionColor }]}>
                    <Star color={editionTextColor} size={10} fill={editionTextColor} />
                    <Text style={[styles.popularBadgeText, { color: editionTextColor }]}>BEST VALUE</Text>
                  </View>
                )}
                {planKey === "pro" && (
                  <View style={[styles.popularBadge, { backgroundColor: theme.muted }]}>
                    <Star color="#fff" size={10} fill="#fff" />
                    <Text style={[styles.popularBadgeText, { color: "#fff" }]}>POPULAR</Text>
                  </View>
                )}

                <View style={styles.planHeader}>
                  <View style={[styles.planIconCircle, { backgroundColor: isSelected ? editionColor + "20" : theme.surface2 }]}>
                    <PlanIcon color={isSelected ? editionColor : theme.muted} size={22} />
                  </View>
                  <View style={styles.planTitleRow}>
                    <Text style={[styles.planName, { color: theme.text }]}>{plan.name}</Text>
                    <View style={styles.priceRow}>
                      <Text style={[styles.planPrice, { color: isSelected ? editionColor : theme.text }]}>{plan.price}</Text>
                      <Text style={[styles.planPriceSubtext, { color: theme.muted }]}>{plan.priceSubtext}</Text>
                    </View>
                  </View>
                  <View style={[
                    styles.radioOuter,
                    { borderColor: isSelected ? editionColor : theme.border },
                  ]}>
                    {isSelected && (
                      <View style={[styles.radioInner, { backgroundColor: editionColor }]} />
                    )}
                  </View>
                </View>

                <View style={styles.featuresList}>
                  {plan.features.map((feature, idx) => (
                    <View key={idx} style={styles.featureRow}>
                      <Check color={isSelected ? editionColor : theme.muted} size={14} strokeWidth={3} />
                      <Text style={[styles.featureText, { color: theme.text2 }]}>{feature}</Text>
                    </View>
                  ))}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.confirmBtn, { backgroundColor: editionColor }]}
          onPress={() => {
            playSuccess();
            onConfirm();
          }}
          disabled={isLoading || isPurchasing || isAuthLoading || isLoadingCustomerInfo || !isCustomerInfoFetched}
          activeOpacity={0.8}
          testID="subscriptionConfirmBtn"
        >
          <Sparkles color={editionTextColor} size={18} />
          <Text style={[styles.confirmBtnText, { color: editionTextColor }]}>
            {isLoading ? "Setting up..." : `Continue with ${PLAN_DETAILS[selectedPlan].name}`}
          </Text>
        </TouchableOpacity>

        <Text style={[styles.disclaimer, { color: theme.muted }]}>
          {selectedPlan === "starter"
            ? "You can upgrade to Pro anytime from your profile."
            : "Includes a 7-day free trial. Cancel anytime."}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    padding: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  backArrow: {
    alignSelf: "flex-start" as const,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  header: {
    alignItems: "center",
    marginBottom: 28,
  },
  statusCard: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
    marginBottom: 22,
  },
  statusEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  statusPlan: {
    fontSize: 22,
    fontWeight: "800",
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: "800",
  },
  statusCopy: {
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
    marginBottom: 14,
  },
  lifecycleButtons: {
    flexDirection: "row",
    gap: 8,
  },
  lifecycleBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  lifecycleBtnText: {
    fontSize: 13,
    fontWeight: "800",
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 22,
  },
  plansContainer: {
    gap: 16,
    marginBottom: 24,
  },
  planCard: {
    borderRadius: 20,
    padding: 20,
    overflow: "hidden",
  },
  popularBadge: {
    position: "absolute",
    top: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  popularBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
  },
  planIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  planTitleRow: {
    flex: 1,
  },
  planName: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 2,
  },
  planPrice: {
    fontSize: 22,
    fontWeight: "800",
  },
  planPriceSubtext: {
    fontSize: 13,
    fontWeight: "500",
  },
  radioOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  featuresList: {
    gap: 10,
    paddingLeft: 4,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  featureText: {
    fontSize: 14,
    fontWeight: "500",
  },
  confirmBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    paddingVertical: 16,
    marginBottom: 12,
  },
  confirmBtnText: {
    fontSize: 16,
    fontWeight: "700",
  },
  disclaimer: {
    fontSize: 12,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 18,
  },
});
