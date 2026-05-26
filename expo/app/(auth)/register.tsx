import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Lock, Mail, User, ShieldCheck, ArrowLeft, Eye, EyeOff, Apple, Check } from "lucide-react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useData } from "@/providers/DataProvider";
import { getSafeSession, supabase } from "@/lib/supabase";
import { useButtonSound } from "@/hooks/useButtonSound";
import { LEARNING_PATH_STORAGE_KEY, type LearningPath } from "@/app/(auth)/welcome";

const APP_ICON = require("@/assets/images/study-bully-logo.png");

const ACCENT = "#3B82F6";

// Hide Google/Apple sign-up buttons but keep the underlying logic available for later.
const SHOW_OAUTH_BUTTONS = false;

export default function RegisterScreen() {
  const { theme, mode } = useTheme();
  const { signUpWithEmailPassword, updateProfile, signInWithOAuth } = useAuth();
  const { appVersion } = useData();

  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [displayName, setDisplayName] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [ageConfirmed, setAgeConfirmed] = useState<boolean>(false);

  const { playTap, playNavigate, playSuccess, playSelect } = useButtonSound();

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  const lastCreateTapRef = useRef<number>(0);

  const persistLearningPathToProfile = useCallback(async () => {
    try {
      const storedPath = (await AsyncStorage.getItem(LEARNING_PATH_STORAGE_KEY)) as LearningPath | null;
      const learningPath: LearningPath = storedPath ?? (appVersion === "school" ? "teen_path" : "adult_path");
      const resolvedVersion = learningPath === "teen_path" ? "school" : "adult";
      const userId = (await getSafeSession())?.user?.id;
      if (!userId) {
        console.log("[Register] No session yet — skipping learning_path persist");
        return;
      }
      const { error } = await supabase
        .from("profiles")
        .update({ learning_path: learningPath, registered_version: resolvedVersion, role: resolvedVersion === "adult" ? "Adult" : "Pupil" })
        .eq("id", userId);
      if (error) {
        console.log("[Register] learning_path persist error:", error.message);
      } else {
        console.log("[Register] learning_path saved:", learningPath);
      }
    } catch (e) {
      console.log("[Register] learning_path persist exception:", e);
    }
  }, [appVersion]);

  const onOAuth = useCallback(async (provider: "google" | "apple") => {
    if (!ageConfirmed) {
      Alert.alert("Age confirmation required", "Please confirm that you are at least 13 years old to continue.");
      return;
    }
    try {
      setIsLoading(true);
      await signInWithOAuth({ provider, version: appVersion });
      void persistLearningPathToProfile();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Try again";
      if (!msg.toLowerCase().includes("cancel")) {
        Alert.alert("Sign-up failed", msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, [ageConfirmed, signInWithOAuth, appVersion, persistLearningPathToProfile]);

  const getSelectedRegistrationVersion = useCallback(async (): Promise<"school" | "adult"> => {
    const storedPath = (await AsyncStorage.getItem(LEARNING_PATH_STORAGE_KEY)) as LearningPath | null;
    const learningPath: LearningPath = storedPath ?? (appVersion === "school" ? "teen_path" : "adult_path");
    return learningPath === "teen_path" ? "school" : "adult";
  }, [appVersion]);

  const onCreate = useCallback(async () => {
    const now = Date.now();
    if (now - lastCreateTapRef.current < 3000) {
      console.log("[Register] Ignoring duplicate create tap");
      return;
    }
    lastCreateTapRef.current = now;

    if (!email.trim()) {
      Alert.alert("Email required", "Please enter your email address.");
      return;
    }
    if (password.length < 6) {
      Alert.alert("Password too short", "Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Password mismatch", "Passwords do not match. Please try again.");
      return;
    }
    if (!ageConfirmed) {
      Alert.alert("Age confirmation required", "Please confirm that you are at least 13 years old to continue.");
      return;
    }

    try {
      setIsLoading(true);
      const selectedVersion = await getSelectedRegistrationVersion();
      console.log("[Register] Starting signUp", { selectedVersion });
      const signUpSession = await signUpWithEmailPassword({
        email: email.trim(),
        password,
        version: selectedVersion,
      });
      console.log("[Register] signUp completed", {
        hasSession: Boolean(signUpSession),
        sessionUserId: signUpSession?.user?.id ?? null,
      });

      if (displayName.trim()) {
        await updateProfile({ displayName: displayName.trim() });
      }

      try {
        const userId = (await getSafeSession())?.user?.id;
        if (userId) {
          const storedPath = (await AsyncStorage.getItem(LEARNING_PATH_STORAGE_KEY)) as LearningPath | null;
          const learningPath: LearningPath = storedPath ?? (selectedVersion === "school" ? "teen_path" : "adult_path");
          const resolvedVersion = selectedVersion;
          const row: Record<string, unknown> = {
            id: userId,
            email: email.trim(),
            display_name: displayName.trim() || email.trim().split("@")[0] || "User",
            registered_version: resolvedVersion,
            role: resolvedVersion === "adult" ? "Adult" : "Pupil",
            learning_path: learningPath,
          };
          console.log("[Register] Saving initial profile:", JSON.stringify(row));
          const { error: upsertError } = await supabase.from("profiles").upsert(row, { onConflict: "id" });
          if (upsertError) {
            console.log("[Register] Profile upsert error:", upsertError.message);
          } else {
            console.log("[Register] Initial profile saved");
            await updateProfile({
              displayName: row.display_name as string,
              registeredVersion: resolvedVersion,
              role: resolvedVersion === "adult" ? "Adult" : "Pupil",
            });
          }
        }
      } catch (sbErr) {
        console.log("[Register] Profile initial save error (non-fatal):", sbErr);
      }

      console.log("[Register] New user — navigating to onboarding");
      router.replace("/(auth)/onboarding-sample");
    } catch (e) {
      Alert.alert("Sign up failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setIsLoading(false);
    }
  }, [email, password, confirmPassword, ageConfirmed, displayName, signUpWithEmailPassword, updateProfile, getSelectedRegistrationVersion]);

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
            <Text style={[styles.title, { color: theme.text }]}>Create account</Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              Join Study Bully and start learning smarter
            </Text>

            <View style={styles.fieldGroup}>
              <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                <User color={theme.muted} size={18} />
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Username"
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
                  placeholder="Email"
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
                  onPress={() => {
                    playSelect();
                    setShowPassword((v) => !v);
                  }}
                  hitSlop={10}
                  activeOpacity={0.7}
                  testID="registerPasswordToggle"
                >
                  {showPassword ? <EyeOff color={theme.muted} size={18} /> : <Eye color={theme.muted} size={18} />}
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
                  {showConfirmPassword ? <EyeOff color={theme.muted} size={18} /> : <Eye color={theme.muted} size={18} />}
                </TouchableOpacity>
              </View>
              {confirmPassword.length > 0 && password !== confirmPassword && (
                <Text style={[styles.helperText, { color: "#EF4444" }]}>Passwords do not match</Text>
              )}
            </View>

            <TouchableOpacity
              style={styles.ageConfirmRow}
              onPress={() => {
                playSelect();
                setAgeConfirmed((v) => !v);
              }}
              activeOpacity={0.7}
              testID="registerAgeCheckbox"
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    backgroundColor: ageConfirmed ? ACCENT : "transparent",
                    borderColor: ageConfirmed ? ACCENT : theme.border,
                  },
                ]}
              >
                {ageConfirmed && <Check color="#FFFFFF" size={14} strokeWidth={3} />}
              </View>
              <Text style={[styles.ageConfirmText, { color: theme.text2 }]}>
                I confirm that I am at least 13 years old.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="registerSubmit"
              style={[styles.primaryBtn, { backgroundColor: ageConfirmed && !isLoading ? ACCENT : theme.muted }]}
              onPress={() => {
                playSuccess();
                onCreate();
              }}
              disabled={isLoading || !ageConfirmed}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryText}>
                {isLoading ? "Creating…" : "Create Account"}
              </Text>
            </TouchableOpacity>

            {SHOW_OAUTH_BUTTONS && (
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
              <Text style={[styles.dividerText, { color: theme.muted }]}>or continue with</Text>
              <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
            </View>
            )}

            {SHOW_OAUTH_BUTTONS && (
            <TouchableOpacity
              testID="registerGoogleBtn"
              style={[styles.oauthBtn, { backgroundColor: theme.surface2, borderColor: theme.border }]}
              onPress={() => {
                playTap();
                onOAuth("google");
              }}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              <GoogleGlyph size={18} />
              <Text style={[styles.oauthText, { color: theme.text }]}>Continue with Google</Text>
            </TouchableOpacity>
            )}

            {SHOW_OAUTH_BUTTONS && Platform.OS !== "android" && (
              <TouchableOpacity
                testID="registerAppleBtn"
                style={[
                  styles.oauthBtn,
                  {
                    backgroundColor: mode === "dark" ? "#FFFFFF" : "#000000",
                    borderColor: mode === "dark" ? "#FFFFFF" : "#000000",
                    marginTop: 10,
                  },
                ]}
                onPress={() => {
                  playTap();
                  onOAuth("apple");
                }}
                disabled={isLoading}
                activeOpacity={0.85}
              >
                <Apple
                  color={mode === "dark" ? "#000000" : "#FFFFFF"}
                  size={18}
                  fill={mode === "dark" ? "#000000" : "#FFFFFF"}
                />
                <Text style={[styles.oauthText, { color: mode === "dark" ? "#000000" : "#FFFFFF" }]}>
                  Continue with Apple
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: theme.muted }]}>Already have an account?</Text>
            <Pressable
              onPress={() => {
                playNavigate();
                router.push("/(auth)/login");
              }}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={[styles.footerLink, { color: ACCENT }]}> Sign in</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { flex: 1 },
  backArrow: {
    alignSelf: "flex-start" as const,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  header: { alignItems: "center", marginBottom: 24 },
  logo: { width: 110, height: 110, borderRadius: 20 },
  card: {
    borderRadius: 24,
    padding: 22,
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
    marginBottom: 22,
  },
  fieldGroup: { marginBottom: 12 },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  input: { flex: 1, fontSize: 16, fontWeight: "600" },
  ageConfirmRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 14,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  ageConfirmText: { fontSize: 14, fontWeight: "600", flex: 1 },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 4,
  },
  primaryText: { fontSize: 16, fontWeight: "800", color: "#FFFFFF" },
  helperText: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 4,
    marginLeft: 2,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 22,
  },
  footerText: { fontSize: 14, fontWeight: "500" },
  footerLink: { fontSize: 14, fontWeight: "700" },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 18,
  },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 12, fontWeight: "600" },
  oauthBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: 1,
  },
  oauthText: { fontSize: 15, fontWeight: "700" },
});

function GoogleGlyph({ size = 18 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size, fontWeight: "900" as const, color: "#4285F4", lineHeight: size + 2 }}>G</Text>
    </View>
  );
}
