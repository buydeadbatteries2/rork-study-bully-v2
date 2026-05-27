import React, { useMemo } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router } from "expo-router";
import { Flame, Plus, Target, Trophy, Zap } from "lucide-react-native";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import BannerCarousel from "@/components/BannerCarousel";
import BattleMarquee from "@/components/BattleMarquee";
import { EDITION_COLORS } from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useData, BannerAd, type AppVersion } from "@/providers/DataProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";

function getBannerPath(version: AppVersion | undefined): "teen" | "adult" | undefined {
  if (version === "school") return "teen";
  if (version === "adult") return "adult";
  return undefined;
}

function doesBannerMatchUserPath(ad: BannerAd, userVersion: AppVersion | undefined, userGradeLevel: typeof ad.targetGradeLevel): boolean {
  const userPath = getBannerPath(userVersion);
  if (!userPath) return false;

  const adPath = getBannerPath(ad.targetEdition);
  if (!adPath) return false;
  if (adPath !== userPath) return false;

  if (userPath === "teen" && ad.targetGradeLevel && userGradeLevel) {
    return ad.targetGradeLevel === userGradeLevel;
  }

  return true;
}

export default function HomeScreen() {
  const { user } = useAuth();
  const { theme, mode } = useTheme();
  const { quizzes, results, streakCount, getTodayBannerAds, bannerAdsLoaded } = useData();
  const { playTap, playNavigate } = useButtonSound();

  const allTodayAds = useMemo(() => getTodayBannerAds(), [getTodayBannerAds]);

  const todayAds = useMemo(() => {
    const filtered = allTodayAds.filter((ad) => {
      const isVisibleStatus = ad.status === "active" || ad.status === "pending";
      return isVisibleStatus && doesBannerMatchUserPath(ad, user?.registeredVersion, user?.gradeLevel);
    });

    console.log(
      "[HomeScreen] todayAds path filter:",
      filtered.length,
      "for path:",
      getBannerPath(user?.registeredVersion),
    );
    return filtered;
  }, [allTodayAds, user?.registeredVersion, user?.gradeLevel]);

  const sampleBanners: BannerAd[] = useMemo(() => {
    const userPath = getBannerPath(user?.registeredVersion);

    if (userPath === "teen") {
      return [
        {
          id: "sample-school-1",
          userId: "demo",
          imageUrl: "",
          linkUrl: "",
          scheduledDate: new Date().toISOString().split("T")[0],
          createdAt: new Date().toISOString(),
          status: "active",
          targetEdition: "school",
          achievementText:
            "Scored 100% on my Math final exam! Hard work and dedication really pays off. So proud of this moment!",
          userProfileImage:
            "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=400&h=400&fit=crop",
          userName: "Emma S.",
          parentApprovalName: "Linda S.",
          reactions: [
            { emoji: "👏", count: 24 },
            { emoji: "🎉", count: 18 },
            { emoji: "🏆", count: 15 },
          ],
        },
        {
          id: "sample-school-2",
          userId: "demo",
          imageUrl: "",
          linkUrl: "",
          scheduledDate: new Date().toISOString().split("T")[0],
          createdAt: new Date().toISOString(),
          status: "active",
          targetEdition: "school",
          achievementText:
            "Won first place at the Science Fair with my solar energy project! Thanks to everyone who supported me on this journey.",
          userProfileImage:
            "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&h=400&fit=crop",
          userName: "James R.",
          parentApprovalName: "Michael R.",
          reactions: [
            { emoji: "🔥", count: 31 },
            { emoji: "⭐", count: 22 },
            { emoji: "💪", count: 19 },
          ],
        },
        {
          id: "sample-school-3",
          userId: "demo",
          imageUrl: "",
          linkUrl: "",
          scheduledDate: new Date().toISOString().split("T")[0],
          createdAt: new Date().toISOString(),
          status: "active",
          targetEdition: "school",
          achievementText:
            "Made honor roll this semester with straight A's! Consistency and focus made all the difference. Keep pushing forward!",
          userProfileImage:
            "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&h=400&fit=crop",
          userName: "Sophia M.",
          parentApprovalName: "Karen M.",
          reactions: [
            { emoji: "✨", count: 28 },
            { emoji: "💯", count: 25 },
            { emoji: "🌟", count: 20 },
          ],
        },
      ];
    }

    if (userPath !== "adult") return [];

    const edition = "adult" as const;

    return [
      {
        id: "sample-1",
        userId: "demo",
        imageUrl: "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1920&h=1080&fit=crop",
        linkUrl: "https://www.ndstriistudios.com",
        scheduledDate: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
        status: "active",
        targetEdition: edition,
        userProfileImage: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
        userName: "Alex T.",
      },
      {
        id: "sample-2",
        userId: "demo",
        imageUrl: "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=1920&h=1080&fit=crop",
        linkUrl: "https://www.ndstriistudios.com",
        scheduledDate: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
        status: "active",
        targetEdition: edition,
        userProfileImage: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
        userName: "Sarah K.",
      },
      {
        id: "sample-3",
        userId: "demo",
        imageUrl: "https://images.unsplash.com/photo-1501504905252-473c47e087f8?w=1920&h=1080&fit=crop",
        linkUrl: "https://www.ndstriistudios.com",
        scheduledDate: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
        status: "active",
        targetEdition: edition,
        userProfileImage: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop",
        userName: "Marcus J.",
      },
    ];
  }, [user?.registeredVersion]);

  const shouldShowSampleBanners = bannerAdsLoaded && todayAds.length === 0;
  const displayBanners = todayAds.length > 0 ? todayAds : shouldShowSampleBanners ? sampleBanners : [];
  const isShowingSamples = shouldShowSampleBanners;

  const stats = useMemo(() => {
    const completed = results.length;
    const totalQuizzes = quizzes.length;
    const avg =
      completed === 0
        ? 0
        : Math.round((results.reduce((sum, result) => sum + result.score / result.total, 0) / completed) * 100);

    return { completed, totalQuizzes, avg };
  }, [quizzes.length, results]);

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const);
  }, [mode]);

  const streakGradient = useMemo(() => {
    return mode === "dark" ? (["#F59E0B", "#D97706"] as const) : (["#FCD34D", "#F59E0B"] as const);
  }, [mode]);

  const accuracyGradient = useMemo(() => {
    return mode === "dark" ? (["#06B6D4", "#0891B2"] as const) : (["#67E8F9", "#06B6D4"] as const);
  }, [mode]);

  const editionAccent = useMemo(() => {
    const registeredVersion = user?.registeredVersion;

    if (!registeredVersion) {
      return {
        badgeBackground: `${theme.accent}15`,
        badgeBorder: `${theme.accent}25`,
        badgeText: theme.accent,
        label: null as string | null,
      };
    }

    const colorConfig = EDITION_COLORS[registeredVersion as keyof typeof EDITION_COLORS];
    const primary = colorConfig?.primary ?? theme.accent;
    const label =
      registeredVersion === "school"
        ? "Teen Path"
        : registeredVersion === "college"
          ? "College Edition"
          : registeredVersion === "careers"
            ? "Careers Edition"
            : registeredVersion === "adult"
              ? "Adult Path"
              : null;

    return {
      badgeBackground: `${primary}15`,
      badgeBorder: `${primary}25`,
      badgeText: primary,
      label,
    };
  }, [theme.accent, user?.registeredVersion]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />

      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <ScrollView contentContainerStyle={styles.content} testID="homeScroll" showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Study Bully</Text>
            {!!user?.registeredVersion && !!editionAccent.label && (
              <View
                style={[
                  styles.editionBadge,
                  {
                    backgroundColor: editionAccent.badgeBackground,
                    borderColor: editionAccent.badgeBorder,
                  },
                ]}
              >
                <Text style={[styles.editionText, { color: editionAccent.badgeText }]}>{editionAccent.label}</Text>
              </View>
            )}
          </View>
          <Pressable
            testID="homeAdd"
            onPress={() => {
              playTap();
              router.push("/(tabs)/capture");
            }}
            style={({ pressed }) => [
              styles.headerBtn,
              {
                opacity: pressed ? 0.7 : 1,
                backgroundColor: theme.accent,
              },
            ]}
          >
            <Plus color="#FFFFFF" size={18} strokeWidth={2.5} />
          </Pressable>
        </View>

        <View style={styles.topSection}>
          <Text style={[styles.greeting, { color: theme.text }]}>Hey {user?.displayName || "there"} 👋</Text>
          <Text style={[styles.sub, { color: theme.muted }]}>Ready to crush some quizzes today?</Text>
        </View>

        <View style={styles.bannerSection}>
          {isShowingSamples && (
            <View style={styles.sampleBadgeRow}>
              <View style={[styles.sampleBadge, { backgroundColor: theme.accent + "20" }]}>
                <Text style={[styles.sampleBadgeText, { color: theme.accent }]}>✨ Sample Ads</Text>
              </View>
              <TouchableOpacity onPress={() => {
                playNavigate();
                router.push("/(tabs)/profile");
              }} activeOpacity={0.7}>
                <Text style={[styles.advertiseCta, { color: theme.tint }]}>Advertise here →</Text>
              </TouchableOpacity>
            </View>
          )}
          {displayBanners.length > 0 ? (
            <BannerCarousel ads={displayBanners} borderRadius={16} />
          ) : (
            <View style={[styles.bannerLoadingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}> 
              <ActivityIndicator color={theme.accent} />
              <Text style={[styles.bannerLoadingText, { color: theme.muted }]}>Checking today&apos;s banner ads…</Text>
            </View>
          )}
        </View>

        <BattleMarquee />

        <View style={styles.statsGrid}>
          <View style={styles.statCardWrapper}>
            <LinearGradient
              colors={streakGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.statCardGradient}
            >
              <View style={styles.statIconRow}>
                <View style={styles.statIconBg}>
                  <Flame color="#FFFFFF" size={20} strokeWidth={2.5} />
                </View>
              </View>
              <Text style={styles.statValue}>{streakCount}</Text>
              <Text style={styles.statLabel}>Day Streak</Text>
            </LinearGradient>
          </View>

          <View style={styles.statCardWrapper}>
            <LinearGradient
              colors={accuracyGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.statCardGradient}
            >
              <View style={styles.statIconRow}>
                <View style={styles.statIconBg}>
                  <Target color="#FFFFFF" size={20} strokeWidth={2.5} />
                </View>
              </View>
              <Text style={styles.statValue}>{stats.avg}%</Text>
              <Text style={styles.statLabel}>Accuracy</Text>
            </LinearGradient>
          </View>
        </View>

        <View style={styles.secondaryStats}>
          <View style={[styles.miniStatCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Trophy color={theme.accent} size={18} />
            <View style={styles.miniStatText}>
              <Text style={[styles.miniStatValue, { color: theme.text }]}>{stats.completed}</Text>
              <Text style={[styles.miniStatLabel, { color: theme.muted }]}>Completed</Text>
            </View>
          </View>

          <View style={[styles.miniStatCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Zap color={theme.tint} size={18} />
            <View style={styles.miniStatText}>
              <Text style={[styles.miniStatValue, { color: theme.text }]}>{stats.totalQuizzes}</Text>
              <Text style={[styles.miniStatLabel, { color: theme.muted }]}>Total Quizzes</Text>
            </View>
          </View>
        </View>

        <View style={styles.footerSpace} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  headerLeft: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  editionBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 4,
  },
  editionText: {
    fontSize: 12,
    fontWeight: "700",
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  topSection: {
    marginBottom: 24,
  },
  greeting: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  sub: {
    marginTop: 4,
    fontSize: 15,
    fontWeight: "500",
  },
  statsGrid: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  statCardWrapper: {
    flex: 1,
    borderRadius: 20,
    overflow: "hidden",
  },
  statCardGradient: {
    padding: 16,
    borderRadius: 20,
  },
  statIconRow: {
    marginBottom: 12,
  },
  statIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    fontSize: 32,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.5,
  },
  statLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "rgba(255,255,255,0.85)",
    marginTop: 2,
  },
  secondaryStats: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 20,
  },
  miniStatCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  miniStatText: {
    flex: 1,
  },
  miniStatValue: {
    fontSize: 18,
    fontWeight: "700",
  },
  miniStatLabel: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 1,
  },
  footerSpace: {
    height: 20,
  },
  bannerSection: {
    marginBottom: 4,
  },
  bannerLoadingCard: {
    minHeight: 220,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  bannerLoadingText: {
    fontSize: 13,
    fontWeight: "600",
  },
  sampleBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sampleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sampleBadgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  advertiseCta: {
    fontSize: 13,
    fontWeight: "600",
  },
});
