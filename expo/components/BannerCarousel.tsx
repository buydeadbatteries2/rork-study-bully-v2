import React, { useCallback, useEffect, useRef, useState } from "react";
import {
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
import { Award, Crown, Diamond, Flame, Medal, Shield, Star, Trophy, X, Zap } from "lucide-react-native";

import { BannerAd } from "@/providers/DataProvider";
import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";
import { useTheme } from "@/providers/ThemeProvider";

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
  const { addReactionToAd, canReactToAd, getUserReactionCountForAd } = useData();
  const { mode } = useTheme();
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [showReactionModal, setShowReactionModal] = useState<boolean>(false);
  const [selectedAd, setSelectedAd] = useState<BannerAd | null>(null);
  const [expandedAd, setExpandedAd] = useState<BannerAd | null>(null);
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
      if (!canReactToAd(ad.id, "school")) {
        console.log("[BannerCarousel] User has reached max 3 reactions for this ad");
        setSelectedAd(ad);
        setShowReactionModal(true);
        return;
      }
      setSelectedAd(ad);
      setShowReactionModal(true);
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
  }, [user?.registeredVersion, canReactToAd]);

  const handleEmojiSelect = useCallback(async (emoji: string) => {
    if (!selectedAd) return;
    try {
      await addReactionToAd(selectedAd.id, emoji);
      setShowReactionModal(false);
      setSelectedAd(null);
    } catch (e) {
      console.log("[BannerCarousel] Error adding reaction:", e);
    }
  }, [selectedAd, addReactionToAd]);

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
        {ads.map((ad, _index) => (
          <Pressable
            key={ad.id}
            testID={`banner-ad-${ad.id}`}
            onPress={() => void handleAdPress(ad)}
            onLongPress={() => handleAdLongPress(ad)}
            delayLongPress={300}
            style={({ pressed }) => [
              styles.bannerWrapper,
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
                      {!!ad.parentApprovalName && (
                        <Text style={styles.parentApprovalText}>Approved by: {(() => {
                          const parts = ad.parentApprovalName.trim().split(/\s+/);
                          if (parts.length >= 2) {
                            return `${parts[0]} ${parts[parts.length - 1][0]}.`;
                          }
                          return parts[0];
                        })()}</Text>
                      )}
                      <View style={styles.achievementCta}>
                        <Text style={styles.ctaText}>TAP TO REACT • HOLD TO READ</Text>
                      </View>
                      {ad.reactions && ad.reactions.length > 0 && (
                        <View style={styles.reactionBar}>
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
                </LinearGradient>
              </View>
              );
            })() : (ad.targetEdition === "college" || ad.targetEdition === "careers") && ad.userProfileImage && ad.imageUrl ? (
              <View style={[styles.bannerImageContainer, { borderRadius }]}>
                <Image
                  source={{ uri: ad.imageUrl }}
                  style={[styles.bannerImage, { borderRadius }]}
                  resizeMode="cover"
                />
                <LinearGradient
                  colors={['transparent', 'rgba(0,0,0,0.65)']}
                  style={[styles.bannerOverlay, { borderRadius }]}
                />
                <View style={styles.bannerProfileRow}>
                  <View style={styles.bannerProfileImageBorder}>
                    <Image
                      source={{ uri: ad.userProfileImage }}
                      style={styles.bannerProfileImage}
                      resizeMode="cover"
                    />
                  </View>
                  {!!ad.userName && (
                    <Text style={styles.bannerProfileName}>{ad.userName}</Text>
                  )}
                </View>
              </View>
            ) : (
              <Image
                source={{ uri: ad.imageUrl }}
                style={[styles.bannerImage, { borderRadius }]}
                resizeMode="cover"
              />
            )}
          </Pressable>
        ))}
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
            {user?.registeredVersion === "school" && selectedAd && !canReactToAd(selectedAd.id, "school") ? (
              <View style={styles.reactionLimitNotice}>
                <Text style={styles.reactionLimitText}>You've reached the maximum of 3 reactions for this ad. Thank you for your support!</Text>
              </View>
            ) : (
              <>
                {user?.registeredVersion === "school" && selectedAd && (
                  <Text style={styles.reactionCountHint}>
                    {getUserReactionCountForAd(selectedAd.id)}/3 reactions used
                  </Text>
                )}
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
              </>
            )}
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
  bannerImage: {
    width: "100%",
    height: "100%",
  },
  bannerImageContainer: {
    width: "100%",
    height: "100%",
    position: "relative",
    overflow: "hidden",
  },
  bannerOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "50%",
  },
  bannerProfileRow: {
    position: "absolute",
    bottom: 12,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  bannerProfileImageBorder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    overflow: "hidden",
  },
  bannerProfileImage: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
  },
  bannerProfileName: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#FFFFFF",
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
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
});
