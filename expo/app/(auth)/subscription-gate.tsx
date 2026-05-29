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
type SubscriptionGateEditionKey = "school" | "college" | "careers";

function getSafeEditionKey(appVersion: string | null | undefined): SubscriptionGateEditionKey {
  return appVersion === "school" || appVersion === "college" || appVersion === "careers" ? appVersion : "college";
}

function getActiveEntitlementKeys(info: { entitlements: { active: Record<string, unknown> } } | null | undefined): string[] {
  return Object.keys(info?.entitlements?.active ?? {});
}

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
  const { appVersion, subscription, hasActiveSubscription, setPlan, setHasSelectedPlan, syncSubscriptionFromSupabase } = useData();
  const { purchaseProduct, isPurchasing, isReady: rcReady, hasEntitlement, restorePurchases, isLoadingCustomerInfo, isCustomerInfoFetched, loginUser, getCurrentAppUserId } = useRevenueCat();

  const [selectedPlan, setSelectedPlan] = useState<PlanOption>("pro_annual");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const { playTap, playSelect, playSuccess } = useButtonSound();

  const safeEditionKey = useMemo(() => getSafeEditionKey(appVersion), [appVersion]);
  const PLAN_DETAILS = useMemo(() => getPlanDetails(safeEditionKey), [safeEditionKey]);

  const editionColor = EDITION_COLORS[safeEditionKey].primary;
  const editionTextColor = EDITION_COLORS[safeEditionKey].textOnPrimary;
  const editionConfig = EDITION_CONFIG[safeEditionKey];

  console.log("[SubscriptionGate] safeEditionKey =", safeEditionKey);
  console.log("[SubscriptionGate] selectedPlan =", selectedPlan);

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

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

  const reactivateAccess = useCallback(async (tierForPlan: "starter" | "pro", rcCustomerId: string | undefined, verifiedByRevenueCat: boolean): Promise<void> => {
    if (verifiedByRevenueCat !== true) {
      console.log("[SubscriptionGate] blocking access because entitlement missing");
      throw new Error("Purchase completed, but your subscription was not activated. Please tap Restore Purchases or contact support.");
    }

    let authenticatedUserId = user?.userId ?? session?.user.id ?? null;
    console.log("[SubscriptionGate] reactivateAccess", { authenticatedUserId, tierForPlan, safeEditionKey, rcCustomerId, verifiedByRevenueCat, isAuthLoading });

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

    await setPlan(tierForPlan, "revenuecat", authenticatedUserId, safeEditionKey, rcCustomerId);
    setHasSelectedPlan(true);

    void syncSubscriptionFromSupabase(authenticatedUserId);
    router.replace("/");
  }, [safeEditionKey, session?.user.id, setHasSelectedPlan, setPlan, syncSubscriptionFromSupabase, user?.userId, restoreUserFromCurrentSession, isAuthLoading]);

  const onRestorePurchases = useCallback(async () => {
    try {
      setIsLoading(true);
      const expectedEntitlementId = REVENUECAT_ENTITLEMENTS[selectedPlan];
      const tierForPlan: "starter" | "pro" = selectedPlan === "starter" ? "starter" : "pro";

      console.log("[SubscriptionGate] expectedEntitlementId =", expectedEntitlementId);

      if (isAuthLoading) {
        throw new Error("Restoring your account. Please try again in a moment.");
      }

      if (!rcReady || isLoadingCustomerInfo || !isCustomerInfoFetched) {
        throw new Error("Payments are unavailable right now. Please try again in a moment.");
      }

      const restoredInfo = await restorePurchases();
      const hasExpectedEntitlement = !!restoredInfo?.entitlements.active[expectedEntitlementId];
      console.log("[SubscriptionGate] purchase returned active entitlements =", getActiveEntitlementKeys(restoredInfo));
      console.log("[SubscriptionGate] entitlement verified =", hasExpectedEntitlement);

      if (!hasExpectedEntitlement) {
        console.log("[SubscriptionGate] blocking access because entitlement missing", {
          expectedEntitlementId,
          activeEntitlements: getActiveEntitlementKeys(restoredInfo),
          activeSubscriptions: restoredInfo?.activeSubscriptions ?? [],
        });
        throw new Error("No active subscription was found for the selected plan.");
      }

      await reactivateAccess(tierForPlan, restoredInfo?.originalAppUserId ?? undefined, true);
    } catch (e) {
      console.log("[SubscriptionGate] Restore error:", e);
      const msg = e instanceof Error ? e.message : "Unable to restore purchases. Please try again.";
      Alert.alert("Restore Purchases", msg);
    } finally {
      setIsLoading(false);
    }
  }, [selectedPlan, isAuthLoading, rcReady, isLoadingCustomerInfo, isCustomerInfoFetched, restorePurchases, reactivateAccess]);

  const onBackPress = useCallback(() => {
    playTap();

    if (hasActiveSubscription === true) {
      if (safeCanGoBack()) {
        router.back();
        return;
      }
      router.replace("/");
      return;
    }

    console.log("[SubscriptionGate] blocked back navigation to app because subscription is not verified", {
      hasActiveSubscription,
      hasSignedInUser: !!(user?.userId ?? session?.user.id),
      freeAccess: subscription.freeAccess === true,
    });

    if (user?.userId || session?.user.id) {
      return;
    }

    router.replace("/(auth)/welcome");
  }, [hasActiveSubscription, playTap, session?.user.id, subscription.freeAccess, user?.userId]);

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

      console.log("[SubscriptionGate] expectedEntitlementId =", expectedEntitlementId);

      let authenticatedUserId = user?.userId ?? session?.user.id ?? null;
      if (!authenticatedUserId) {
        const safeSession = await getSafeSession();
        authenticatedUserId = safeSession?.user.id ?? null;
      }

      if (!authenticatedUserId) {
        throw new Error("Please sign in again before subscribing.");
      }

      console.log("[SubscriptionGate] ensuring RevenueCat login before purchase");
      const loginInfo = await loginUser(authenticatedUserId);
      const currentRcUserId = await getCurrentAppUserId();
      console.log("[SubscriptionGate] RevenueCat current App User ID before purchase =", currentRcUserId);
      console.log("[SubscriptionGate] RevenueCat originalAppUserId may be alias/original only =", loginInfo.originalAppUserId);
      if (currentRcUserId !== authenticatedUserId) {
        console.log("[SubscriptionGate] RevenueCat login mismatch before purchase", {
          authenticatedUserId,
          revenueCatUserId: currentRcUserId,
        });
        throw new Error("Payments are still connecting to your account. Please wait a moment and try again.");
      }
      console.log("[SubscriptionGate] RevenueCat login confirmed before subscription purchase");

      console.log("[SubscriptionGate] Purchasing RC product:", rcProductId, "from offering:", REVENUECAT_OFFERING);
      const purchasedInfo = await purchaseProduct(rcProductId, REVENUECAT_OFFERING);
      const rcCustomerId = purchasedInfo.originalAppUserId;
      const postPurchaseRcUserId = await getCurrentAppUserId();
      const hasExpectedEntitlement = !!purchasedInfo.entitlements.active[expectedEntitlementId];

      console.log("[SubscriptionGate] RC purchase successful, customerId:", rcCustomerId);
      console.log("[SubscriptionGate] purchase customer user id =", postPurchaseRcUserId);
      console.log("[SubscriptionGate] expected entitlement =", expectedEntitlementId);
      console.log("[SubscriptionGate] active entitlements after purchase =", getActiveEntitlementKeys(purchasedInfo));
      console.log("[SubscriptionGate] purchase returned active entitlements =", getActiveEntitlementKeys(purchasedInfo));
      console.log("[SubscriptionGate] RC active subscriptions:", JSON.stringify(purchasedInfo.activeSubscriptions));
      console.log("[SubscriptionGate] entitlement verified =", hasExpectedEntitlement);

      if (postPurchaseRcUserId !== authenticatedUserId) {
        console.log("[SubscriptionGate] blocking access because purchase attached to wrong RevenueCat user", {
          authenticatedUserId,
          revenueCatUserId: postPurchaseRcUserId,
          originalAppUserId: rcCustomerId,
        });
        throw new Error("Your purchase was completed but was not attached to this account. Please tap Restore Purchases or contact support.");
      }

      if (!hasExpectedEntitlement) {
        console.log("[SubscriptionGate] blocking access because entitlement missing", {
          expectedEntitlementId,
          activeEntitlements: getActiveEntitlementKeys(purchasedInfo),
          activeSubscriptions: purchasedInfo.activeSubscriptions ?? [],
        });
        throw new Error("Purchase completed, but your subscription was not activated. Please tap Restore Purchases or contact support.");
      }

      console.log("[SubscriptionGate] Reactivating purchased subscription access", { safeEditionKey, rcCustomerId });
      await setPlan(tierForPlan, "revenuecat", authenticatedUserId, safeEditionKey, authenticatedUserId);
      setHasSelectedPlan(true);
      void syncSubscriptionFromSupabase(authenticatedUserId);
      router.replace("/");
      console.log("[SubscriptionGate] Plan set, navigating to app");
    } catch (e) {
      console.log("[SubscriptionGate] Error:", e);
      const msg = e instanceof Error ? e.message : "Failed to set plan. Try again.";

      if (msg.includes("cancelled") || msg.includes("PURCHASE_CANCELLED")) {
        return;
      }

      Alert.alert("Error", msg);
    } finally {
      setIsLoading(false);
    }
  }, [selectedPlan, rcReady, hasEntitlement, isCurrentlyProSubscriber, purchaseProduct, reactivateAccess, isAuthLoading, isLoadingCustomerInfo, isCustomerInfoFetched, loginUser, getCurrentAppUserId, session?.user.id, user?.userId]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          style={styles.backArrow}
          onPress={onBackPress}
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
            Select a subscription to access {editionConfig?.label ?? "Study Bully"}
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

        <TouchableOpacity
          style={[styles.restoreBtn, { borderColor: editionColor }]}
          onPress={() => {
            playTap();
            void onRestorePurchases();
          }}
          disabled={isLoading || isPurchasing || isAuthLoading || isLoadingCustomerInfo || !isCustomerInfoFetched}
          activeOpacity={0.8}
          testID="restorePurchasesBtn"
        >
          <Text style={[styles.restoreBtnText, { color: editionColor }]}>Restore Purchases</Text>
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
  restoreBtn: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    paddingVertical: 14,
  },
  restoreBtnText: {
    fontSize: 15,
    fontWeight: "800",
  },
  disclaimer: {
    fontSize: 12,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 18,
  },
});
