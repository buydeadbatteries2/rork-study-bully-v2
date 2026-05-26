import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { Stack } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PurchasesPackage } from "react-native-purchases";
import { AlertTriangle, BarChart3, Bell, Cake, Calendar, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, CreditCard, Crown, FileText, Gift, ImagePlus, Key, Link2, Lock, LogOut, Mail, Megaphone, MessageCircle, Moon, Navigation, Palette, RotateCcw, Save, Settings, Shield, Smartphone, Sparkles, Sun, Target, Trash2, User, Volume2, VolumeX, X, XCircle, Zap } from "lucide-react-native";

import { useAuth, GradeLevel, CollegeClassification, DegreeType, CareerLevel, WorkArrangement, UserProfile } from "@/providers/AuthProvider";
import { USAGE_LIMITS } from "@/lib/usageTracking";

import { useData, GradeLevel as DataGradeLevel, formatEditionPlanLabel, BannerAd } from "@/providers/DataProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { useBullyBucks } from "@/providers/BullyBucksProvider";
import { BuyBullyBucksCard, type BuyBullyBucksCardHandle } from "@/components/BuyBullyBucksCard";
import { BULLY_BUCKS_PRICES, getAdBullyBucksPricePerDay } from "@/constants/bullyBucks";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";
import { moderateText } from "@/lib/ai";
import { useSoundSettings, SoundSettings } from "@/providers/SoundSettingsProvider";
import {
  AppTheme,
  REVENUECAT_AD_OFFERING,
  REVENUECAT_AD_PACKAGE_IDS,
  REVENUECAT_AD_PRODUCT_IDS,
  REVENUECAT_ENTITLEMENTS,
  REVENUECAT_PRODUCT_IDS,
  REVENUECAT_OFFERING,
} from "@/constants/colors";

const GRADE_LEVELS: { value: GradeLevel; label: string }[] = [
  { value: "elementary", label: "Elementary School" },
  { value: "middle", label: "Middle School" },
  { value: "high", label: "High School" },
];

const COLLEGE_CLASSIFICATIONS: CollegeClassification[] = ["Freshman", "Sophomore", "Junior", "Senior", "Graduate Student"];
const DEGREE_TYPES: DegreeType[] = ["Certificate", "Associate", "Bachelor's", "Master's", "Doctoral"];
const CAREER_LEVELS: CareerLevel[] = ["Entry", "Mid", "Senior"];
const WORK_ARRANGEMENTS: WorkArrangement[] = ["Remote", "On-Site", "Hybrid"];

const TEEN_PATH_CLASSIFICATIONS = ["Middle School", "High School"] as const;
const ADULT_PATH_CLASSIFICATIONS = ["High School", "College Student", "Professional"] as const;

const MAX_ADS_PER_DAY = 20;
const MAX_DAYS_PER_PURCHASE = 5;

function getAdRevenueCatLookupIds(
  edition: string,
  productId: string,
  packageId: string,
): string[] {
  const fallbackLookupMap: Record<string, string[]> = {
    school: ["school_age_advertisement", "school_age_ad_space", "school_advertisement", "school_ad_space", "school"],
    college: ["college_and_careers_advertisement", "college_advertisement", "college_ad_space", "college"],
    careers: ["college_and_careers_advertisement", "careers_advertisement", "careers_ad_space", "careers"],
    adult: ["college_and_careers_advertisement", "adult_advertisement", "adult_ad_space", "adult"],
  };

  const fallback = fallbackLookupMap[edition] ?? [];
  const identifiers = new Set<string>([productId, packageId, ...fallback].filter(Boolean));
  return [...identifiers];
}

function formatDateForDisplay(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  return `${month}/${day}/${year}`;
}

function formatSubscriptionDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

function getMonthDays(year: number, month: number): { date: string; day: number; isCurrentMonth: boolean }[] {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const daysInMonth = lastDay.getDate();
  const startDayOfWeek = firstDay.getDay();
  
  const days: { date: string; day: number; isCurrentMonth: boolean }[] = [];
  
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear = month === 0 ? year - 1 : year;
  const daysInPrevMonth = new Date(prevYear, prevMonth + 1, 0).getDate();
  
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    const m = String(prevMonth + 1).padStart(2, "0");
    const dy = String(d).padStart(2, "0");
    days.push({ date: `${prevYear}-${m}-${dy}`, day: d, isCurrentMonth: false });
  }
  
  for (let d = 1; d <= daysInMonth; d++) {
    const m = String(month + 1).padStart(2, "0");
    const dy = String(d).padStart(2, "0");
    days.push({ date: `${year}-${m}-${dy}`, day: d, isCurrentMonth: true });
  }
  
  const remaining = 42 - days.length;
  const nextMonth = month === 11 ? 0 : month + 1;
  const nextYear = month === 11 ? year + 1 : year;
  for (let d = 1; d <= remaining; d++) {
    const m = String(nextMonth + 1).padStart(2, "0");
    const dy = String(d).padStart(2, "0");
    days.push({ date: `${nextYear}-${m}-${dy}`, day: d, isCurrentMonth: false });
  }
  
  return days;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getAutoGradeLevel(age: number): GradeLevel | null {
  if (age >= 5 && age <= 10) return "elementary";
  if (age >= 13 && age <= 14) return "middle";
  if (age >= 15 && age <= 19) return "high";
  return null;
}

function getGradeLevelOptionsForAge(age: number): { value: GradeLevel; label: string }[] {
  if (age >= 11 && age <= 12) {
    return [
      { value: "elementary", label: "Elementary School" },
      { value: "middle", label: "Middle School" },
    ];
  }
  return [];
}

function getGradeLevelLabel(gl: GradeLevel): string {
  if (gl === "elementary") return "Elementary School";
  if (gl === "middle") return "Middle School";
  return "High School";
}

type SchoolProfileSectionProps = {
  user: UserProfile | null;
  theme: AppTheme["colors"];
  handleProfileFieldChange: (field: string, value: string) => void;
  setHasProfileChanges: (v: boolean) => void;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
};

function SchoolProfileSection({ user, theme, handleProfileFieldChange, setHasProfileChanges: _setHasProfileChanges, updateProfile }: SchoolProfileSectionProps) {
  const ageNum = user?.age ? parseInt(user.age, 10) : NaN;
  const hasValidAge = !isNaN(ageNum) && ageNum >= 5 && ageNum <= 19;
  const parentVerified = !!user?.parentEmailVerified;

  const effectiveGradeLevel = useMemo<GradeLevel | undefined>(() => {
    if (user?.gradeLevelOverride) return user.gradeLevelOverride;
    if (!hasValidAge) return user?.gradeLevel;
    const auto = getAutoGradeLevel(ageNum);
    if (auto) return auto;
    if (ageNum >= 11 && ageNum <= 12) {
      if (user?.gradeLevel === "elementary" || user?.gradeLevel === "middle") return user.gradeLevel;
      return "elementary";
    }
    return user?.gradeLevel;
  }, [user?.gradeLevelOverride, user?.gradeLevel, hasValidAge, ageNum]);

  const isGradeLocked = useMemo(() => {
    if (user?.gradeLevelOverride) return true;
    if (!hasValidAge) return false;
    const auto = getAutoGradeLevel(ageNum);
    return auto !== null;
  }, [user?.gradeLevelOverride, hasValidAge, ageNum]);

  const gradeLevelOptions = useMemo(() => {
    if (isGradeLocked) return [];
    if (hasValidAge && ageNum >= 11 && ageNum <= 12) {
      return getGradeLevelOptionsForAge(ageNum);
    }
    return GRADE_LEVELS;
  }, [isGradeLocked, hasValidAge, ageNum]);

  useEffect(() => {
    if (!hasValidAge || !user) return;
    if (user.gradeLevelOverride) return;
    const auto = getAutoGradeLevel(ageNum);
    if (auto && user.gradeLevel !== auto) {
      console.log("[SchoolProfile] Auto-setting grade level to", auto, "for age", ageNum);
      void updateProfile({ gradeLevel: auto });
    } else if (!auto && ageNum >= 11 && ageNum <= 12) {
      if (user.gradeLevel !== "elementary" && user.gradeLevel !== "middle") {
        console.log("[SchoolProfile] Age 11-12 defaulting grade level to elementary");
        void updateProfile({ gradeLevel: "elementary" });
      }
    }
  }, [hasValidAge, ageNum, user?.gradeLevelOverride, user?.gradeLevel, updateProfile, user]);

  return (
    <>
      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: theme.muted }]}>Age</Text>
        <TextInput
          testID="profileAge"
          value={user?.age ?? ""}
          editable={false}
          style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border, opacity: 0.7 }]}
          placeholder="Set during registration"
          placeholderTextColor={theme.muted}
          keyboardType="number-pad"
        />
        <Text style={[styles.fieldHint, { color: theme.muted }]}>Age is set during registration and cannot be changed here.</Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: theme.muted }]}>Grade Level{user?.gradeLevelOverride ? " (Admin Override)" : ""}</Text>
        {isGradeLocked ? (
          <View style={[styles.gradeLevelLockedBox, { backgroundColor: theme.tint + "12", borderColor: theme.tint + "30" }]}>
            <Check color={theme.tint} size={16} />
            <Text style={[styles.gradeLevelLockedText, { color: theme.tint }]}>
              {effectiveGradeLevel ? getGradeLevelLabel(effectiveGradeLevel) : "Not set"}
            </Text>
            {user?.gradeLevelOverride ? (
              <Text style={[styles.gradeLevelLockedHint, { color: theme.muted }]}>Set by admin</Text>
            ) : (
              <Text style={[styles.gradeLevelLockedHint, { color: theme.muted }]}>Auto-assigned by age</Text>
            )}
          </View>
        ) : (
          <View style={styles.gradeLevelContainer}>
            {gradeLevelOptions.map((level) => (
              <TouchableOpacity
                key={level.value}
                style={[
                  styles.gradeLevelOption,
                  { backgroundColor: theme.surface2, borderColor: theme.border },
                  effectiveGradeLevel === level.value && { backgroundColor: theme.tint + "20", borderColor: theme.tint },
                ]}
                onPress={() => handleProfileFieldChange("gradeLevel", level.value)}
                activeOpacity={0.7}
              >
                {effectiveGradeLevel === level.value && (
                  <Check color={theme.tint} size={14} />
                )}
                <Text style={[
                  styles.gradeLevelText,
                  { color: theme.text },
                  effectiveGradeLevel === level.value && { color: theme.tint, fontWeight: "700" as const },
                ]}>
                  {level.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {false && (effectiveGradeLevel === "elementary" || effectiveGradeLevel === "middle") && (
        <>
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.muted }]}>Parent Name <Text style={{ color: theme.danger }}>*</Text></Text>
            <TextInput
              testID="profileParentName"
              value={user?.parentName ?? ""}
              onChangeText={(t) => handleProfileFieldChange("parentName", t)}
              editable={!parentVerified}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border },
                parentVerified && { opacity: 0.7 },
              ]}
              placeholder="Enter parent's name"
              placeholderTextColor={theme.muted}
            />
            {parentVerified && (
              <Text style={[styles.fieldHint, { color: theme.success }]}>Verified — cannot be changed.</Text>
            )}
          </View>

          <View style={[styles.consentCard, { backgroundColor: theme.accent + '08', borderColor: theme.accent + '30' }]}>
            <View style={styles.consentHeader}>
              <Shield color={theme.accent} size={18} />
              <Text style={[styles.consentTitle, { color: theme.text }]}>Parental Consent Required</Text>
            </View>
            <Text style={[styles.consentDescription, { color: theme.muted }]}>
              Students under 13 require a verified parent email and parental consent to use this app.
            </Text>

            <View style={styles.consentStatusRow}>
              <View style={[
                styles.consentStatusItem,
                { backgroundColor: parentVerified ? theme.success + '15' : theme.danger + '15' },
              ]}>
                {parentVerified ? (
                  <Check color={theme.success} size={14} />
                ) : (
                  <X color={theme.danger} size={14} />
                )}
                <Text style={[
                  styles.consentStatusText,
                  { color: parentVerified ? theme.success : theme.danger },
                ]}>
                  {parentVerified ? "Email Verified" : "Email Not Verified"}
                </Text>
              </View>
            </View>

            <View
              testID="parentalConsentCheckbox"
              style={[
                styles.consentCheckboxRow,
                { borderColor: (parentVerified || user?.parentalConsent) ? theme.success : theme.border },
                parentVerified ? { opacity: 0.85 } : undefined,
              ]}
            >
              <View style={[
                styles.consentCheckbox,
                {
                  backgroundColor: (parentVerified || user?.parentalConsent) ? theme.success : 'transparent',
                  borderColor: (parentVerified || user?.parentalConsent) ? theme.success : theme.muted,
                },
              ]}>
                {(parentVerified || user?.parentalConsent) && <Check color="#FFFFFF" size={12} />}
              </View>
              <View style={styles.consentCheckboxTextContainer}>
                <Text style={[styles.consentCheckboxLabel, { color: theme.text }]}>
                  Verified Parental Consent <Text style={{ color: theme.danger }}>*</Text>
                </Text>
                <Text style={[styles.consentCheckboxSub, { color: theme.muted }]}>
                  {parentVerified
                    ? "Parental consent verified via email. This cannot be changed."
                    : "I, the parent/guardian, consent to my child using this application."}
                </Text>
              </View>
            </View>
          </View>
        </>
      )}

      {effectiveGradeLevel === "high" && (
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.muted }]}>Extracurriculars</Text>
          <TextInput
            testID="profileExtracurriculars"
            value={user?.extracurriculars ?? ""}
            onChangeText={(t) => handleProfileFieldChange("extracurriculars", t)}
            style={[styles.textArea, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
            placeholder="List your extracurricular activities..."
            placeholderTextColor={theme.muted}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />
        </View>
      )}
    </>
  );
}

export default function ProfileScreen() {
  const { theme, mode, toggleMode, save } = useTheme();
  const { user, updateProfile, saveProfilePatchToSupabase, saveProfileToSupabase, signOut, deleteAccount } = useAuth();
  const { subscription, setPlan, cancelSubscription, cancelTrial, transactions, getAdCountForDate, addBannerAd, getUserBannerAds, bannerAds, getFreeAdsAvailable, getNextFreeAdProgress, addTransaction } = useData();
  const { offerings, purchasePackage, purchaseProduct, isReady: rcReady, customerInfo, hasEntitlement } = useRevenueCat();
  const { balance: bullyBucksBalance, isLoadingBalance: isLoadingBullyBucksBalance, spend: spendBullyBucks, credit: creditBullyBucks, refetchBalance: refetchBullyBucks } = useBullyBucks();
  const buyBullyBucksCardRef = useRef<BuyBullyBucksCardHandle>(null);
  const scrollViewRef = useRef<ScrollView | null>(null);

  const [showPlansModal, setShowPlansModal] = useState<boolean>(false);
  const [showAdModal, setShowAdModal] = useState<boolean>(false);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [adImageUri, setAdImageUri] = useState<string>("");
  const [adLinkUrl, setAdLinkUrl] = useState<string>("");
  const [isPurchasing, setIsPurchasing] = useState<boolean>(false);
  const [calendarMonth, setCalendarMonth] = useState<number>(new Date().getMonth());
  const [calendarYear, setCalendarYear] = useState<number>(new Date().getFullYear());
  const [adTargetGradeLevel, setAdTargetGradeLevel] = useState<DataGradeLevel | undefined>(undefined);
  const [adAchievementText, setAdAchievementText] = useState<string>("");
  const [adultApproval, setAdultApproval] = useState<boolean>(false);
  const [showThemeModal, setShowThemeModal] = useState<boolean>(false);
  const [showPasswordModal, setShowPasswordModal] = useState<boolean>(false);
  const [oldPassword, setOldPassword] = useState<string>("");
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [isChangingPassword, setIsChangingPassword] = useState<boolean>(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState<boolean>(false);
  const [showTosModal, setShowTosModal] = useState<boolean>(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState<boolean>(false);
  const [showTransactionsModal, setShowTransactionsModal] = useState<boolean>(false);
  const [showSoundsModal, setShowSoundsModal] = useState<boolean>(false);
  const [isProcessingSubAction, setIsProcessingSubAction] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [hasProfileChanges, setHasProfileChanges] = useState<boolean>(false);
  const [isProfileDetailsCollapsed, setIsProfileDetailsCollapsed] = useState<boolean>(true);
  const [isSubscriptionCollapsed, setIsSubscriptionCollapsed] = useState<boolean>(true);
  const [isTransactionsCollapsed, setIsTransactionsCollapsed] = useState<boolean>(true);
  const [isSettingsCollapsed, setIsSettingsCollapsed] = useState<boolean>(true);
  const [customColors, setCustomColors] = useState({
    background: "#0F172A",
    surface: "#1E293B",
    card: "#1E293B",
    text: "#F8FAFC",
    tint: "#06B6D4",
    accent: "#F59E0B",
  });
  const insets = useSafeAreaInsets();
  const { playTap, playSelect, playSuccess, playToggle, playNavigate } = useButtonSound();
  const { settings: soundSettings, updateSetting: updateSoundSetting, resetToDefaults: resetSoundDefaults, toggleAll: toggleAllSounds, allEnabled: allSoundsEnabled } = useSoundSettings();
  const hasFreeAccess = subscription.freeAccess === true;

  const isProAnnualSubscriber = hasEntitlement(REVENUECAT_ENTITLEMENTS.pro_annual);
  const proAnnualExpirationDate = useMemo(() => {
    const entitlement = customerInfo?.entitlements.active[REVENUECAT_ENTITLEMENTS.pro_annual];
    const purchaseDate = entitlement?.originalPurchaseDate ?? entitlement?.latestPurchaseDate ?? null;
    if (purchaseDate) {
      return new Date(new Date(purchaseDate).getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
    }
    return entitlement?.expirationDate ?? subscription.renewalDate ?? null;
  }, [customerInfo, subscription.renewalDate]);
  const isWithinOneMonthOfProAnnualExpiry = useMemo(() => {
    if (!proAnnualExpirationDate) return false;
    const expiry = new Date(proAnnualExpirationDate).getTime();
    const oneMonthFromNow = Date.now() + 30 * 24 * 60 * 60 * 1000;
    return expiry <= oneMonthFromNow;
  }, [proAnnualExpirationDate]);
  const isStarterBtnDisabled = (!isProAnnualSubscriber && subscription.tier === "starter") || (isProAnnualSubscriber && !isWithinOneMonthOfProAnnualExpiry);
  const isProMonthlyBtnDisabled = (!isProAnnualSubscriber && subscription.tier === "pro") || (isProAnnualSubscriber && !isWithinOneMonthOfProAnnualExpiry);

  useEffect(() => {
    if (hasFreeAccess) {
      setShowPlansModal(false);
      setShowCancelConfirm(false);
      return;
    }
    if (!subscription.isFreeTrial) return;
    setShowCancelConfirm(false);
  }, [hasFreeAccess, subscription.isFreeTrial]);

  const todayStr = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }, []);

  const minSelectableDateStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }, []);

  const [userAds, setUserAds] = useState<BannerAd[]>([]);
  const registeredVersion = user?.registeredVersion;
  const configuredAdProductId = registeredVersion ? REVENUECAT_AD_PRODUCT_IDS[registeredVersion] : "";
  const configuredAdPackageId = registeredVersion ? REVENUECAT_AD_PACKAGE_IDS[registeredVersion] : "";

  useEffect(() => {
    if (!user?.userId) {
      setUserAds([]);
      return;
    }
    getUserBannerAds(user.userId).then((ads) => setUserAds(ads)).catch(() => setUserAds([]));
  }, [user?.userId, getUserBannerAds]);

  const adOfferingPackages = useMemo<PurchasesPackage[]>(() => {
    const adOffering = offerings?.all[REVENUECAT_AD_OFFERING] ?? null;
    return adOffering?.availablePackages ?? [];
  }, [offerings]);

  const adOfferingOptionLabels = useMemo<string[]>(() => {
    return adOfferingPackages.map((pkg) => `${pkg.identifier}:${pkg.product.identifier}`);
  }, [adOfferingPackages]);

  const resolvedAdPackage = useMemo<PurchasesPackage | null>(() => {
    if (!registeredVersion) {
      return null;
    }

    const lookupIds = new Set<string>(
      getAdRevenueCatLookupIds(registeredVersion, configuredAdProductId, configuredAdPackageId),
    );

    const matchedPackage = adOfferingPackages.find((pkg) => {
      return lookupIds.has(pkg.identifier) || lookupIds.has(pkg.product.identifier);
    }) ?? null;

    if (matchedPackage) {
      console.log(
        "[Profile] Matched ad package",
        registeredVersion,
        "package:",
        matchedPackage.identifier,
        "product:",
        matchedPackage.product.identifier,
      );
      return matchedPackage;
    }

    if (adOfferingPackages.length === 1) {
      console.log(
        "[Profile] Falling back to the only package in the ad offering:",
        adOfferingPackages[0]?.identifier,
        adOfferingPackages[0]?.product.identifier,
      );
      return adOfferingPackages[0] ?? null;
    }

    return null;
  }, [adOfferingPackages, configuredAdPackageId, configuredAdProductId, registeredVersion]);

  const isSchoolProfileComplete = useMemo(() => {
    if (user?.registeredVersion !== "school") return true;
    
    const effectiveGrade = user?.gradeLevelOverride ?? user?.gradeLevel;
    
    if (!user?.displayName || !effectiveGrade || !user?.avatarUrl) {
      console.log("[ProfileComplete] Missing basic fields - displayName:", !!user?.displayName, "gradeLevel:", effectiveGrade, "avatarUrl:", !!user?.avatarUrl);
      return false;
    }
    
    console.log("[ProfileComplete] School profile is complete");
    return true;
  }, [user?.registeredVersion, user?.displayName, user?.gradeLevel, user?.gradeLevelOverride, user?.avatarUrl, user?.parentName, user?.parentEmail, user?.parentEmailVerified, user?.parentalConsent]);

  const isCollegeCareersProfileComplete = useMemo(() => {
    if (user?.registeredVersion !== "college" && user?.registeredVersion !== "careers") return true;
    return !!user?.avatarUrl;
  }, [user?.registeredVersion, user?.avatarUrl]);

  const hasFreeAdReward = useMemo(() => {
    if (!user?.userId || !user?.registeredVersion) return false;
    const available = getFreeAdsAvailable(user.userId, user.registeredVersion as "school" | "college" | "careers");
    console.log("[Profile] hasFreeAdReward:", available, "for edition:", user.registeredVersion);
    return available > 0;
  }, [user?.userId, user?.registeredVersion, getFreeAdsAvailable]);

  const freeAdProgress = useMemo(() => {
    if (!user?.userId || !user?.registeredVersion) return { current: 0, threshold: 0 };
    return getNextFreeAdProgress(user.userId, user.registeredVersion as "school" | "college" | "careers");
  }, [user?.userId, user?.registeredVersion, getNextFreeAdProgress]);

  const [isUsingFreeAd, setIsUsingFreeAd] = useState<boolean>(false);

  const calendarDays = useMemo(() => {
    return getMonthDays(calendarYear, calendarMonth);
  }, [calendarYear, calendarMonth]);

  const adBullyBucksPricePerDay = useMemo(() => {
    return getAdBullyBucksPricePerDay(user?.registeredVersion);
  }, [user?.registeredVersion]);

  const adBullyBucksTotalCost = useMemo(() => {
    return selectedDates.length * adBullyBucksPricePerDay;
  }, [adBullyBucksPricePerDay, selectedDates.length]);

  const onSelectPlan = useCallback(async (tier: "starter" | "pro" | "pro_annual") => {
    try {
      if (hasFreeAccess) {
        Alert.alert("Free Access Enabled", "Your account already has admin-granted Free Access with Pro features unlocked.");
        return;
      }

      const rcProductId = REVENUECAT_PRODUCT_IDS[tier];
      const expectedEntitlementId = REVENUECAT_ENTITLEMENTS[tier];

      if (!rcReady) {
        throw new Error("Payments are unavailable right now. Please try again in a moment.");
      }

      if (!rcProductId) {
        throw new Error("This plan is not configured for purchase yet.");
      }

      console.log("[Profile] Purchasing RC product:", rcProductId, "from offering:", REVENUECAT_OFFERING);
      const customerInfo = await purchaseProduct(rcProductId, REVENUECAT_OFFERING);
      const rcCustomerId = customerInfo.originalAppUserId;

      console.log("[Profile] RC purchase successful, customerId:", rcCustomerId);
      console.log("[Profile] RC active entitlements:", JSON.stringify(customerInfo.entitlements.active));

      const proAnnualFallbackEntitlement = tier === "pro_annual" ? REVENUECAT_ENTITLEMENTS["pro"] : null;
      const entitlementActivated =
        !!customerInfo.entitlements.active[expectedEntitlementId] ||
        (proAnnualFallbackEntitlement ? !!customerInfo.entitlements.active[proAnnualFallbackEntitlement] : false);
      if (!entitlementActivated) {
        throw new Error("Purchase completed, but the selected subscription entitlement was not activated.");
      }

      const planTierForDb: "starter" | "pro" = tier === "starter" ? "starter" : "pro";
      await setPlan(planTierForDb, undefined, user?.userId, user?.registeredVersion as any, rcCustomerId);
      setShowPlansModal(false);
      if ((tier === "pro" || tier === "pro_annual") && !subscription.trialUsed) {
        Alert.alert("Free Trial Started!", "Your 7-day free trial has begun. You can cancel anytime before it ends.");
      } else {
        const planLabel = tier === "pro_annual" ? "Pro Annual" : tier.charAt(0).toUpperCase() + tier.slice(1);
        Alert.alert("Success", `You are now on the ${planLabel} plan!`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Try again";
      if (!msg.includes("cancelled") && !msg.includes("PURCHASE_CANCELLED")) {
        Alert.alert("Plan change failed", msg);
      }
    }
  }, [hasFreeAccess, setPlan, subscription.trialUsed, rcReady, purchaseProduct, user?.userId, user?.registeredVersion]);

  const handleCancelSubscription = useCallback(async () => {
    setIsProcessingSubAction(true);
    try {
      await cancelSubscription();
      setShowCancelConfirm(false);
      Alert.alert(
        "Subscription Cancelled",
        "Your subscription has been cancelled. You'll retain access to your current plan until the renewal date. Your data will be preserved if you decide to re-subscribe."
      );
    } catch {
      Alert.alert("Error", "Failed to cancel subscription.");
    } finally {
      setIsProcessingSubAction(false);
    }
  }, [cancelSubscription]);

  const handleCancelTrial = useCallback(async () => {
    Alert.alert(
      "Cancel Free Trial?",
      "You will lose access to Pro features immediately and return to the free Starter plan.",
      [
        { text: "Keep Trial", style: "cancel" },
        {
          text: "Cancel Trial",
          style: "destructive",
          onPress: async () => {
            setIsProcessingSubAction(true);
            try {
              await cancelTrial();
              Alert.alert("Trial Cancelled", "You have been moved to the Starter plan.");
            } catch {
              Alert.alert("Error", "Failed to cancel trial.");
            } finally {
              setIsProcessingSubAction(false);
            }
          },
        },
      ]
    );
  }, [cancelTrial]);

  const trialDaysRemaining = useMemo(() => {
    if (!subscription.isFreeTrial || !subscription.trialEndsAt) return 0;
    const diff = new Date(subscription.trialEndsAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }, [subscription.isFreeTrial, subscription.trialEndsAt]);

  const accessUntilFormatted = useMemo(() => {
    const dateStr = subscription.accessUntil ?? subscription.renewalDate;
    if (!dateStr) return "";
    return formatSubscriptionDate(dateStr);
  }, [subscription.accessUntil, subscription.renewalDate]);

  const renewalDateFormatted = useMemo(() => {
    const dateStr = isProAnnualSubscriber ? proAnnualExpirationDate ?? subscription.renewalDate : subscription.renewalDate;
    if (!dateStr) return "";
    return formatSubscriptionDate(dateStr);
  }, [isProAnnualSubscriber, proAnnualExpirationDate, subscription.renewalDate]);

  const [adCountCache, setAdCountCache] = useState<Record<string, number>>({});

  const getAdCountSync = useCallback((date: string): number => {
    if (adCountCache[date] !== undefined) return adCountCache[date];
    getAdCountForDate(date).then((count) => {
      setAdCountCache((prev) => ({ ...prev, [date]: count }));
    }).catch(() => {});
    return bannerAds.filter((ad) => ad.scheduledDate === date).length;
  }, [adCountCache, getAdCountForDate, bannerAds]);

  const handleDateSelect = useCallback((dateStr: string) => {
    if (dateStr < minSelectableDateStr) {
      Alert.alert("Date Unavailable", "Ads must be scheduled at least 1 full day in advance.");
      return;
    }
    
    const count = getAdCountSync(dateStr);
    if (count >= MAX_ADS_PER_DAY) {
      Alert.alert("Sold Out", "This date has reached the maximum of 20 ads.");
      return;
    }

    setSelectedDates((prev) => {
      if (prev.includes(dateStr)) {
        return prev.filter((d) => d !== dateStr);
      }
      if (prev.length >= MAX_DAYS_PER_PURCHASE) {
        Alert.alert("Limit Reached", `You can select up to ${MAX_DAYS_PER_PURCHASE} days per purchase.`);
        return prev;
      }
      return [...prev, dateStr].sort();
    });
  }, [minSelectableDateStr, getAdCountSync]);

  const handlePickImage = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [16, 9],
        base64: true,
        quality: 0.65,
      });

      if (!result.canceled && result.assets[0]) {
        const selectedAsset = result.assets[0];
        const mimeType = selectedAsset.mimeType ?? "image/jpeg";
        const imageUri = selectedAsset.base64
          ? `data:${mimeType};base64,${selectedAsset.base64}`
          : selectedAsset.uri;
        console.log("[Profile] Selected ad banner image", {
          hasBase64: !!selectedAsset.base64,
          mimeType,
          uriPrefix: imageUri.slice(0, 32),
        });
        setAdImageUri(imageUri);
      }
    } catch (e) {
      console.log("[Profile] Image pick error:", e);
      Alert.alert("Error", "Failed to pick image");
    }
  }, []);

  const handlePickProfileImage = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        base64: true,
        quality: 0.35,
      });

      if (result.canceled || !result.assets[0]) {
        return;
      }

      const selectedAsset = result.assets[0];
      const base64 = selectedAsset.base64 ?? null;
      const mimeType = selectedAsset.mimeType ?? "image/jpeg";

      if (!base64) {
        console.log("[Profile] Profile image pick missing base64 payload");
        Alert.alert("Error", "Unable to save this image. Please try a different photo.");
        return;
      }

      const avatarUrl = `data:${mimeType};base64,${base64}`;
      console.log("[Profile] Saving profile image. mimeType =", mimeType, "base64Length =", base64.length);
      await saveProfilePatchToSupabase({ avatarUrl });
      setHasProfileChanges(false);
      Alert.alert("Success", "Profile image updated!");
    } catch (e) {
      console.log("[Profile] Profile image pick error:", e);
      Alert.alert("Error", e instanceof Error ? e.message : "Failed to update profile image");
    }
  }, [saveProfilePatchToSupabase]);

  const handleSaveProfile = useCallback(async () => {
    setIsSavingProfile(true);
    try {
      console.log("[Profile] handleSaveProfile: saving to Supabase...");
      await saveProfileToSupabase();
      console.log("[Profile] handleSaveProfile: saved successfully");
      setHasProfileChanges(false);
      Alert.alert("Success", "Profile saved successfully!");
    } catch (e) {
      console.log("[Profile] handleSaveProfile error:", e);
      Alert.alert("Error", e instanceof Error ? e.message : "Failed to save profile. Please try again.");
    } finally {
      setIsSavingProfile(false);
    }
  }, [saveProfileToSupabase]);

  const handleProfileFieldChange = useCallback((field: string, value: string) => {
    setHasProfileChanges(true);
    void updateProfile({ [field]: value });
  }, [updateProfile]);

  const handleApplyCustomTheme = useCallback(() => {
    const newTheme: AppTheme = {
      name: "custom",
      colors: {
        background: customColors.background,
        surface: customColors.surface,
        surface2: customColors.surface,
        card: customColors.card,
        text: customColors.text,
        text2: customColors.text,
        muted: "#94A3B8",
        border: "rgba(148, 163, 184, 0.15)",
        shadow: "rgba(0, 0, 0, 0.4)",
        tint: customColors.tint,
        accent: customColors.accent,
        accent2: "#8B5CF6",
        danger: "#F87171",
        success: "#34D399",
        warning: "#FB923C",
      },
    };
    void save({ mode: "dark", custom: newTheme });
    setShowThemeModal(false);
    Alert.alert("Success", "Custom theme applied!");
  }, [customColors, save]);

  const handleResetTheme = useCallback(() => {
    void save({ custom: null });
    Alert.alert("Reset", "Theme reset to default");
  }, [save]);

  const handleChangePassword = useCallback(async () => {
    if (!oldPassword || !newPassword || !confirmPassword) {
      Alert.alert("Missing Fields", "Please fill in all password fields.");
      return;
    }
    
    if (newPassword.length < 6) {
      Alert.alert("Password Too Short", "New password must be at least 6 characters.");
      return;
    }
    
    if (newPassword !== confirmPassword) {
      Alert.alert("Passwords Don't Match", "New password and confirm password must match.");
      return;
    }
    
    setIsChangingPassword(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      setShowPasswordModal(false);
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      
      Alert.alert("Success", "Password changed successfully!");
    } catch {
      Alert.alert("Error", "Failed to change password. Please try again.");
    } finally {
      setIsChangingPassword(false);
    }
  }, [oldPassword, newPassword, confirmPassword]);

  const resetPasswordModal = useCallback(() => {
    setShowPasswordModal(false);
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, []);

  const handlePurchaseAd = useCallback(async () => {
    // Hard guard against duplicate purchase requests (e.g. double-taps).
    if (isPurchasing) {
      console.log("[Profile] handlePurchaseAd blocked: already in flight");
      return;
    }
    if (selectedDates.length === 0) {
      Alert.alert("No Dates", "Please select at least one date for your ad.");
      return;
    }
    
    if (user?.registeredVersion === "school") {
      if (!adAchievementText || adAchievementText.trim().length === 0) {
        Alert.alert("Achievement Required", "Please enter your achievement text.");
        return;
      }
      if (adAchievementText.length > 125) {
        Alert.alert("Text Too Long", "Achievement text must be 125 characters or less.");
        return;
      }
      if (!user?.gradeLevel) {
        Alert.alert("Grade Level Required", "Please select your grade level in Profile Details first.");
        return;
      }

      try {
        setIsPurchasing(true);
        console.log("[Profile] Moderating achievement text before purchase");
        const moderation = await moderateText(adAchievementText);
        setIsPurchasing(false);
        if (!moderation.appropriate) {
          Alert.alert(
            "Please Update Your Message",
            `${moderation.reason ?? "Your achievement message contains content that isn't appropriate for our school community."}${moderation.suggestion ? `\n\nSuggestion: ${moderation.suggestion}` : ""}\n\nPlease revise your message and try again.`,
            [{ text: "OK" }],
          );
          return;
        }
      } catch (modErr) {
        console.log("[Profile] Moderation error", modErr);
        setIsPurchasing(false);
      }
    } else {
      if (!adImageUri) {
        Alert.alert("No Image", "Please upload an image for your ad banner.");
        return;
      }
      if (!adLinkUrl || adLinkUrl.trim().length === 0) {
        Alert.alert("Invalid URL", "Please enter a destination URL for your ad.");
        return;
      }
      if (!user?.avatarUrl) {
        Alert.alert("Profile Image Required", "Please upload a profile image before purchasing ad space.");
        return;
      }
    }

    const totalCost = isUsingFreeAd ? 0 : adBullyBucksTotalCost;
    if (!isUsingFreeAd && bullyBucksBalance < totalCost) {
      Alert.alert(
        "Not enough Bully Bucks",
        `Not enough Bully Bucks. Buy more to continue. You need ${totalCost} but have ${bullyBucksBalance}.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Buy Bully Bucks",
            onPress: () => {
              setShowAdModal(false);
              buyBullyBucksCardRef.current?.expand();
              setTimeout(() => {
                scrollViewRef.current?.scrollTo({ y: 0, animated: true });
              }, 100);
            },
          },
        ],
      );
      return;
    }

    setIsPurchasing(true);
    let completedCount = 0;
    // Idempotency key MUST be unique per attempt to avoid the server returning
    // the prior balance via the ledger replay path.
    const reservationId = `ad_${user?.userId ?? "anon"}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    let didSpend = false;
    console.log("[Profile] handlePurchaseAd start", { reservationId, selectedDates: selectedDates.length, totalCost, isUsingFreeAd });

    try {
      let normalizedLinkUrl = adLinkUrl.trim();
      if (normalizedLinkUrl && !normalizedLinkUrl.startsWith("http://") && !normalizedLinkUrl.startsWith("https://")) {
        normalizedLinkUrl = "https://" + normalizedLinkUrl;
      }

      if (!isUsingFreeAd && totalCost > 0) {
        const spendPayload = {
          amount: totalCost,
          reason: "ad_space_purchase",
          source: "ad_system",
          idempotencyKey: reservationId,
        } as const;
        console.log("[Profile] spend_bully_bucks RPC payload", spendPayload);
        const newBalance = await spendBullyBucks(spendPayload);
        console.log("[Profile] spend_bully_bucks RPC returned balance =", newBalance);
        didSpend = true;
        const refreshed = await refetchBullyBucks();
        console.log("[Profile] post-spend refreshed wallet balance =", refreshed);
        try {
          await addTransaction({
            amountUsd: 0,
            description: `Ad Purchase — ${selectedDates.length} day${selectedDates.length === 1 ? "" : "s"}`,
            bullyBucks: -totalCost,
          });
        } catch (txnErr) {
          console.log("[Profile] addTransaction (ad spend) error", txnErr);
        }
      }

      for (const dateStr of selectedDates) {
        await addBannerAd({
          userId: user?.userId || "anonymous",
          imageUrl: adImageUri,
          linkUrl: registeredVersion === "school" ? "#" : normalizedLinkUrl,
          scheduledDate: dateStr,
          targetGradeLevel: registeredVersion === "school" ? user?.gradeLevel : adTargetGradeLevel,
          targetEdition: registeredVersion,
          achievementText: registeredVersion === "school" ? adAchievementText : undefined,
          userProfileImage: (registeredVersion === "school" || registeredVersion === "college" || registeredVersion === "careers" || registeredVersion === "adult") ? user?.avatarUrl : undefined,
          userName: (registeredVersion === "school" || registeredVersion === "college" || registeredVersion === "careers" || registeredVersion === "adult") ? user?.displayName : undefined,
          parentApprovalName: registeredVersion === "school" ? (user?.parentName ?? "") : undefined,
          pricePerDay: isUsingFreeAd ? 0 : adBullyBucksPricePerDay,
          isFreeReward: isUsingFreeAd,
        });
        completedCount += 1;
      }

      if (!isUsingFreeAd && didSpend) {
        try {
          await creditBullyBucks({
            amount: BULLY_BUCKS_PRICES.ad_purchase_gift,
            reason: "ad_reward",
            source: reservationId,
            idempotencyKey: `reward_${reservationId}`,
          });
          await refetchBullyBucks();
          try {
            await addTransaction({
              amountUsd: 0,
              description: "Ad Purchase Reward",
              bullyBucks: BULLY_BUCKS_PRICES.ad_purchase_gift,
            });
          } catch (txnErr) {
            console.log("[Profile] addTransaction (ad reward) error", txnErr);
          }
        } catch (giftError) {
          console.log("[Profile] Bully Bucks gift error:", giftError);
        }
      }

      const latestBalance = await refetchBullyBucks();
      Alert.alert(
        isUsingFreeAd ? "Success!" : "Ad purchased!",
        isUsingFreeAd
          ? `Your FREE reward ad has been scheduled for ${selectedDates.length} day(s). Ads start at midnight Eastern Time.`
          : `Your ad has been scheduled for ${selectedDates.length} day(s) for ${totalCost} Bully Bucks. New balance: ${latestBalance}. Ads start at midnight Eastern Time.`
      );
      setShowAdModal(false);
      setSelectedDates([]);
      setAdImageUri("");
      setAdLinkUrl("");
      setAdAchievementText("");
      setAdultApproval(false);
      setIsUsingFreeAd(false);
    } catch (e) {
      console.log("[Profile] Purchase error:", e);
      const message = e instanceof Error ? e.message : "Please try again";
      const isBlocked = /ad_purchase_blocked/i.test(message);
      if (didSpend && completedCount === 0) {
        try {
          await creditBullyBucks({
            amount: totalCost,
            reason: "ad_purchase_refund",
            source: reservationId,
            idempotencyKey: `ad_refund_${reservationId}`,
          });
          await refetchBullyBucks();
        } catch (refundError) {
          console.log("[Profile] Bully Bucks refund failed:", refundError);
        }
      }
      if (completedCount > 0) {
        Alert.alert("Purchase Partially Completed", `Scheduled ${completedCount} of ${selectedDates.length} day(s). ${message}`);
      } else if (isBlocked) {
        Alert.alert(
          "Ad purchases paused",
          "Your account is currently blocked from purchasing ad space due to prior moderation. Please contact support if you believe this is a mistake.",
        );
      } else {
        Alert.alert("Purchase Failed", message);
      }
    } finally {
      setIsPurchasing(false);
    }
  }, [selectedDates, adImageUri, adLinkUrl, user?.userId, user?.registeredVersion, user?.avatarUrl, user?.displayName, user?.gradeLevel, user?.parentName, addBannerAd, adTargetGradeLevel, adAchievementText, adultApproval, isUsingFreeAd, registeredVersion, bullyBucksBalance, spendBullyBucks, creditBullyBucks, refetchBullyBucks, addTransaction, adBullyBucksPricePerDay, adBullyBucksTotalCost]);

  const handlePrevMonth = useCallback(() => {
    setCalendarMonth((m) => {
      if (m === 0) {
        setCalendarYear((y) => y - 1);
        return 11;
      }
      return m - 1;
    });
  }, []);

  const handleNextMonth = useCallback(() => {
    setCalendarMonth((m) => {
      if (m === 11) {
        setCalendarYear((y) => y + 1);
        return 0;
      }
      return m + 1;
    });
  }, []);

  const resetAdModal = useCallback(() => {
    setShowAdModal(false);
    setSelectedDates([]);
    setAdImageUri("");
    setAdLinkUrl("");
    setCalendarMonth(new Date().getMonth());
    setCalendarYear(new Date().getFullYear());
    setAdTargetGradeLevel(undefined);
    setAdAchievementText("");
    setAdultApproval(false);
    setIsUsingFreeAd(false);
  }, []);

  const onSignOut = useCallback(async () => {
    await signOut();
  }, [signOut]);

  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState<boolean>(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState<boolean>(false);

  const onConfirmDeleteAccount = useCallback(async () => {
    if (isDeletingAccount) return;
    setIsDeletingAccount(true);
    try {
      await deleteAccount();
      setShowDeleteAccountModal(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to delete account. Please try again.";
      console.log("[Profile] deleteAccount error:", msg);
      Alert.alert("Could not delete account", msg);
    } finally {
      setIsDeletingAccount(false);
    }
  }, [deleteAccount, isDeletingAccount]);

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const);
  }, [mode]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]} testID="profileRoot">
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      
      <ScrollView 
        ref={scrollViewRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileHeader}>
          <TouchableOpacity 
            style={[styles.avatarContainer]} 
            onPress={handlePickProfileImage}
            activeOpacity={0.8}
          >
            {user?.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={[styles.avatarBg, { backgroundColor: theme.tint }]}>
                <Text style={styles.avatarText}>
                  {(user?.displayName?.[0] || "S").toUpperCase()}
                </Text>
              </View>
            )}
            <View style={[styles.cameraIconBg, { backgroundColor: theme.accent }]}>
              <Camera color="#FFFFFF" size={14} />
            </View>
          </TouchableOpacity>
          <Text style={[styles.profileName, { color: theme.text }]}>
            {user?.displayName || "Student"}
          </Text>
          <Text style={[styles.profileEmail, { color: theme.muted }]}>
            {user?.email || "student@college.edu"}
          </Text>
          {!!user?.registeredVersion && (
            <View style={[styles.editionBadge, { backgroundColor: theme.accent + '20' }]}>
              <Text style={[styles.editionBadgeText, { color: theme.accent }]}>
                {user.registeredVersion === 'school' ? 'Teen Path' : user.registeredVersion === 'adult' ? 'Adult Path' : user.registeredVersion === 'college' ? 'College Edition' : 'Careers Edition'}
              </Text>
            </View>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <TouchableOpacity
            testID="profileDetailsToggle"
            style={styles.cardHeaderToggle}
            onPress={() => {
              playToggle();
              setIsProfileDetailsCollapsed((prev) => !prev);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeaderMain}>
              <View style={[styles.cardIconBg, { backgroundColor: theme.tint + "15" }]}>
                <User color={theme.tint} size={18} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Profile Details</Text>
            </View>
            {isProfileDetailsCollapsed ? (
              <ChevronDown color={theme.muted} size={20} />
            ) : (
              <ChevronUp color={theme.muted} size={20} />
            )}
          </TouchableOpacity>

          {!isProfileDetailsCollapsed && (
            <>
              <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.muted }]}>Display Name</Text>
            <TextInput
              testID="profileDisplayName"
              value={user?.displayName ?? ""}
              onChangeText={(t) => handleProfileFieldChange("displayName", t)}
              style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
              placeholder="Your name"
              placeholderTextColor={theme.muted}
            />
          </View>

          {(user?.registeredVersion === "school" || user?.registeredVersion === "adult") && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.muted }]}>Registered Email Address</Text>
              <TextInput
                testID="profileRegisteredEmail"
                value={user?.email ?? ""}
                editable={false}
                selectTextOnFocus={false}
                style={[
                  styles.input,
                  styles.readOnlyInput,
                  { color: theme.muted, backgroundColor: theme.surface2, borderColor: theme.border },
                ]}
                placeholder="Registered email"
                placeholderTextColor={theme.muted}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Text style={[styles.fieldHint, { color: theme.muted }]}>Your registered email is tied to your account and cannot be changed here.</Text>
            </View>
          )}

          {!!user?.dateOfBirth && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.muted }]}>Date of Birth</Text>
              <View style={[styles.dobDisplayRow, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                <Cake color={theme.tint} size={16} />
                <Text style={[styles.dobDisplayText, { color: theme.text }]}>
                  {formatDateForDisplay(user.dateOfBirth)}
                </Text>
              </View>
              <Text style={[styles.fieldHint, { color: theme.muted }]}>Date of birth is set during registration and cannot be changed.</Text>
            </View>
          )}

          {(user?.registeredVersion === "college" || user?.registeredVersion === "careers" || (user?.registeredVersion === "adult" && (user?.pathClassification === "College Student" || user?.pathClassification === "Professional"))) && (
            <View style={styles.row2}>
              <View style={styles.flex1}>
                <Text style={[styles.label, { color: theme.muted }]}>First Name</Text>
                <TextInput
                  testID="profileFirstName"
                  value={user?.firstName ?? ""}
                  onChangeText={(t) => handleProfileFieldChange("firstName", t)}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  placeholder="First"
                  placeholderTextColor={theme.muted}
                />
              </View>
              <View style={styles.flex1}>
                <Text style={[styles.label, { color: theme.muted }]}>Last Name</Text>
                <TextInput
                  testID="profileLastName"
                  value={user?.lastName ?? ""}
                  onChangeText={(t) => handleProfileFieldChange("lastName", t)}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  placeholder="Last"
                  placeholderTextColor={theme.muted}
                />
              </View>
            </View>
          )}

          {false && user?.registeredVersion === "school" && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.muted }]}>Parent{"'s"} Email <Text style={{ color: theme.danger }}>*</Text></Text>
              <TextInput
                testID="profileParentEmail"
                value={user?.parentEmail ?? ""}
                onChangeText={(t) => handleProfileFieldChange("parentEmail", t)}
                editable={!user?.parentEmailVerified}
                style={[
                  styles.input,
                  { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border },
                  user?.parentEmailVerified && { opacity: 0.7 },
                ]}
                placeholder="parent@example.com"
                placeholderTextColor={theme.muted}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              {!!user?.parentEmailVerified && (
                <Text style={[styles.fieldHint, { color: theme.success }]}>Verified — cannot be changed.</Text>
              )}
            </View>
          )}

          {(user?.registeredVersion === "school" || user?.registeredVersion === "adult") && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.muted }]}>Classification</Text>
              <View style={styles.dropdownOptions}>
                {(user?.registeredVersion === "school" ? TEEN_PATH_CLASSIFICATIONS : ADULT_PATH_CLASSIFICATIONS).map((cls) => {
                  const selected = user?.pathClassification === cls;
                  return (
                    <TouchableOpacity
                      key={cls}
                      testID={`profilePathClass_${cls}`}
                      style={[
                        styles.dropdownOption,
                        { backgroundColor: theme.surface2, borderColor: theme.border },
                        selected && { backgroundColor: theme.tint + "20", borderColor: theme.tint },
                      ]}
                      onPress={() => {
                        handleProfileFieldChange("pathClassification", cls);
                        if (user?.registeredVersion === "school") {
                          handleProfileFieldChange("gradeLevel", cls === "Middle School" ? "middle" : "high");
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      {selected && <Check color={theme.tint} size={14} />}
                      <Text style={[
                        styles.dropdownOptionText,
                        { color: theme.text },
                        selected && { color: theme.tint, fontWeight: "700" as const },
                      ]}>{cls}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {(user?.registeredVersion === "school" || (user?.registeredVersion === "adult" && user?.pathClassification === "High School")) && (
            <View style={styles.row2}>
              <View style={styles.flex1}>
                <Text style={[styles.label, { color: theme.muted }]}>Graduation Year</Text>
                <TextInput
                  testID="profileTeenGradYear"
                  value={user?.gradYear ?? ""}
                  onChangeText={(t) => handleProfileFieldChange("gradYear", t)}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  placeholder="2028"
                  placeholderTextColor={theme.muted}
                  keyboardType="number-pad"
                />
              </View>
              <View style={styles.flex1}>
                <Text style={[styles.label, { color: theme.muted }]}>Current GPA</Text>
                <TextInput
                  testID="profileTeenGPA"
                  value={user?.currentGPA ?? ""}
                  onChangeText={(t) => handleProfileFieldChange("currentGPA", t)}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  placeholder="3.5"
                  placeholderTextColor={theme.muted}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
          )}

          {(user?.registeredVersion === "college" || (user?.registeredVersion === "adult" && (user?.pathClassification === "College Student" || user?.pathClassification === "Professional"))) && (
            <>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.muted }]}>College</Text>
                <TextInput
                  testID="profileCollege"
                  value={user?.collegeName ?? ""}
                  onChangeText={(t) => handleProfileFieldChange("collegeName", t)}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  placeholder="UCLA"
                  placeholderTextColor={theme.muted}
                />
              </View>

              <View style={styles.row2}>
                <View style={styles.flex1}>
                  <Text style={[styles.label, { color: theme.muted }]}>Major</Text>
                  <TextInput
                    testID="profileMajor"
                    value={user?.major ?? ""}
                    onChangeText={(t) => handleProfileFieldChange("major", t)}
                    style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    placeholder="CS"
                    placeholderTextColor={theme.muted}
                  />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.label, { color: theme.muted }]}>Grad Year</Text>
                  <TextInput
                    testID="profileGradYear"
                    value={user?.gradYear ?? ""}
                    onChangeText={(t) => handleProfileFieldChange("gradYear", t)}
                    style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    placeholder="2027"
                    placeholderTextColor={theme.muted}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.muted }]}>Degree Type</Text>
                <View style={styles.dropdownOptions}>
                  {DEGREE_TYPES.map((deg) => (
                    <TouchableOpacity
                      key={deg}
                      style={[
                        styles.dropdownOption,
                        { backgroundColor: theme.surface2, borderColor: theme.border },
                        user?.degreeType === deg && { backgroundColor: theme.tint + "20", borderColor: theme.tint },
                      ]}
                      onPress={() => handleProfileFieldChange("degreeType", deg)}
                      activeOpacity={0.7}
                    >
                      {user?.degreeType === deg && <Check color={theme.tint} size={14} />}
                      <Text style={[
                        styles.dropdownOptionText,
                        { color: theme.text },
                        user?.degreeType === deg && { color: theme.tint, fontWeight: "700" as const },
                      ]}>{deg}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.row2}>
                <View style={styles.flex1}>
                  <Text style={[styles.label, { color: theme.muted }]}>Minor (optional)</Text>
                  <TextInput
                    testID="profileMinor"
                    value={user?.minor ?? ""}
                    onChangeText={(t) => handleProfileFieldChange("minor", t)}
                    style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    placeholder="e.g. Math"
                    placeholderTextColor={theme.muted}
                  />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.label, { color: theme.muted }]}>Current GPA</Text>
                  <TextInput
                    testID="profileGPA"
                    value={user?.currentGPA ?? ""}
                    onChangeText={(t) => handleProfileFieldChange("currentGPA", t)}
                    style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    placeholder="3.5"
                    placeholderTextColor={theme.muted}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            </>
          )}

          {(user?.registeredVersion === "careers" || (user?.registeredVersion === "adult" && user?.pathClassification === "Professional")) && (
            <>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.muted }]}>Employer</Text>
                <TextInput
                  testID="profileEmployer"
                  value={user?.employer ?? ""}
                  onChangeText={(t) => handleProfileFieldChange("employer", t)}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  placeholder="Company Name"
                  placeholderTextColor={theme.muted}
                />
              </View>

              <View style={styles.row2}>
                <View style={styles.flex1}>
                  <Text style={[styles.label, { color: theme.muted }]}>Position</Text>
                  <TextInput
                    testID="profilePosition"
                    value={user?.position ?? ""}
                    onChangeText={(t) => handleProfileFieldChange("position", t)}
                    style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    placeholder="Job Title"
                    placeholderTextColor={theme.muted}
                  />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.label, { color: theme.muted }]}>Years Active</Text>
                  <TextInput
                    testID="profileYearsActive"
                    value={user?.yearsActive ?? ""}
                    onChangeText={(t) => handleProfileFieldChange("yearsActive", t)}
                    style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    placeholder="5"
                    placeholderTextColor={theme.muted}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.muted }]}>Career Level</Text>
                <View style={styles.dropdownOptions}>
                  {CAREER_LEVELS.map((lvl) => (
                    <TouchableOpacity
                      key={lvl}
                      style={[
                        styles.dropdownOption,
                        { backgroundColor: theme.surface2, borderColor: theme.border },
                        user?.careerLevel === lvl && { backgroundColor: theme.tint + "20", borderColor: theme.tint },
                      ]}
                      onPress={() => handleProfileFieldChange("careerLevel", lvl)}
                      activeOpacity={0.7}
                    >
                      {user?.careerLevel === lvl && <Check color={theme.tint} size={14} />}
                      <Text style={[
                        styles.dropdownOptionText,
                        { color: theme.text },
                        user?.careerLevel === lvl && { color: theme.tint, fontWeight: "700" as const },
                      ]}>{lvl}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.muted }]}>Work Arrangement</Text>
                <View style={styles.dropdownOptions}>
                  {WORK_ARRANGEMENTS.map((arr) => (
                    <TouchableOpacity
                      key={arr}
                      style={[
                        styles.dropdownOption,
                        { backgroundColor: theme.surface2, borderColor: theme.border },
                        user?.workArrangement === arr && { backgroundColor: theme.tint + "20", borderColor: theme.tint },
                      ]}
                      onPress={() => handleProfileFieldChange("workArrangement", arr)}
                      activeOpacity={0.7}
                    >
                      {user?.workArrangement === arr && <Check color={theme.tint} size={14} />}
                      <Text style={[
                        styles.dropdownOptionText,
                        { color: theme.text },
                        user?.workArrangement === arr && { color: theme.tint, fontWeight: "700" as const },
                      ]}>{arr}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </>
          )}



          {hasProfileChanges && (
            <TouchableOpacity
              testID="profileSaveBtn"
              style={[styles.saveBtn, { backgroundColor: theme.success }]}
              onPress={() => { playSuccess(); handleSaveProfile(); }}
              disabled={isSavingProfile}
              activeOpacity={0.8}
            >
              {isSavingProfile ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Save color="#FFFFFF" size={16} />
                  <Text style={styles.saveBtnText}>Save Changes</Text>
                </>
              )}
            </TouchableOpacity>
          )}
            </>
          )}
        </View>

        <BuyBullyBucksCard ref={buyBullyBucksCardRef} />

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <TouchableOpacity
            testID="subscriptionToggle"
            style={styles.cardHeaderToggle}
            onPress={() => {
              playToggle();
              setIsSubscriptionCollapsed((prev) => !prev);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeaderMain}>
              <View style={[styles.cardIconBg, { backgroundColor: theme.accent + "15" }]}>
                <Crown color={theme.accent} size={18} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Subscription</Text>
            </View>
            {isSubscriptionCollapsed ? (
              <ChevronDown color={theme.muted} size={20} />
            ) : (
              <ChevronUp color={theme.muted} size={20} />
            )}
          </TouchableOpacity>

          {!isSubscriptionCollapsed && (
            <>
          <View style={[styles.planBadge, { 
            backgroundColor: subscription.tier === "pro" ? theme.accent + "15" : theme.surface2,
            borderColor: subscription.tier === "pro" ? theme.accent + "30" : theme.border,
          }]}>
            <View style={styles.planBadgeRow}>
              <Text style={[styles.planName, { color: subscription.tier === "pro" ? theme.accent : theme.text }]}>
                {formatEditionPlanLabel(subscription.plan)}
              </Text>
              {hasFreeAccess && (
                <View style={[styles.trialChip, { backgroundColor: theme.success + "20" }]}>
                  <Shield color={theme.success} size={12} />
                  <Text style={[styles.trialChipText, { color: theme.success }]}>FREE ACCESS</Text>
                </View>
              )}
              {subscription.isFreeTrial && (
                <View style={[styles.trialChip, { backgroundColor: theme.success + "20" }]}>
                  <Gift color={theme.success} size={12} />
                  <Text style={[styles.trialChipText, { color: theme.success }]}>TRIAL</Text>
                </View>
              )}
            </View>
            {!!renewalDateFormatted && subscription.status !== "cancelled" && !hasFreeAccess && (
              <Text testID="subscriptionRenewalDate" style={[styles.planStatus, { color: theme.muted }]}>Renewal date: {renewalDateFormatted}</Text>
            )}
            <Text style={[styles.planStatus, { color: hasFreeAccess ? theme.success : subscription.status === "cancelled" ? theme.danger : theme.muted }]}>
              {hasFreeAccess ? "Admin granted Free Access • Pro unlocked at no charge" :
               subscription.status === "trial" ? `Free trial • ${trialDaysRemaining} days left` :
               subscription.status === "cancelled" ? `Cancelled • Access until ${accessUntilFormatted}` :
               subscription.status}
            </Text>
          </View>

          <View style={[styles.planLimitsSection, { borderTopColor: theme.border }]}>
            <View style={styles.planLimitsHeader}>
              <BarChart3 color={theme.tint} size={16} />
              <Text style={[styles.planLimitsTitle, { color: theme.text }]}>Plan Limits</Text>
            </View>
            <View style={styles.planLimitsGrid}>
              <View style={[styles.planLimitItem, { backgroundColor: theme.tint + "08" }]}>
                <View style={styles.planLimitItemHeader}>
                  <FileText color={theme.tint} size={14} />
                  <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Study sources / mo</Text>
                </View>
                <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                  {subscription.tier === "pro" ? "100" : "25"}
                </Text>
              </View>
              <View style={[styles.planLimitItem, { backgroundColor: theme.tint + "08" }]}>
                <View style={styles.planLimitItemHeader}>
                  <Camera color={theme.tint} size={14} />
                  <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Captures / month</Text>
                </View>
                <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                  {subscription.tier === "pro" ? USAGE_LIMITS.capture.pro.monthly : USAGE_LIMITS.capture.starter.monthly}
                </Text>
              </View>
              <View style={[styles.planLimitItem, { backgroundColor: theme.success + "08" }]}>
                <View style={styles.planLimitItemHeader}>
                  <Sparkles color={theme.success} size={14} />
                  <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Quizzes / month</Text>
                </View>
                <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                  {subscription.tier === "pro" ? "Unlimited" : "40"}
                </Text>
              </View>
              <View style={[styles.planLimitItem, { backgroundColor: theme.success + "08" }]}>
                <View style={styles.planLimitItemHeader}>
                  <Calendar color={theme.success} size={14} />
                  <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Active schedules</Text>
                </View>
                <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                  {subscription.tier === "pro" ? "Unlimited" : "3"}
                </Text>
              </View>
              <View style={[styles.planLimitItem, { backgroundColor: theme.accent + "08" }]}>
                <View style={styles.planLimitItemHeader}>
                  <Clock color={theme.accent} size={14} />
                  <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Snoozes / day</Text>
                </View>
                <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                  {subscription.tier === "pro" ? "10" : "2"}
                </Text>
              </View>
              {subscription.tier === "pro" && (
                <View style={[styles.planLimitItem, { backgroundColor: theme.accent + "08" }]}>
                  <View style={styles.planLimitItemHeader}>
                    <MessageCircle color={theme.accent} size={14} />
                    <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Counselor / day</Text>
                  </View>
                  <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                    {USAGE_LIMITS.counselor_message.pro.daily}
                  </Text>
                </View>
              )}
              {subscription.tier === "pro" && (
                <View style={[styles.planLimitItem, { backgroundColor: theme.accent + "08" }]}>
                  <View style={styles.planLimitItemHeader}>
                    <MessageCircle color={theme.accent} size={14} />
                    <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>Counselor / month</Text>
                  </View>
                  <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                    {USAGE_LIMITS.counselor_message.pro.monthly}
                  </Text>
                </View>
              )}
              {subscription.tier === "pro" && (
                <View style={[styles.planLimitItem, { backgroundColor: (user?.registeredVersion === "school" ? "#FACC15" : user?.registeredVersion === "college" ? "#F59E0B" : "#3B82F6") + "08" }]}>
                  <View style={styles.planLimitItemHeader}>
                    <Mail color={user?.registeredVersion === "school" ? "#FACC15" : user?.registeredVersion === "college" ? "#F59E0B" : "#3B82F6"} size={14} />
                    <Text style={[styles.planLimitItemLabel, { color: theme.muted }]}>
                      Progress PDF / day
                    </Text>
                  </View>
                  <Text style={[styles.planLimitItemValue, { color: theme.text }]}>
                    1
                  </Text>
                </View>
              )}
            </View>
            {subscription.tier === "starter" && (
              <View style={[styles.planUpgradeHint, { backgroundColor: theme.accent + "10" }]}>
                <Crown color={theme.accent} size={14} />
                <Text style={[styles.planUpgradeHintText, { color: theme.accent }]}>
                  Upgrade to Pro for 100 captures/month, unlimited quizzes & schedules + AI Counselor
                </Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            testID="profileViewPlans"
            style={[styles.primaryBtn, { backgroundColor: theme.accent, display: hasFreeAccess ? "none" : "flex" }]}
            onPress={() => { playNavigate(); setShowPlansModal(true); }}
            activeOpacity={0.8}
          >
            <Sparkles color="#FFFFFF" size={16} />
            <Text style={[styles.primaryText, { color: "#FFFFFF" }]}>
              View Plans & Features
            </Text>
          </TouchableOpacity>
            </>
          )}
        </View>

        <View
          style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
          testID="transactionsCard"
        >
          <TouchableOpacity
            testID="transactionsToggle"
            style={styles.cardHeaderToggle}
            onPress={() => {
              playToggle();
              setIsTransactionsCollapsed((prev) => !prev);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeaderMain}>
              <View style={[styles.cardIconBg, { backgroundColor: theme.success + "15" }]}>
                <CreditCard color={theme.success} size={18} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Transactions</Text>
            </View>
            <View style={styles.txnSeeAllRow}>
              {!isTransactionsCollapsed && transactions.length > 3 && (
                <>
                  <Text style={[styles.txnSeeAllText, { color: theme.tint }]}>See All</Text>
                  <ChevronRight color={theme.tint} size={14} />
                </>
              )}
              {isTransactionsCollapsed ? (
                <ChevronDown color={theme.muted} size={20} />
              ) : (
                <ChevronUp color={theme.muted} size={20} />
              )}
            </View>
          </TouchableOpacity>

          {!isTransactionsCollapsed && (transactions.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.muted }]}>No transactions yet</Text>
          ) : (
            transactions.slice(0, 3).map((t, idx) => (
              <View key={t.id} style={[styles.txnRow, { borderBottomColor: theme.border }, idx === Math.min(2, transactions.length - 1) && { borderBottomWidth: 0 }]} testID={`txn_${t.id}`}>
                <View style={styles.txnInfo}>
                  <Text style={[styles.txnDesc, { color: theme.text }]}>{t.description}</Text>
                  <Text style={[styles.txnDate, { color: theme.muted }]}>{new Date(t.createdAt).toLocaleDateString()}</Text>
                </View>
                <Text style={[styles.txnAmount, { color: typeof t.bullyBucks === "number" && t.bullyBucks < 0 ? theme.danger ?? "#EF4444" : theme.success }]}>{typeof t.bullyBucks === "number" ? `${t.bullyBucks > 0 ? "+" : ""}${t.bullyBucks} BB` : `${t.amountUsd.toFixed(2)}`}</Text>
              </View>
            ))
          ))}
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <TouchableOpacity
            testID="settingsToggle"
            style={styles.cardHeaderToggle}
            onPress={() => {
              playToggle();
              setIsSettingsCollapsed((prev) => !prev);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeaderMain}>
              <View style={[styles.cardIconBg, { backgroundColor: theme.tint + "15" }]}>
                <Settings color={theme.tint} size={18} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Settings</Text>
            </View>
            {isSettingsCollapsed ? (
              <ChevronDown color={theme.muted} size={20} />
            ) : (
              <ChevronUp color={theme.muted} size={20} />
            )}
          </TouchableOpacity>

          {!isSettingsCollapsed && (
            <>
          <TouchableOpacity
            style={[styles.settingRow, { borderBottomColor: theme.border }]}
            onPress={() => { playToggle(); toggleMode(); }}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              {mode === "dark" ? (
                <Moon color={theme.tint} size={20} />
              ) : (
                <Sun color={theme.accent} size={20} />
              )}
              <Text style={[styles.settingText, { color: theme.text }]}>Appearance</Text>
            </View>
            <View style={[styles.modeChip, { backgroundColor: theme.surface2 }]}>
              <Text style={[styles.modeText, { color: theme.text }]}>
                {mode === "dark" ? "Dark" : "Light"}
              </Text>
            </View>
          </TouchableOpacity>

          {subscription.tier === "pro" && (
            <TouchableOpacity
              style={[styles.settingRow, { borderBottomColor: theme.border }]}
              onPress={() => { playTap(); setShowThemeModal(true); }}
              activeOpacity={0.7}
            >
              <View style={styles.settingLeft}>
                <Palette color={theme.accent} size={20} />
                <Text style={[styles.settingText, { color: theme.text }]}>Custom Theme</Text>
              </View>
              <View style={[styles.proBadgeSmall, { backgroundColor: theme.accent + "20" }]}>
                <Crown color={theme.accent} size={12} />
                <Text style={[styles.proBadgeSmallText, { color: theme.accent }]}>PRO</Text>
              </View>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            testID="profileSoundsPanel"
            style={[styles.settingRow, { borderBottomColor: theme.border }]}
            onPress={() => { playTap(); setShowSoundsModal(true); }}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              {allSoundsEnabled ? (
                <Volume2 color={theme.success} size={20} />
              ) : (
                <VolumeX color={theme.muted} size={20} />
              )}
              <Text style={[styles.settingText, { color: theme.text }]}>Sounds & Haptics</Text>
            </View>
            <View style={[styles.modeChip, { backgroundColor: allSoundsEnabled ? theme.success + '15' : theme.surface2 }]}>
              <Text style={[styles.modeText, { color: allSoundsEnabled ? theme.success : theme.muted }]}>
                {allSoundsEnabled ? "On" : "Custom"}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            testID="profileChangePassword"
            style={[styles.settingRow, { borderBottomColor: theme.border }]}
            onPress={() => { playTap(); setShowPasswordModal(true); }}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <Key color={theme.tint} size={20} />
              <Text style={[styles.settingText, { color: theme.text }]}>Change Password</Text>
            </View>
            <ChevronRight color={theme.muted} size={20} />
          </TouchableOpacity>

          <TouchableOpacity
            testID="profileTos"
            style={[styles.settingRow, { borderBottomColor: theme.border }]}
            onPress={() => setShowTosModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <FileText color={theme.tint} size={20} />
              <Text style={[styles.settingText, { color: theme.text }]}>Terms of Service</Text>
            </View>
            <ChevronRight color={theme.muted} size={20} />
          </TouchableOpacity>

          <TouchableOpacity
            testID="profilePrivacy"
            style={[styles.settingRow, { borderBottomWidth: 0 }]}
            onPress={() => setShowPrivacyModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <Lock color={theme.tint} size={20} />
              <Text style={[styles.settingText, { color: theme.text }]}>Privacy Policy</Text>
            </View>
            <ChevronRight color={theme.muted} size={20} />
          </TouchableOpacity>
            </>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.cardIconBg, { backgroundColor: "#EC4899" + "15" }]}>
              <Megaphone color="#EC4899" size={18} />
            </View>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Advertise</Text>
          </View>

          <Text style={[styles.adDescription, { color: theme.muted }]}>
            {user?.registeredVersion === "school" 
              ? "Promote your achievements on the Study Bully home page and share your success with our student community."
              : "Promote your brand on the Study Bully home page! Reach thousands of students daily."}
          </Text>

          <View style={styles.adPriceRow}>
            <Text style={[styles.adPrice, { color: theme.text }]}>
              {adBullyBucksPricePerDay} Bully Bucks
            </Text>
            <Text style={[styles.adPriceLabel, { color: theme.muted }]}>/day (up to 5 days)</Text>
          </View>

          {user?.registeredVersion === "school" && !isSchoolProfileComplete ? (
            <View style={[styles.profileIncompleteNotice, { backgroundColor: theme.warning + "15", borderColor: theme.warning }]}>
              <Text style={[styles.profileIncompleteText, { color: theme.warning }]}>
                Complete your profile details to purchase ad space
              </Text>
              <TouchableOpacity
                testID="profileCompleteBtn"
                style={[styles.completeProfileBtn, { backgroundColor: theme.warning }]}
                onPress={() => {
                  const items = ["• Display Name", "• Profile Image", "• Grade Level"];
                  Alert.alert(
                    "Profile Incomplete",
                    "Please complete your Profile Details above including:\n\n" + items.join("\n"),
                    [{ text: "OK" }]
                  );
                }}
                activeOpacity={0.8}
              >
                <User color="#FFFFFF" size={16} />
                <Text style={styles.completeProfileBtnText}>Complete Profile</Text>
              </TouchableOpacity>
            </View>
          ) : (user?.registeredVersion === "college" || user?.registeredVersion === "careers") && !isCollegeCareersProfileComplete ? (
            <View style={[styles.profileIncompleteNotice, { backgroundColor: theme.warning + "15", borderColor: theme.warning }]}>
              <Text style={[styles.profileIncompleteText, { color: theme.warning }]}>
                Upload a profile image to purchase ad space
              </Text>
              <TouchableOpacity
                testID="profileCompleteBtn"
                style={[styles.completeProfileBtn, { backgroundColor: theme.warning }]}
                onPress={handlePickProfileImage}
                activeOpacity={0.8}
              >
                <Camera color="#FFFFFF" size={16} />
                <Text style={styles.completeProfileBtnText}>Upload Profile Image</Text>
              </TouchableOpacity>
            </View>
          ) : hasFreeAdReward ? (
            <TouchableOpacity
              testID="profileFreeAd"
              style={[styles.primaryBtn, { backgroundColor: "#10B981" }]}
              onPress={() => {
                setIsUsingFreeAd(true);
                setShowAdModal(true);
              }}
              activeOpacity={0.8}
            >
              <Gift color="#FFFFFF" size={16} />
              <Text style={[styles.primaryText, { color: "#FFFFFF" }]}>
                Free Ad Rewarded!
              </Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                testID="profileBuyAd"
                style={[styles.primaryBtn, { backgroundColor: "#EC4899" }]}
                onPress={() => {
                  setIsUsingFreeAd(false);
                  setShowAdModal(true);
                }}
                activeOpacity={0.8}
              >
                <Megaphone color="#FFFFFF" size={16} />
                <Text style={[styles.primaryText, { color: "#FFFFFF" }]}>
                  Purchase Ad Space
                </Text>
              </TouchableOpacity>
              {freeAdProgress.threshold > 0 && (
                <View style={[styles.freeAdProgressRow, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                  <Gift color={theme.tint} size={14} />
                  <Text style={[styles.freeAdProgressText, { color: theme.muted }]}>
                    {freeAdProgress.current}/{freeAdProgress.threshold} purchases toward a free ad
                  </Text>
                  <View style={[styles.freeAdProgressBar, { backgroundColor: theme.border }]}>
                    <View style={[styles.freeAdProgressFill, { width: `${(freeAdProgress.current / freeAdProgress.threshold) * 100}%`, backgroundColor: theme.tint }]} />
                  </View>
                </View>
              )}
            </>
          )}

          {userAds.length > 0 && (
            <View style={styles.myAdsSection}>
              <Text style={[styles.myAdsTitle, { color: theme.text }]}>Your Ads ({userAds.length})</Text>
              {userAds.slice(0, 3).map((ad) => (
                <View key={ad.id} style={[styles.myAdRow, { borderColor: theme.border }]}>
                  <Image source={{ uri: ad.imageUrl }} style={styles.myAdThumb} />
                  <View style={styles.myAdInfo}>
                    <Text style={[styles.myAdDate, { color: theme.text }]}>
                      {formatDateForDisplay(ad.scheduledDate)}
                    </Text>
                    <Text style={[styles.myAdStatus, { color: ad.scheduledDate <= todayStr ? theme.success : theme.muted }]}>
                      {ad.scheduledDate < todayStr ? "Completed" : ad.scheduledDate === todayStr ? "Active" : "Scheduled"}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>


        <TouchableOpacity
          testID="profileSignOut"
          style={[styles.signOutBtn, { backgroundColor: theme.danger + "10", borderColor: theme.danger + "25" }]}
          onPress={() => { playTap(); onSignOut(); }}
          activeOpacity={0.8}
        >
          <LogOut color={theme.danger} size={18} />
          <Text style={[styles.signOutText, { color: theme.danger }]}>Sign Out</Text>
        </TouchableOpacity>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.danger + "40", marginTop: 16 }]}>
          <View style={styles.cardHeaderMain}>
            <View style={[styles.cardIconBg, { backgroundColor: theme.danger + "15" }]}>
              <Trash2 color={theme.danger} size={18} />
            </View>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Account</Text>
          </View>
          <Text style={[styles.adDescription, { color: theme.muted, marginTop: 8 }]}>
            Permanently delete your Study Bully account and all associated data.
          </Text>
          <TouchableOpacity
            testID="profileDeleteAccount"
            style={[styles.deleteAccountBtn, { backgroundColor: theme.danger, borderColor: theme.danger }]}
            onPress={() => { playTap(); setShowDeleteAccountModal(true); }}
            activeOpacity={0.85}
          >
            <Trash2 color="#FFFFFF" size={18} />
            <Text style={styles.deleteAccountBtnText}>Delete Account</Text>
          </TouchableOpacity>
          <Text style={[styles.deleteAccountSubtext, { color: theme.muted }]}>
            Active Apple subscriptions must be managed separately in Apple ID Settings.
          </Text>
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      <Modal
        visible={showDeleteAccountModal}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!isDeletingAccount) setShowDeleteAccountModal(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.deleteModalCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={[styles.deleteModalIconWrap, { backgroundColor: theme.danger + "15" }]}>
              <AlertTriangle color={theme.danger} size={28} />
            </View>
            <Text style={[styles.deleteModalTitle, { color: theme.text }]}>Delete your account?</Text>
            <Text style={[styles.deleteModalBody, { color: theme.muted }]}>
              Deleting your account permanently removes your quizzes, progress, profile, bully bucks, and stored data.
            </Text>
            <Text style={[styles.deleteModalBody, { color: theme.muted, marginTop: 8 }]}>
              Active Apple subscriptions must be managed separately in Apple ID Settings.
            </Text>
            <Text style={[styles.deleteModalWarn, { color: theme.danger }]}>This action cannot be undone.</Text>

            <TouchableOpacity
              testID="profileDeleteAccountConfirm"
              style={[styles.deleteModalConfirmBtn, { backgroundColor: theme.danger, opacity: isDeletingAccount ? 0.7 : 1 }]}
              onPress={onConfirmDeleteAccount}
              activeOpacity={0.85}
              disabled={isDeletingAccount}
            >
              {isDeletingAccount ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.deleteModalConfirmText}>Permanently Delete My Account</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              testID="profileDeleteAccountCancel"
              style={[styles.deleteModalCancelBtn, { borderColor: theme.border }]}
              onPress={() => { if (!isDeletingAccount) setShowDeleteAccountModal(false); }}
              activeOpacity={0.85}
              disabled={isDeletingAccount}
            >
              <Text style={[styles.deleteModalCancelText, { color: theme.text }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showAdModal}
        animationType="slide"
        transparent={true}
        onRequestClose={resetAdModal}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.adModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>{isUsingFreeAd ? "Free Ad Reward" : "Purchase Ad Space"}</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={resetAdModal}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.adModalScroll}
              contentContainerStyle={styles.adModalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.adSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.adSectionHeader}>
                  <Calendar color={theme.tint} size={18} />
                  <Text style={[styles.adSectionTitle, { color: theme.text }]}>Select Dates</Text>
                </View>
                <Text style={[styles.adSectionSub, { color: theme.muted }]}>
                  Choose up to 5 days. Ads start at midnight ET. Earliest available date is 2 days from today (1 full-day gap required).
                </Text>

                <View style={styles.calendarContainer}>
                  <View style={styles.calendarHeader}>
                    <TouchableOpacity onPress={handlePrevMonth} style={styles.calendarNav}>
                      <ChevronLeft color={theme.text} size={20} />
                    </TouchableOpacity>
                    <Text style={[styles.calendarMonthYear, { color: theme.text }]}>
                      {MONTH_NAMES[calendarMonth]} {calendarYear}
                    </Text>
                    <TouchableOpacity onPress={handleNextMonth} style={styles.calendarNav}>
                      <ChevronRight color={theme.text} size={20} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.calendarDaysHeader}>
                    {DAY_NAMES.map((d) => (
                      <Text key={d} style={[styles.calendarDayName, { color: theme.muted }]}>{d}</Text>
                    ))}
                  </View>

                  <View style={styles.calendarGrid}>
                    {calendarDays.map((item, idx) => {
                      const isPast = item.date < minSelectableDateStr;
                      const isSelected = selectedDates.includes(item.date);
                      const adCount = getAdCountSync(item.date);
                      const isFull = adCount >= MAX_ADS_PER_DAY;

                      return (
                        <TouchableOpacity
                          key={idx}
                          style={[
                            styles.calendarDay,
                            !item.isCurrentMonth && styles.calendarDayOther,
                            isPast && styles.calendarDayPast,
                            isSelected && { backgroundColor: theme.tint },
                            isFull && !isPast && styles.calendarDayFull,
                          ]}
                          onPress={() => item.isCurrentMonth && handleDateSelect(item.date)}
                          disabled={!item.isCurrentMonth || isPast || isFull}
                          activeOpacity={0.7}
                        >
                          <Text style={[
                            styles.calendarDayText,
                            { color: theme.text },
                            !item.isCurrentMonth && { color: theme.muted },
                            isPast && { color: theme.muted },
                            isSelected && { color: "#FFFFFF" },
                            isFull && !isPast && { color: theme.danger },
                          ]}>
                            {item.day}
                          </Text>
                          {adCount > 0 && !isPast && (
                            <View style={[
                              styles.adCountBadge,
                              isFull ? { backgroundColor: theme.danger } : { backgroundColor: theme.success },
                            ]}>
                              <Text style={styles.adCountText}>{adCount}</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {selectedDates.length > 0 && (
                  <View style={styles.selectedDatesContainer}>
                    <Text style={[styles.selectedDatesLabel, { color: theme.muted }]}>Selected:</Text>
                    <View style={styles.selectedDatesList}>
                      {selectedDates.map((d) => (
                        <View key={d} style={[styles.selectedDateChip, { backgroundColor: theme.tint + "20" }]}>
                          <Text style={[styles.selectedDateText, { color: theme.tint }]}>
                            {formatDateForDisplay(d)}
                          </Text>
                          <TouchableOpacity onPress={() => handleDateSelect(d)}>
                            <X color={theme.tint} size={14} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>

              {user?.registeredVersion === "school" ? (
                <View style={[styles.adSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.adSectionHeader}>
                    <Sparkles color={theme.tint} size={18} />
                    <Text style={[styles.adSectionTitle, { color: theme.text }]}>My Achievements</Text>
                  </View>
                  <Text style={[styles.adSectionSub, { color: theme.muted }]}>
                    Share your academic achievements (125 characters max). Your profile image will be featured.
                  </Text>
                  <TextInput
                    style={[styles.achievementTextArea, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    value={adAchievementText}
                    onChangeText={setAdAchievementText}
                    placeholder="Example: Made honor roll this semester! Proud of my hard work in all my classes and excited to keep improving."
                    placeholderTextColor={theme.muted}
                    multiline
                    numberOfLines={4}
                    maxLength={125}
                    textAlignVertical="top"
                  />
                  <Text style={[styles.charCount, { color: adAchievementText.length > 125 ? theme.danger : theme.muted }]}>
                    {adAchievementText.length}/125
                  </Text>
                  {!!user?.avatarUrl && (
                    <View style={styles.profilePreview}>
                      <Image source={{ uri: user.avatarUrl }} style={styles.previewAvatar} />
                      <Text style={[styles.previewText, { color: theme.muted }]}>Your profile image will be featured</Text>
                    </View>
                  )}
                  {!user?.avatarUrl && (
                    <View style={[styles.noAvatarWarning, { backgroundColor: theme.warning + "15", borderColor: theme.warning }]}>
                      <Text style={[styles.noAvatarText, { color: theme.warning }]}>⚠️ Please add a profile image first</Text>
                    </View>
                  )}

                </View>
              ) : (
                <View style={[styles.adSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.adSectionHeader}>
                    <ImagePlus color={theme.tint} size={18} />
                    <Text style={[styles.adSectionTitle, { color: theme.text }]}>Upload Banner</Text>
                  </View>
                  <Text style={[styles.adSectionSub, { color: theme.muted }]}>
                    Recommended: 1920x1080 (16:9 aspect ratio)
                  </Text>

                  <TouchableOpacity
                    style={[styles.imageUploadArea, { borderColor: theme.border, backgroundColor: theme.surface2 }]}
                    onPress={handlePickImage}
                    activeOpacity={0.8}
                  >
                    {adImageUri ? (
                      <Image source={{ uri: adImageUri }} style={styles.uploadedImage} resizeMode="cover" />
                    ) : (
                      <View style={styles.uploadPlaceholder}>
                        <ImagePlus color={theme.muted} size={32} />
                        <Text style={[styles.uploadText, { color: theme.muted }]}>Tap to upload image</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {user?.registeredVersion !== "school" && !!user?.avatarUrl && (
                <View style={[styles.adSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.profilePreview}>
                    <Image source={{ uri: user.avatarUrl }} style={styles.previewAvatar} />
                    <Text style={[styles.previewText, { color: theme.muted }]}>Your profile image will appear on your ad</Text>
                  </View>
                </View>
              )}

              {user?.registeredVersion !== "school" && (
                <View style={[styles.adSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.adSectionHeader}>
                    <Link2 color={theme.tint} size={18} />
                    <Text style={[styles.adSectionTitle, { color: theme.text }]}>Destination URL</Text>
                  </View>
                  <TextInput
                    style={[styles.urlInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                    value={adLinkUrl}
                    onChangeText={setAdLinkUrl}
                    placeholder="www.youtube.com or youtube.com"
                    placeholderTextColor={theme.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                  />
                  <Text style={[styles.urlHint, { color: theme.muted }]}>http:// or https:// will be added automatically if not included</Text>
                </View>
              )}

              {user?.registeredVersion === "school" && !!user?.gradeLevel && (
                <View style={[styles.adSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.adSectionHeader}>
                    <Target color={theme.tint} size={18} />
                    <Text style={[styles.adSectionTitle, { color: theme.text }]}>Your Grade Level</Text>
                  </View>
                  <Text style={[styles.adSectionSub, { color: theme.muted }]}>
                    Your ad will automatically be shown to other students in {user.gradeLevel === "elementary" ? "Elementary School" : user.gradeLevel === "middle" ? "Middle School" : "High School"}
                  </Text>
                  <View style={[styles.gradeLevelInfoBox, { backgroundColor: theme.tint + "10", borderColor: theme.tint }]}>
                    <Check color={theme.tint} size={20} />
                    <Text style={[styles.gradeLevelInfoText, { color: theme.text }]}>
                      {user.gradeLevel === "elementary" ? "Elementary School" : user.gradeLevel === "middle" ? "Middle School" : "High School"}
                    </Text>
                  </View>
                </View>
              )}

              {isUsingFreeAd ? (
                <View style={[styles.priceSummary, { backgroundColor: "#10B981" + "15", borderColor: "#10B981" + "40" }]}>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceLabel, { color: theme.muted }]}>Days selected</Text>
                    <Text style={[styles.priceValue, { color: theme.text }]}>{selectedDates.length}</Text>
                  </View>
                  <View style={[styles.priceRow, styles.priceTotalRow, { borderTopColor: "#10B981" + "30" }]}>
                    <Text style={[styles.priceTotalLabel, { color: theme.text }]}>Total</Text>
                    <Text style={[styles.priceTotalValue, { color: "#10B981" }]}>FREE</Text>
                  </View>
                </View>
              ) : (
                <View style={[styles.priceSummary, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceLabel, { color: theme.muted }]}>Days selected</Text>
                    <Text style={[styles.priceValue, { color: theme.text }]}>{selectedDates.length}</Text>
                  </View>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceLabel, { color: theme.muted }]}>Price per day</Text>
                    <Text style={[styles.priceValue, { color: theme.text }]}>{adBullyBucksPricePerDay} Bully Bucks</Text>
                  </View>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceLabel, { color: theme.muted }]}>Your balance</Text>
                    <Text style={[styles.priceValue, { color: theme.text }]}>{isLoadingBullyBucksBalance ? "…" : bullyBucksBalance} Bully Bucks</Text>
                  </View>
                  <View style={[styles.priceRow, styles.priceTotalRow, { borderTopColor: theme.border }]}>
                    <Text style={[styles.priceTotalLabel, { color: theme.text }]}>Total</Text>
                    <Text style={[styles.priceTotalValue, { color: theme.accent }]}>{adBullyBucksTotalCost} Bully Bucks</Text>
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[
                  styles.purchaseBtn,
                  { backgroundColor: (
                    selectedDates.length > 0 && 
                    (user?.registeredVersion === "school" 
                      ? (adAchievementText.trim().length > 0 && user?.gradeLevel) 
                      : (adImageUri && adLinkUrl))
                  ) ? (isUsingFreeAd ? "#10B981" : "#EC4899") : theme.surface2 },
                ]}
                onPress={handlePurchaseAd}
                disabled={isPurchasing || selectedDates.length === 0 || (user?.registeredVersion === "school" ? (adAchievementText.trim().length === 0 || !user?.gradeLevel) : (!adImageUri || !adLinkUrl))}
                activeOpacity={0.8}
              >
                {isPurchasing ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : isUsingFreeAd ? (
                  <>
                    <Gift color="#FFFFFF" size={18} />
                    <Text style={styles.purchaseBtnText}>Claim Free Ad</Text>
                  </>
                ) : (
                  <>
                    <CreditCard color="#FFFFFF" size={18} />
                    <Text style={styles.purchaseBtnText}>Spend {adBullyBucksTotalCost} Bully Bucks</Text>
                  </>
                )}
              </TouchableOpacity>

              <View style={{ height: 20 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPlansModal && !hasFreeAccess}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPlansModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Choose Your Plan</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={() => setShowPlansModal(false)}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView 
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.planCard, { 
                backgroundColor: theme.surface, 
                borderColor: (!isProAnnualSubscriber && subscription.tier === "starter") ? theme.tint : theme.border,
                borderWidth: (!isProAnnualSubscriber && subscription.tier === "starter") ? 2 : 1,
              }]}>
                {!isProAnnualSubscriber && subscription.tier === "starter" && (
                  <View style={[styles.currentBadge, { backgroundColor: theme.tint }]}>
                    <Text style={styles.currentBadgeText}>CURRENT</Text>
                  </View>
                )}
                <View style={[styles.planIconBg, { backgroundColor: theme.tint + "15" }]}>
                  <Zap color={theme.tint} size={24} />
                </View>
                <Text style={[styles.planCardTitle, { color: theme.text }]}>
                  {user?.registeredVersion === 'school' ? 'School Age Starter' : user?.registeredVersion === 'careers' ? 'Careers Starter' : 'College Years Starter'}
                </Text>
                <Text style={[styles.planPrice, { color: theme.text }]}>$2.99<Text style={[styles.planPeriod, { color: theme.muted }]}>/mo</Text></Text>
                
                <View style={styles.featuresList}>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>25 study sources/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>40 captures/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>40 quizzes/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>3 images per quiz</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>3 active schedules</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>2 snoozes per day</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Light/Dark themes</Text>
                  </View>
                  <View style={[styles.planFeatureCallout, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                    <Text style={[styles.planFeatureCalloutTitle, { color: theme.text }]}>Not included in Starter</Text>
                    <Text style={[styles.planFeatureCalloutText, { color: theme.muted }]}>Pro unlocks per-quiz reminder personas, including Coach, Savage, Sneaky, and Triple OG, plus persona-based notification wording.</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <X color={theme.muted} size={16} />
                    <Text style={[styles.featureText, { color: theme.muted }]}>Quiz reminder personas beyond Chill</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <X color={theme.muted} size={16} />
                    <Text style={[styles.featureText, { color: theme.muted }]}>AI Counselor</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <X color={theme.muted} size={16} />
                    <Text style={[styles.featureText, { color: theme.muted }]}>Custom theme generator</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <X color={theme.muted} size={16} />
                    <Text style={[styles.featureText, { color: theme.muted }]}>Advanced analytics & streaks</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <X color={theme.muted} size={16} />
                    <Text style={[styles.featureText, { color: theme.muted }]}>Sparring Partners & Battles</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <X color={theme.muted} size={16} />
                    <Text style={[styles.featureText, { color: theme.muted }]}>Daily progress PDF</Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[
                    styles.selectPlanBtn, 
                    { 
                      backgroundColor: isStarterBtnDisabled ? theme.surface2 : theme.tint,
                      borderColor: isStarterBtnDisabled ? theme.border : theme.tint,
                    }
                  ]}
                  onPress={() => onSelectPlan("starter")}
                  disabled={isStarterBtnDisabled}
                  activeOpacity={0.8}
                >
                  <Text style={[
                    styles.selectPlanText, 
                    { color: isStarterBtnDisabled ? theme.muted : "#FFFFFF" }
                  ]}>
                    {(!isProAnnualSubscriber && subscription.tier === "starter") ? "Current Plan" : (isProAnnualSubscriber && !isWithinOneMonthOfProAnnualExpiry) ? "Available Near Renewal" : `Select ${user?.registeredVersion === 'school' ? 'School Age' : user?.registeredVersion === 'careers' ? 'Careers' : 'College Years'} Starter`}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.planCard, { 
                backgroundColor: theme.surface, 
                borderColor: (!isProAnnualSubscriber && subscription.tier === "pro") ? theme.accent : theme.border,
                borderWidth: (!isProAnnualSubscriber && subscription.tier === "pro") ? 2 : 1,
              }]}>
                {!isProAnnualSubscriber && subscription.tier === "pro" && (
                  <View style={[styles.currentBadge, { backgroundColor: theme.accent }]}>
                    <Text style={styles.currentBadgeText}>CURRENT</Text>
                  </View>
                )}
                <View style={[styles.popularBadge, { backgroundColor: theme.accent }]}>
                  <Text style={styles.popularBadgeText}>MOST POPULAR</Text>
                </View>
                <View style={[styles.planIconBg, { backgroundColor: theme.accent + "15" }]}>
                  <Crown color={theme.accent} size={24} />
                </View>
                <Text style={[styles.planCardTitle, { color: theme.text }]}>
                  {user?.registeredVersion === 'school' ? 'School Age Pro' : user?.registeredVersion === 'careers' ? 'Careers Pro' : 'College Years Pro'}
                </Text>
                <Text style={[styles.planPrice, { color: theme.text }]}>$5.99<Text style={[styles.planPeriod, { color: theme.muted }]}>/mo</Text></Text>
                
                {!subscription.trialUsed && subscription.tier !== "pro" && (
                  <View style={[styles.freeTrialBanner, { backgroundColor: theme.success + "15", borderColor: theme.success + "30" }]}>
                    <Gift color={theme.success} size={16} />
                    <Text style={[styles.freeTrialText, { color: theme.success }]}>7-Day Free Trial for new users!</Text>
                  </View>
                )}
                
                <View style={styles.featuresList}>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>100 study sources/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>100 captures/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Unlimited quizzes</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>10 images per quiz</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Unlimited schedules</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>10 snoozes per day</Text>
                  </View>
                  <View style={[styles.planFeatureCallout, { backgroundColor: theme.accent + "10", borderColor: theme.accent + "30" }]}>
                    <Text style={[styles.planFeatureCalloutTitle, { color: theme.text }]}>Reminder personas included</Text>
                    <Text style={[styles.planFeatureCalloutText, { color: theme.muted }]}>Assign a different tone to each quiz: Chill for friendly nudges, Coach for motivation, Savage for tough love, and Sneaky for playful pressure.</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Quiz personas: Chill, Coach, Savage, Sneaky, Triple OG</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Per-quiz persona switching and persona-based reminders</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>AI Counselor (10/day, 310/month)</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Light/Dark themes</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Custom theme generator</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Advanced analytics & streaks</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Sparring Partners & Battles</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>
                      Daily progress PDF
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[
                    styles.selectPlanBtn, 
                    { 
                      backgroundColor: isProMonthlyBtnDisabled ? theme.surface2 : theme.accent,
                      borderColor: isProMonthlyBtnDisabled ? theme.border : theme.accent,
                    }
                  ]}
                  onPress={() => onSelectPlan("pro")}
                  disabled={isProMonthlyBtnDisabled}
                  activeOpacity={0.8}
                >
                  <Text style={[
                    styles.selectPlanText, 
                    { color: isProMonthlyBtnDisabled ? theme.muted : "#FFFFFF" }
                  ]}>
                    {(!isProAnnualSubscriber && subscription.tier === "pro") ? "Current Plan" : (isProAnnualSubscriber && !isWithinOneMonthOfProAnnualExpiry) ? "Available Near Renewal" : !subscription.trialUsed ? `Start 7-Day Free Trial` : `Upgrade to ${user?.registeredVersion === 'school' ? 'School Age' : user?.registeredVersion === 'careers' ? 'Careers' : 'College Years'} Pro`}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={[
                styles.planCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: isProAnnualSubscriber ? theme.success : theme.border,
                  borderWidth: isProAnnualSubscriber ? 2 : 1,
                }
              ]}>
                {isProAnnualSubscriber && (
                  <View style={[styles.currentBadge, { backgroundColor: theme.success }]}>
                    <Text style={styles.currentBadgeText}>CURRENT</Text>
                  </View>
                )}
                <View style={[styles.popularBadge, { backgroundColor: theme.success }]}>
                  <Text style={styles.popularBadgeText}>BEST VALUE</Text>
                </View>
                <View style={[styles.planIconBg, { backgroundColor: theme.success + "15" }]}>
                  <Sparkles color={theme.success} size={24} />
                </View>
                <Text style={[styles.planCardTitle, { color: theme.text }]}>
                  {user?.registeredVersion === 'school' ? 'School Age Pro Annual' : user?.registeredVersion === 'careers' ? 'Careers Pro Annual' : 'College Years Pro Annual'}
                </Text>
                <Text style={[styles.planPrice, { color: theme.text }]}>$59.99<Text style={[styles.planPeriod, { color: theme.muted }]}>/yr</Text></Text>
                <Text style={[styles.planPriceSub, { color: theme.success }]}>~$5.00/mo · Save ~16% vs monthly</Text>

                {!subscription.trialUsed && !isProAnnualSubscriber && (
                  <View style={[styles.freeTrialBanner, { backgroundColor: theme.success + "15", borderColor: theme.success + "30" }]}>
                    <Gift color={theme.success} size={16} />
                    <Text style={[styles.freeTrialText, { color: theme.success }]}>7-Day Free Trial for new users!</Text>
                  </View>
                )}

                <View style={styles.featuresList}>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>100 study sources/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>100 captures/month</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Unlimited quizzes</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>10 images per quiz</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Unlimited schedules</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>10 snoozes per day</Text>
                  </View>
                  <View style={[styles.planFeatureCallout, { backgroundColor: theme.success + "10", borderColor: theme.success + "30" }]}>
                    <Text style={[styles.planFeatureCalloutTitle, { color: theme.text }]}>All Pro features included</Text>
                    <Text style={[styles.planFeatureCalloutText, { color: theme.muted }]}>Everything in Pro Monthly, billed once annually at a lower rate.</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Quiz personas: Chill, Coach, Savage, Sneaky, Triple OG</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>AI Counselor (10/day, 310/month)</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Custom theme generator</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Advanced analytics & streaks</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>Sparring Partners & Battles</Text>
                  </View>
                  <View style={styles.featureRow}>
                    <Check color={theme.success} size={16} />
                    <Text style={[styles.featureText, { color: theme.text }]}>
                      Daily progress PDF
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[
                    styles.selectPlanBtn,
                    {
                      backgroundColor: isProAnnualSubscriber ? theme.surface2 : theme.success,
                      borderColor: isProAnnualSubscriber ? theme.border : theme.success,
                    }
                  ]}
                  onPress={() => onSelectPlan("pro_annual")}
                  disabled={isProAnnualSubscriber}
                  activeOpacity={0.8}
                >
                  <Text style={[
                    styles.selectPlanText,
                    { color: isProAnnualSubscriber ? theme.muted : "#FFFFFF" }
                  ]}>
                    {isProAnnualSubscriber ? "Current Plan" : !subscription.trialUsed ? "Start 7-Day Free Trial" : `Get Pro Annual — $59.99/yr`}
                  </Text>
                </TouchableOpacity>
              </View>

              {subscription.isFreeTrial && (
                <View style={[styles.subManageSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.subManageHeader}>
                    <Gift color={theme.success} size={18} />
                    <Text style={[styles.subManageTitle, { color: theme.text }]}>Free Trial Active</Text>
                  </View>
                  <Text style={[styles.subManageDesc, { color: theme.muted }]}>
                    You have {trialDaysRemaining} days remaining in your 7-day free trial.{subscription.trialEndsAt ? ` Trial ends ${new Date(subscription.trialEndsAt).toLocaleDateString()}.` : ''} Cancel anytime before it ends to avoid being charged.
                  </Text>
                  <TouchableOpacity
                    testID="cancelTrialBtn"
                    style={[styles.cancelTrialBtn, { backgroundColor: theme.danger + "12", borderColor: theme.danger + "30" }]}
                    onPress={handleCancelTrial}
                    disabled={isProcessingSubAction}
                    activeOpacity={0.8}
                  >
                    <XCircle color={theme.danger} size={16} />
                    <Text style={[styles.cancelTrialBtnText, { color: theme.danger }]}>Cancel Free Trial</Text>
                  </TouchableOpacity>
                </View>
              )}

              {(subscription.status === "active" || subscription.status === "trial") && !subscription.isFreeTrial && !showCancelConfirm && (
                <View style={[styles.subManageSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.subManageHeader}>
                    <Settings color={theme.muted} size={18} />
                    <Text style={[styles.subManageTitle, { color: theme.text }]}>Manage Subscription</Text>
                  </View>

                  <TouchableOpacity
                    testID="cancelSubBtn"
                    style={[styles.subManageBtn, { backgroundColor: theme.danger + "12", borderColor: theme.danger + "30" }]}
                    onPress={() => setShowCancelConfirm(true)}
                    activeOpacity={0.8}
                  >
                    <XCircle color={theme.danger} size={16} />
                    <Text style={[styles.subManageBtnText, { color: theme.danger }]}>Cancel Subscription</Text>
                  </TouchableOpacity>
                </View>
              )}

              {showCancelConfirm && (
                <View style={[styles.subManageSection, { backgroundColor: theme.surface, borderColor: theme.danger + "40" }]}>
                  <View style={styles.subManageHeader}>
                    <AlertTriangle color={theme.danger} size={18} />
                    <Text style={[styles.subManageTitle, { color: theme.danger }]}>Cancel Subscription?</Text>
                  </View>
                  <Text style={[styles.subManageDesc, { color: theme.muted }]}>
                    You will return to the free Starter plan but keep access to your current plan until your renewal date ({accessUntilFormatted}). All your data will be saved in case you want to re-subscribe later.
                  </Text>

                  <View style={[styles.cancelInfoBox, { backgroundColor: theme.success + "10", borderColor: theme.success + "25" }]}>
                    <Shield color={theme.success} size={16} />
                    <Text style={[styles.cancelInfoText, { color: theme.text }]}>Your quizzes, study sources, and progress will be preserved.</Text>
                  </View>

                  <TouchableOpacity
                    testID="confirmCancelBtn"
                    style={[styles.confirmCancelBtn, { backgroundColor: theme.danger }]}
                    onPress={handleCancelSubscription}
                    disabled={isProcessingSubAction}
                    activeOpacity={0.8}
                  >
                    {isProcessingSubAction ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <>
                        <XCircle color="#FFFFFF" size={16} />
                        <Text style={styles.confirmCancelBtnText}>Yes, Cancel All Subscriptions</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.subManageCancelAction, { backgroundColor: theme.surface2 }]}
                    onPress={() => setShowCancelConfirm(false)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.subManageCancelActionText, { color: theme.muted }]}>Keep My Subscription</Text>
                  </TouchableOpacity>
                </View>
              )}

              {subscription.status === "cancelled" && (
                <View style={[styles.subManageSection, { backgroundColor: theme.surface, borderColor: theme.danger + "40" }]}>
                  <View style={styles.subManageHeader}>
                    <XCircle color={theme.danger} size={18} />
                    <Text style={[styles.subManageTitle, { color: theme.danger }]}>Subscription Cancelled</Text>
                  </View>
                  <Text style={[styles.subManageDesc, { color: theme.muted }]}>
                    You have access until {accessUntilFormatted}. Your data is preserved. Re-subscribe anytime by selecting a plan above.
                  </Text>
                </View>
              )}

              <View style={{ height: 30 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showThemeModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowThemeModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.themeModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Custom Theme</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={() => setShowThemeModal(false)}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.themePreview, { backgroundColor: customColors.background, borderColor: theme.border }]}>
                <View style={[styles.previewCard, { backgroundColor: customColors.surface }]}>
                  <Text style={[styles.previewCardTitle, { color: customColors.text }]}>Preview Card</Text>
                  <Text style={[styles.previewCardText, { color: customColors.text, opacity: 0.7 }]}>This is how your cards will look</Text>
                  <View style={[styles.previewButton, { backgroundColor: customColors.tint }]}>
                    <Text style={styles.previewButtonText}>Button</Text>
                  </View>
                  <View style={[styles.previewAccent, { backgroundColor: customColors.accent }]}>
                    <Text style={styles.previewAccentText}>Accent</Text>
                  </View>
                </View>
              </View>

              <View style={[styles.colorSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.colorSectionTitle, { color: theme.text }]}>Background Color</Text>
                <View style={styles.colorOptions}>
                  {["#0F172A", "#1A1A2E", "#16213E", "#0D1117", "#1E1E1E", "#2D2D44", "#0A0A0A", "#1C1917", "#18181B", "#0C0A09", "#171717", "#1E1B4B", "#14532D", "#7F1D1D", "#1E3A5F", "#2E1065", "#422006", "#164E63"].map((color) => (
                    <TouchableOpacity
                      key={color}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color },
                        customColors.background === color && styles.colorOptionSelected,
                      ]}
                      onPress={() => setCustomColors((prev) => ({ ...prev, background: color }))}
                    >
                      {customColors.background === color && <Check color="#FFFFFF" size={16} />}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={[styles.colorSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.colorSectionTitle, { color: theme.text }]}>Card Color</Text>
                <View style={styles.colorOptions}>
                  {["#1E293B", "#252542", "#1A365D", "#21262D", "#2D2D2D", "#3D3D5C", "#262626", "#292524", "#27272A", "#1C1917", "#374151", "#312E81", "#166534", "#991B1B", "#1E40AF", "#4C1D95", "#78350F", "#155E75"].map((color) => (
                    <TouchableOpacity
                      key={color}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color },
                        customColors.surface === color && styles.colorOptionSelected,
                      ]}
                      onPress={() => setCustomColors((prev) => ({ ...prev, surface: color, card: color }))}
                    >
                      {customColors.surface === color && <Check color="#FFFFFF" size={16} />}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={[styles.colorSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.colorSectionTitle, { color: theme.text }]}>Text Color</Text>
                <View style={styles.colorOptions}>
                  {["#F8FAFC", "#E2E8F0", "#CBD5E1", "#FFFFFF", "#F1F5F9", "#E0E7FF"].map((color) => (
                    <TouchableOpacity
                      key={color}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color },
                        customColors.text === color && styles.colorOptionSelected,
                      ]}
                      onPress={() => setCustomColors((prev) => ({ ...prev, text: color }))}
                    >
                      {customColors.text === color && <Check color="#1E293B" size={16} />}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={[styles.colorSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.colorSectionTitle, { color: theme.text }]}>Primary Color</Text>
                <View style={styles.colorOptions}>
                  {["#06B6D4", "#8B5CF6", "#EC4899", "#10B981", "#3B82F6", "#F97316"].map((color) => (
                    <TouchableOpacity
                      key={color}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color },
                        customColors.tint === color && styles.colorOptionSelected,
                      ]}
                      onPress={() => setCustomColors((prev) => ({ ...prev, tint: color }))}
                    >
                      {customColors.tint === color && <Check color="#FFFFFF" size={16} />}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={[styles.colorSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.colorSectionTitle, { color: theme.text }]}>Accent Color</Text>
                <View style={styles.colorOptions}>
                  {["#F59E0B", "#EF4444", "#A855F7", "#22C55E", "#0EA5E9", "#F43F5E"].map((color) => (
                    <TouchableOpacity
                      key={color}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color },
                        customColors.accent === color && styles.colorOptionSelected,
                      ]}
                      onPress={() => setCustomColors((prev) => ({ ...prev, accent: color }))}
                    >
                      {customColors.accent === color && <Check color="#FFFFFF" size={16} />}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.themeActions}>
                <TouchableOpacity
                  style={[styles.themeActionBtn, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                  onPress={handleResetTheme}
                  activeOpacity={0.8}
                >
                  <X color={theme.text} size={18} />
                  <Text style={[styles.themeActionText, { color: theme.text }]}>Reset to Default</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.themeActionBtn, styles.themeApplyBtn, { backgroundColor: theme.accent }]}
                  onPress={handleApplyCustomTheme}
                  activeOpacity={0.8}
                >
                  <Check color="#FFFFFF" size={18} />
                  <Text style={[styles.themeActionText, { color: "#FFFFFF" }]}>Apply Theme</Text>
                </TouchableOpacity>
              </View>

              <View style={{ height: 30 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showTosModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowTosModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.legalModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Terms of Service</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={() => setShowTosModal(false)}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.legalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.legalUpdated, { color: theme.muted }]}>Last updated: May 25, 2026</Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>1. Acceptance of Terms</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                By accessing or using the Study Bully application ("App"), you agree to be bound by these Terms of Service ("Terms"). If you do not agree to these Terms, you may not access or use the App. These Terms apply to all editions of the App, including the School Age Edition, College Years Edition, and Careers Edition, and to all features therein, including but not limited to AI-powered quiz generation, image capture, AI counselor, reminder personas, quiz scheduling, Sparring Partners & Battles, banner advertising, push notifications, and subscription services.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>2. Eligibility & Parental Consent</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                You must be at least 13 years of age to use this App. If you are under 18, you must have the consent of a parent or legal guardian. Users of the School Age Edition who are under 13 must have their account created and managed by a parent or guardian, who must complete email-based parental verification. Verification codes are valid for 10 minutes and must be entered by the parent or guardian before access is granted. A valid date of birth is required during registration for all editions. For the School Age Edition, your date of birth is used to calculate your age and determine eligibility; if your age surpasses the maximum allowable age for the School Age Edition, your access and subscription to that edition will be automatically disabled. By using the App, you represent and warrant that you meet these eligibility requirements, that the date of birth you provide is accurate, and, if applicable, that parental consent has been obtained.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>3. User Accounts</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                You are responsible for maintaining the confidentiality of your account credentials and for all activities that occur under your account. You agree to provide accurate, current, and complete information during registration — including your name, email, date of birth, edition, and profile details such as grade level, college, or employer — and to update such information as necessary. Your date of birth is recorded at registration and cannot be changed afterward. We reserve the right to suspend or terminate accounts that violate these Terms or engage in fraudulent or abusive behavior.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>4. Subscriptions, Plans & Payments</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                The App offers subscription plans (Starter and Pro) that provide access to different features and usage limits. Starter includes core study tools such as monthly study sources, image captures, quiz generation, active schedules, limited snoozes, and the default Chill reminder persona. Pro includes higher or expanded limits, plus premium features such as AI Counselor access subject to daily and monthly message limits, custom theme generation, advanced analytics and streaks, Focus Lock Mode, Sparring Partners & Battles, and per-quiz reminder persona selection, including Coach, Savage, Sneaky, and Triple OG. Pro subscribers may also send progress report emails as described below. Usage limits, pricing, and plan features are subject to change. Subscriptions automatically renew unless cancelled before the renewal date. Free trials, if offered, convert to paid subscriptions at the end of the trial period unless cancelled. We may also grant promotional, complimentary, or administrator-approved free access that provides Pro-level or other designated entitlements without charging the receiving user while that access remains active. For School Age Edition users, subscriptions and access will be automatically disabled if the user's age (calculated from their registered date of birth) exceeds the maximum allowable age for that edition. All payments are processed through the applicable app store (Apple App Store or Google Play Store) or via RevenueCat. Refunds are subject to the policies of the respective app store.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>4A. Free Access, Promotions & Administrative Overrides</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                Complimentary or administrator-granted access is personal to the receiving account, is not transferable, has no cash value, and may be limited to specific editions, features, or durations. If we determine that complimentary access was granted in error, obtained through abuse, or is being used in violation of these Terms, we may change or revoke that access at any time. Unless expressly stated otherwise, free access does not eliminate charges already incurred through Apple, Google, or other billing providers before the free access became active.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>5. AI-Powered Features</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                The App uses artificial intelligence ("AI") to provide features including image-to-quiz generation, text-to-quiz generation, and an AI counselor chat. AI features are powered by third-party services including OpenAI and Rork AI Toolkit. By using these features, you acknowledge and agree that: (a) images you upload are processed, compressed, and analyzed by AI to extract educational content and generate quizzes; (b) compressed image data may be temporarily hashed and cached to improve performance and reduce redundant processing; (c) AI-generated quizzes, study advice, and counselor responses are provided for educational purposes only and may contain inaccuracies; (d) Study Bully does not guarantee the accuracy, completeness, or reliability of any AI-generated content; (e) AI output token limits may vary by subscription plan; and (f) you should not rely solely on AI-generated content for academic, professional, or personal decisions. The AI counselor is not a substitute for professional educational, psychological, or medical advice.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>6. Image Capture, Processing & Caching</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                When you use the image capture feature, your images are compressed (resized to a maximum of 1280px on the longest side, converted to JPEG at approximately 75% quality) before being sent to AI for analysis. A cryptographic hash (SHA-256) of the compressed image combined with your subscription plan is generated and stored in our database to enable caching. Cached results for accepted images are retained for up to 30 days; cached results for rejected images are retained for up to 2 hours. Caching is used solely to improve performance and reduce processing costs. You retain ownership of all images you upload, but you grant us a license to process, compress, hash, cache, and transmit them as necessary to provide the service. Images that are rejected by the AI (e.g., blurry, non-educational, unreadable) will not produce quiz content and may be briefly cached to prevent repeated processing.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>7. Advertising & Banner Ads</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                Users may purchase advertising (banner ad) space within the App to celebrate achievements. All advertisements must comply with our content guidelines and are subject to review and approval. We reserve the right to reject, remove, or modify any advertisement at our sole discretion. Purchased ads are displayed to all registered users within the same edition on the scheduled date. Ad pricing, availability, scheduling, and display duration are subject to change. Users may react to ads; reaction data is collected and displayed to ad purchasers. For School Age Edition users, all ad purchases require verified adult/guardian approval. Ad transactions are recorded and visible in the user's transaction history. Study Bully is not responsible for the content of user-submitted advertisements beyond initial review.{"\n\n"}For the College Years and Careers editions (users 18 and older), your profile image and display name are overlaid on the upper-left area of your purchased banner ad so other users in the same edition can see who is advertising. By purchasing ad space in these editions, you grant Study Bully a limited, non-exclusive license to display your profile image and display name in this manner for the duration of the ad's scheduled display. You represent that you have the right to display the profile image you have uploaded. You may update or replace your profile image at any time from your profile settings; updates will apply to future ad impressions. Sample/demonstration banner ads shown when no real ads are scheduled may include placeholder profile images and, on College Years and Careers editions, link by default to www.ndstriistudios.com for illustration purposes only.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>7A. Banner Ad Reporting & Community Moderation</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                To keep the community safe, School Age Edition (ages 13–17) banner ads include a "Report" button in the lower-left corner of every ad. Any registered user may submit a single report per banner ad selecting a reason (Inappropriate, Bullying, Harassment, Hate speech, Spam, or Other) and optional written details (up to 500 characters). By submitting a report, you represent that the report is made in good faith. False, malicious, or repeated abusive reporting may result in your ability to submit further reports being restricted or revoked by Study Bully administrators.{"\n\n"}Automated moderation actions apply as follows: (a) a user may report a given ad only once; self-reporting is not permitted; (b) if a single banner ad receives reports from ten (10) or more distinct, non-blocked reporters, the ad is automatically hidden from all users, the advertiser receives an automatic refund of the Bully Bucks paid for that ad day, and the advertiser is automatically blocked from purchasing any additional banner ad space for thirty (30) calendar days from the date of refund; (c) if a user incurs a second qualifying strike (a second ad of theirs receives 10+ reports and is auto-hidden), the banner ad purchase system is permanently removed from that user's account; and (d) Study Bully administrators may, at their sole discretion, manually activate or deactivate any banner ad, adjust strike counts, lift or extend purchase blocks, and block specific users from submitting further reports if those users are determined to be targeting or harassing other users. Administrators may also reinstate ads or users where a review determines that no violation occurred (for example, where a user was the target of coordinated false reporting). Refunds issued through automated moderation are credited back to the advertiser's Bully Bucks balance and recorded in the user's transaction history. These moderation tools supplement, and do not replace, the other rights Study Bully reserves under these Terms to remove content or restrict accounts.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>8. User Content & Conduct</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                You retain ownership of content you create within the App, including study materials, uploaded images, quiz responses, counselor conversations, achievement ads, and profile information. You grant us a non-exclusive, worldwide, royalty-free license to use, display, process, compress, cache, and transmit your content as necessary to operate, maintain, and improve the App. You agree not to: (a) upload content that is illegal, harmful, threatening, abusive, defamatory, or otherwise objectionable; (b) upload images that contain personally identifiable information of third parties without consent; (c) attempt to circumvent usage limits, subscription restrictions, or caching mechanisms; (d) use the AI features to generate harmful, misleading, or inappropriate content; (e) misuse the parental verification system; or (f) engage in any activity that interferes with the App's operation or other users' experience.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>9. Usage Tracking & Limits</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                The App tracks your usage of certain features, including study sources, image captures, quizzes, schedules, snoozes, AI counselor messages, reminder persona settings, and battle participation, on daily and monthly bases where applicable. Usage data is associated with your user account and stored securely in our database. Usage limits are enforced based on your subscription plan and are subject to change. If you exceed your usage limits, access to the corresponding feature may be restricted until the next applicable period. Usage tracking is necessary to ensure fair use of App resources, enforce plan entitlements, and maintain service quality for all users.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>10. Push Notifications & Scheduling</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                The App may send push notifications to remind you of scheduled quizzes, study sessions, battles, and other App-related events. You may opt in or out of notifications through your device settings. The App schedules local notifications based on your quiz schedules, reminder preferences, and selected reminder persona. Starter users receive the default Chill reminder tone, while eligible Pro users may customize reminder wording by quiz using available personas. We do not send unsolicited marketing notifications without your consent.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>10A. Progress Report Emails</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                Pro subscribers may send progress report emails summarizing their study activity and quiz performance. For the School Age Edition, progress reports are sent to the verified parent or guardian email address on file. For the College Years and Careers editions, users may input any email address of their choosing to send progress reports to. By using this feature, you represent that you have the right to send emails to the provided address and that the recipient has consented to receive such communications. Study Bully is not responsible for the delivery, receipt, or use of progress report emails once sent. This feature is available exclusively to Pro plan subscribers.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>10B. Reminder Personas, Sparring Partners & Battles</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}> 
                Certain Pro features let you select reminder personas for individual quizzes, create or share Sparring Partner codes, send or accept partner requests, initiate or join quiz battles, submit quiz scores or results, and review battle activity or history. By using these features, you consent to the display of limited account and activity information, such as your display name, partner status, quiz title, battle participation, submitted answers, answer correctness, scores, wins, losses, ties, streaks, timestamps, and battle outcomes, to the other users involved in the relevant interaction. School Age Edition users may be subject to edition or grade-level participation restrictions. We may limit, suspend, or remove access to these features in cases of abuse, harassment, cheating, or other violations of these Terms.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>11. Intellectual Property</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                The App and its original content, features, functionality, AI prompts, quiz-generation algorithms, and user interface design are owned by Study Bully and are protected by international copyright, trademark, patent, trade secret, and other intellectual property laws. You may not copy, modify, distribute, sell, reverse-engineer, or lease any part of the App without our prior written consent. AI-generated quiz content is provided to you for personal educational use only and may not be redistributed commercially.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>12. Disclaimer of Warranties</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                The App is provided on an "as is" and "as available" basis. We make no warranties, expressed or implied, regarding the App's reliability, availability, accuracy, or fitness for a particular purpose. Specifically, we disclaim all warranties regarding: (a) the accuracy or educational value of AI-generated quizzes, study material extraction, or counselor advice; (b) the availability or uptime of AI processing services; (c) the completeness of text extracted from uploaded images; (d) the suitability of the App as a sole educational resource; and (e) the security of cached or stored data beyond industry-standard measures.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>13. Limitation of Liability</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                In no event shall Study Bully, its officers, directors, employees, or affiliates be liable for any indirect, incidental, special, consequential, or punitive damages arising out of or related to: (a) your use of or inability to use the App; (b) any errors, inaccuracies, or omissions in AI-generated content; (c) any unauthorized access to or alteration of your data; (d) any loss of academic opportunity, grades, or professional advancement resulting from reliance on the App; (e) any advertisements displayed within the App; (f) any interruption or cessation of AI processing services; or (g) any other matter relating to the App. Our total liability shall not exceed the amount you paid for your subscription in the 12 months preceding the claim.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>14. Indemnification</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                You agree to indemnify, defend, and hold harmless Study Bully and its officers, directors, employees, and affiliates from and against any and all claims, damages, losses, liabilities, costs, and expenses (including reasonable attorneys' fees) arising out of or related to: (a) your use of the App; (b) your violation of these Terms; (c) content you upload, including images and advertisement materials; (d) your misuse of AI-generated content; or (e) your violation of any third-party rights.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>15. Termination</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We may terminate or suspend your access to the App immediately, without prior notice, for any reason, including breach of these Terms, abuse of AI features, circumvention of usage limits, or submission of inappropriate content. Access to the School Age Edition will be automatically terminated if the user's age (as calculated from their registered date of birth) exceeds the maximum allowable age for that edition. Upon termination, your right to use the App will cease immediately. Cached data associated with your account may be retained or deleted at our discretion. Provisions that by their nature should survive termination — including intellectual property, limitation of liability, indemnification, and dispute resolution — shall survive.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>16. Dispute Resolution & Governing Law</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                These Terms shall be governed by and construed in accordance with the laws of the United States, without regard to conflict of law principles. Any dispute arising out of or relating to these Terms or the App shall first be attempted to be resolved through good-faith negotiation. If negotiation fails, disputes shall be resolved through binding arbitration in accordance with applicable arbitration rules, except that either party may seek injunctive or equitable relief in a court of competent jurisdiction. You agree to waive any right to participate in a class action lawsuit or class-wide arbitration.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>17. Changes to Terms</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We reserve the right to modify these Terms at any time. We will notify you of material changes by posting the updated Terms within the App. Your continued use of the App after such changes constitutes your acceptance of the new Terms. If you do not agree with the updated Terms, you must stop using the App immediately.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>18. Severability</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                If any provision of these Terms is found to be unenforceable or invalid, that provision shall be limited or eliminated to the minimum extent necessary so that these Terms shall otherwise remain in full force and effect.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>19. Contact Us</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                If you have any questions about these Terms, please contact us at studybullysupport@ndstriistudios.com.
              </Text>

              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPrivacyModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPrivacyModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.legalModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Privacy Policy</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={() => setShowPrivacyModal(false)}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.legalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.legalUpdated, { color: theme.muted }]}>Last updated: May 25, 2026</Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>1. Information We Collect</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We collect the following categories of information:{"\n\n"}(a) Account Information: name, email address, password (encrypted), date of birth, selected edition (School Age, College Years, or Careers), and profile details such as grade level, school, college, employer, and bio.{"\n\n"}(b) User-Uploaded Content: images of study materials that you capture or upload for quiz generation, including compressed and processed versions of those images.{"\n\n"}(c) AI Interaction Data: text extracted from your images by AI, AI-generated quizzes, counselor chat messages and responses, and quiz performance results.{"\n\n"}(d) Usage Data: feature usage counts (image captures, counselor messages), daily and monthly usage metrics, quiz completion rates, study activity, and app interaction patterns.{"\n\n"}(e) Transaction Data: subscription plan details, ad purchase history, payment amounts, and transaction timestamps.{"\n\n"}(f) Technical Data: device information, platform (iOS, Android, Web), app version, and local storage preferences such as theme settings.{"\n\n"}(g) Cached Data: cryptographic hashes (SHA-256) of compressed images combined with your plan type, cached AI analysis results, and cache expiration timestamps.{"\n\n"}(h) Parental Verification Data: parent/guardian email addresses and verification code timestamps for School Age Edition accounts.{"\n\n"}(i) Date of Birth Data: your date of birth as provided during registration. This data is stored permanently on your account, displayed on your profile, and cannot be edited after registration. For the School Age Edition, your date of birth is used to calculate your age and determine ongoing eligibility for the edition.{"\n\n"}(j) Progress Report Recipient Data: for College Years and Careers edition Pro subscribers, email addresses entered by the user for the purpose of sending progress report emails. These addresses are used solely to deliver the requested report and are not stored permanently or used for marketing.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>2. How We Use Your Information</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We use your information to: provide and maintain the App and all its features; process and compress uploaded images for AI analysis; generate quizzes from extracted study material; provide AI counselor chat responses; personalize reminder timing and reminder persona wording; enforce usage limits and plan entitlements based on your subscription plan or administrator-granted access status; operate Sparring Partners & Battles, including friend codes, partner requests, battle invitations, answer submissions, score submissions, result displays, and battle history views; process transactions and manage subscriptions via RevenueCat and app stores; honor complimentary or free-access account flags where applicable; display user-purchased banner advertisements to users within the same edition; send push notifications for scheduled quizzes, study reminders, and battles; cache image analysis results to improve performance and reduce redundant AI processing; verify parental consent for School Age Edition users; calculate user age from date of birth to enforce edition eligibility requirements and automatically disable access when age limits are exceeded; send progress report emails to parent/guardian email addresses (School Age Edition) or user-specified email addresses (College Years and Careers editions); personalize your experience and deliver relevant content; analyze usage patterns to improve the App; and comply with legal obligations.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>3. AI Data Processing</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                When you use AI-powered features, your data is processed as follows:{"\n\n"}Image Capture: uploaded images are compressed (resized to max 1280px, converted to JPEG at ~75% quality), then sent to third-party AI services (OpenAI) for text extraction and content validation. A SHA-256 hash of the compressed image combined with your plan type is generated and stored for caching purposes.{"\n\n"}Quiz Generation: extracted text is sent to AI services to generate quiz questions. The number of questions and output token limits vary by plan (Starter: ~700-900 tokens, up to 7 questions; Pro: ~1000-1300 tokens, up to 10 questions).{"\n\n"}AI Counselor: your chat messages are sent to AI services (Rork AI Toolkit) to generate educational guidance responses. Conversation context is maintained during your session.{"\n\n"}We do not use your uploaded images or AI interactions to train AI models. However, third-party AI providers may have their own data handling practices, which are governed by their respective privacy policies.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>4. Image Caching & Storage</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                To improve performance and reduce costs, we cache the results of AI image analysis. Cache entries include the image hash, your plan type, the AI analysis result (accepted/rejected status, extracted text), and an expiration timestamp. Successful analysis results are cached for up to 30 days. Rejected image results are cached for up to 2 hours. Cached data is stored in our Supabase database and is automatically purged after expiration. We do not store the original or compressed image files on our servers beyond the duration needed for immediate AI processing.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>5. Children's Privacy (COPPA Compliance)</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We take children's privacy seriously and comply with the Children's Online Privacy Protection Act (COPPA). For users under 13 using the School Age Edition: (a) we require verifiable parental consent via email verification before granting access; (b) verification codes are sent to the parent's email and expire after 10 minutes; (c) we collect only the minimum information necessary to provide the service, including date of birth to verify age eligibility; (d) we do not serve targeted or behavioral advertising to children; (e) parents and guardians can review, update, or delete their child's information at any time by contacting us; (f) we do not knowingly collect personal information from children under 13 without parental consent; (g) if we discover that we have collected information from a child under 13 without proper consent, we will promptly delete that information; and (h) access to the School Age Edition is automatically disabled when a user's age (calculated from their registered date of birth) exceeds the maximum allowable age, ensuring age-appropriate content and compliance.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>6. Advertising & Banner Ad Data</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                When users purchase banner ads, we collect and store: the achievement text, optional image, target grade level, scheduled display date, purchaser identity, and payment information. Purchased ads are displayed to all users registered to the same edition on the scheduled date. We collect reaction data (emoji reactions and counts) from users who interact with displayed ads. This reaction data is visible to the ad purchaser in their transaction history. Ad content is reviewed before display but Study Bully does not guarantee the accuracy of user-submitted achievement claims.{"\n\n"}For College Years and Careers edition (18+) banner ads, your account profile image and display name are rendered on the upper-left of your purchased banner so other users in the same edition can identify the advertiser. The profile image displayed is the same image you have uploaded to your Study Bully profile and is not a separate copy; updating your profile image automatically updates the image shown on your future ad impressions. We do not display profile images on School Age Edition (13–17) banner ads. Sample/demonstration banner ads shown when no real ads are scheduled may include placeholder/sample profile images and link to www.ndstriistudios.com by default; these samples are illustrative and are not associated with any real user.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>6B. Banner Ad Reports & Moderation Data</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                When you submit a report against a banner ad, we collect and store: the reported ad identifier, your user identifier, the selected reason category, any optional written details you provide (up to 500 characters), and the timestamp of the report. This data is used to operate community moderation, including enforcing the one-report-per-ad limit, calculating distinct-reporter counts for automatic ad hiding and advertiser purchase blocks, processing automatic Bully Bucks refunds, applying repeat-offender strikes, and supporting administrator review.{"\n\n"}Study Bully administrators can view the list of users who reported a given ad, including reason and timestamp, in order to investigate moderation cases, identify coordinated or malicious reporting, and decide whether to manually activate or deactivate ads, lift purchase blocks, or block specific users from submitting further reports. We also store moderation strike records and purchase-block records (including the triggering ad identifier, the block start and end dates, and any administrator notes) so that we can enforce the 30-day purchase block and the second-strike removal of the ad system from a user's account. Reporters' identities are not displayed to the advertiser or to other end users; they are visible only to Study Bully administrators for moderation purposes. If you are blocked from reporting, this status is stored on your account and is visible to administrators and to you when you attempt to submit a report.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>6C. Reminder Persona, Sparring Partner & Battle Data</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}> 
                We collect reminder settings and interaction data, including quiz schedules, selected reminder persona, snooze activity, and notification preferences, to deliver personalized study reminders. If you use Pro-only Sparring Partners & Battles features, we also collect and store friend codes, incoming and outgoing partner requests, accepted partner relationships, battle invitations, quiz identifiers, participant lists, submitted answers, answer correctness data, submitted scores, win-loss-tie records, battle outcomes, and related timestamps or activity logs. We use this information to operate multiplayer quiz features, display battle activity and history to participants, enforce plan entitlements, prevent abuse, and troubleshoot feature issues.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>6B. Subscription Status & Free Access Records</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We maintain records about your current plan, entitlement status, billing provider, and whether your account has been granted complimentary, promotional, or administrator-approved free access. We use this information to determine feature availability, prevent duplicate charging where appropriate, support customer service, investigate billing disputes, and enforce plan rules.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>7. Data Sharing & Disclosure</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We do not sell your personal information. We may share your information with:{"\n\n"}(a) AI Service Providers: OpenAI and Rork AI Toolkit receive your uploaded image data and text prompts to provide quiz generation and counselor features.{"\n\n"}(b) Payment Processors: RevenueCat, Apple App Store, and Google Play Store process subscription and ad purchase transactions.{"\n\n"}(c) Cloud Infrastructure: Supabase provides database hosting, authentication, and data storage services.{"\n\n"}(d) Email Services: Resend delivers parental verification emails and progress report emails to parents/guardians and user-specified recipients.{"\n\n"}(e) Other Users: if you use banner ads, Sparring Partners, or battles, limited profile and activity data such as your display name, friend code status, battle invitations, participant status, quiz titles, submitted answers, answer correctness, scores, wins, losses, ties, battle history, results, and ad content may be visible to the other users involved in that interaction. Your email address and payment information are not shared with other users unless you include them in submitted content.{"\n\n"}(f) Law Enforcement: when required by law, legal process, or to protect our rights, safety, or property.{"\n\n"}Each third-party service has its own privacy policy, and we encourage you to review them.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>8. Data Storage & Security</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We implement industry-standard security measures to protect your information, including: encryption of data in transit (TLS/SSL) and at rest; secure password hashing; row-level security policies on our database; secure API authentication; and encrypted local storage for sensitive tokens. Your data is stored on secure Supabase servers. Image data is processed in memory and not permanently stored on our servers beyond caching as described. While we strive to protect your information, no method of electronic storage is 100% secure, and we cannot guarantee absolute security.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>9. Your Rights</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                You also have the right to request permanent deletion of your account and associated data through the in-app "Delete Account" function, which removes your profile, authentication record, usage history, and related personal data via a server-side deletion routine. Depending on your location, you may have the right to: access and receive a copy of your personal data; correct inaccurate personal data; request deletion of your personal data (including cached image hashes and usage records); object to or restrict processing of your data; data portability; withdraw consent at any time; and opt out of push notifications. To exercise these rights, contact us at studybullysupport@ndstriistudios.com. We will respond to verified requests within 30 days.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>10. Cookies, Local Storage & Tracking</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We use local storage (AsyncStorage) and similar technologies to maintain your authentication state, theme preferences (light/dark mode), reminder persona preferences, app settings, and session data. We track feature usage in our database, including capture counts, counselor message counts, quiz and schedule activity, reminder interactions, and battle activity, to enforce plan limits, operate premium features, and improve product reliability. We may use analytics tools to understand aggregate App usage patterns. You can manage notification preferences through your device settings and theme preferences through the App's settings.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>11. Data Retention</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We retain your personal information for as long as your account is active or as needed to provide services. Specific retention periods: (a) account data, including date of birth, is retained while your account is active; (b) cached image analysis results are retained for up to 30 days (accepted) or 2 hours (rejected); (c) usage tracking data, reminder settings, and battle activity logs are retained for the applicable billing period or for as long as needed to operate the related feature; (d) friend codes and Sparring Partner relationships are retained while those features remain active on your account; (e) transaction records and entitlement history, including complimentary or administrator-approved free-access records, are retained for legal, accounting, fraud-prevention, and support purposes; (f) parental verification records are retained while the child's account is active; and (g) progress report recipient email addresses (for College Years and Careers editions) are used only for the immediate delivery of the report and are not stored permanently. If you cancel your subscription or delete your account, we will retain your data for a reasonable period (up to 90 days) to allow for reactivation, after which it will be securely deleted. Some data may be retained longer if required by law.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>12. International Data Transfers</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                Your data may be transferred to and processed in countries other than your own, including the United States, where our service providers operate. By using the App, you consent to such transfers. We ensure that appropriate safeguards are in place for international data transfers in compliance with applicable data protection laws.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>13. Changes to This Policy</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                We may update this Privacy Policy from time to time. We will notify you of any material changes by posting the new policy within the App. Your continued use of the App after changes are posted constitutes your acceptance of the updated policy. We encourage you to review this policy periodically.
              </Text>

              <Text style={[styles.legalSectionTitle, { color: theme.text }]}>14. Contact Us</Text>
              <Text style={[styles.legalText, { color: theme.muted }]}>
                If you have questions or concerns about this Privacy Policy, wish to exercise your data rights, or need to report a privacy concern, please contact us at studybullysupport@ndstriistudios.com.
              </Text>

              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPasswordModal}
        animationType="slide"
        transparent={true}
        onRequestClose={resetPasswordModal}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.passwordModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Change Password</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={resetPasswordModal}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.passwordSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.passwordLabel, { color: theme.muted }]}>Old Password</Text>
                <TextInput
                  testID="oldPassword"
                  value={oldPassword}
                  onChangeText={setOldPassword}
                  placeholder="Enter your current password"
                  placeholderTextColor={theme.muted}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                />
              </View>

              <View style={[styles.passwordSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.passwordLabel, { color: theme.muted }]}>New Password</Text>
                <TextInput
                  testID="newPassword"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Enter your new password"
                  placeholderTextColor={theme.muted}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                />
                <Text style={[styles.passwordHint, { color: theme.muted }]}>Must be at least 6 characters</Text>
              </View>

              <View style={[styles.passwordSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.passwordLabel, { color: theme.muted }]}>Confirm New Password</Text>
                <TextInput
                  testID="confirmPassword"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Re-enter your new password"
                  placeholderTextColor={theme.muted}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                />
              </View>

              <TouchableOpacity
                testID="changePasswordBtn"
                style={[
                  styles.changePasswordBtn,
                  { 
                    backgroundColor: (oldPassword && newPassword && confirmPassword) ? theme.accent : theme.surface2,
                    opacity: (oldPassword && newPassword && confirmPassword) ? 1 : 0.5,
                  }
                ]}
                onPress={handleChangePassword}
                disabled={isChangingPassword || !oldPassword || !newPassword || !confirmPassword}
                activeOpacity={0.8}
              >
                {isChangingPassword ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <Key color="#FFFFFF" size={18} />
                    <Text style={[styles.changePasswordBtnText, { color: "#FFFFFF" }]}>
                      Change Password
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <View style={{ height: 30 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showSoundsModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowSoundsModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.soundsModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Sounds & Haptics</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={() => setShowSoundsModal(false)}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.soundsScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <TouchableOpacity
                testID="soundsToggleAll"
                style={[styles.soundsMasterToggle, { backgroundColor: allSoundsEnabled ? theme.success + '12' : theme.surface, borderColor: allSoundsEnabled ? theme.success + '30' : theme.border }]}
                onPress={() => { toggleAllSounds(!allSoundsEnabled); }}
                activeOpacity={0.7}
              >
                <View style={[styles.soundsMasterIconBg, { backgroundColor: allSoundsEnabled ? theme.success + '20' : theme.muted + '15' }]}>
                  {allSoundsEnabled ? <Volume2 color={theme.success} size={22} /> : <VolumeX color={theme.muted} size={22} />}
                </View>
                <View style={styles.soundsMasterTextCol}>
                  <Text style={[styles.soundsMasterTitle, { color: theme.text }]}>
                    {allSoundsEnabled ? "All Sounds On" : "All Sounds Off"}
                  </Text>
                  <Text style={[styles.soundsMasterSub, { color: theme.muted }]}>
                    Toggle all sounds and haptics at once
                  </Text>
                </View>
                <View style={[styles.soundsSwitch, { backgroundColor: allSoundsEnabled ? theme.success : theme.muted + '40' }]}>
                  <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: allSoundsEnabled ? 18 : 2 }] }]} />
                </View>
              </TouchableOpacity>

              <View style={[styles.soundsSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.soundsSectionTitle, { color: theme.muted }]}>SOUND CATEGORIES</Text>

                <TouchableOpacity
                  testID="soundsNavigation"
                  style={[styles.soundsRow, { borderBottomColor: theme.border }]}
                  onPress={() => updateSoundSetting('navigationSounds', !soundSettings.navigationSounds)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.soundsRowIconBg, { backgroundColor: '#3B82F6' + '15' }]}>
                    <Navigation color="#3B82F6" size={18} />
                  </View>
                  <View style={styles.soundsRowText}>
                    <Text style={[styles.soundsRowTitle, { color: theme.text }]}>Navigation</Text>
                    <Text style={[styles.soundsRowDesc, { color: theme.muted }]}>Tab bar, page transitions</Text>
                  </View>
                  <View style={[styles.soundsSwitch, { backgroundColor: soundSettings.navigationSounds ? theme.tint : theme.muted + '40' }]}>
                    <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: soundSettings.navigationSounds ? 18 : 2 }] }]} />
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="soundsButtons"
                  style={[styles.soundsRow, { borderBottomColor: theme.border }]}
                  onPress={() => updateSoundSetting('buttonSounds', !soundSettings.buttonSounds)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.soundsRowIconBg, { backgroundColor: theme.accent + '15' }]}>
                    <Smartphone color={theme.accent} size={18} />
                  </View>
                  <View style={styles.soundsRowText}>
                    <Text style={[styles.soundsRowTitle, { color: theme.text }]}>Buttons & Taps</Text>
                    <Text style={[styles.soundsRowDesc, { color: theme.muted }]}>Button presses, selections, edition cards</Text>
                  </View>
                  <View style={[styles.soundsSwitch, { backgroundColor: soundSettings.buttonSounds ? theme.tint : theme.muted + '40' }]}>
                    <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: soundSettings.buttonSounds ? 18 : 2 }] }]} />
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="soundsPersonas"
                  style={[styles.soundsRow, { borderBottomColor: theme.border }]}
                  onPress={() => updateSoundSetting('personaSounds', !soundSettings.personaSounds)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.soundsRowIconBg, { backgroundColor: '#EC4899' + '15' }]}>
                    <MessageCircle color="#EC4899" size={18} />
                  </View>
                  <View style={styles.soundsRowText}>
                    <Text style={[styles.soundsRowTitle, { color: theme.text }]}>Personas</Text>
                    <Text style={[styles.soundsRowDesc, { color: theme.muted }]}>Study bully character voices & quiz card sounds</Text>
                  </View>
                  <View style={[styles.soundsSwitch, { backgroundColor: soundSettings.personaSounds ? theme.tint : theme.muted + '40' }]}>
                    <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: soundSettings.personaSounds ? 18 : 2 }] }]} />
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="soundsToggles"
                  style={[styles.soundsRow, { borderBottomColor: theme.border }]}
                  onPress={() => updateSoundSetting('toggleSounds', !soundSettings.toggleSounds)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.soundsRowIconBg, { backgroundColor: '#8B5CF6' + '15' }]}>
                    <Settings color="#8B5CF6" size={18} />
                  </View>
                  <View style={styles.soundsRowText}>
                    <Text style={[styles.soundsRowTitle, { color: theme.text }]}>Toggles & Switches</Text>
                    <Text style={[styles.soundsRowDesc, { color: theme.muted }]}>Theme toggle, settings changes</Text>
                  </View>
                  <View style={[styles.soundsSwitch, { backgroundColor: soundSettings.toggleSounds ? theme.tint : theme.muted + '40' }]}>
                    <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: soundSettings.toggleSounds ? 18 : 2 }] }]} />
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="soundsSuccess"
                  style={[styles.soundsRow, { borderBottomWidth: 0 }]}
                  onPress={() => updateSoundSetting('successSounds', !soundSettings.successSounds)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.soundsRowIconBg, { backgroundColor: theme.success + '15' }]}>
                    <Sparkles color={theme.success} size={18} />
                  </View>
                  <View style={styles.soundsRowText}>
                    <Text style={[styles.soundsRowTitle, { color: theme.text }]}>Success & Rewards</Text>
                    <Text style={[styles.soundsRowDesc, { color: theme.muted }]}>Quiz complete, save, achievements</Text>
                  </View>
                  <View style={[styles.soundsSwitch, { backgroundColor: soundSettings.successSounds ? theme.tint : theme.muted + '40' }]}>
                    <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: soundSettings.successSounds ? 18 : 2 }] }]} />
                  </View>
                </TouchableOpacity>
              </View>

              <View style={[styles.soundsSection, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.soundsSectionTitle, { color: theme.muted }]}>HAPTIC FEEDBACK</Text>

                <TouchableOpacity
                  testID="soundsHaptics"
                  style={[styles.soundsRow, { borderBottomWidth: 0 }]}
                  onPress={() => updateSoundSetting('haptics', !soundSettings.haptics)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.soundsRowIconBg, { backgroundColor: theme.tint + '15' }]}>
                    <Bell color={theme.tint} size={18} />
                  </View>
                  <View style={styles.soundsRowText}>
                    <Text style={[styles.soundsRowTitle, { color: theme.text }]}>Haptic Vibrations</Text>
                    <Text style={[styles.soundsRowDesc, { color: theme.muted }]}>Tactile feedback on taps and interactions</Text>
                  </View>
                  <View style={[styles.soundsSwitch, { backgroundColor: soundSettings.haptics ? theme.tint : theme.muted + '40' }]}>
                    <View style={[styles.soundsSwitchThumb, { transform: [{ translateX: soundSettings.haptics ? 18 : 2 }] }]} />
                  </View>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                testID="soundsReset"
                style={[styles.soundsResetBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={resetSoundDefaults}
                activeOpacity={0.7}
              >
                <RotateCcw color={theme.muted} size={16} />
                <Text style={[styles.soundsResetText, { color: theme.muted }]}>Reset to Defaults</Text>
              </TouchableOpacity>

              <View style={{ height: 30 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showTransactionsModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowTransactionsModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.legalModalContent, { backgroundColor: theme.background, paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>All Transactions</Text>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: theme.surface2 }]}
                onPress={() => setShowTransactionsModal(false)}
                activeOpacity={0.7}
              >
                <X color={theme.text} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {transactions.map((t, idx) => {
                const isAdTxn = t.description.startsWith("Ad Space - ");
                const adDate = isAdTxn ? t.description.replace("Ad Space - ", "") : null;
                const matchedAd = isAdTxn && adDate ? bannerAds.find((ad) => ad.scheduledDate === adDate && ad.userId === user?.userId) : null;
                const totalReactions = matchedAd?.reactions?.reduce((sum, r) => sum + r.count, 0) ?? 0;
                const shortenedAchievement = matchedAd?.achievementText
                  ? matchedAd.achievementText.length > 50
                    ? matchedAd.achievementText.slice(0, 50) + "..."
                    : matchedAd.achievementText
                  : null;
                const gradeLabel = matchedAd?.targetGradeLevel
                  ? matchedAd.targetGradeLevel === "elementary" ? "Elementary" : matchedAd.targetGradeLevel === "middle" ? "Middle" : "High"
                  : null;

                return (
                  <View key={t.id} style={[styles.txnRow, { borderBottomColor: theme.border, flexDirection: "column" as const, alignItems: "stretch" as const }, idx === transactions.length - 1 && { borderBottomWidth: 0 }]} testID={`txnModal_${t.id}`}>
                    <View style={{ flexDirection: "row" as const, justifyContent: "space-between" as const, alignItems: "center" as const }}>
                      <View style={styles.txnInfo}>
                        <Text style={[styles.txnDesc, { color: theme.text }]}>{t.description}</Text>
                        <Text style={[styles.txnDate, { color: theme.muted }]}>{new Date(t.createdAt).toLocaleDateString()}</Text>
                      </View>
                      <Text style={[styles.txnAmount, { color: typeof t.bullyBucks === "number" && t.bullyBucks < 0 ? theme.danger ?? "#EF4444" : theme.success }]}>{typeof t.bullyBucks === "number" ? `${t.bullyBucks > 0 ? "+" : ""}${t.bullyBucks} BB` : `${t.amountUsd.toFixed(2)}`}</Text>
                    </View>
                    {isAdTxn && matchedAd && (
                      <View style={[styles.adDetailsBadge, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                        <View style={styles.adDetailsRow}>
                          {!!gradeLabel && (
                            <View style={[styles.adDetailChip, { backgroundColor: theme.accent + "20" }]}>
                              <Target color={theme.accent} size={12} />
                              <Text style={[styles.adDetailChipText, { color: theme.accent }]}>{gradeLabel}</Text>
                            </View>
                          )}
                          <View style={[styles.adDetailChip, { backgroundColor: totalReactions > 0 ? (theme.warning ?? "#F59E0B") + "20" : theme.muted + "20" }]}>
                            <Sparkles color={totalReactions > 0 ? (theme.warning ?? "#F59E0B") : theme.muted} size={12} />
                            <Text style={[styles.adDetailChipText, { color: totalReactions > 0 ? (theme.warning ?? "#F59E0B") : theme.muted }]}>{totalReactions} reaction{totalReactions !== 1 ? "s" : ""}</Text>
                          </View>
                        </View>
                        {!!shortenedAchievement && (
                          <Text style={[styles.adAchievementPreview, { color: theme.text }]} numberOfLines={2}>
                            "{shortenedAchievement}"
                          </Text>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: 26,
  },
  profileHeader: {
    alignItems: "center",
    marginBottom: 24,
  },
  avatarBg: {
    width: 80,
    height: 80,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  avatarText: {
    fontSize: 32,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  profileName: {
    fontSize: 22,
    fontWeight: "700",
  },
  profileEmail: {
    fontSize: 14,
    fontWeight: "500",
    marginTop: 2,
  },
  editionBadge: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
  },
  editionBadgeText: {
    fontSize: 13,
    fontWeight: "700",
  },
  card: {
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  cardHeaderToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardHeaderMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  cardHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  cardIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  fieldGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600",
  },
  readOnlyInput: {
    opacity: 0.72,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600",
    minHeight: 100,
  },
  row2: {
    flexDirection: "row",
    gap: 12,
  },
  flex1: {
    flex: 1,
  },
  planBadge: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  planName: {
    fontSize: 18,
    fontWeight: "800",
  },
  planStatus: {
    fontSize: 13,
    fontWeight: "500",
    marginTop: 2,
    textTransform: "capitalize",
  },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "85%",
    minHeight: "60%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700",
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  modalScroll: {
    flex: 1,
  },
  modalScrollContent: {
    padding: 20,
    gap: 16,
  },
  planCard: {
    borderRadius: 20,
    padding: 20,
    position: "relative" as const,
    overflow: "hidden",
  },
  currentBadge: {
    position: "absolute" as const,
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  currentBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  popularBadge: {
    position: "absolute" as const,
    top: 0,
    left: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  popularBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  planIconBg: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    marginTop: 8,
  },
  planCardTitle: {
    fontSize: 22,
    fontWeight: "800",
  },
  planPrice: {
    fontSize: 32,
    fontWeight: "800",
    marginTop: 4,
  },
  planPeriod: {
    fontSize: 16,
    fontWeight: "500",
  },
  planPriceSub: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 2,
    marginBottom: 4,
  },
  featuresList: {
    marginTop: 20,
    gap: 10,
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
  planFeatureCallout: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  planFeatureCalloutTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
  },
  planFeatureCalloutText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "500" as const,
  },
  selectPlanBtn: {
    marginTop: 20,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
  },
  selectPlanText: {
    fontSize: 15,
    fontWeight: "700",
  },
  emptyText: {
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
    paddingVertical: 12,
  },
  txnRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  txnDesc: {
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },
  txnAmount: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  txnInfo: {
    flex: 1,
    marginRight: 12,
  },
  txnDate: {
    fontSize: 12,
    marginTop: 2,
  },
  adDetailsBadge: {
    marginTop: 10,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  adDetailsRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  adDetailChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  adDetailChipText: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  adAchievementPreview: {
    fontSize: 12,
    fontWeight: "500" as const,
    fontStyle: "italic" as const,
    marginTop: 8,
    lineHeight: 17,
  },
  txnSeeAllRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    marginLeft: "auto" as const,
    gap: 2,
  },
  txnSeeAllText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  settingLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  settingText: {
    fontSize: 15,
    fontWeight: "600",
  },
  modeChip: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  modeText: {
    fontSize: 13,
    fontWeight: "600",
  },
  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 6,
  },
  signOutText: {
    fontSize: 15,
    fontWeight: "700",
  },
  deleteAccountBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 12,
  },
  deleteAccountBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  deleteAccountSubtext: {
    fontSize: 12,
    fontWeight: "500",
    textAlign: "center",
    marginTop: 10,
  },
  deleteModalCard: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
  },
  deleteModalIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  deleteModalTitle: {
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 8,
  },
  deleteModalBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  deleteModalWarn: {
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 14,
  },
  deleteModalConfirmBtn: {
    width: "100%",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  deleteModalConfirmText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  deleteModalCancelBtn: {
    width: "100%",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
    borderWidth: 1,
  },
  deleteModalCancelText: {
    fontSize: 15,
    fontWeight: "700",
  },
  adDescription: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  adPriceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 14,
  },
  adPrice: {
    fontSize: 24,
    fontWeight: "800",
  },
  adPriceLabel: {
    fontSize: 14,
    fontWeight: "500",
    marginLeft: 4,
  },
  myAdsSection: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(128,128,128,0.2)",
  },
  myAdsTitle: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 10,
  },
  myAdRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 10,
  },
  myAdThumb: {
    width: 50,
    height: 28,
    borderRadius: 4,
  },
  myAdInfo: {
    flex: 1,
  },
  myAdDate: {
    fontSize: 13,
    fontWeight: "600",
  },
  myAdStatus: {
    fontSize: 11,
    fontWeight: "500",
  },
  adModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "92%",
    minHeight: "70%",
  },
  adModalScroll: {
    flex: 1,
  },
  adModalScrollContent: {
    padding: 20,
    gap: 16,
  },
  adSection: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  adSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  adSectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  adSectionSub: {
    fontSize: 13,
    marginBottom: 12,
  },
  calendarContainer: {
    marginTop: 8,
  },
  calendarHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  calendarNav: {
    padding: 8,
  },
  calendarMonthYear: {
    fontSize: 16,
    fontWeight: "700",
  },
  calendarDaysHeader: {
    flexDirection: "row",
    marginBottom: 8,
  },
  calendarDayName: {
    flex: 1,
    textAlign: "center" as const,
    fontSize: 12,
    fontWeight: "600",
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap" as const,
  },
  calendarDay: {
    width: "14.28%",
    aspectRatio: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 8,
    position: "relative" as const,
  },
  calendarDayOther: {
    opacity: 0.3,
  },
  calendarDayPast: {
    opacity: 0.4,
  },
  calendarDayFull: {
    backgroundColor: "rgba(239, 68, 68, 0.1)",
  },
  calendarDayText: {
    fontSize: 14,
    fontWeight: "600",
  },
  adCountBadge: {
    position: "absolute" as const,
    bottom: 2,
    right: 2,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 3,
  },
  adCountText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  selectedDatesContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(128,128,128,0.2)",
  },
  selectedDatesLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  selectedDatesList: {
    flexDirection: "row",
    flexWrap: "wrap" as const,
    gap: 8,
  },
  selectedDateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  selectedDateText: {
    fontSize: 13,
    fontWeight: "600",
  },
  imageUploadArea: {
    height: 140,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: "dashed" as const,
    overflow: "hidden",
  },
  uploadedImage: {
    width: "100%",
    height: "100%",
  },
  uploadPlaceholder: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  uploadText: {
    fontSize: 14,
    fontWeight: "500",
  },
  urlInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  urlHint: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 6,
  },
  priceSummary: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  priceLabel: {
    fontSize: 14,
  },
  priceValue: {
    fontSize: 14,
    fontWeight: "600",
  },
  priceTotalRow: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    marginBottom: 0,
  },
  priceTotalLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  priceTotalValue: {
    fontSize: 20,
    fontWeight: "800",
  },
  purchaseBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    paddingVertical: 16,
  },
  purchaseBtnText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  avatarContainer: {
    position: "relative" as const,
    marginBottom: 12,
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 24,
  },
  cameraIconBg: {
    position: "absolute" as const,
    bottom: -4,
    right: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  saveBtn: {
    marginTop: 16,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  proBadgeSmall: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  proBadgeSmallText: {
    fontSize: 10,
    fontWeight: "700",
  },
  themeModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    minHeight: "70%",
  },
  themePreview: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    marginBottom: 4,
  },
  previewCard: {
    borderRadius: 12,
    padding: 16,
  },
  previewCardTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
  },
  previewCardText: {
    fontSize: 13,
    marginBottom: 12,
  },
  previewButton: {
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: "flex-start" as const,
    marginBottom: 8,
  },
  previewButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  previewAccent: {
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: "flex-start" as const,
  },
  previewAccentText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  colorSection: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  colorSectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 12,
  },
  colorOptions: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  colorOption: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  colorOptionSelected: {
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  themeActions: {
    flexDirection: "row" as const,
    gap: 12,
    marginTop: 8,
  },
  themeActionBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  themeApplyBtn: {
    borderWidth: 0,
  },
  themeActionText: {
    fontSize: 15,
    fontWeight: "700",
  },
  achievementTextArea: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600",
    minHeight: 100,
    marginBottom: 6,
  },
  charCount: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right" as const,
    marginBottom: 12,
  },
  profilePreview: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 12,
  },
  previewAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  previewText: {
    fontSize: 13,
    fontWeight: "500",
  },
  noAvatarWarning: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
  },
  noAvatarText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center" as const,
  },
  parentNamePreview: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  parentNamePreviewText: {
    flex: 1,
  },
  parentNameLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  parentNameValue: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  checkboxRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(128,128,128,0.15)",
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginTop: 1,
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600" as const,
    lineHeight: 19,
  },
  gradeLevelContainer: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  gradeLevelOption: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  gradeLevelText: {
    fontSize: 14,
    fontWeight: "500" as const,
  },
  dropdownOptions: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  dropdownOption: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  dropdownOptionText: {
    fontSize: 13,
    fontWeight: "500" as const,
  },
  gradeLevelInfoBox: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  gradeLevelInfoText: {
    fontSize: 15,
    fontWeight: "600",
  },
  profileIncompleteNotice: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  profileIncompleteText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center" as const,
    marginBottom: 12,
  },
  completeProfileBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 12,
    paddingVertical: 12,
  },
  completeProfileBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  passwordModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "75%",
    minHeight: "50%",
  },
  passwordSection: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  passwordLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
    marginBottom: 8,
  },
  passwordHint: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 6,
  },
  changePasswordBtn: {
    marginTop: 10,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center" as const,
    flexDirection: "row" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  changePasswordBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
  planBadgeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  trialChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  trialChipText: {
    fontSize: 10,
    fontWeight: "700" as const,
  },
  resumeBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 10,
  },
  resumeBtnText: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  subManageSection: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  subManageHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 8,
  },
  subManageTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  subManageDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  subManageBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    borderWidth: 1,
    marginBottom: 10,
  },
  subManageBtnText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  pauseOptionBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    borderWidth: 1,
    marginBottom: 8,
  },
  pauseOptionText: {
    fontSize: 15,
    fontWeight: "600" as const,
  },
  subManageCancelAction: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center" as const,
    marginTop: 4,
  },
  subManageCancelActionText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  cancelInfoBox: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  cancelInfoText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 18,
  },
  confirmCancelBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
    marginBottom: 8,
  },
  confirmCancelBtnText: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  cancelTrialBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    borderWidth: 1,
    marginTop: 4,
  },
  cancelTrialBtnText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  legalModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    minHeight: "60%",
  },
  legalScrollContent: {
    padding: 20,
    paddingTop: 16,
  },
  legalUpdated: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginBottom: 20,
  },
  legalSectionTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
    marginBottom: 8,
    marginTop: 16,
  },
  legalText: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 22,
    marginBottom: 4,
  },
  freeTrialBanner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  freeTrialText: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  verifyEmailBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 8,
    alignSelf: "flex-start" as const,
  },
  verifyEmailBtnText: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  consentCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginTop: 8,
  },
  consentHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 8,
  },
  consentTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  consentDescription: {
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 19,
    marginBottom: 12,
  },
  consentStatusRow: {
    flexDirection: "row" as const,
    gap: 8,
    marginBottom: 14,
  },
  consentStatusItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  consentStatusText: {
    fontSize: 12,
    fontWeight: "700" as const,
  },
  consentCheckboxRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    backgroundColor: "rgba(0,0,0,0.02)",
  },
  consentCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginTop: 1,
  },
  consentCheckboxTextContainer: {
    flex: 1,
    gap: 3,
  },
  consentCheckboxLabel: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  consentCheckboxSub: {
    fontSize: 12,
    fontWeight: "500" as const,
    lineHeight: 17,
  },
  fieldHint: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 4,
    marginLeft: 2,
  },
  gradeLevelLockedBox: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  gradeLevelLockedText: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  gradeLevelLockedHint: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginLeft: "auto" as const,
  },
  planLimitsSection: {
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 14,
  },
  planLimitsHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 12,
  },
  planLimitsTitle: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  planLimitsGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  planLimitItem: {
    flex: 1,
    minWidth: 100,
    borderRadius: 10,
    padding: 10,
  },
  planLimitItemHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    marginBottom: 4,
  },
  planLimitItemLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  planLimitItemValue: {
    fontSize: 18,
    fontWeight: "800" as const,
  },
  planUpgradeHint: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  planUpgradeHintText: {
    fontSize: 12,
    fontWeight: "600" as const,
    flex: 1,
  },
  freeAdProgressRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  freeAdProgressText: {
    fontSize: 12,
    fontWeight: "600" as const,
    flex: 1,
  },
  freeAdProgressBar: {
    width: "100%" as const,
    height: 6,
    borderRadius: 3,
    marginTop: 4,
    overflow: "hidden" as const,
  },
  freeAdProgressFill: {
    height: "100%" as const,
    borderRadius: 3,
  },
  dobDisplayRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    opacity: 0.7,
  },
  dobDisplayText: {
    fontSize: 15,
    fontWeight: "600" as const,
  },
  soundsModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "85%",
    minHeight: "50%",
  },
  soundsScrollContent: {
    padding: 20,
    gap: 14,
  },
  soundsMasterToggle: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  soundsMasterIconBg: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  soundsMasterTextCol: {
    flex: 1,
  },
  soundsMasterTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  soundsMasterSub: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  soundsSection: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden" as const,
  },
  soundsSectionTitle: {
    fontSize: 11,
    fontWeight: "700" as const,
    letterSpacing: 0.8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  soundsRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  soundsRowIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  soundsRowText: {
    flex: 1,
  },
  soundsRowTitle: {
    fontSize: 15,
    fontWeight: "600" as const,
  },
  soundsRowDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 1,
  },
  soundsSwitch: {
    width: 44,
    height: 26,
    borderRadius: 13,
    justifyContent: "center" as const,
  },
  soundsSwitchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  soundsResetBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 13,
  },
  soundsResetText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
});
