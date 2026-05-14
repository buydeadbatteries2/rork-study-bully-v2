import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Mail, Lock, School, GraduationCap, Briefcase, ArrowLeft, Apple } from "lucide-react-native";

const APP_ICON = require('@/assets/images/study-bully-logo.png');

import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useData } from "@/providers/DataProvider";
import { EDITION_COLORS, EDITION_CONFIG } from "@/constants/colors";
import { useButtonSound } from "@/hooks/useButtonSound";

const EDITION_ICONS = {
  school: School,
  college: GraduationCap,
  careers: Briefcase,
} as const;

export default function LoginScreen() {
  const { theme, mode } = useTheme();
  const { signInWithEmailPassword, signInWithOAuth } = useAuth();
  const { appVersion, setHasSelectedPlan } = useData();

  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const { playTap, playNavigate, playSuccess } = useButtonSound();

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  const editionColor = EDITION_COLORS[appVersion].primary;
  const editionTextColor = EDITION_COLORS[appVersion].textOnPrimary;
  const editionConfig = EDITION_CONFIG[appVersion];
  const EditionIcon = EDITION_ICONS[appVersion];

  const onLogin = useCallback(async () => {
    try {
      setIsLoading(true);
      await signInWithEmailPassword({ email: email.trim(), password, version: appVersion });
      setHasSelectedPlan(true);
    } catch (e) {
      Alert.alert("Login failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setIsLoading(false);
    }
  }, [email, password, signInWithEmailPassword, appVersion, setHasSelectedPlan]);

  const onOAuth = useCallback(async (provider: "google" | "apple") => {
    try {
      setIsLoading(true);
      await signInWithOAuth({ provider, version: appVersion });
      setHasSelectedPlan(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Try again";
      if (!msg.toLowerCase().includes("cancel")) {
        Alert.alert("Sign-in failed", msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, [signInWithOAuth, appVersion, setHasSelectedPlan]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.container}
      >
        <TouchableOpacity
          style={styles.backArrow}
          onPress={() => {
            playTap();
            safeBack();
          }}
          activeOpacity={0.7}
          testID="loginBackBtn"
        >
          <ArrowLeft color={theme.text} size={24} />
        </TouchableOpacity>

        <View style={styles.header}>
          <Image source={APP_ICON} style={styles.logo} resizeMode="contain" />
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]} testID="loginCard">
          <View style={[styles.editionBadge, { backgroundColor: editionColor + "15", borderColor: editionColor + "30" }]}>
            <EditionIcon color={editionColor} size={16} />
            <Text style={[styles.editionBadgeText, { color: editionColor }]}>{editionConfig.badgeText}</Text>
          </View>
          
          <Text style={[styles.title, { color: theme.text }]}>Welcome back</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            Sign in to your {editionConfig.label} account
          </Text>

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
                testID="loginEmailInput"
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
                secureTextEntry
                style={[styles.input, { color: theme.text }]}
                testID="loginPasswordInput"
              />
            </View>
          </View>

          <TouchableOpacity
            testID="loginSubmit"
            style={[styles.primaryBtn, { backgroundColor: editionColor }]}
            onPress={() => {
              playSuccess();
              onLogin();
            }}
            disabled={isLoading}
            activeOpacity={0.8}
          >
            <Text style={[styles.primaryText, { color: editionTextColor }]}>
              {isLoading ? "Signing in…" : "Sign In"}
            </Text>
          </TouchableOpacity>

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
            <Text style={[styles.dividerText, { color: theme.muted }]}>or continue with</Text>
            <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
          </View>

          <TouchableOpacity
            testID="loginGoogleBtn"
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
              testID="loginAppleBtn"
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
        </View>

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: theme.muted }]}>
            Don't have an account?
          </Text>
          <Pressable
            onPress={() => {
              playNavigate();
              router.push("/(auth)/register");
            }}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={[styles.footerLink, { color: editionColor }]}> Create one</Text>
          </Pressable>
        </View>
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
  backArrow: {
    position: "absolute" as const,
    top: 56,
    left: 24,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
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
