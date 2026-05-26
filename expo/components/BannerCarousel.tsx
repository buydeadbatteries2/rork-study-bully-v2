import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Award, Coins, Crown, Diamond, Flag, Flame, Medal, Shield, Star, Trophy, X, Zap } from "lucide-react-native";

import { BannerAd } from "@/providers/DataProvider";
import { useAuth } from "@/providers/AuthProvider";
import { useBullyBucks } from "@/providers/BullyBucksProvider";
import { useData } from "@/providers/DataProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { reportBannerAd, type BannerAdReportReason } from "@/lib/bannerAdQueries";
import { TextInput } from "react-native";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const BANNER_WIDTH = Math.max(1, SCREEN_WIDTH - 40);
const BANNER_HEIGHT = (BANNER_WIDTH * 11) / 16;
const AUTO_SCROLL_INTERVAL = 5000;

type Props = {
  ads: BannerAd[];
  borderRadius?: number;
};

const POSITIVE_EMOJIS = [
  "👏", "🎉", "🏆", "⭐", "💪", 
  "🔥", "✨", "💯", "🌟", "👍",
  "❤️", "🙌", "🎊", "🥇", "💖"
];

export default function BannerCarousel({ ads, borderRadius = 16 }: Props) {
  const { user } = useAuth();
  const { addReactionToAd, getUserReactionCountForAd, getReactionLimitReason, getDailyReactionStats } = useData();
  const { credit: creditBullyBucks } = useBullyBucks();
  const { mode } = useTheme();
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [showReactionModal, setShowReactionModal] = useState<boolean>(false);
  const [selectedAd, setSelectedAd] = useState<BannerAd | null>(null);
  const [expandedAd, setExpandedAd] = useState<BannerAd | null>(null);
  const [reportAd, setReportAd] = useState<BannerAd | null>(null);
  const [reportReason, setReportReason] = useState<BannerAdReportReason | null>(null);
  const [reportDetails, setReportDetails] = useState<string>("");
  const [reportSubmitting, setReportSubmitting] = useState<boolean>(false);
  const scrollX = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef<any>(null);
  const autoScrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastLongPressAtRef = useRef<number>(0);

  const handleAdPress = useCallback(async (ad: BannerAd) => {
    if (Date.now() - lastLongPressAtRef.current < 700) {
      console.log("[BannerCarousel] Ignoring press after long press for ad:", ad.id);
      return;
    }

    console.log("[BannerCarousel] Ad pressed:", ad.id);
    if (user?.registeredVersion === "school" && ad.targetEdition === "school") {
      const reason = getReactionLimitReason(ad.id, "school");
      if (reason) {
        console.log("[BannerCarousel] Reaction limit reached:", reason);
      }
      setSelectedAd(ad);
      setShowReactionModal(true);
      return;
    } else {
      try {
        const canOpen = await Linking.canOpenURL(ad.linkUrl);
        if (canOpen) {
          await Linking.openURL(ad.linkUrl);
        }
      } catch (e) {
        console.log("[BannerCarousel] Error opening URL:", e);
      }
    }
  }, [user?.registeredVersion, getReactionLimitReason]);

  const handleEmojiSelect = useCallback(async (emoji: string) => {
    if (!selectedAd) return;
    try {
      const result = await addReactionToAd(selectedAd.id, emoji);
      setShowReactionModal(false);
      setSelectedAd(null);
      if (result?.bonusEarned) {
        try {
          await creditBullyBucks({
            amount: result.bonusAmount,
            reason: "daily_reaction_bonus",
            source: "reactions",
            idempotencyKey: `reaction_bonus_${user?.userId ?? "anon"}_${new Date().toISOString().slice(0, 10)}`,
          });
          Alert.alert(
            "Way to spread positivity! 🎉",
            `You earned ${result.bonusAmount} Bully Buck for sending ${getDailyReactionStats().maxReactionsPerDay} positive reactions today!`,
          );
        } catch (creditError) {
          console.log("[BannerCarousel] Bonus credit failed:", creditError);
        }
      }
    } catch (e) {
      console.log("[BannerCarousel] Error adding reaction:", e);
    }
  }, [selectedAd, addReactionToAd, creditBullyBucks, user?.userId, getDailyReactionStats]);

  const openReportModal = useCallback((ad: BannerAd) => {
    console.log("[BannerCarousel] openReportModal for ad:", ad.id);
    lastLongPressAtRef.current = Date.now();
    setReportAd(ad);
    setReportReason(null);
    setReportDetails("");
  }, []);

  const closeReportModal = useCallback(() => {
    if (reportSubmitting) return;
    setReportAd(null);
    setReportReason(null);
    setReportDetails("");
  }, [reportSubmitting]);

  const submitReport = useCallback(async () => {
    if (!reportAd || !reportReason || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await reportBannerAd(reportAd.id, reportReason, reportDetails);
      console.log("[BannerCarousel] report submitted for ad:", reportAd.id);
      setReportAd(null);
      setReportReason(null);
      setReportDetails("");
      Alert.alert(
        "Report submitted",
        "Thanks for helping keep Study Bully safe. Our team will review this content.",
      );
    } catch (e) {
      console.log("[BannerCarousel] report submission failed:", e);
      const msg = e instanceof Error ? e.message : "Something went wrong. Please try again.";
      const friendly = /already_reported|duplicate|already/i.test(msg)
        ? "You've already reported this ad. Our team will review it."
        : /reporter_blocked/i.test(msg)
          ? "Your reporting privileges have been paused. Please contact support if you believe this is a mistake."
          : /cannot_report_own_ad/i.test(msg)
            ? "You can't report your own ad."
            : /not.?authenticated|jwt|auth/i.test(msg)
              ? "Please sign in again to submit a report."
              : msg;
      Alert.alert("Couldn't submit report", friendly);
    } finally {
      setReportSubmitting(false);
    }
  }, [reportAd, reportReason, reportDetails, reportSubmitting]);

  const handleAdLongPress = useCallback((ad: BannerAd) => {
    if (user?.registeredVersion === "school" && ad.targetEdition === "school" && ad.achievementText) {
      console.log("[BannerCarousel] Opening full text modal for ad:", ad.id);
      lastLongPressAtRef.current = Date.now();
      setExpandedAd(ad);
    }
  }, [user?.registeredVersion]);

  const scrollToIndex = useCallback((index: number) => {
    if (scrollViewRef.current && ads.length > 0) {
      const clampedIndex = index % ads.length;
      scrollViewRef.current.scrollTo({
        x: clampedIndex * BANNER_WIDTH,
        animated: true,
      });
    }
  }, [ads.length]);

  useEffect(() => {
    if (ads.length <= 1) return;

    autoScrollTimer.current = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % ads.length;
        scrollToIndex(next);
        return next;
      });
    }, AUTO_SCROLL_INTERVAL);

    return () => {
      if (autoScrollTimer.current) {
        clearInterval(autoScrollTimer.current);
      }
    };
  }, [ads.length, scrollToIndex]);

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { x: scrollX } } }],
    {
      useNativeDriver: false,
      listener: (event: any) => {
        const offsetX = event.nativeEvent.contentOffset.x;
        const index = Math.round(offsetX / BANNER_WIDTH);
        if (index !== activeIndex && index >= 0 && index < ads.length) {
          setActiveIndex(index);
        }
      },
    }
  );

  const handleScrollBeginDrag = useCallback(() => {
    if (autoScrollTimer.current) {
      clearInterval(autoScrollTimer.current);
      autoScrollTimer.current = null;
    }
  }, []);

  const handleScrollEndDrag = useCallback(() => {
    if (ads.length <= 1) return;
    autoScrollTimer.current = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % ads.length;
        scrollToIndex(next);
        return next;
      });
    }, AUTO_SCROLL_INTERVAL);
  }, [ads.length, scrollToIndex]);

  if (ads.length === 0) return null;

  const getTotalReactions = (ad: BannerAd) => {
    if (!ad.reactions) return 0;
    return ad.reactions.reduce((sum, r) => sum + r.count, 0);
  };

  const getReactionTier = (total: number): 'none' | 'bronze' | 'silver' | 'gold' => {
    if (total >= 50) return 'gold';
    if (total >= 25) return 'silver';
    if (total >= 10) return 'bronze';
    return 'none';
  };

  const TIER_COLORS = {
    none: { border: '#E2E8F0', bg: ['#3B82F6', '#1D4ED8'] as const },
    bronze: { border: '#CD7F32', bg: ['#CD7F32', '#A0522D'] as const },
    silver: { border: '#C0C0C0', bg: ['#C0C0C0', '#A8A8A8'] as const },
    gold: { border: '#FFD700', bg: ['#FFD700', '#FFA500'] as const },
  };

  const BRONZE_BADGES = [
    { icon: 'medal', label: 'Rising' },
    { icon: 'flame', label: 'Hot' },
    { icon: 'zap', label: 'Spark' },
  ] as const;

  const SILVER_BADGES = [
    { icon: 'shield', label: 'Strong' },
    { icon: 'star', label: 'Star' },
    { icon: 'trophy', label: 'Champ' },
  ] as const;

  const GOLD_BADGES = [
    { icon: 'crown', label: 'Legend' },
    { icon: 'diamond', label: 'Elite' },
    { icon: 'award', label: 'MVP' },
  ] as const;

  const getBadgeForAd = (ad: BannerAd) => {
    const total = getTotalReactions(ad);
    const tier = getReactionTier(total);
    const hash = ad.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    let badges: readonly { icon: string; label: string }[];
    switch (tier) {
      case 'gold': badges = GOLD_BADGES; break;
      case 'silver': badges = SILVER_BADGES; break;
      case 'bronze': badges = BRONZE_BADGES; break;
      default: return null;
    }
    return badges[hash % badges.length];
  };

  const renderBadgeIcon = (iconName: string, color: string) => {
    const size = 20;
    const sw = 2.5;
    switch (iconName) {
      case 'medal': return <Medal color={color} size={size} strokeWidth={sw} />;
      case 'flame': return <Flame color={color} size={size} strokeWidth={sw} />;
      case 'zap': return <Zap color={color} size={size} strokeWidth={sw} />;
      case 'shield': return <Shield color={color} size={size} strokeWidth={sw} />;
      case 'star': return <Star color={color} size={size} strokeWidth={sw} />;
      case 'trophy': return <Trophy color={color} size={size} strokeWidth={sw} />;
      case 'crown': return <Crown color={color} size={size} strokeWidth={sw} />;
      case 'diamond': return <Diamond color={color} size={size} strokeWidth={sw} />;
      case 'award': return <Award color={color} size={size} strokeWidth={sw} />;
      default: return <Star color={color} size={size} strokeWidth={sw} />;
    }
  };

  return (
    <View style={styles.container}>
      <Animated.ScrollView
        ref={scrollViewRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        scrollEventThrottle={16}
        decelerationRate="fast"
        snapToInterval={BANNER_WIDTH}
        snapToAlignment="center"
        contentContainerStyle={styles.scrollContent}
      >
        {ads.map((ad, _index) => {
          const isSampleAd = ad.userId === "demo" || ad.id.startsWith("sample-");
          const isPaidImageAd = (ad.targetEdition === "college" || ad.targetEdition === "careers" || ad.targetEdition === "adult") && !!ad.imageUrl && !isSampleAd;

          return (
          <Pressable
            key={ad.id}
            testID={`banner-ad-${ad.id}`}
            onPress={() => void handleAdPress(ad)}
            onLongPress={() => handleAdLongPress(ad)}
            delayLongPress={300}
            style={({ pressed }) => [
              styles.bannerWrapper,
              isPaidImageAd && styles.paidBannerWrapper,
              { opacity: pressed ? 0.9 : 1 },
            ]}
          >
            {ad.targetEdition === "school" && ad.achievementText ? (() => {
              const totalR = getTotalReactions(ad);
              const tier = getReactionTier(totalR);
              const tierStyle = TIER_COLORS[tier];
              const badge = getBadgeForAd(ad);
              const hasTierBorder = tier !== 'none';
              return (
              <View style={[
                styles.achievementBanner,
                { borderRadius },
                hasTierBorder && {
                  borderWidth: 3,
                  borderColor: tierStyle.border,
                  shadowColor: tierStyle.border,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.5,
                  shadowRadius: 8,
                  elevation: 6,
                },
              ]}>
                <LinearGradient
                  colors={['#FFFFFF', '#F0F9FF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.achievementGradient}
                >
                  <View style={styles.achievementContent}>
                    <View style={styles.achievementLeft}>
                      <View style={styles.profileImageWrapper}>
                        <View style={[
                          styles.profileImageBorder,
                          hasTierBorder && { borderWidth: 3, borderColor: tierStyle.border, padding: 2 },
                        ]}>
                          {ad.userProfileImage ? (
                            <Image
                              source={{ uri: ad.userProfileImage }}
                              style={styles.achievementProfileImage}
                              resizeMode="cover"
                            />
                          ) : (
                            <LinearGradient
                              colors={["#2563EB", "#1D4ED8"]}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 1 }}
                              style={styles.achievementProfileFallback}
                            >
                              <Text style={styles.achievementProfileFallbackText}>
                                {(ad.userName?.trim().charAt(0) ?? "A").toUpperCase()}
                              </Text>
                            </LinearGradient>
                          )}
                        </View>
                        {badge ? (
                          <LinearGradient
                            colors={tierStyle.bg}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.badgeContainer}
                          >
                            {renderBadgeIcon(badge.icon, '#FFFFFF')}
                          </LinearGradient>
                        ) : (
                          <LinearGradient
                            colors={['#3B82F6', '#1D4ED8']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.badgeContainer}
                          >
                            <Star color="#FFFFFF" size={20} strokeWidth={2.5} />
                          </LinearGradient>
                        )}
                      </View>
                    </View>

                    <View style={styles.achievementRight}>
                      <View style={styles.achievementHeader}>
                        <Award color="#F59E0B" size={24} strokeWidth={2} />
                        <Text style={styles.achievementTitle}>MY ACHIEVEMENTS</Text>
                      </View>
                      <Text style={styles.achievementText} numberOfLines={3}>
                        {ad.achievementText}
                      </Text>
                      {!!ad.userName && (
                        <Text style={styles.achievementName}>- {ad.userName}</Text>
                      )}
                      {/* Parental approval intentionally hidden on banner for 13-17 school edition users. Data still preserved in ad.parentApprovalName. */}
                      <View style={styles.achievementCta}>
                        <Text style={styles.ctaText}>TAP TO REACT • HOLD TO READ</Text>
                      </View>
                      {ad.reactions && ad.reactions.length > 0 && (
                        <View style={[styles.reactionBar, styles.reactionBarWithReport]}>
                          {ad.reactions.slice(0, 5).map((reaction) => (
                            <View key={reaction.emoji} style={styles.reactionChip}>
                              <Text style={styles.reactionEmoji}>{reaction.emoji}</Text>
                              <Text style={styles.reactionCount}>{reaction.count}</Text>
                            </View>
                          ))}
                          {getTotalReactions(ad) > 0 && (
                            <Text style={styles.totalReactions}>Total: {getTotalReactions(ad)}</Text>
                          )}
                        </View>
                      )}
                    </View>
                  </View>
                  <TouchableOpacity
                    testID={`report-banner-${ad.id}`}
                    onPress={() => openReportModal(ad)}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    style={styles.reportButton}
                    accessibilityLabel="Report this banner ad"
                    accessibilityRole="button"
                  >
                    <Flag color="#94A3B8" size={14} strokeWidth={2.5} />
                    <Text style={styles.reportButtonText}>Report</Text>
                  </TouchableOpacity>
                </LinearGradient>
              </View>
              );
            })() : (ad.targetEdition === "college" || ad.targetEdition === "careers" || ad.targetEdition === "adult") && ad.imageUrl ? (() => {
              const posterName = ad.userName?.trim() || "Study Bully user";

              return (
              <View style={styles.paidBannerCard}>
                <View style={[styles.bannerImageContainer, { borderRadius }]}> 
                  <Image
                    source={{ uri: ad.imageUrl }}
                    style={[styles.bannerImage, { borderRadius }]}
                    resizeMode="cover"
                  />
                  {isSampleAd ? (
                    <>
                      <LinearGradient
                        colors={['rgba(0,0,0,0.72)', 'rgba(0,0,0,0.28)', 'transparent']}
                        style={[styles.bannerOverlay, { borderRadius }]}
                        pointerEvents="none"
                      />
                      <View style={styles.bannerProfileRow} pointerEvents="none">
                        <View style={styles.bannerProfileImageBorder}>
                          {ad.userProfileImage ? (
                            <Image
                              source={{ uri: ad.userProfileImage }}
                              style={styles.bannerProfileImage}
                              resizeMode="cover"
                            />
                          ) : (
                            <LinearGradient
                              colors={["#111827", "#374151"]}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 1 }}
                              style={styles.bannerProfileFallback}
                            >
                              <Text style={styles.bannerProfileFallbackText}>
                                {(posterName.charAt(0) || "U").toUpperCase()}
                              </Text>
                            </LinearGradient>
                          )}
                        </View>
                        <Text style={styles.bannerProfileName}>{posterName}</Text>
                      </View>
                    </>
                  ) : null}
                </View>

                {!isSampleAd ? (
                  <View style={styles.paidBannerPosterBlock} pointerEvents="none">
                    <View style={styles.paidBannerPosterImageBorder}>
                      {ad.userProfileImage ? (
                        <Image
                          source={{ uri: ad.userProfileImage }}
                          style={styles.paidBannerPosterImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <LinearGradient
                          colors={["#111827", "#374151"]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.paidBannerPosterFallback}
                        >
                          <Text style={styles.paidBannerPosterFallbackText}>
                            {(posterName.charAt(0) || "U").toUpperCase()}
                          </Text>
                        </LinearGradient>
                      )}
                    </View>
                    <Text style={styles.paidBannerPosterName} numberOfLines={1}>{posterName}</Text>
                  </View>
                ) : null}
              </View>
              );
            })() : (
              <Image
                source={{ uri: ad.imageUrl }}
                style={[styles.bannerImage, { borderRadius }]}
                resizeMode="cover"
              />
            )}
          </Pressable>
          );
        })}
      </Animated.ScrollView>

      {ads.length > 1 && (
        <View style={styles.pagination}>
          {ads.map((_, index) => {
            const inputRange = [
              (index - 1) * BANNER_WIDTH,
              index * BANNER_WIDTH,
              (index + 1) * BANNER_WIDTH,
            ];

            const dotWidth = scrollX.interpolate({
              inputRange,
              outputRange: [8, 20, 8],
              extrapolate: "clamp",
            });

            const dotOpacity = scrollX.interpolate({
              inputRange,
              outputRange: [0.4, 1, 0.4],
              extrapolate: "clamp",
            });

            return (
              <Animated.View
                key={index}
                style={[
                  styles.dot,
                  {
                    width: dotWidth,
                    opacity: dotOpacity,
                    backgroundColor: mode === "dark" ? "#FFFFFF" : "#1E293B",
                    shadowColor: mode === "dark" ? "#000" : "#FFF",
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.3,
                    shadowRadius: 2,
                    elevation: 2,
                  },
                ]}
              />
            );
          })}
        </View>
      )}

      <Modal
        visible={showReactionModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => {
          setShowReactionModal(false);
          setSelectedAd(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.reactionModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Show Your Support! 🎉</Text>
              <TouchableOpacity
                testID="close-reaction-modal"
                onPress={() => {
                  setShowReactionModal(false);
                  setSelectedAd(null);
                }}
                style={styles.closeBtn}
              >
                <X color="#64748B" size={24} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Tap an emoji to celebrate this achievement</Text>
            {(() => {
              if (user?.registeredVersion !== "school" || !selectedAd) {
                return (
                  <ScrollView contentContainerStyle={styles.emojiGrid} showsVerticalScrollIndicator={false}>
                    {POSITIVE_EMOJIS.map((emoji, index) => (
                      <TouchableOpacity
                        key={index}
                        style={styles.emojiButton}
                        onPress={() => handleEmojiSelect(emoji)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.emojiText}>{emoji}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                );
              }
              const stats = getDailyReactionStats();
              const reason = getReactionLimitReason(selectedAd.id, "school");
              const limitMessage = reason === "max_per_ad"
                ? `You've reached the maximum of ${stats.maxPerAd} reactions for this ad. Thank you for your support!`
                : reason === "max_ads_today"
                  ? `You've reacted to your daily maximum of ${stats.maxAdsPerDay} ads. Come back tomorrow to spread more positivity!`
                  : reason === "max_reactions_today"
                    ? `You've used your daily maximum of ${stats.maxReactionsPerDay} reactions. Come back tomorrow!`
                    : null;
              return (
                <>
                  <View style={styles.bonusBanner}>
                    <Coins color="#92400E" size={18} strokeWidth={2.5} />
                    <Text style={styles.bonusBannerText}>
                      Send {stats.maxReactionsPerDay} positive reactions today and earn {stats.bonusAmount} Bully Buck!
                    </Text>
                  </View>
                  <View style={styles.statsRow}>
                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>This ad</Text>
                      <Text style={styles.statPillValue}>{getUserReactionCountForAd(selectedAd.id)}/{stats.maxPerAd}</Text>
                    </View>
                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>Ads today</Text>
                      <Text style={styles.statPillValue}>{stats.adsReactedToday}/{stats.maxAdsPerDay}</Text>
                    </View>
                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>Reactions today</Text>
                      <Text style={styles.statPillValue}>{stats.totalReactionsToday}/{stats.maxReactionsPerDay}</Text>
                    </View>
                  </View>
                  {limitMessage ? (
                    <View style={styles.reactionLimitNotice}>
                      <Text style={styles.reactionLimitText}>{limitMessage}</Text>
                    </View>
                  ) : (
                    <ScrollView contentContainerStyle={styles.emojiGrid} showsVerticalScrollIndicator={false}>
                      {POSITIVE_EMOJIS.map((emoji, index) => (
                        <TouchableOpacity
                          key={index}
                          style={styles.emojiButton}
                          onPress={() => handleEmojiSelect(emoji)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.emojiText}>{emoji}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  )}
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

      <Modal
        visible={!!reportAd}
        animationType="fade"
        transparent={true}
        onRequestClose={closeReportModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.reportModal} testID="report-banner-modal">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Report this ad</Text>
              <TouchableOpacity
                testID="close-report-modal"
                onPress={closeReportModal}
                style={styles.closeBtn}
                disabled={reportSubmitting}
              >
                <X color="#64748B" size={24} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>
              Let us know what's wrong. Reports are anonymous and reviewed by our team.
            </Text>
            <ScrollView
              style={styles.reportReasonList}
              contentContainerStyle={styles.reportReasonContent}
              showsVerticalScrollIndicator={false}
            >
              {([
                { id: "inappropriate", label: "Inappropriate or offensive content" },
                { id: "bullying", label: "Bullying or threats" },
                { id: "harassment", label: "Harassment" },
                { id: "hate_speech", label: "Hate speech or discrimination" },
                { id: "spam", label: "Spam or misleading" },
                { id: "other", label: "Something else" },
              ] as { id: BannerAdReportReason; label: string }[]).map((option) => {
                const selected = reportReason === option.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    testID={`report-reason-${option.id}`}
                    onPress={() => setReportReason(option.id)}
                    activeOpacity={0.7}
                    style={[
                      styles.reportReasonRow,
                      selected && styles.reportReasonRowSelected,
                    ]}
                    disabled={reportSubmitting}
                  >
                    <View
                      style={[
                        styles.reportRadio,
                        selected && styles.reportRadioSelected,
                      ]}
                    >
                      {selected ? <View style={styles.reportRadioDot} /> : null}
                    </View>
                    <Text
                      style={[
                        styles.reportReasonLabel,
                        selected && styles.reportReasonLabelSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <TextInput
                testID="report-details-input"
                value={reportDetails}
                onChangeText={setReportDetails}
                placeholder="Add details (optional)"
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={500}
                editable={!reportSubmitting}
                style={styles.reportDetailsInput}
              />
            </ScrollView>
            <View style={styles.reportActions}>
              <TouchableOpacity
                testID="report-cancel"
                onPress={closeReportModal}
                style={[styles.reportActionBtn, styles.reportActionBtnSecondary]}
                disabled={reportSubmitting}
              >
                <Text style={styles.reportActionTextSecondary}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="report-submit"
                onPress={() => void submitReport()}
                style={[
                  styles.reportActionBtn,
                  styles.reportActionBtnPrimary,
                  (!reportReason || reportSubmitting) && styles.reportActionBtnDisabled,
                ]}
                disabled={!reportReason || reportSubmitting}
              >
                <Text style={styles.reportActionTextPrimary}>
                  {reportSubmitting ? "Submitting…" : "Submit report"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={!!expandedAd}
        animationType="fade"
        transparent={true}
        onRequestClose={() => {
          console.log("[BannerCarousel] Closing full text modal");
          setExpandedAd(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.fullTextModal} testID="school-ad-full-text-modal">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Achievement Details</Text>
              <TouchableOpacity
                testID="close-school-ad-full-text-modal"
                onPress={() => {
                  console.log("[BannerCarousel] Full text modal closed by user");
                  setExpandedAd(null);
                }}
                style={styles.closeBtn}
              >
                <X color="#64748B" size={24} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.fullTextScroll}
              contentContainerStyle={styles.fullTextContent}
              showsVerticalScrollIndicator={false}
            >
              {expandedAd?.userName ? (
                <Text style={styles.fullTextName}>{expandedAd.userName}</Text>
              ) : null}
              {expandedAd?.parentApprovalName ? (
                <Text style={styles.fullTextApproval}>Approved by: {expandedAd.parentApprovalName}</Text>
              ) : null}
              <Text style={styles.fullTextBody}>{expandedAd?.achievementText ?? ""}</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  scrollContent: {
    paddingHorizontal: 0,
  },
  bannerWrapper: {
    width: BANNER_WIDTH,
    height: BANNER_HEIGHT,
  },
  paidBannerWrapper: {
    height: BANNER_HEIGHT + 88,
  },
  paidBannerCard: {
    width: "100%",
  },
  bannerImage: {
    width: "100%",
    height: "100%",
  },
  bannerImageContainer: {
    width: "100%",
    height: BANNER_HEIGHT,
    position: "relative",
    overflow: "hidden",
  },
  bannerOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "45%",
    zIndex: 5,
    elevation: 5,
  },
  bannerProfileRow: {
    position: "absolute",
    top: 12,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    zIndex: 10,
    elevation: 10,
  },
  bannerProfileImageBorder: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    overflow: "hidden",
    backgroundColor: "#111827",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 12,
  },
  bannerProfileImage: {
    width: "100%",
    height: "100%",
    borderRadius: 19,
  },
  bannerProfileFallback: {
    width: "100%",
    height: "100%",
    borderRadius: 19,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  bannerProfileFallbackText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "900" as const,
  },
  bannerProfileName: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#FFFFFF",
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  paidBannerPosterBlock: {
    alignItems: "flex-start" as const,
    alignSelf: "flex-start" as const,
    marginTop: 10,
    marginLeft: 2,
    maxWidth: 96,
  },
  paidBannerPosterImageBorder: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    overflow: "hidden",
    backgroundColor: "#111827",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 6,
  },
  paidBannerPosterImage: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
  },
  paidBannerPosterFallback: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  paidBannerPosterFallbackText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900" as const,
  },
  paidBannerPosterName: {
    marginTop: 4,
    maxWidth: 110,
    fontSize: 12,
    fontWeight: "800" as const,
    color: "#111827",
    textAlign: "center" as const,
  },
  pagination: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 12,
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  achievementBanner: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
  },
  achievementGradient: {
    width: "100%",
    height: "100%",
    padding: 16,
  },
  achievementContent: {
    flexDirection: "row",
    gap: 14,
    flex: 1,
  },
  achievementLeft: {
    alignItems: "center",
    justifyContent: "center",
  },
  profileImageWrapper: {
    position: "relative",
  },
  profileImageBorder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#FFFFFF",
    padding: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  achievementProfileImage: {
    width: "100%",
    height: "100%",
    borderRadius: 56,
  },
  achievementProfileFallback: {
    width: "100%",
    height: "100%",
    borderRadius: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  achievementProfileFallbackText: {
    color: "#FFFFFF",
    fontSize: 42,
    fontWeight: "800",
  },
  badgeContainer: {
    position: "absolute",
    top: -8,
    left: -8,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.6)",
  },
  achievementRight: {
    flex: 1,
    justifyContent: "center",
  },
  achievementHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  achievementTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#F59E0B",
    letterSpacing: 1,
  },
  achievementText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1E293B",
    lineHeight: 19,
    marginBottom: 6,
  },
  achievementName: {
    fontSize: 13,
    fontWeight: "700",
    color: "#3B82F6",
    marginBottom: 3,
  },
  parentApprovalText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#64748B",
    fontStyle: "italic" as const,
    marginBottom: 6,
  },
  achievementCta: {
    backgroundColor: "#3B82F6",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    alignSelf: "flex-start",
    shadowColor: "#3B82F6",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  ctaText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: 0.5,
  },
  reactionBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  reactionChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  reactionEmoji: {
    fontSize: 14,
  },
  reactionCount: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1E293B",
  },
  totalReactions: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
    alignSelf: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  reactionModal: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 400,
    maxHeight: "80%",
  },
  fullTextModal: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 420,
    maxHeight: "80%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#1E293B",
  },
  closeBtn: {
    padding: 4,
  },
  modalSubtitle: {
    fontSize: 14,
    fontWeight: "500",
    color: "#64748B",
    marginBottom: 20,
  },
  fullTextScroll: {
    maxHeight: 420,
  },
  fullTextContent: {
    paddingBottom: 8,
  },
  fullTextName: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: "#1E293B",
    marginBottom: 8,
  },
  fullTextApproval: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: "#64748B",
    marginBottom: 16,
  },
  fullTextBody: {
    fontSize: 16,
    fontWeight: "600" as const,
    color: "#1E293B",
    lineHeight: 26,
  },
  emojiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    justifyContent: "center",
  },
  emojiButton: {
    width: 60,
    height: 60,
    backgroundColor: "#F8FAFC",
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#E2E8F0",
  },
  emojiText: {
    fontSize: 32,
  },
  reactionLimitNotice: {
    backgroundColor: "#FEF3C7",
    borderRadius: 12,
    padding: 16,
    alignItems: "center" as const,
    marginVertical: 12,
  },
  reactionLimitText: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: "#92400E",
    textAlign: "center" as const,
    lineHeight: 20,
  },
  reactionCountHint: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: "#64748B",
    textAlign: "center" as const,
    marginBottom: 12,
  },
  bonusBanner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: "#FEF3C7",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FCD34D",
  },
  bonusBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700" as const,
    color: "#92400E",
    lineHeight: 16,
  },
  statsRow: {
    flexDirection: "row" as const,
    gap: 8,
    marginBottom: 14,
  },
  statPill: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: "center" as const,
  },
  statPillLabel: {
    fontSize: 10,
    fontWeight: "600" as const,
    color: "#64748B",
    textAlign: "center" as const,
    marginBottom: 2,
  },
  statPillValue: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: "#1E293B",
  },
  reactionBarWithReport: {
    paddingRight: 72,
  },
  reportButton: {
    position: "absolute" as const,
    bottom: 8,
    left: 8,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  reportButtonText: {
    fontSize: 10,
    fontWeight: "700" as const,
    color: "#64748B",
    letterSpacing: 0.3,
  },
  reportModal: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 420,
    maxHeight: "85%",
  },
  reportReasonList: {
    maxHeight: 380,
  },
  reportReasonContent: {
    paddingVertical: 4,
    gap: 8,
  },
  reportReasonRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  reportReasonRowSelected: {
    borderColor: "#3B82F6",
    backgroundColor: "#EFF6FF",
  },
  reportRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#CBD5E1",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  reportRadioSelected: {
    borderColor: "#3B82F6",
  },
  reportRadioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#3B82F6",
  },
  reportReasonLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600" as const,
    color: "#334155",
  },
  reportReasonLabelSelected: {
    color: "#1E40AF",
  },
  reportDetailsInput: {
    marginTop: 12,
    minHeight: 80,
    maxHeight: 140,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#1E293B",
    backgroundColor: "#F8FAFC",
    textAlignVertical: "top" as const,
  },
  reportActions: {
    flexDirection: "row" as const,
    gap: 10,
    marginTop: 16,
  },
  reportActionBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  reportActionBtnPrimary: {
    backgroundColor: "#DC2626",
  },
  reportActionBtnSecondary: {
    backgroundColor: "#F1F5F9",
  },
  reportActionBtnDisabled: {
    opacity: 0.5,
  },
  reportActionTextPrimary: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800" as const,
    letterSpacing: 0.3,
  },
  reportActionTextSecondary: {
    color: "#475569",
    fontSize: 15,
    fontWeight: "700" as const,
  },
});
