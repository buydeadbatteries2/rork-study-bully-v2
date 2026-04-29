import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useMemo, useState, useEffect, useRef } from "react";
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Mail, ShieldCheck, ArrowLeft, CheckCircle, RefreshCw } from "lucide-react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { EDITION_COLORS } from "@/constants/colors";

const RESEND_COOLDOWN_MS = 60 * 1000;
const RESEND_COOLDOWN_STORAGE_KEY = "parent_verification_cooldown_until";

export default function ParentVerifyScreen() {
  const { theme, mode } = useTheme();
  const { user, signOut, sendParentVerificationOtp, verifyParentOtp } = useAuth();

  const [code, setCode] = useState<string>("");
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const resendRequestStartedAtRef = useRef<number>(0);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  const editionColor = EDITION_COLORS.school.primary;

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    const restoreCooldown = async () => {
      try {
        const raw = await AsyncStorage.getItem(RESEND_COOLDOWN_STORAGE_KEY);
        const cooldownUntil = raw ? Number(raw) : 0;
        if (!cooldownUntil || Number.isNaN(cooldownUntil)) {
          setResendCooldown(0);
          return;
        }
        const remainingSeconds = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
        console.log("[ParentVerify] Restored resend cooldown", { remainingSeconds, cooldownUntil });
        setResendCooldown(remainingSeconds);
      } catch (error) {
        console.log("[ParentVerify] Failed to restore resend cooldown:", error);
      }
    };

    void restoreCooldown();
  }, []);

  const handleVerify = useCallback(async () => {
    if (!code.trim() || code.trim().length !== 6) {
      Alert.alert("Code required", "Please enter the 6-digit verification code sent to your parent's email.");
      return;
    }
    if (!user?.parentEmail) {
      Alert.alert("Error", "No parent email found. Please sign out and register again.");
      return;
    }
    setIsVerifying(true);
    try {
      console.log("[ParentVerify] Verifying OTP code for:", user.parentEmail);
      await verifyParentOtp(user.parentEmail, code.trim());
      console.log("[ParentVerify] Email verified successfully");
      Alert.alert("Verified!", "Your parent's email has been verified. Welcome to the app!", [
        { text: "Continue", onPress: () => router.replace("/") },
      ]);
    } catch (e) {
      console.log("[ParentVerify] Verification error:", e);
      const msg = e instanceof Error ? e.message : "Verification failed.";
      if (msg.toLowerCase().includes("expired")) {
        Alert.alert("Code Expired", "The verification code has expired after 10 minutes. Please request a new one.");
      } else if (msg.toLowerCase().includes("invalid") || msg.toLowerCase().includes("token")) {
        Alert.alert("Invalid Code", "The verification code is incorrect. Please check and try again.");
      } else {
        Alert.alert("Verification Failed", msg);
      }
    } finally {
      setIsVerifying(false);
    }
  }, [code, user?.parentEmail, verifyParentOtp]);

  const handleResend = useCallback(async () => {
    const now = Date.now();
    if (resendCooldown > 0 || isSending) {
      console.log("[ParentVerify] Resend blocked by cooldown or in-flight state", { resendCooldown, isSending });
      return;
    }
    if (now - resendRequestStartedAtRef.current < 3000) {
      console.log("[ParentVerify] Resend blocked by debounce window");
      return;
    }
    if (!user?.parentEmail) {
      Alert.alert("Error", "No parent email found.");
      return;
    }

    resendRequestStartedAtRef.current = now;
    setIsSending(true);
    try {
      console.log("[ParentVerify] Resending verification code. One request will be sent for:", user.parentEmail);
      await sendParentVerificationOtp(user.parentEmail);
      const cooldownUntil = Date.now() + RESEND_COOLDOWN_MS;
      const nextCooldownSeconds = Math.ceil(RESEND_COOLDOWN_MS / 1000);
      await AsyncStorage.setItem(RESEND_COOLDOWN_STORAGE_KEY, String(cooldownUntil));
      setResendCooldown(nextCooldownSeconds);
      Alert.alert(
        "Code Sent",
        `A new verification code has been sent to ${user.parentEmail}.`,
      );
    } catch (e) {
      console.log("[ParentVerify] Resend error:", e);
      const message = e instanceof Error ? e.message : "Could not send verification code. Please try again.";
      if (message.toLowerCase().includes("too many attempts") || message.includes("429")) {
        Alert.alert("Too Many Attempts", "Too many attempts. Please wait a minute before trying again.");
      } else {
        Alert.alert("Failed to Send", message);
      }
    } finally {
      setIsSending(false);
    }
  }, [resendCooldown, isSending, user?.parentEmail, sendParentVerificationOtp]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    router.replace("/(auth)/welcome");
  }, [signOut]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.container}
      >
        <Animated.View style={[styles.iconContainer, { transform: [{ scale: pulseAnim }] }]}>
          <View style={[styles.iconCircle, { backgroundColor: editionColor + "15" }]}>
            <View style={[styles.iconInner, { backgroundColor: editionColor + "25" }]}>
              <Mail color={editionColor} size={36} />
            </View>
          </View>
        </Animated.View>

        <Text style={[styles.title, { color: theme.text }]}>Parent Verification Required</Text>
        <Text style={[styles.subtitle, { color: theme.muted }]}>
          A verification code has been sent to{"\n"}
          <Text style={{ fontWeight: "700" as const, color: theme.text }}>{user?.parentEmail ?? "your parent's email"}</Text>
        </Text>
        <Text style={[styles.hint, { color: theme.muted }]}>
          Your parent must verify their email before you can access the app.{"\n"}The code is valid for 10 minutes.
        </Text>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardLabel, { color: theme.muted }]}>Enter 6-digit verification code</Text>
          <View style={[styles.inputWrapper, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
            <ShieldCheck color={theme.muted} size={18} />
            <TextInput
              value={code}
              onChangeText={(text) => setCode(text.replace(/[^0-9]/g, ""))}
              placeholder="000000"
              placeholderTextColor={theme.muted}
              keyboardType="number-pad"
              maxLength={6}
              style={[styles.codeInput, { color: theme.text }]}
              testID="parentVerifyCodeInput"
            />
          </View>

          <TouchableOpacity
            testID="parentVerifySubmit"
            style={[styles.primaryBtn, { backgroundColor: editionColor, opacity: isVerifying ? 0.7 : 1 }]}
            onPress={handleVerify}
            disabled={isVerifying}
            activeOpacity={0.8}
          >
            {isVerifying ? (
              <Text style={styles.primaryText}>Verifying…</Text>
            ) : (
              <View style={styles.btnContent}>
                <CheckCircle color="#fff" size={18} />
                <Text style={styles.primaryText}>Verify Email</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.resendBtn, { opacity: resendCooldown > 0 || isSending ? 0.4 : 1 }]}
            onPress={handleResend}
            disabled={resendCooldown > 0 || isSending}
            activeOpacity={0.7}
            testID="parentVerifyResend"
          >
            <RefreshCw color={editionColor} size={15} />
            <Text style={[styles.resendText, { color: editionColor }]}>
              {isSending ? "Sending..." : resendCooldown > 0 ? `Resend available in ${resendCooldown}s` : "Resend code"}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.testHint, { color: theme.muted }]}>
          {isSending ? "Sending verification email..." : resendCooldown > 0 ? `Resend available in ${resendCooldown}s. Check your parent's inbox and spam folder for the latest code.` : "Check your parent's email inbox and spam folder for the code. The code expires in 10 minutes."}
        </Text>

        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleSignOut}
          activeOpacity={0.7}
        >
          <ArrowLeft color={theme.muted} size={16} />
          <Text style={[styles.backText, { color: theme.muted }]}>Sign out & start over</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  iconContainer: {
    alignItems: "center",
    marginBottom: 24,
  },
  iconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  iconInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 22,
    fontWeight: "800" as const,
    textAlign: "center" as const,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    marginTop: 8,
    lineHeight: 20,
  },
  hint: {
    fontSize: 12,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    marginTop: 6,
    marginBottom: 24,
  },
  card: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: "600" as const,
    marginBottom: 10,
    letterSpacing: 0.3,
    textTransform: "uppercase" as const,
  },
  inputWrapper: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 16,
  },
  codeInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: "700" as const,
    letterSpacing: 8,
  },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center" as const,
  },
  primaryText: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  btnContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  resendBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    marginTop: 14,
    paddingVertical: 8,
  },
  resendText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  testHint: {
    fontSize: 11,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    marginTop: 16,
    fontStyle: "italic" as const,
  },
  backBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    marginTop: 20,
    paddingVertical: 8,
  },
  backText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
});
