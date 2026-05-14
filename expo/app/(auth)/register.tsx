import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Lock, Mail, User, School, GraduationCap, Briefcase, Building2, Calendar, Users, ShieldCheck, AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, Cake, Eye, EyeOff, Apple } from "lucide-react-native";

import { useAuth, GradeLevel } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useData } from "@/providers/DataProvider";
import { getSafeSession, supabase } from "@/lib/supabase";
import { EDITION_COLORS, EDITION_CONFIG } from "@/constants/colors";
import { useButtonSound } from "@/hooks/useButtonSound";

const RESEND_COOLDOWN_MS = 60 * 1000;
const RESEND_COOLDOWN_STORAGE_KEY = "parent_verification_cooldown_until";

function getAutoGradeLevel(age: number): GradeLevel | null {
  if (age >= 5 && age <= 10) return "elementary";
  if (age >= 11 && age <= 12) return "elementary";
  if (age >= 13 && age <= 14) return "middle";
  if (age >= 15 && age <= 19) return "high";
  return null;
}

function calculateAgeFromDOB(dob: string): number {
  const birthDate = new Date(dob);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

function formatDOBForDisplay(dob: string): string {
  if (!dob) return "";
  const [year, month, day] = dob.split("-");
  return `${month}/${day}/${year}`;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const APP_ICON = require('@/assets/images/study-bully-logo.png');
const VALID_ENTERPRISE_IDS = ["ENT-2024", "ENT-PREMIUM", "ENTERPRISE-PRO"];

const EDITION_ICONS = {
  school: School,
  college: GraduationCap,
  careers: Briefcase,
} as const;

function getCalendarDays(year: number, month: number): { date: string; day: number; isCurrentMonth: boolean }[] {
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

export default function RegisterScreen() {
  const { theme, mode } = useTheme();
  const { signUpWithEmailPassword, updateProfile, sendParentVerificationOtp, signInWithOAuth } = useAuth();
  const { appVersion, setPlan } = useData();

  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [displayName, setDisplayName] = useState<string>("");
  const [enterpriseId, setEnterpriseId] = useState<string>("");
  const [dateOfBirth, setDateOfBirth] = useState<string>("");
  const [parentName, setParentName] = useState<string>("");
  const [parentEmail, setParentEmail] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [showDOBPicker, setShowDOBPicker] = useState<boolean>(false);
  const [showYearPicker, setShowYearPicker] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);

  const today = new Date();
  const [calYear, setCalYear] = useState<number>(today.getFullYear() - 16);
  const [calMonth, setCalMonth] = useState<number>(today.getMonth());

  const isSchool = appVersion === "school";
  const { playTap, playNavigate, playSuccess, playSelect } = useButtonSound();

  const computedAge = useMemo(() => {
    if (!dateOfBirth) return NaN;
    return calculateAgeFromDOB(dateOfBirth);
  }, [dateOfBirth]);

  const needsParent = isSchool && !isNaN(computedAge) && computedAge < 13;
  const isTooYoung = isSchool && !isNaN(computedAge) && computedAge < 13;
  const isTooOld = isSchool && !isNaN(computedAge) && computedAge > 19;
  const isSchoolAgeRestricted = isTooYoung || isTooOld;

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  const editionColor = EDITION_COLORS[appVersion].primary;
  const editionTextColor = EDITION_COLORS[appVersion].textOnPrimary;
  const editionConfig = EDITION_CONFIG[appVersion];
  const EditionIcon = EDITION_ICONS[appVersion];

  const calendarDays = useMemo(() => getCalendarDays(calYear, calMonth), [calYear, calMonth]);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years: number[] = [];
    for (let y = currentYear; y >= currentYear - 100; y--) {
      years.push(y);
    }
    return years;
  }, []);

  const todayStr = useMemo(() => {
    const t = new Date();
    const y = t.getFullYear();
    const m = String(t.getMonth() + 1).padStart(2, "0");
    const d = String(t.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const goToPrevMonth = useCallback(() => {
    setCalMonth((prev) => {
      if (prev === 0) {
        setCalYear((y) => y - 1);
        return 11;
      }
      return prev - 1;
    });
  }, []);

  const goToNextMonth = useCallback(() => {
    const maxDate = new Date();
    const nextMonth = calMonth === 11 ? 0 : calMonth + 1;
    const nextYear = calMonth === 11 ? calYear + 1 : calYear;
    if (new Date(nextYear, nextMonth, 1) > maxDate) return;
    setCalMonth((prev) => {
      if (prev === 11) {
        setCalYear((y) => y + 1);
        return 0;
      }
      return prev + 1;
    });
  }, [calMonth, calYear]);

  const selectDOB = useCallback((dateStr: string) => {
    if (dateStr > todayStr) return;
    setDateOfBirth(dateStr);
    setShowDOBPicker(false);
    console.log("[Register] DOB selected:", dateStr, "Age:", calculateAgeFromDOB(dateStr));
  }, [todayStr]);

  const lastCreateTapRef = useRef<number>(0);

  const onOAuth = useCallback(async (provider: "google" | "apple") => {
    try {
      setIsLoading(true);
      await signInWithOAuth({ provider, version: appVersion });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Try again";
      if (!msg.toLowerCase().includes("cancel")) {
        Alert.alert("Sign-up failed", msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, [signInWithOAuth, appVersion]);

  const onCreate = useCallback(async () => {
    const now = Date.now();
    if (now - lastCreateTapRef.current < 3000) {
      console.log("[Register] Ignoring duplicate create tap within debounce window");
      return;
    }
    lastCreateTapRef.current = now;
    if (password !== confirmPassword) {
      Alert.alert("Password mismatch", "Passwords do not match. Please try again.");
      return;
    }
    if (isSchool && !dateOfBirth) {
      Alert.alert("Date of Birth required", "Please select your date of birth to continue.");
      return;
    }
    if (isTooYoung) {
      Alert.alert("Age Restriction", "The School Age Edition is currently available only for students ages 13 to 19.");
      return;
    }
    if (isTooOld) {
      Alert.alert("Age Restriction", "The School Age Edition is currently available only for students ages 13 to 19.");
      return;
    }
    if (needsParent && !parentName.trim()) {
      Alert.alert("Parent info required", "Please enter your parent's name.");
      return;
    }
    if (needsParent && !parentEmail.trim()) {
      Alert.alert("Parent info required", "Please enter your parent's email address.");
      return;
    }
    try {
      setIsLoading(true);
      const signUpSession = await signUpWithEmailPassword({ email: email.trim(), password, version: appVersion });
      console.log("[Register] signUp completed", {
        hasSession: Boolean(signUpSession),
        hasAccessToken: Boolean(signUpSession?.access_token),
        sessionUserId: signUpSession?.user?.id ?? null,
      });
      const updates: Partial<typeof updateProfile extends (arg: infer P) => any ? P : never> = {};
      if (displayName.trim()) {
        updates.displayName = displayName.trim();
      }
      if (dateOfBirth) {
        updates.dateOfBirth = dateOfBirth;
      }
      if (isSchool && dateOfBirth) {
        const parsedAge = calculateAgeFromDOB(dateOfBirth);
        updates.age = String(parsedAge);
        const autoGrade = getAutoGradeLevel(parsedAge);
        if (autoGrade) {
          updates.gradeLevel = autoGrade;
          console.log("[Register] Auto-assigned gradeLevel:", autoGrade, "for age:", parsedAge);
        }
      }
      if (needsParent) {
        updates.parentName = parentName.trim();
        updates.parentEmail = parentEmail.trim();
        updates.parentEmailVerified = false;
        updates.parentalConsent = false;
      }
      if (appVersion === "careers" && enterpriseId.trim()) {
        updates.enterpriseId = enterpriseId.trim();
        if (VALID_ENTERPRISE_IDS.includes(enterpriseId.trim().toUpperCase())) {
          const sessionUserId = (await getSafeSession())?.user?.id;
          await setPlan("pro", "enterprise", sessionUserId, appVersion);
        }
      }
      if (Object.keys(updates).length > 0) {
        await updateProfile(updates);
      }

      try {
        const userId = (await getSafeSession())?.user?.id;
        if (userId) {
          const row: Record<string, unknown> = {
            id: userId,
            email: email.trim(),
            display_name: displayName.trim() || email.trim().split("@")[0] || "User",
            role: appVersion === "school" ? "Pupil" : appVersion === "college" ? "Student" : "Professional",
            registered_version: appVersion,
          };
          if (dateOfBirth) {
            row.date_of_birth = dateOfBirth;
          }
          if (isSchool && dateOfBirth) {
            const parsedAge = calculateAgeFromDOB(dateOfBirth);
            row.age = String(parsedAge);
            const autoGrade = getAutoGradeLevel(parsedAge);
            if (autoGrade) {
              row.grade_level = autoGrade;
              console.log("[Register] Saving grade_level to Supabase:", autoGrade);
            }
          }
          if (needsParent) {
            row.parent_name = parentName.trim();
            row.parent_email = parentEmail.trim();
            row.parent_email_verified = false;
            row.parental_consent = false;
          }
          if (appVersion === "careers" && enterpriseId.trim()) {
            row.enterprise_id = enterpriseId.trim();
          }
          console.log("[Register] Saving initial profile to Supabase:", JSON.stringify(row));
          const { error: upsertError } = await supabase.from("profiles").upsert(row, { onConflict: "id" });
          if (upsertError) {
            console.log("[Register] Supabase upsert error:", upsertError.message);
          } else {
            console.log("[Register] Initial profile saved to Supabase successfully");
          }
        }
      } catch (sbErr) {
        console.log("[Register] Supabase initial save error (non-fatal):", sbErr);
      }

      if (needsParent) {
        if (!signUpSession?.access_token || !signUpSession.user?.id) {
          console.log("[Register] Missing authenticated session before parent verification send", {
            hasSession: Boolean(signUpSession),
            hasAccessToken: Boolean(signUpSession?.access_token),
            sessionUserId: signUpSession?.user?.id ?? null,
          });
          Alert.alert("Authentication Required", "User not authenticated. Please try again.");
          return;
        }

        try {
          const normalizedParentEmail = parentEmail.trim().toLowerCase();
          console.log("[Register] Sending parent verification code once for submitted email", normalizedParentEmail);
          console.log("[Register] Verified authenticated session before sending parent verification", {
            sessionUserId: signUpSession.user.id,
            hasAccessToken: Boolean(signUpSession.access_token),
          });
          await sendParentVerificationOtp(normalizedParentEmail);
          const cooldownUntil = Date.now() + RESEND_COOLDOWN_MS;
          await AsyncStorage.setItem(RESEND_COOLDOWN_STORAGE_KEY, String(cooldownUntil));
          console.log("[Register] Parent verification code request completed for", normalizedParentEmail, {
            cooldownUntil,
          });
          router.replace("/(auth)/parent-verify");
          return;
        } catch (verificationError) {
          console.log("[Register] Parent verification send failed:", verificationError);
          const verificationMessage = verificationError instanceof Error ? verificationError.message : "Failed to send verification email.";
          if (verificationMessage.toLowerCase().includes("too many attempts") || verificationMessage.includes("429")) {
            Alert.alert("Too Many Attempts", "Too many attempts. Please wait a minute before trying again.");
          } else {
            Alert.alert("Email Failed", verificationMessage);
          }
          return;
        }
      }

      const hasEnterprisePro = appVersion === "careers" && enterpriseId.trim() && VALID_ENTERPRISE_IDS.includes(enterpriseId.trim().toUpperCase());
      if (!hasEnterprisePro) {
        console.log("[Register] New user, redirecting to onboarding sample");
        router.replace("/(auth)/onboarding-sample");
        return;
      }
    } catch (e) {
      Alert.alert("Sign up failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setIsLoading(false);
    }
  }, [displayName, email, password, confirmPassword, signUpWithEmailPassword, updateProfile, sendParentVerificationOtp, appVersion, enterpriseId, setPlan, isSchool, dateOfBirth, needsParent, isTooYoung, isTooOld, parentName, parentEmail]);

  const renderDOBPicker = () => (
    <Modal visible={showDOBPicker} animationType="slide" transparent testID="dobPickerModal">
      <View style={pickerStyles.overlay}>
        <View style={[pickerStyles.container, { backgroundColor: theme.background }]}>
          <LinearGradient
            colors={mode === "dark" ? ["#1E293B", "#0F172A"] as const : ["#FFFFFF", "#F8FAFC"] as const}
            style={StyleSheet.absoluteFill}
          />
          <View style={pickerStyles.header}>
            <Text style={[pickerStyles.headerTitle, { color: theme.text }]}>Date of Birth</Text>
            <TouchableOpacity
              onPress={() => setShowDOBPicker(false)}
              style={[pickerStyles.closeBtn, { backgroundColor: theme.surface2 }]}
            >
              <Text style={[pickerStyles.closeBtnText, { color: theme.text }]}>Done</Text>
            </TouchableOpacity>
          </View>

          <View style={pickerStyles.calendarNav}>
            <TouchableOpacity onPress={goToPrevMonth} style={pickerStyles.navBtn}>
              <ChevronLeft color={editionColor} size={22} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setShowYearPicker((v) => !v)}
              style={pickerStyles.monthYearBtn}
              activeOpacity={0.7}
            >
              <Text style={[pickerStyles.calendarMonth, { color: theme.text }]}>
                {MONTHS[calMonth]} {calYear}
              </Text>
              <Text style={[pickerStyles.yearPickerArrow, { color: editionColor }]}>
                {showYearPicker ? "▲" : "▼"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={goToNextMonth} style={pickerStyles.navBtn}>
              <ChevronRight color={editionColor} size={22} />
            </TouchableOpacity>
          </View>

          {showYearPicker && (
            <View style={[pickerStyles.yearPickerContainer, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
              <View style={pickerStyles.yearMonthRow}>
                <ScrollView
                  style={pickerStyles.monthPickerScroll}
                  contentContainerStyle={pickerStyles.monthPickerContent}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled={true}
                >
                  {MONTHS.map((m, idx) => {
                    const isSelected = idx === calMonth;
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[
                          pickerStyles.yearOption,
                          isSelected && { backgroundColor: editionColor },
                        ]}
                        onPress={() => {
                          setCalMonth(idx);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            pickerStyles.yearOptionText,
                            { color: isSelected ? "#FFFFFF" : theme.text },
                          ]}
                        >
                          {m.substring(0, 3)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                <ScrollView
                  style={pickerStyles.yearPickerScroll}
                  contentContainerStyle={pickerStyles.yearPickerScrollContent}
                  showsVerticalScrollIndicator={true}
                  nestedScrollEnabled={true}
                >
                  {yearOptions.map((y) => {
                    const isSelected = y === calYear;
                    return (
                      <TouchableOpacity
                        key={y}
                        style={[
                          pickerStyles.yearOption,
                          isSelected && { backgroundColor: editionColor },
                        ]}
                        onPress={() => {
                          setCalYear(y);
                          setShowYearPicker(false);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            pickerStyles.yearOptionText,
                            { color: isSelected ? "#FFFFFF" : theme.text },
                          ]}
                        >
                          {y}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          )}

          <View style={pickerStyles.weekdayRow}>
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
              <Text key={d} style={[pickerStyles.weekdayLabel, { color: theme.muted }]}>{d}</Text>
            ))}
          </View>

          <View style={pickerStyles.daysGrid}>
            {calendarDays.map((item, idx) => {
              const isSelected = item.date === dateOfBirth;
              const isFuture = item.date > todayStr;
              const isDisabled = isFuture || !item.isCurrentMonth;

              return (
                <TouchableOpacity
                  key={`${item.date}-${idx}`}
                  style={[
                    pickerStyles.dayCell,
                    isSelected && { backgroundColor: editionColor },
                    isDisabled && { opacity: 0.3 },
                  ]}
                  onPress={() => !isDisabled && selectDOB(item.date)}
                  disabled={isDisabled}
                  activeOpacity={0.6}
                >
                  <Text
                    style={[
                      pickerStyles.dayText,
                      { color: isSelected ? "#FFFFFF" : theme.text },
                      !item.isCurrentMonth && { color: theme.muted },
                    ]}
                  >
                    {item.day}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {dateOfBirth ? (
            <View style={[pickerStyles.selectedInfo, { backgroundColor: editionColor + "12", borderColor: editionColor + "30" }]}>
              <Cake color={editionColor} size={16} />
              <Text style={[pickerStyles.selectedInfoText, { color: editionColor }]}>
                {formatDOBForDisplay(dateOfBirth)} — Age: {calculateAgeFromDOB(dateOfBirth)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        <TouchableOpacity
          style={styles.backArrow}
          onPress={() => {
            playTap();
            safeBack();
          }}
          activeOpacity={0.7}
          testID="registerBackBtn"
        >
          <ArrowLeft color={theme.text} size={24} />
        </TouchableOpacity>

        <View style={styles.header}>
          <Image source={APP_ICON} style={styles.logo} resizeMode="contain" />
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]} testID="registerCard">
          <View style={[styles.editionBadge, { backgroundColor: editionColor + "15", borderColor: editionColor + "30" }]}>
            <EditionIcon color={editionColor} size={16} />
            <Text style={[styles.editionBadgeText, { color: editionColor }]}>{editionConfig.badgeText}</Text>
          </View>
          
          <Text style={[styles.title, { color: theme.text }]}>Create account</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            Join {editionConfig.label} and start learning
          </Text>

          <View style={styles.fieldGroup}>
            <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
              <User color={theme.muted} size={18} />
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Display name"
                placeholderTextColor={theme.muted}
                style={[styles.input, { color: theme.text }]}
                testID="registerNameInput"
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
              <Mail color={theme.muted} size={18} />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@college.edu"
                placeholderTextColor={theme.muted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={[styles.input, { color: theme.text }]}
                testID="registerEmailInput"
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
              <Lock color={theme.muted} size={18} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={theme.muted}
                secureTextEntry={!showPassword}
                style={[styles.input, { color: theme.text }]}
                testID="registerPasswordInput"
              />
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
                activeOpacity={0.7}
                testID="registerPasswordToggle"
              >
                {showPassword ? (
                  <EyeOff color={theme.muted} size={18} />
                ) : (
                  <Eye color={theme.muted} size={18} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
              <ShieldCheck color={theme.muted} size={18} />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm password"
                placeholderTextColor={theme.muted}
                secureTextEntry={!showConfirmPassword}
                style={[styles.input, { color: theme.text }]}
                testID="registerConfirmPasswordInput"
              />
              <TouchableOpacity
                onPress={() => setShowConfirmPassword((v) => !v)}
                hitSlop={10}
                activeOpacity={0.7}
                testID="registerConfirmPasswordToggle"
              >
                {showConfirmPassword ? (
                  <EyeOff color={theme.muted} size={18} />
                ) : (
                  <Eye color={theme.muted} size={18} />
                )}
              </TouchableOpacity>
            </View>
            {confirmPassword.length > 0 && password !== confirmPassword && (
              <Text style={[styles.helperText, { color: "#EF4444" }]}>Passwords do not match</Text>
            )}
          </View>

          <View style={styles.fieldGroup}>
            <TouchableOpacity
              style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: dateOfBirth ? editionColor + "50" : theme.border }]}
              onPress={() => {
                playSelect();
                setShowDOBPicker(true);
              }}
              activeOpacity={0.7}
              testID="registerDOBInput"
            >
              <Cake color={dateOfBirth ? editionColor : theme.muted} size={18} />
              <Text style={[styles.input, { color: dateOfBirth ? theme.text : theme.muted }]}>
                {dateOfBirth ? formatDOBForDisplay(dateOfBirth) : "Date of Birth"}
              </Text>
              <Calendar color={theme.muted} size={16} />
            </TouchableOpacity>
            {isSchool && !!dateOfBirth && !isNaN(computedAge) && (
              <Text style={[styles.helperText, { color: editionColor }]}>
                Age: {computedAge} years old
              </Text>
            )}
          </View>

          {isTooYoung && (
            <View style={[styles.ageWarningBanner, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
              <AlertTriangle color="#DC2626" size={18} />
              <View style={styles.ageWarningTextContainer}>
                <Text style={styles.ageWarningTitle}>Age Restriction</Text>
                <Text style={styles.ageWarningDesc}>
                  The School Age Edition is currently limited to ages 13 to 19.
                </Text>
              </View>
            </View>
          )}

          {isTooOld && (
            <View style={[styles.ageWarningBanner, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
              <AlertTriangle color="#DC2626" size={18} />
              <View style={styles.ageWarningTextContainer}>
                <Text style={styles.ageWarningTitle}>Age Restriction</Text>
                <Text style={styles.ageWarningDesc}>
                  The School Age Edition is currently limited to ages 13 to 19. Please select the College or Careers edition instead.
                </Text>
              </View>
            </View>
          )}

          {needsParent && !isTooYoung && (
            <View style={[styles.parentSection, { backgroundColor: editionColor + "08", borderColor: editionColor + "25" }]}>
              <View style={styles.parentSectionHeader}>
                <Users color={editionColor} size={16} />
                <Text style={[styles.parentSectionTitle, { color: editionColor }]}>Parent / Guardian Info</Text>
              </View>
              <Text style={[styles.parentSectionDesc, { color: theme.muted }]}>
                Since you are under 13, a parent or guardian must verify their email before you can access the app.
              </Text>
              <View style={styles.fieldGroup}>
                <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                  <User color={theme.muted} size={18} />
                  <TextInput
                    value={parentName}
                    onChangeText={setParentName}
                    placeholder="Parent's full name"
                    placeholderTextColor={theme.muted}
                    style={[styles.input, { color: theme.text }]}
                    testID="registerParentNameInput"
                  />
                </View>
              </View>
              <View style={styles.fieldGroup}>
                <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                  <Mail color={theme.muted} size={18} />
                  <TextInput
                    value={parentEmail}
                    onChangeText={setParentEmail}
                    placeholder="Parent's email address"
                    placeholderTextColor={theme.muted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    style={[styles.input, { color: theme.text }]}
                    testID="registerParentEmailInput"
                  />
                </View>
              </View>
            </View>
          )}

          {/* Enterprise ID field hidden for now - functionality preserved */}

          <TouchableOpacity
            testID="registerSubmit"
            style={[styles.primaryBtn, { backgroundColor: isSchoolAgeRestricted ? theme.muted : editionColor }]}
            onPress={() => {
              playSuccess();
              onCreate();
            }}
            disabled={isLoading || isSchoolAgeRestricted}
            activeOpacity={0.8}
          >
            <Text style={[styles.primaryText, { color: editionTextColor }]}>
              {isLoading ? "Creating…" : "Create Account"}
            </Text>
          </TouchableOpacity>

          {!isSchoolAgeRestricted && (
            <>
              <View style={styles.dividerRow}>
                <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
                <Text style={[styles.dividerText, { color: theme.muted }]}>or continue with</Text>
                <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
              </View>

              <TouchableOpacity
                testID="registerGoogleBtn"
                style={[styles.oauthBtn, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                onPress={() => {
                  playTap();
                  onOAuth("google");
                }}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                <GoogleGlyph size={18} />
                <Text style={[styles.oauthText, { color: theme.text }]}>Continue with Google</Text>
              </TouchableOpacity>

              {Platform.OS !== "android" && (
                <TouchableOpacity
                  testID="registerAppleBtn"
                  style={[styles.oauthBtn, { backgroundColor: mode === "dark" ? "#FFFFFF" : "#000000", borderColor: mode === "dark" ? "#FFFFFF" : "#000000", marginTop: 10 }]}
                  onPress={() => {
                    playTap();
                    onOAuth("apple");
                  }}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  <Apple color={mode === "dark" ? "#000000" : "#FFFFFF"} size={18} fill={mode === "dark" ? "#000000" : "#FFFFFF"} />
                  <Text style={[styles.oauthText, { color: mode === "dark" ? "#000000" : "#FFFFFF" }]}>Continue with Apple</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: theme.muted }]}>
            Already have an account?
          </Text>
          <Pressable
            onPress={() => {
              playNavigate();
              router.push("/(auth)/login");
            }}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={[styles.footerLink, { color: editionColor }]}> Sign in</Text>
          </Pressable>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {renderDOBPicker()}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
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
    marginBottom: 32,
  },
  logo: {
    width: 140,
    height: 140,
    borderRadius: 20,
  },
  card: {
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 24,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
  },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 6,
  },
  primaryText: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  editionBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    alignSelf: "flex-start" as const,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
  },
  editionBadgeText: {
    fontSize: 11,
    fontWeight: "700" as const,
    letterSpacing: 0.5,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 24,
  },
  footerText: {
    fontSize: 14,
    fontWeight: "500",
  },
  footerLink: {
    fontSize: 14,
    fontWeight: "700",
  },
  helperText: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 4,
    marginLeft: 2,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  parentSection: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  parentSectionHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 6,
  },
  parentSectionTitle: {
    fontSize: 13,
    fontWeight: "700" as const,
    letterSpacing: 0.3,
  },
  parentSectionDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
    lineHeight: 17,
    marginBottom: 14,
  },
  ageWarningBanner: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  ageWarningTextContainer: {
    flex: 1,
  },
  ageWarningTitle: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#DC2626",
    marginBottom: 4,
  },
  ageWarningDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: "#991B1B",
    lineHeight: 17,
  },
  dividerRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: "600" as const,
  },
  oauthBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: 1,
  },
  oauthText: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
});

function GoogleGlyph({ size = 18 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size, fontWeight: "900" as const, color: "#4285F4", lineHeight: size + 2 }}>G</Text>
    </View>
  );
}

const pickerStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  container: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 40,
    overflow: "hidden" as const,
  },
  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700" as const,
  },
  closeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  calendarNav: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  navBtn: {
    padding: 8,
  },
  calendarMonth: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  monthYearBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  yearPickerArrow: {
    fontSize: 10,
    fontWeight: "700" as const,
  },
  yearPickerContainer: {
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden" as const,
    height: 220,
  },
  yearMonthRow: {
    flexDirection: "row" as const,
    height: 220,
  },
  monthPickerScroll: {
    flex: 1,
    height: 220,
  },
  monthPickerContent: {
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  yearPickerScroll: {
    flex: 1,
    height: 220,
  },
  yearPickerScrollContent: {
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  yearOption: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 2,
    alignItems: "center" as const,
  },
  yearOptionText: {
    fontSize: 15,
    fontWeight: "600" as const,
  },
  weekdayRow: {
    flexDirection: "row" as const,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: "center" as const,
    fontSize: 12,
    fontWeight: "600" as const,
  },
  daysGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    paddingHorizontal: 12,
  },
  dayCell: {
    width: "14.28%" as const,
    aspectRatio: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 20,
  },
  dayText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  selectedInfo: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginHorizontal: 20,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  selectedInfoText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
});
