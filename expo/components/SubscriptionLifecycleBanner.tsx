import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router, usePathname } from "expo-router";
import { ShieldAlert, X } from "lucide-react-native";

import { useAuth } from "@/providers/AuthProvider";
import { getEffectiveSubscriptionStatus, useData } from "@/providers/DataProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { useTheme } from "@/providers/ThemeProvider";

function formatBannerDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "the scheduled date";
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

export function SubscriptionLifecycleBanner() {
  const { isAuthLoading } = useAuth();
  const { subscription, isSubscriptionLoading, hasActiveSubscription } = useData();
  const { customerInfo: rcCustomerInfo, isLoadingCustomerInfo: isLoadingRcCustomerInfo, isCustomerInfoFetched: isRcCustomerInfoFetched } = useRevenueCat();
  const { theme, editionColors } = useTheme();
  const pathname = usePathname();
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);
  const [settledAfterRemote, setSettledAfterRemote] = useState<boolean>(false);

  const effectiveStatus = getEffectiveSubscriptionStatus(subscription);
  const bannerKey = `${effectiveStatus}:${subscription.accessUntil ?? subscription.renewalDate ?? ""}`;

  useEffect(() => {
    if (effectiveStatus === "active" || effectiveStatus === "trial") {
      setDismissedBannerKey(null);
    }
  }, [effectiveStatus]);

  // Grace period after subscription state is fully resolved before allowing
  // the banner to render. Prevents flash on cold start.
  useEffect(() => {
    if (isSubscriptionLoading) {
      setSettledAfterRemote(false);
      return;
    }
    const handle = setTimeout(() => setSettledAfterRemote(true), 1200);
    return () => clearTimeout(handle);
  }, [isSubscriptionLoading, subscription.status, subscription.tier, subscription.freeAccess]);

  const rcHasActiveEntitlement = useMemo(() => {
    if (!rcCustomerInfo) return false;
    const activeEntitlements = rcCustomerInfo.entitlements?.active ?? {};
    const activeSubs = rcCustomerInfo.activeSubscriptions ?? [];
    return Object.keys(activeEntitlements).length > 0 || activeSubs.length > 0;
  }, [rcCustomerInfo]);

  const banner = useMemo(() => {
    if ((effectiveStatus === "cancelled" || effectiveStatus === "canceled") && (subscription.accessUntil ?? subscription.renewalDate)) {
      return {
        text: `Ends on ${formatBannerDate(subscription.accessUntil ?? subscription.renewalDate ?? "")}`,
        Icon: ShieldAlert,
        backgroundColor: "#E0F2FE",
        color: "#075985",
      };
    }

    if (effectiveStatus === "expired" || effectiveStatus === "inactive") {
      return {
        text: "Choose a plan to continue",
        Icon: ShieldAlert,
        backgroundColor: "#FEE2E2",
        color: "#991B1B",
      };
    }

    return null;
  }, [effectiveStatus, subscription.accessUntil, subscription.renewalDate]);

  const isSubscriptionGate = pathname === "/subscription-gate" || pathname === "/(auth)/subscription-gate";
  const isAuthScreen = pathname.startsWith("/welcome") || pathname.startsWith("/login") || pathname.startsWith("/parent-verify");

  if (isAuthLoading || isLoadingRcCustomerInfo || !isRcCustomerInfoFetched || isSubscriptionLoading || !settledAfterRemote) return null;
  if (hasActiveSubscription !== false) return null;
  if (rcHasActiveEntitlement) return null;
  if (!banner || isSubscriptionGate || isAuthScreen || dismissedBannerKey === bannerKey) return null;

  const Icon = banner.Icon;

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => router.push("/(auth)/subscription-gate")}
        style={[styles.banner, { backgroundColor: banner.backgroundColor, borderColor: editionColors?.primary ?? theme.tint }]}
        testID="subscriptionLifecycleBanner"
      >
        <Icon color={banner.color} size={18} />
        <Text style={[styles.text, { color: banner.color }]}>{banner.text}</Text>
        <TouchableOpacity
          accessibilityLabel="Dismiss subscription message"
          hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
          onPress={(event) => {
            event.stopPropagation();
            setDismissedBannerKey(bannerKey);
          }}
          style={styles.dismissButton}
          testID="dismissSubscriptionLifecycleBanner"
        >
          <X color={banner.color} size={16} />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 54,
    zIndex: 50,
    alignItems: "center",
  },
  banner: {
    maxWidth: 520,
    width: "100%",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 4,
  },
  text: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  dismissButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
});
