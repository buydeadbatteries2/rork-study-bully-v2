import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useMemo } from "react";
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Sparkles, Target, Zap, GraduationCap, Briefcase, School } from "lucide-react-native";
import { useTheme } from "@/providers/ThemeProvider";
import { useData, AppVersion } from "@/providers/DataProvider";
import { useButtonSound } from "@/hooks/useButtonSound";

const LOGO_IMAGE = require('@/assets/images/study-bully-logo.png');

const VERSION_CONFIG = {
  school: {
    label: "School Age",
    ageRange: "Ages 13–19",
    badgeText: "SCHOOL EDITION",
    buttonColor: "#FACC15",
    icon: School,
    description: "For K-12 students",
    tagline: "Transform studying into engaging, AI-powered learning experiences for their children.",
    captureText: "Capture notes, textbooks & guides",
  },
  college: {
    label: "College Years",
    ageRange: "Ages 20+",
    badgeText: "COLLEGE EDITION",
    buttonColor: "#F59E0B",
    icon: GraduationCap,
    description: "For college students",
    tagline: "Transform boring study habits into engaging, AI-powered learning experiences.",
    captureText: "Capture notes, textbooks & guides",
  },
  careers: {
    label: "Careers",
    ageRange: "Ages 20+",
    badgeText: "CAREERS EDITION",
    buttonColor: "#3B82F6",
    icon: Briefcase,
    description: "For working professionals",
    tagline: "Transform your career path by turning your downtime into engaging, AI-powered learning experiences.",
    captureText: "Capture SOPs, Handbooks, notes, and more",
  },
} as const;

export default function WelcomeScreen() {
  const { theme, mode } = useTheme();
  const { appVersion, setAppVersion } = useData();
  const { playEdition, playNavigate, playTap } = useButtonSound();

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#F5F5F4", "#FAFAF9"] as const);
  }, [mode]);

  const currentConfig = VERSION_CONFIG[appVersion];
  const buttonColor = currentConfig.buttonColor;
  const primaryTextColor = appVersion === "school" ? "#1C1917" : "#FFFFFF";

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <View style={styles.content}>
        <View style={styles.versionSelectorTop}>
          <Text style={[styles.versionLabelTop, { color: theme.text }]}>Select Your Edition</Text>
          <View style={[styles.versionToggleTop, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {(Object.keys(VERSION_CONFIG) as AppVersion[]).map((version) => {
              const config = VERSION_CONFIG[version];
              const isSelected = appVersion === version;
              const IconComponent = config.icon;
              return (
                <TouchableOpacity
                  key={version}
                  style={[
                    styles.versionOptionTop,
                    isSelected && { backgroundColor: config.buttonColor, shadowColor: config.buttonColor },
                    isSelected && styles.versionOptionTopSelected,
                  ]}
                  onPress={() => {
                    playEdition();
                    setAppVersion(version);
                  }}
                  activeOpacity={0.7}
                >
                  <IconComponent
                    size={20}
                    color={isSelected ? (version === 'school' ? '#1C1917' : '#FFFFFF') : theme.muted}
                  />
                  <View style={styles.versionOptionTextWrap}>
                    <Text
                      style={[
                        styles.versionOptionTextTop,
                        { color: isSelected ? (version === 'school' ? '#1C1917' : '#FFFFFF') : theme.muted },
                        isSelected && styles.versionOptionTextTopSelected,
                      ]}
                    >
                      {config.label}
                    </Text>
                    <Text
                      style={[
                        styles.versionAgeText,
                        { color: isSelected ? (version === 'school' ? '#1C1917' : '#FFFFFF') : theme.muted },
                      ]}
                    >
                      {config.ageRange}
                    </Text>
                  </View>
                  {isSelected && (
                    <View style={[styles.selectedIndicator, { backgroundColor: version === 'school' ? '#1C1917' : '#FFFFFF' }]} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.logoSection}>
          <Image source={LOGO_IMAGE} style={styles.logo} resizeMode="contain" />
        </View>

        <View style={styles.hero} testID="welcomeHero">
          <View style={[styles.badge, { backgroundColor: buttonColor + "15", borderColor: buttonColor + "25" }]}>
            <Sparkles color={buttonColor} size={14} />
            <Text style={[styles.badgeText, { color: buttonColor }]}>{currentConfig.badgeText}</Text>
          </View>

          <Text style={[styles.title, { color: theme.text }]} testID="welcomeTitle">
            Study Bully
          </Text>

          <Text style={[styles.subtitle, { color: theme.muted }]}>
            {currentConfig.tagline}
          </Text>

          <View style={styles.features}>
            <View style={styles.featureRow}>
              <View style={[styles.featureIcon, { backgroundColor: theme.accent + "15" }]}>
                <Target color={theme.accent} size={18} />
              </View>
              <Text style={[styles.featureText, { color: theme.text2 }]}>
                {currentConfig.captureText}
              </Text>
            </View>
            <View style={styles.featureRow}>
              <View style={[styles.featureIcon, { backgroundColor: theme.tint + "15" }]}>
                <Sparkles color={theme.tint} size={18} />
              </View>
              <Text style={[styles.featureText, { color: theme.text2 }]}>
                AI generates personalized quizzes
              </Text>
            </View>
            <View style={styles.featureRow}>
              <View style={[styles.featureIcon, { backgroundColor: theme.success + "15" }]}>
                <Zap color={theme.success} size={18} />
              </View>
              <Text style={[styles.featureText, { color: theme.text2 }]}>
                Scheduled reminders keep you sharp
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.ctaSection}>
          <TouchableOpacity
            testID="welcomeRegister"
            style={[styles.primaryBtn, { backgroundColor: buttonColor }]}
            onPress={() => {
              playNavigate();
              router.push("/(auth)/register");
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.primaryText, { color: primaryTextColor }]}>Get Started</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="welcomeLogin"
            style={[styles.secondaryBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => {
              playTap();
              router.push("/(auth)/login");
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.secondaryText, { color: theme.text }]}>I have an account</Text>
          </TouchableOpacity>


        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  versionSelectorTop: {
    marginBottom: 24,
  },
  versionLabelTop: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 12,
    letterSpacing: 0.5,
  },
  versionToggleTop: {
    flexDirection: "row",
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 6,
    gap: 6,
  },
  versionOptionTop: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  versionOptionTopSelected: {
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  versionOptionTextWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  versionOptionTextTop: {
    fontSize: 13,
    fontWeight: "600",
  },
  versionAgeText: {
    fontSize: 10,
    fontWeight: "600",
    marginTop: 2,
    opacity: 0.85,
  },
  versionOptionTextTopSelected: {
    fontWeight: "800",
  },
  selectedIndicator: {
    position: "absolute" as const,
    bottom: 6,
    width: 20,
    height: 3,
    borderRadius: 2,
  },
  logoSection: {
    alignItems: "center",
    marginBottom: 20,
  },
  logo: {
    width: 160,
    height: 160,
    borderRadius: 24,
  },
  hero: {
    flex: 1,
    justifyContent: "flex-start",
  },
  badge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 16,
    marginTop: 8,
  },
  badgeText: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: "700",
  },
  title: {
    fontSize: 42,
    fontWeight: "800",
    letterSpacing: -1,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "500",
    marginBottom: 32,
  },
  features: {
    gap: 14,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  featureText: {
    fontSize: 15,
    fontWeight: "600",
    flex: 1,
  },
  ctaSection: {
    gap: 12,
    marginTop: 24,
  },
  primaryBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  primaryText: {
    fontWeight: "700",
    fontSize: 17,
    color: "#FFFFFF",
  },
  secondaryBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    borderWidth: 1,
  },
  secondaryText: {
    fontWeight: "700",
    fontSize: 17,
  },

});
