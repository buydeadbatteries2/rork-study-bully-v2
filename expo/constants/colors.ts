import { Platform } from "react-native";

const brandAmber = "#F59E0B";
const brandViolet = "#8B5CF6";
const brandRose = "#F43F5E";
const brandCyan = "#06B6D4";
const brandEmerald = "#10B981";

export type EditionType = "school" | "college" | "careers" | "adult";
export type RevenueCatPlanType = "starter" | "pro" | "pro_annual";
export type RevenueCatAdEdition = "school" | "college" | "careers" | "adult";

type RevenueCatStoreProductConfig = {
  test: string;
  ios: string;
  android?: string;
};

function getRevenueCatStoreProductId(config: RevenueCatStoreProductConfig): string {
  if (__DEV__ || Platform.OS === "web") {
    return config.test;
  }

  if (Platform.OS === "android") {
    return config.android ?? config.ios;
  }

  return config.ios;
}

export const EDITION_COLORS: Record<EditionType, { primary: string; textOnPrimary: string }> = {
  school: {
    primary: "#FACC15",
    textOnPrimary: "#1C1917",
  },
  college: {
    primary: "#F59E0B",
    textOnPrimary: "#FFFFFF",
  },
  careers: {
    primary: "#3B82F6",
    textOnPrimary: "#FFFFFF",
  },
  adult: {
    primary: "#8B5CF6",
    textOnPrimary: "#FFFFFF",
  },
};

export const EDITION_CONFIG = {
  school: {
    label: "School Age",
    badgeText: "SCHOOL EDITION",
    description: "For K-12 students",
    tagline: "Transform studying into engaging, AI-powered learning experiences.",
  },
  college: {
    label: "College Years",
    badgeText: "COLLEGE EDITION",
    description: "For college students",
    tagline: "Transform boring study habits into engaging, AI-powered learning experiences.",
  },
  careers: {
    label: "Careers",
    badgeText: "CAREERS EDITION",
    description: "For working professionals",
    tagline: "Transform your career path with AI-powered learning experiences.",
  },
} as const;

export type AppTheme = {
  name: "light" | "dark" | "custom";
  colors: {
    background: string;
    surface: string;
    surface2: string;
    card: string;
    text: string;
    text2: string;
    muted: string;
    border: string;
    shadow: string;
    tint: string;
    accent: string;
    accent2: string;
    danger: string;
    success: string;
    warning: string;
  };
};

export const LightTheme: AppTheme = {
  name: "light",
  colors: {
    background: "#FAFAF9",
    surface: "#FFFFFF",
    surface2: "#F5F5F4",
    card: "#FFFFFF",
    text: "#1C1917",
    text2: "#44403C",
    muted: "#78716C",
    border: "#E7E5E4",
    shadow: "rgba(28, 25, 23, 0.08)",
    tint: brandViolet,
    accent: brandAmber,
    accent2: brandRose,
    danger: "#EF4444",
    success: brandEmerald,
    warning: "#F97316",
  },
};

export const DarkTheme: AppTheme = {
  name: "dark",
  colors: {
    background: "#0F172A",
    surface: "#1E293B",
    surface2: "#334155",
    card: "#1E293B",
    text: "#F8FAFC",
    text2: "#CBD5E1",
    muted: "#94A3B8",
    border: "rgba(148, 163, 184, 0.15)",
    shadow: "rgba(0, 0, 0, 0.4)",
    tint: brandCyan,
    accent: brandAmber,
    accent2: brandViolet,
    danger: "#F87171",
    success: "#34D399",
    warning: "#FB923C",
  },
};

// Product/package/entitlement IDs must exactly match RevenueCat and App Store Connect.
// Do not auto-correct stuby_bully_pro_plan.
export const REVENUECAT_OFFERING =
  process.env.EXPO_PUBLIC_REVENUECAT_SUBSCRIPTION_OFFERING ?? "study_bully_subscriptions";
export const REVENUECAT_AD_OFFERING = process.env.EXPO_PUBLIC_REVENUECAT_AD_OFFERING ?? "study_bully_ad_space";

const REVENUECAT_STARTER_PACKAGE_ID = process.env.EXPO_PUBLIC_REVENUECAT_STARTER_PACKAGE_ID ?? "$rc_monthly";
const REVENUECAT_PRO_PACKAGE_ID = process.env.EXPO_PUBLIC_REVENUECAT_PRO_PACKAGE_ID ?? "Monthly_Pro";
const REVENUECAT_PRO_ANNUAL_PACKAGE_ID = process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_PACKAGE_ID ?? "pro annual plan";
const REVENUECAT_SCHOOL_AD_PACKAGE_ID = process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_PACKAGE_ID ?? "school age ads";
const REVENUECAT_COLLEGE_AD_PACKAGE_ID = process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_PACKAGE_ID ?? "college career ads";
const REVENUECAT_CAREERS_AD_PACKAGE_ID = process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_PACKAGE_ID ?? "college career ads";

const REVENUECAT_STARTER_PRODUCT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_STARTER_PRODUCT_ID ??
  getRevenueCatStoreProductId({
    test: process.env.EXPO_PUBLIC_REVENUECAT_STARTER_TEST_PRODUCT_ID ?? "starter_monthly",
    ios: process.env.EXPO_PUBLIC_REVENUECAT_STARTER_IOS_PRODUCT_ID ?? "study_bully_starter_plan_basic",
    android: process.env.EXPO_PUBLIC_REVENUECAT_STARTER_ANDROID_PRODUCT_ID,
  });
const REVENUECAT_PRO_PRODUCT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_PRO_PRODUCT_ID ??
  getRevenueCatStoreProductId({
    test: process.env.EXPO_PUBLIC_REVENUECAT_PRO_TEST_PRODUCT_ID ?? "pro_monthly",
    ios: process.env.EXPO_PUBLIC_REVENUECAT_PRO_IOS_PRODUCT_ID ?? "stuby_bully_pro_plan",
    android: process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANDROID_PRODUCT_ID,
  });
const REVENUECAT_PRO_ANNUAL_PRODUCT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_PRODUCT_ID ??
  getRevenueCatStoreProductId({
    test: process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_TEST_PRODUCT_ID ?? "pro_annual_test",
    ios: process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_IOS_PRODUCT_ID ?? "study_bully_pro_annual_plan",
    android: process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_ANDROID_PRODUCT_ID,
  });
const REVENUECAT_STARTER_ENTITLEMENT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_STARTER_ENTITLEMENT_ID ?? "study_bully_starter";
const REVENUECAT_PRO_ENTITLEMENT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_PRO_ENTITLEMENT_ID ?? "study_bully_pro";
const REVENUECAT_PRO_ANNUAL_ENTITLEMENT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_PRO_ANNUAL_ENTITLEMENT_ID ?? "study_bully_pro_annual";
const REVENUECAT_SCHOOL_AD_PRODUCT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_PRODUCT_ID ??
  getRevenueCatStoreProductId({
    test: process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_TEST_PRODUCT_ID ?? "school_ads",
    ios: process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_IOS_PRODUCT_ID ?? "school_banner_placement",
    android: process.env.EXPO_PUBLIC_REVENUECAT_SCHOOL_AD_ANDROID_PRODUCT_ID,
  });
const REVENUECAT_COLLEGE_AD_PRODUCT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_PRODUCT_ID ??
  getRevenueCatStoreProductId({
    test: process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_TEST_PRODUCT_ID ?? "adult_ads",
    ios: process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_IOS_PRODUCT_ID ?? "adult_banner_placement",
    android: process.env.EXPO_PUBLIC_REVENUECAT_COLLEGE_AD_ANDROID_PRODUCT_ID,
  });
const REVENUECAT_CAREERS_AD_PRODUCT_ID =
  process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_PRODUCT_ID ??
  getRevenueCatStoreProductId({
    test: process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_TEST_PRODUCT_ID ?? "adult_ads",
    ios: process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_IOS_PRODUCT_ID ?? "adult_banner_placement",
    android: process.env.EXPO_PUBLIC_REVENUECAT_CAREERS_AD_ANDROID_PRODUCT_ID,
  });

export const REVENUECAT_PRODUCT_IDS: Record<RevenueCatPlanType, string> = {
  starter: REVENUECAT_STARTER_PRODUCT_ID,
  pro: REVENUECAT_PRO_PRODUCT_ID,
  pro_annual: REVENUECAT_PRO_ANNUAL_PRODUCT_ID,
};

export const REVENUECAT_PACKAGE_IDS: Record<RevenueCatPlanType, string> = {
  starter: REVENUECAT_STARTER_PACKAGE_ID,
  pro: REVENUECAT_PRO_PACKAGE_ID,
  pro_annual: REVENUECAT_PRO_ANNUAL_PACKAGE_ID,
};

export const REVENUECAT_ENTITLEMENTS: Record<RevenueCatPlanType, string> = {
  starter: REVENUECAT_STARTER_ENTITLEMENT_ID,
  pro: REVENUECAT_PRO_ENTITLEMENT_ID,
  pro_annual: REVENUECAT_PRO_ANNUAL_ENTITLEMENT_ID,
};

export const REVENUECAT_AD_PRODUCT_IDS: Record<RevenueCatAdEdition, string> = {
  school: REVENUECAT_SCHOOL_AD_PRODUCT_ID,
  college: REVENUECAT_COLLEGE_AD_PRODUCT_ID,
  careers: REVENUECAT_CAREERS_AD_PRODUCT_ID,
  adult: REVENUECAT_COLLEGE_AD_PRODUCT_ID,
};

export const REVENUECAT_AD_PACKAGE_IDS: Record<RevenueCatAdEdition, string> = {
  school: REVENUECAT_SCHOOL_AD_PACKAGE_ID,
  college: REVENUECAT_COLLEGE_AD_PACKAGE_ID,
  careers: REVENUECAT_CAREERS_AD_PACKAGE_ID,
  adult: REVENUECAT_COLLEGE_AD_PACKAGE_ID,
};

export const REVENUECAT_AD_PRODUCT_LABELS: Record<RevenueCatAdEdition, string> = {
  school: "School Age",
  college: "College Years",
  careers: "Careers",
  adult: "Adult",
};

export default {
  light: {
    text: LightTheme.colors.text,
    background: LightTheme.colors.background,
    tint: LightTheme.colors.tint,
    tabIconDefault: LightTheme.colors.muted,
    tabIconSelected: LightTheme.colors.tint,
  },
  dark: {
    text: DarkTheme.colors.text,
    background: DarkTheme.colors.background,
    tint: DarkTheme.colors.tint,
    tabIconDefault: DarkTheme.colors.muted,
    tabIconSelected: DarkTheme.colors.tint,
  },
};
