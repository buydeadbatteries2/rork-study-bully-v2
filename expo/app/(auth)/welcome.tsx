import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useMemo, useState } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Sparkles, Target, Zap, GraduationCap, BookOpenCheck } from "lucide-react-native";
import { useTheme } from "@/providers/ThemeProvider";
import { useData } from "@/providers/DataProvider";
import { useButtonSound } from "@/hooks/useButtonSound";

const LOGO_IMAGE = require("@/assets/images/study-bully-logo.png");

export type LearningPath = "teen_path" | "adult_path";

export const LEARNING_PATH_STORAGE_KEY = "sb_learning_path_v1";

const PATH_CONFIG: Record<LearningPath, { label: string; ageRange: string; icon: typeof GraduationCap; tagline: string; accent: string }> = {
  teen_path: {
    label: "Teen Path",
    ageRange: "Ages 13 – 17",
    icon: BookOpenCheck,
    tagline: "Study smarter for school. Snap your notes, generate quizzes, and stay on top of every subject.",
    accent: "#F59E0B",
  },
  adult_path: {
    label: "Adult Path",
    ageRange: "Ages 18+",
    icon: GraduationCap,
    tagline: "Level up your learning — college courses, certifications, and continued growth, all in one place.",
    accent: "#3B82F6",
  },
};

export default function WelcomeScreen() {
  const { theme, mode } = useTheme();
  const { setAppVersion } = useData();
  const { playEdition, playNavigate, playTap } = useButtonSound();

  const [path, setPath] = useState<LearningPath>("adult_path");

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  const persistPath = useCallback(async (next: LearningPath) => {
    try {
      await AsyncStorage.setItem(LEARNING_PATH_STORAGE_KEY, next);
      // Map learning path to the existing internal version system so downstream code keeps working.
      setAppVersion(next === "teen_path" ? "school" : "college");
      console.log("[Welcome] Learning path selected:", next);
    } catch (e) {
      console.log("[Welcome] Failed to persist learning path:", e);
    }
  }, [setAppVersion]);

  const onSelectPath = useCallback((next: LearningPath) => {
    playEdition();
    setPath(next);
    void persistPath(next);
  }, [playEdition, persistPath]);

  const accent = PATH_CONFIG[path].accent;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <View style={styles.content}>
        <View style={styles.logoSection}>
          <Image source={LOGO_IMAGE} style={styles.logo} resizeMode="contain" />
          <Text style={[styles.brand, { color: theme.text }]}>Study Bully</Text>
        </View>

        <View style={styles.headingBlock}>
          <Text style={[styles.headline, { color: theme.text }]}>Choose Your Learning Path</Text>
          <Text style={[styles.subhead, { color: theme.muted }]}>
            Personalize Study Bully to match where you are in life.
          </Text>
        </View>

        <View style={styles.pathList}>
          {(Object.keys(PATH_CONFIG) as LearningPath[]).map((key) => {
            const cfg = PATH_CONFIG[key];
            const selected = key === path;
            const Icon = cfg.icon;
            return (
              <TouchableOpacity
                key={key}
                style={[
                  styles.pathCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: selected ? cfg.accent : theme.border,
                    shadowColor: selected ? cfg.accent : "transparent",
                  },
                  selected && styles.pathCardSelected,
                ]}
                onPress={() => onSelectPath(key)}
                activeOpacity={0.85}
                testID={`pathOption_${key}`}
              >
                <View style={[styles.pathIconWrap, { backgroundColor: cfg.accent + (selected ? "22" : "12") }]}>
                  <Icon color={cfg.accent} size={22} />
                </View>
                <View style={styles.pathTextWrap}>
                  <Text style={[styles.pathLabel, { color: theme.text }]}>{cfg.label}</Text>
                  <Text style={[styles.pathAge, { color: theme.muted }]}>{cfg.ageRange}</Text>
                </View>
                <View
                  style={[
                    styles.radio,
                    { borderColor: selected ? cfg.accent : theme.border },
                    selected && { backgroundColor: cfg.accent },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.features}>
          <View style={styles.featureRow}>
            <View style={[styles.featureIcon, { backgroundColor: theme.accent + "15" }]}>
              <Target color={theme.accent} size={18} />
            </View>
            <Text style={[styles.featureText, { color: theme.text2 }]}>
              {PATH_CONFIG[path].tagline}
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={[styles.featureIcon, { backgroundColor: theme.tint + "15" }]}>
              <Sparkles color={theme.tint} size={18} />
            </View>
            <Text style={[styles.featureText, { color: theme.text2 }]}>
              AI generates personalized quizzes from your material
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={[styles.featureIcon, { backgroundColor: theme.success + "15" }]}>
              <Zap color={theme.success} size={18} />
            </View>
            <Text style={[styles.featureText, { color: theme.text2 }]}>
              Smart reminders keep your streak alive
            </Text>
          </View>
        </View>

        <View style={styles.ctaSection}>
          <TouchableOpacity
            testID="welcomeRegister"
            style={[styles.primaryBtn, { backgroundColor: accent }]}
            onPress={() => {
              playNavigate();
              void persistPath(path);
              router.push("/(auth)/register");
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryText}>Get Started</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="welcomeLogin"
            style={[styles.secondaryBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => {
              playTap();
              void persistPath(path);
              router.push("/(auth)/login");
            }}
            activeOpacity={0.85}
          >
            <Text style={[styles.secondaryText, { color: theme.text }]}>I have an account</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 32,
  },
  logoSection: {
    alignItems: "center",
    marginBottom: 18,
  },
  logo: { width: 110, height: 110, borderRadius: 22 },
  brand: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 12,
  },
  headingBlock: {
    alignItems: "center",
    marginBottom: 22,
  },
  headline: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
    textAlign: "center",
  },
  subhead: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 21,
    paddingHorizontal: 8,
  },
  pathList: { gap: 12, marginBottom: 20 },
  pathCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 18,
    borderWidth: 2,
    padding: 16,
  },
  pathCardSelected: {
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 4,
  },
  pathIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  pathTextWrap: { flex: 1 },
  pathLabel: { fontSize: 17, fontWeight: "800", letterSpacing: -0.2 },
  pathAge: { fontSize: 13, fontWeight: "600", marginTop: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
  },
  features: { gap: 12, marginBottom: 18 },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  featureText: { fontSize: 14, fontWeight: "600", flex: 1, lineHeight: 19 },
  ctaSection: { gap: 10, marginTop: "auto" as const },
  primaryBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  primaryText: { fontWeight: "800", fontSize: 17, color: "#FFFFFF" },
  secondaryBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    borderWidth: 1,
  },
  secondaryText: { fontWeight: "700", fontSize: 16 },
});
