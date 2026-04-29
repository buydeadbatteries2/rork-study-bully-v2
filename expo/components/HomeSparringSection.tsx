import React, { memo, useCallback, useMemo, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  Check,
  ChevronRight,
  Copy,
  Crown,
  Flame,
  Lock,
  Shield,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useBattle } from "@/providers/BattleProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";

const AVATAR_COLORS = ["#FF6B35", "#06B6D4", "#8B5CF6", "#10B981", "#F43F5E", "#3B82F6", "#F59E0B", "#EC4899"] as const;
const SPARRING_BANNER_COLORS = ["#FF6B35", "#F59E0B", "#F97316"] as const;
const SPARRING_ID_COLORS = ["#06B6D4", "#3B82F6"] as const;
const PENDING_CARD_COLORS = ["#FEF3C7", "#FDE68A"] as const;
const CHALLENGE_BUTTON_COLORS = ["#EF4444", "#F97316"] as const;

function HomeSparringSectionComponent() {
  const { theme, mode } = useTheme();
  const { user } = useAuth();
  const battle = useBattle();
  const { playTap, playNavigate } = useButtonSound();

  const [showFriendsSection, setShowFriendsSection] = useState<boolean>(true);
  const [friendCodeInput, setFriendCodeInput] = useState<string>("");
  const [codeCopied, setCodeCopied] = useState<boolean>(false);

  const partnerSummary = useMemo(() => {
    if (battle.acceptedFriends.length === 0) {
      return "Add partners and start battling!";
    }

    return `${battle.acceptedFriends.length} partner${battle.acceptedFriends.length === 1 ? "" : "s"} ready to rumble`;
  }, [battle.acceptedFriends.length]);

  const outgoingRequestSummary = useMemo(() => {
    if (battle.outgoingRequests.length === 0) {
      return null;
    }

    return `${battle.outgoingRequests.length} request${battle.outgoingRequests.length === 1 ? "" : "s"} waiting for a reply`;
  }, [battle.outgoingRequests.length]);

  const handleCopyCode = useCallback(async () => {
    if (!battle.friendCode) {
      Alert.alert("No Code Yet", "Your Sparring Partner ID is still loading. Please try again in a moment.");
      return;
    }

    try {
      console.log("[HomeSparringSection] Copying sparring partner code");
      await Clipboard.setStringAsync(battle.friendCode);
      setCodeCopied(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setTimeout(() => {
        setCodeCopied(false);
      }, 1800);
    } catch (error) {
      console.log("[HomeSparringSection] handleCopyCode error", error);
      Alert.alert("Copy Failed", "We couldn't copy your Sparring Partner ID right now.");
    }
  }, [battle.friendCode]);

  const handleAddFriend = useCallback(async () => {
    const normalizedCode = friendCodeInput.trim().toUpperCase();

    if (!normalizedCode) {
      Alert.alert("Enter a Code", "Add a Sparring Partner code to continue.");
      return;
    }

    try {
      console.log("[HomeSparringSection] Sending friend request for code:", normalizedCode);
      await battle.addFriend(normalizedCode);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setFriendCodeInput("");
      Alert.alert("Sparring Partner Request Sent!", "Waiting for them to accept.");
    } catch (error) {
      console.log("[HomeSparringSection] handleAddFriend error", error);
      const message = error instanceof Error ? error.message : "Could not send sparring partner request.";
      Alert.alert("Error", message);
    }
  }, [battle, friendCodeInput]);

  const handleAcceptFriend = useCallback(
    async (friendshipId: string) => {
      try {
        console.log("[HomeSparringSection] Accepting sparring request:", friendshipId);
        await battle.acceptFriend(friendshipId);
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        console.log("[HomeSparringSection] handleAcceptFriend error", error);
        const message = error instanceof Error ? error.message : "Could not accept the sparring partner request.";
        Alert.alert("Error", message);
      }
    },
    [battle],
  );

  const handleRejectFriend = useCallback(
    async (friendshipId: string) => {
      try {
        console.log("[HomeSparringSection] Rejecting sparring request:", friendshipId);
        await battle.rejectFriend(friendshipId);
      } catch (error) {
        console.log("[HomeSparringSection] handleRejectFriend error", error);
        const message = error instanceof Error ? error.message : "Could not reject the sparring partner request.";
        Alert.alert("Error", message);
      }
    },
    [battle],
  );

  const handleRemoveFriend = useCallback(
    (friendshipId: string, displayName: string) => {
      Alert.alert("Remove Sparring Partner", `Remove ${displayName} from My Sparring Partners?`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            console.log("[HomeSparringSection] Removing sparring partner:", friendshipId);
            void battle.removeFriend(friendshipId).catch((error: unknown) => {
              console.log("[HomeSparringSection] handleRemoveFriend error", error);
              const message = error instanceof Error ? error.message : "Could not remove the sparring partner.";
              Alert.alert("Error", message);
            });
          },
        },
      ]);
    },
    [battle],
  );

  const handleAcceptBattle = useCallback(
    async (battleId: string) => {
      try {
        console.log("[HomeSparringSection] Accepting battle:", battleId);
        await battle.acceptBattle(battleId);
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert("Battle Accepted!", "Time to take the quiz!");
        router.push({ pathname: "/battle-play", params: { battleId } });
      } catch (error) {
        console.log("[HomeSparringSection] handleAcceptBattle error", error);
        const message = error instanceof Error ? error.message : "Could not accept this battle right now.";
        Alert.alert("Error", message);
      }
    },
    [battle],
  );

  const handleOpenBattle = useCallback((battleId: string) => {
    console.log("[HomeSparringSection] Opening active battle:", battleId);
    router.push({ pathname: "/battle-play", params: { battleId } });
  }, []);

  if (!battle.isPro) {
    return (
      <View style={styles.section} testID="homeSparringSection">
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionEyebrow, { color: theme.accent }]}>Challenge mode</Text>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>My Sparring Partners & Battles</Text>
          <Text style={[styles.sectionSubtitle, { color: theme.muted }]}>Upgrade to connect with partners, receive challenges, and battle through your quizzes.</Text>
        </View>

        <View
          style={[
            styles.lockedCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              shadowColor: theme.shadow,
            },
          ]}
          testID="homeSparringLockedCard"
        >
          <View style={[styles.lockedIconBg, { backgroundColor: theme.tint + "18" }]}>
            <Lock color={theme.tint} size={24} />
          </View>
          <View style={styles.lockedTextWrap}>
            <Text style={[styles.lockedTitle, { color: theme.text }]}>Sparring Partners are Pro only</Text>
            <Text style={[styles.lockedSubtitle, { color: theme.muted }]}>Unlock partner codes, incoming battle requests, and competitive quiz play.</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push("/(tabs)/profile")}
            activeOpacity={0.85}
            style={[styles.lockedButton, { backgroundColor: theme.accent }]}
            testID="homeSparringUpgradeButton"
          >
            <Crown color="#FFFFFF" size={16} />
            <Text style={styles.lockedButtonText}>Upgrade</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section} testID="homeSparringSection">
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionEyebrow, { color: theme.accent }]}>Challenge mode</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>My Sparring Partners & Battles</Text>
        <Text style={[styles.sectionSubtitle, { color: theme.muted }]}>Manage partners, accept incoming challenges, and jump straight into battle from Home.</Text>
      </View>

      <Pressable
        onPress={() => setShowFriendsSection((previous) => !previous)}
        style={({ pressed }) => [{ opacity: pressed ? 0.94 : 1 }]}
        testID="homeSparringBanner"
      >
        <LinearGradient colors={SPARRING_BANNER_COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sparringBannerGradient}>
          <View style={styles.sparringBannerContent}>
            <View style={styles.sparringBannerIconRow}>
              <View style={styles.sparringBannerIconBg}>
                <Swords color="#FFFFFF" size={22} />
              </View>
              <View style={styles.sparringBannerTextBlock}>
                <Text style={styles.sparringBannerTitle}>My Sparring Partners & Battles</Text>
                <Text style={styles.sparringBannerSub}>{partnerSummary}</Text>
              </View>
            </View>
            <ChevronRight
              color="#FFFFFF"
              size={18}
              style={{ transform: [{ rotate: showFriendsSection ? "90deg" : "0deg" }], opacity: 0.85 }}
            />
          </View>
          <View style={styles.sparringBannerDots}>
            <View style={[styles.sparringDot, { backgroundColor: "rgba(255,255,255,0.25)" }]} />
            <View style={[styles.sparringDot, styles.sparringDotMd, { backgroundColor: "rgba(255,255,255,0.14)" }]} />
            <View style={[styles.sparringDot, styles.sparringDotLg, { backgroundColor: "rgba(255,255,255,0.08)" }]} />
          </View>
        </LinearGradient>
      </Pressable>

      {showFriendsSection && (
        <View style={styles.sectionBody}>
          <View
            style={[
              styles.card,
              styles.idCard,
              {
                backgroundColor: mode === "dark" ? "#1A2744" : "#FFF8EE",
                borderColor: "#3B82F618",
                shadowColor: theme.shadow,
              },
            ]}
            testID="homeSparringIdCard"
          >
            <View style={styles.sparringIdBadge}>
              <LinearGradient colors={SPARRING_ID_COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sparringIdBadgeGradient}>
                <Shield color="#FFFFFF" size={16} />
              </LinearGradient>
              <View style={styles.flexOne}>
                <Text style={[styles.sparringIdLabel, { color: theme.text }]}>Your Sparring Partner ID</Text>
                <Text style={[styles.sparringIdHint, { color: theme.muted }]}>Share this code to connect with partners.</Text>
              </View>
            </View>

            {battle.friendCodeLoading ? (
              <ActivityIndicator size="small" color="#3B82F6" style={styles.loadingIndicator} />
            ) : battle.friendCodeError ? (
              <View style={styles.centeredBlock}>
                <Text style={styles.errorText}>{battle.friendCodeError}</Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() => {
                    console.log("[HomeSparringSection] Retrying friend code generation");
                    battle.refetchFriendCode();
                  }}
                  activeOpacity={0.85}
                  testID="homeSparringRetryButton"
                >
                  <Text style={styles.retryButtonText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.sparringIdCodeRow}>
                <View
                  style={[
                    styles.sparringIdCodeBox,
                    {
                      backgroundColor: mode === "dark" ? "#0F172A" : "#FFFFFF",
                      borderColor: "#3B82F620",
                    },
                  ]}
                >
                  <Text style={styles.sparringIdCodeText}>{battle.friendCode ?? "---"}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.sparringCopyBtn, { backgroundColor: codeCopied ? "#10B981" : "#3B82F6" }]}
                  onPress={() => {
                    void handleCopyCode();
                  }}
                  activeOpacity={0.85}
                  testID="homeSparringCopyButton"
                >
                  {codeCopied ? <Check color="#FFFFFF" size={16} /> : <Copy color="#FFFFFF" size={16} />}
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.sparringAddRow}>
              <TextInput
                style={[
                  styles.sparringAddInput,
                  {
                    color: theme.text,
                    backgroundColor: mode === "dark" ? "#0F172A" : "#FFFFFF",
                    borderColor: "#F59E0B40",
                  },
                ]}
                placeholder="Enter partner code (e.g. SB-ABC123)"
                placeholderTextColor={theme.muted}
                value={friendCodeInput}
                onChangeText={setFriendCodeInput}
                autoCapitalize="characters"
                autoCorrect={false}
                testID="homeSparringInput"
              />
              <TouchableOpacity
                style={[
                  styles.sparringAddBtn,
                  {
                    backgroundColor: battle.addFriendPending ? theme.muted : "#F59E0B",
                    opacity: friendCodeInput.trim() && !battle.addFriendPending ? 1 : 0.55,
                  },
                ]}
                onPress={() => {
                  void handleAddFriend();
                }}
                disabled={!friendCodeInput.trim() || battle.addFriendPending}
                activeOpacity={0.85}
                testID="homeSparringAddButton"
              >
                <UserPlus color="#FFFFFF" size={16} />
              </TouchableOpacity>
            </View>

            {!!outgoingRequestSummary && (
              <View style={[styles.outgoingPill, { backgroundColor: theme.surface2 }]}> 
                <Text style={[styles.outgoingPillText, { color: theme.muted }]}>{outgoingRequestSummary}</Text>
              </View>
            )}
          </View>

          {battle.pendingRequests.length > 0 && (
            <View style={styles.pendingCard} testID="homeSparringPendingCard">
              <LinearGradient colors={PENDING_CARD_COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.pendingGradient}>
                <View style={styles.pendingHeader}>
                  <Flame color="#D97706" size={16} />
                  <Text style={styles.pendingTitle}>Incoming Challenges!</Text>
                </View>
                {battle.pendingRequests.map((request) => (
                  <View key={request.friendshipId} style={styles.pendingRow}>
                    <View style={styles.pendingAvatar}>
                      <Text style={styles.pendingAvatarText}>{request.displayName.slice(0, 1).toUpperCase()}</Text>
                    </View>
                    <Text style={styles.pendingName} numberOfLines={1}>
                      {request.displayName}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        void handleAcceptFriend(request.friendshipId);
                      }}
                      style={styles.pendingAccept}
                      activeOpacity={0.85}
                      testID={`homeSparringAcceptFriend-${request.friendshipId}`}
                    >
                      <Check color="#FFFFFF" size={14} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        void handleRejectFriend(request.friendshipId);
                      }}
                      style={styles.pendingReject}
                      activeOpacity={0.85}
                      testID={`homeSparringRejectFriend-${request.friendshipId}`}
                    >
                      <X color="#DC2626" size={14} />
                    </TouchableOpacity>
                  </View>
                ))}
              </LinearGradient>
            </View>
          )}

          {battle.acceptedFriends.length > 0 && (
            <View
              style={[
                styles.card,
                styles.partnerListCard,
                {
                  backgroundColor: mode === "dark" ? "#1A2744" : "#F0FDF4",
                  borderColor: "#10B98118",
                  shadowColor: theme.shadow,
                },
              ]}
              testID="homeSparringPartnerList"
            >
              <View style={styles.partnerListHeader}>
                <Users color="#10B981" size={16} />
                <Text style={[styles.partnerListTitle, { color: theme.text }]}>My Sparring Partners</Text>
                <View style={styles.partnerCountBadge}>
                  <Text style={styles.partnerCountText}>{battle.acceptedFriends.length}/25</Text>
                </View>
              </View>

              {battle.acceptedFriends.map((friend, index) => {
                const avatarColor = AVATAR_COLORS[index % AVATAR_COLORS.length] ?? theme.accent;
                return (
                  <View
                    key={friend.friendshipId}
                    style={[
                      styles.partnerItem,
                      {
                        borderColor: mode === "dark" ? "rgba(255,255,255,0.08)" : "#10B98115",
                      },
                    ]}
                  >
                    <View style={[styles.partnerAvatar, { backgroundColor: avatarColor + "20" }]}>
                      <Text style={[styles.partnerAvatarText, { color: avatarColor }]}>
                        {friend.displayName.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={[styles.partnerName, { color: theme.text }]}>{friend.displayName}</Text>
                      <Text style={[styles.partnerCode, { color: theme.muted }]}>{friend.friendCode}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleRemoveFriend(friend.friendshipId, friend.displayName)}
                      style={styles.removeButton}
                      activeOpacity={0.75}
                      testID={`homeSparringRemoveFriend-${friend.friendshipId}`}
                    >
                      <Trash2 color={theme.danger} size={15} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}

          <TouchableOpacity
            onPress={() => { playNavigate(); router.push("/battle-challenge"); }}
            activeOpacity={0.88}
            style={styles.challengeButton}
            testID="homeSparringChallengeButton"
          >
            <LinearGradient colors={CHALLENGE_BUTTON_COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.challengeButtonGradient}>
              <Swords color="#FFFFFF" size={20} />
              <Text style={styles.challengeButtonText}>Challenge to Battle!</Text>
              <ChevronRight color="#FFFFFF" size={18} />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}

      {battle.battles.length > 0 && (
        <View
          style={[
            styles.card,
            styles.battleHistoryCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              shadowColor: theme.shadow,
            },
          ]}
          testID="homeBattleHistoryCard"
        >
          <View style={styles.battleHistoryHeader}>
            <Swords color={theme.danger} size={16} />
            <Text style={[styles.battleHistoryTitle, { color: theme.text }]}>Battle History</Text>
          </View>

          {battle.battles.slice(0, 5).map((battleItem) => {
            const isWinner = battleItem.winner_id === user?.userId;
            const statusColor = battleItem.status === "completed"
              ? isWinner
                ? theme.success
                : theme.danger
              : battleItem.status === "active"
                ? theme.warning
                : theme.muted;
            const statusLabel = battleItem.status === "completed"
              ? isWinner
                ? "Won"
                : "Lost"
              : battleItem.status === "active"
                ? "In Progress"
                : "Pending";

            return (
              <View key={battleItem.id} style={[styles.battleHistoryItem, { borderColor: theme.border }]}>
                <View style={[styles.battleStatusDot, { backgroundColor: statusColor }]} />
                <View style={styles.flexOne}>
                  <Text style={[styles.battleQuizTitle, { color: theme.text }]} numberOfLines={1}>
                    {battleItem.quiz_title}
                  </Text>
                  <Text style={[styles.battleQuizMeta, { color: theme.muted }]}> 
                    {battleItem.difficulty} • {statusLabel}
                    {battleItem.winner_display_name ? ` • Winner: ${battleItem.winner_display_name}` : ""}
                  </Text>
                </View>

                {battleItem.status === "pending" && battleItem.creator_id !== user?.userId && (
                  <TouchableOpacity
                    onPress={() => {
                      void handleAcceptBattle(battleItem.id);
                    }}
                    style={[styles.actionPill, { backgroundColor: theme.success }]}
                    activeOpacity={0.85}
                    testID={`homeAcceptBattle-${battleItem.id}`}
                  >
                    <Check color="#FFFFFF" size={14} />
                    <Text style={styles.actionPillText}>Accept</Text>
                  </TouchableOpacity>
                )}

                {battleItem.status === "active" && (
                  <TouchableOpacity
                    onPress={() => handleOpenBattle(battleItem.id)}
                    style={[styles.actionPill, { backgroundColor: theme.danger }]}
                    activeOpacity={0.85}
                    testID={`homePlayBattle-${battleItem.id}`}
                  >
                    <Swords color="#FFFFFF" size={14} />
                    <Text style={styles.actionPillText}>Play</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  sectionHeader: {
    marginBottom: 14,
  },
  sectionEyebrow: {
    fontSize: 12,
    fontWeight: "700" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: "800" as const,
    letterSpacing: -0.4,
  },
  sectionSubtitle: {
    fontSize: 14,
    fontWeight: "500" as const,
    marginTop: 4,
    lineHeight: 20,
  },
  lockedCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 3,
  },
  lockedIconBg: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  lockedTextWrap: {
    flex: 1,
  },
  lockedTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
  },
  lockedSubtitle: {
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 18,
    marginTop: 4,
  },
  lockedButton: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  lockedButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800" as const,
  },
  sparringBannerGradient: {
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 17,
    overflow: "hidden" as const,
    position: "relative" as const,
  },
  sparringBannerContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  sparringBannerIconRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    flex: 1,
  },
  sparringBannerIconBg: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringBannerTextBlock: {
    flex: 1,
  },
  sparringBannerTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  sparringBannerSub: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: "rgba(255,255,255,0.88)",
    marginTop: 2,
  },
  sparringBannerDots: {
    position: "absolute" as const,
    top: -10,
    right: -12,
  },
  sparringDot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    position: "absolute" as const,
    top: 0,
    right: 0,
  },
  sparringDotMd: {
    width: 62,
    height: 62,
    borderRadius: 31,
    top: -8,
    right: 20,
  },
  sparringDotLg: {
    width: 84,
    height: 84,
    borderRadius: 42,
    top: 10,
    right: 52,
  },
  sectionBody: {
    paddingTop: 14,
  },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.07,
    shadowRadius: 18,
    elevation: 2,
  },
  idCard: {
    padding: 16,
    marginBottom: 14,
  },
  sparringIdBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 14,
  },
  sparringIdBadgeGradient: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringIdLabel: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  sparringIdHint: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 1,
  },
  loadingIndicator: {
    marginVertical: 12,
  },
  centeredBlock: {
    alignItems: "center" as const,
    marginVertical: 8,
  },
  errorText: {
    color: "#EF4444",
    fontSize: 13,
    textAlign: "center" as const,
    marginBottom: 8,
  },
  retryButton: {
    backgroundColor: "#3B82F6",
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700" as const,
  },
  sparringIdCodeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 12,
  },
  sparringIdCodeBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center" as const,
  },
  sparringIdCodeText: {
    fontSize: 20,
    fontWeight: "900" as const,
    color: "#3B82F6",
    letterSpacing: 2.5,
  },
  sparringCopyBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringAddRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  sparringAddInput: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "500" as const,
  },
  sparringAddBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  outgoingPill: {
    marginTop: 12,
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  outgoingPillText: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  pendingCard: {
    borderRadius: 20,
    overflow: "hidden" as const,
    marginBottom: 14,
  },
  pendingGradient: {
    padding: 14,
  },
  pendingHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 10,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: "#92400E",
  },
  pendingRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 8,
  },
  pendingAvatar: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F59E0B",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  pendingAvatarText: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: "#FFFFFF",
  },
  pendingName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#78350F",
  },
  pendingAccept: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#10B981",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  pendingReject: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#FEE2E2",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  partnerListCard: {
    padding: 14,
    marginBottom: 14,
  },
  partnerListHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 12,
  },
  partnerListTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700" as const,
  },
  partnerCountBadge: {
    backgroundColor: "#10B981",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  partnerCountText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: "#FFFFFF",
  },
  partnerItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  partnerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  partnerAvatarText: {
    fontSize: 17,
    fontWeight: "900" as const,
  },
  partnerName: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  partnerCode: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  removeButton: {
    padding: 6,
  },
  challengeButton: {
    borderRadius: 20,
    overflow: "hidden" as const,
    marginBottom: 14,
  },
  challengeButtonGradient: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  challengeButtonText: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  battleHistoryCard: {
    padding: 14,
  },
  battleHistoryHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 12,
  },
  battleHistoryTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  battleHistoryItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  battleStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  battleQuizTitle: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  battleQuizMeta: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  actionPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionPillText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  flexOne: {
    flex: 1,
  },
});

const HomeSparringSection = memo(HomeSparringSectionComponent);

export default HomeSparringSection;
