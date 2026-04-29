import React, { useState, useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import {
  Swords,
  Users,
  Check,
  ChevronRight,
  Crown,
  Lock,
  Zap,
  Clock,
} from "lucide-react-native";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";
import { useAuth } from "@/providers/AuthProvider";
import { useData, type Quiz } from "@/providers/DataProvider";
import { useBattle } from "@/providers/BattleProvider";
import { useBullyBucks } from "@/providers/BullyBucksProvider";
import { BULLY_BUCKS_PRICES } from "@/constants/bullyBucks";
import type { BattleParticipantRow, BattleRow } from "@/lib/battleQueries";

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) {
    return "--";
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

function getStatusMeta(battle: BattleRow, currentUserId: string | null, theme: Record<string, string>) {
  if (battle.status === "completed") {
    if (battle.winner_id === currentUserId) {
      return { label: "Win", color: theme.success };
    }

    return { label: "Loss", color: theme.danger };
  }

  if (battle.status === "active") {
    return { label: "Active", color: theme.warning };
  }

  if (battle.status === "pending") {
    return { label: "Pending", color: theme.accent };
  }

  return { label: "Closed", color: theme.muted };
}

export default function BattleChallengeScreen() {
  const { theme, mode } = useTheme();
  const { user } = useAuth();
  const { quizzes, addTransaction } = useData();
  const {
    isPro,
    acceptedFriends,
    battles,
    battlesLoading,
    createBattle,
    createBattlePending,
    acceptBattle,
    getBattleParticipants,
  } = useBattle();
  const insets = useSafeAreaInsets();
  const { balance: bullyBucksBalance, spend: spendBullyBucks } = useBullyBucks();

  const { playTap, playSelect, playSuccess, playNavigate } = useButtonSound();
  const currentUserId = user?.userId ?? null;
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);
  const [selectedFriends, setSelectedFriends] = useState<Set<string>>(new Set());
  const [isBattleActivityExpanded, setIsBattleActivityExpanded] = useState<boolean>(false);
  const [isBattleHistoryExpanded, setIsBattleHistoryExpanded] = useState<boolean>(false);

  const gradientColors = useMemo(
    () =>
      mode === "dark"
        ? (["#0F172A", "#1E293B", "#0F172A"] as const)
        : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const),
    [mode],
  );

  const battleActivityBorderColors = useMemo(
    () =>
      mode === "dark"
        ? (["#FB7185", "#F59E0B", "#F97316"] as const)
        : (["#F97316", "#F59E0B", "#EC4899"] as const),
    [mode],
  );

  const battleHistoryBorderColors = useMemo(
    () =>
      mode === "dark"
        ? (["#2DD4BF", "#38BDF8", "#818CF8"] as const)
        : (["#14B8A6", "#38BDF8", "#6366F1"] as const),
    [mode],
  );

  const sectionInnerBorderColor = mode === "dark" ? "rgba(15, 23, 42, 0.92)" : "rgba(255, 255, 255, 0.9)";

  const trackedBattleIds = useMemo(() => battles.slice(0, 8).map((battle) => battle.id), [battles]);

  const battleParticipantsQuery = useQuery({
    queryKey: ["battleChallengeParticipants", trackedBattleIds],
    queryFn: async () => {
      console.log("[BattleChallenge] Fetching participant details for battles:", trackedBattleIds);
      const entries = await Promise.all(
        trackedBattleIds.map(async (battleId) => {
          const participants = await getBattleParticipants(battleId);
          return [battleId, participants] as const;
        }),
      );

      return Object.fromEntries(entries) as Record<string, BattleParticipantRow[]>;
    },
    enabled: isPro && trackedBattleIds.length > 0,
    staleTime: 1000 * 60,
  });

  const participantsByBattle = useMemo(() => {
    return battleParticipantsQuery.data ?? {};
  }, [battleParticipantsQuery.data]);

  const battleStats = useMemo(() => {
    const completedBattles = battles.filter((battle) => battle.status === "completed");
    const wins = completedBattles.filter((battle) => battle.winner_id === currentUserId).length;
    const losses = completedBattles.filter((battle) => battle.winner_id && battle.winner_id !== currentUserId).length;
    const active = battles.filter((battle) => battle.status === "active").length;
    const pending = battles.filter((battle) => battle.status === "pending").length;
    return { wins, losses, active, pending };
  }, [battles, currentUserId]);

  const activityBattles = useMemo(() => {
    return battles.filter((battle) => battle.status !== "completed");
  }, [battles]);

  const battleHistory = useMemo(() => {
    return battles.filter((battle) => battle.status === "completed");
  }, [battles]);

  const toggleFriend = useCallback((friendId: string) => {
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    setSelectedFriends((previous) => {
      const next = new Set(previous);
      if (next.has(friendId)) {
        next.delete(friendId);
      } else {
        next.add(friendId);
      }
      return next;
    });
  }, []);

  const handleStartBattle = useCallback(async () => {
    if (!selectedQuiz || selectedFriends.size === 0) {
      return;
    }

    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    if (bullyBucksBalance < BULLY_BUCKS_PRICES.battle_entry) {
      Alert.alert(
        "Not enough Bully Bucks",
        `Not enough Bully Bucks. Buy more to continue. Each battle costs ${BULLY_BUCKS_PRICES.battle_entry} Bully Buck.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Buy Bully Bucks", onPress: () => router.push("/(tabs)/profile") },
        ],
      );
      return;
    }

    let didSpend = false;
    try {
      const participants = acceptedFriends
        .filter((friend) => selectedFriends.has(friend.userId))
        .map((friend) => ({ userId: friend.userId, displayName: friend.displayName }));

      console.log("[BattleChallenge] Creating battle", {
        quizId: selectedQuiz.id,
        participants: participants.map((participant) => participant.userId),
        questionCount: selectedQuiz.questions.length,
      });

      const battleId = `battle_${currentUserId ?? "anon"}_${Date.now()}`;
      await spendBullyBucks({
        amount: BULLY_BUCKS_PRICES.battle_entry,
        reason: "battle_entry",
        source: battleId,
        idempotencyKey: `battle_entry_${battleId}`,
      });
      didSpend = true;
      try {
        await addTransaction({
          amountUsd: 0,
          description: `Battle Challenge — ${selectedQuiz.title}`,
          bullyBucks: -BULLY_BUCKS_PRICES.battle_entry,
        });
      } catch (txnErr) {
        console.log("[BattleChallenge] addTransaction (create) error", txnErr);
      }

      await createBattle({
        quizId: selectedQuiz.id,
        quizTitle: selectedQuiz.title,
        difficulty: selectedQuiz.difficulty,
        quizSnapshot: selectedQuiz,
        participants,
      });

      Alert.alert(
        "Battle Created! ⚔️",
        `Challenge sent to ${participants.length} sparring partner${participants.length > 1 ? "s" : ""}! They'll need to accept before the battle begins.`,
        [{ text: "Let's Go!", onPress: () => safeBack() }],
      );
    } catch (error) {
      console.log("[BattleChallenge] Create battle error, didSpend:", didSpend, error);
      const message = error instanceof Error ? error.message : "Failed to create battle";
      Alert.alert("Error", message);
    }
  }, [selectedQuiz, selectedFriends, acceptedFriends, createBattle, bullyBucksBalance, spendBullyBucks, currentUserId, addTransaction]);

  const handleOpenBattle = useCallback((battleId: string) => {
    console.log("[BattleChallenge] Opening battle:", battleId);
    router.push({ pathname: "/battle-play", params: { battleId } });
  }, []);

  const handleAcceptBattle = useCallback(async (battleId: string) => {
    if (bullyBucksBalance < BULLY_BUCKS_PRICES.battle_entry) {
      Alert.alert(
        "Not enough Bully Bucks",
        `Not enough Bully Bucks. Buy more to continue. Each battle costs ${BULLY_BUCKS_PRICES.battle_entry} Bully Buck.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Buy Bully Bucks", onPress: () => router.push("/(tabs)/profile") },
        ],
      );
      return;
    }
    try {
      console.log("[BattleChallenge] Accepting battle:", battleId);
      await spendBullyBucks({
        amount: BULLY_BUCKS_PRICES.battle_entry,
        reason: "battle_entry",
        source: battleId,
        idempotencyKey: `battle_entry_${battleId}`,
      });
      try {
        await addTransaction({
          amountUsd: 0,
          description: "Battle Accepted",
          bullyBucks: -BULLY_BUCKS_PRICES.battle_entry,
        });
      } catch (txnErr) {
        console.log("[BattleChallenge] addTransaction (accept) error", txnErr);
      }
      await acceptBattle(battleId);
      if (Platform.OS !== "web") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      router.push({ pathname: "/battle-play", params: { battleId } });
    } catch (error) {
      console.log("[BattleChallenge] Accept battle error:", error);
      const message = error instanceof Error ? error.message : "Could not accept this battle right now.";
      Alert.alert("Error", message);
    }
  }, [acceptBattle, bullyBucksBalance, spendBullyBucks, currentUserId, addTransaction]);

  const renderBattleItem = useCallback((battle: BattleRow) => {
    const participants = participantsByBattle[battle.id] ?? [];
    const myParticipant = participants.find((participant) => participant.user_id === currentUserId) ?? null;
    const opponents = participants
      .filter((participant) => participant.user_id !== currentUserId)
      .map((participant) => participant.display_name ?? "Unknown");
    const opponentLabel = opponents.length > 0
      ? opponents.join(", ")
      : battle.creator_id === currentUserId
        ? "Waiting for challengers"
        : (battle.creator_display_name ?? "Unknown");
    const scoreLabel = myParticipant?.score !== null && myParticipant?.score !== undefined && myParticipant.total_questions
      ? `${myParticipant.score}/${myParticipant.total_questions}`
      : myParticipant?.status === "accepted"
        ? "Ready"
        : myParticipant?.status === "pending"
          ? "Waiting"
          : "--";
    const accuracyLabel = myParticipant?.score !== null && myParticipant?.score !== undefined && myParticipant.total_questions
      ? `${Math.round((myParticipant.score / Math.max(myParticipant.total_questions, 1)) * 100)}%`
      : "--";
    const participantCount = participants.length > 0
      ? participants.filter((participant) => participant.status !== "declined").length
      : null;
    const statusMeta = getStatusMeta(battle, currentUserId, theme);
    const showAcceptButton = battle.status === "pending" && battle.creator_id !== currentUserId;
    const showPlayButton = battle.status === "active";

    return (
      <View key={battle.id} style={[styles.historyItem, { borderColor: theme.border }]} testID={`battleHistoryItem-${battle.id}`}>
        <View style={styles.historyItemTopRow}>
          <View style={[styles.statusBadge, { backgroundColor: statusMeta.color + "18" }]}> 
            <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>{statusMeta.label}</Text>
          </View>
          <Text style={[styles.historyDifficulty, { color: theme.muted }]}>{battle.difficulty.toUpperCase()}</Text>
        </View>

        <Text style={[styles.historyQuizTitle, { color: theme.text }]} numberOfLines={2}>{battle.quiz_title}</Text>
        <Text style={[styles.historyOpponentText, { color: theme.muted }]} numberOfLines={2}>vs {opponentLabel}</Text>

        <View style={styles.metaGrid}>
          <View style={[styles.metaChip, { backgroundColor: theme.surface2 ?? theme.surface, borderColor: theme.border }]}> 
            <Text style={[styles.metaChipLabel, { color: theme.muted }]}>Score</Text>
            <Text style={[styles.metaChipValue, { color: theme.text }]}>{scoreLabel}</Text>
          </View>
          <View style={[styles.metaChip, { backgroundColor: theme.surface2 ?? theme.surface, borderColor: theme.border }]}> 
            <Text style={[styles.metaChipLabel, { color: theme.muted }]}>Accuracy</Text>
            <Text style={[styles.metaChipValue, { color: theme.text }]}>{accuracyLabel}</Text>
          </View>
          <View style={[styles.metaChip, { backgroundColor: theme.surface2 ?? theme.surface, borderColor: theme.border }]}> 
            <Text style={[styles.metaChipLabel, { color: theme.muted }]}>Time</Text>
            <Text style={[styles.metaChipValue, { color: theme.text }]}>{formatDuration(myParticipant?.time_taken_seconds)}</Text>
          </View>
          <View style={[styles.metaChip, { backgroundColor: theme.surface2 ?? theme.surface, borderColor: theme.border }]}> 
            <Text style={[styles.metaChipLabel, { color: theme.muted }]}>Players</Text>
            <Text style={[styles.metaChipValue, { color: theme.text }]}>{participantCount ?? "--"}</Text>
          </View>
        </View>

        <View style={styles.historyFooter}>
          <View style={styles.historyFooterLeft}>
            <Users color={theme.muted} size={14} />
            <Text style={[styles.historyFooterText, { color: theme.muted }]} numberOfLines={1}>
              {battle.winner_display_name ? `Winner: ${battle.winner_display_name}` : battle.status === "active" ? "Battle in progress" : "Challenge waiting"}
            </Text>
          </View>

          {showAcceptButton ? (
            <TouchableOpacity
              style={[styles.inlineActionButton, { backgroundColor: theme.success }]}
              onPress={() => void handleAcceptBattle(battle.id)}
              activeOpacity={0.85}
              testID={`battleAcceptButton-${battle.id}`}
            >
              <Check color="#FFFFFF" size={14} />
              <Text style={styles.inlineActionButtonText}>Accept & Play</Text>
            </TouchableOpacity>
          ) : null}

          {showPlayButton ? (
            <TouchableOpacity
              style={[styles.inlineActionButton, { backgroundColor: theme.danger }]}
              onPress={() => handleOpenBattle(battle.id)}
              activeOpacity={0.85}
              testID={`battlePlayButton-${battle.id}`}
            >
              <Clock color="#FFFFFF" size={14} />
              <Text style={styles.inlineActionButtonText}>Play</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }, [currentUserId, handleAcceptBattle, handleOpenBattle, participantsByBattle, theme]);

  if (!isPro) {
    return (
      <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}> 
        <Stack.Screen options={{ title: "Quiz Battles", headerShown: true }} />
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
        <View style={styles.lockedContainer}>
          <View style={[styles.lockedCard, { backgroundColor: theme.surface, borderColor: theme.border }]}> 
            <View style={[styles.lockedIconBg, { backgroundColor: theme.accent + "15" }]}> 
              <Lock color={theme.accent} size={36} />
            </View>
            <Text style={[styles.lockedTitle, { color: theme.text }]}>Pro Feature</Text>
            <Text style={[styles.lockedDesc, { color: theme.muted }]}> 
              Quiz Battles are available for Pro subscribers only. Upgrade to challenge your sparring partners!
            </Text>
            <TouchableOpacity
              style={[styles.upgradeBtn, { backgroundColor: theme.accent }]}
              onPress={() => router.push("/(tabs)/profile")}
              activeOpacity={0.8}
              testID="battleChallengeUpgradeButton"
            >
              <Crown color="#FFFFFF" size={18} />
              <Text style={styles.upgradeBtnText}>Upgrade to Pro</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}> 
      <Stack.Screen options={{ title: "Create Battle ⚔️", headerShown: true }} />
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroSection}>
          <View style={[styles.heroBg, { backgroundColor: theme.danger + "12" }]}> 
            <Swords color={theme.danger} size={32} />
          </View>
          <Text style={[styles.heroTitle, { color: theme.text }]}>Challenge Sparring Partners</Text>
          <Text style={[styles.heroSub, { color: theme.muted }]}>Pick a quiz, send the challenge, and keep tabs on every battle.</Text>
        </View>

        <Text style={[styles.sectionLabel, { color: theme.muted }]}>SELECT QUIZ</Text>
        {quizzes.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}> 
            <Zap color={theme.muted} size={24} />
            <Text style={[styles.emptyText, { color: theme.muted }]}>Create a quiz first to start battling.</Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quizScroll}>
            {quizzes.map((quiz) => {
              const isSelected = selectedQuiz?.id === quiz.id;
              const difficultyColor =
                quiz.difficulty === "easy"
                  ? theme.success
                  : quiz.difficulty === "hard"
                    ? theme.danger
                    : theme.warning;
              return (
                <Pressable
                  key={quiz.id}
                  onPress={() => {
                    setSelectedQuiz(quiz);
                    if (Platform.OS !== "web") {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    }
                  }}
                  style={[
                    styles.quizChip,
                    {
                      backgroundColor: isSelected ? difficultyColor + "20" : theme.surface,
                      borderColor: isSelected ? difficultyColor : theme.border,
                    },
                  ]}
                  testID={`battleQuizChip-${quiz.id}`}
                >
                  {isSelected && <Check color={difficultyColor} size={14} />}
                  <Text
                    style={[styles.quizChipText, { color: isSelected ? difficultyColor : theme.text }]}
                    numberOfLines={1}
                  >
                    {quiz.title}
                  </Text>
                  <View style={[styles.quizDiffDot, { backgroundColor: difficultyColor }]} />
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {!!selectedQuiz && (
          <View style={[styles.selectedQuizCard, { backgroundColor: theme.surface, borderColor: theme.border }]} testID="battleSelectedQuizCard">
            <View style={styles.selectedQuizInfo}>
              <Text style={[styles.selectedQuizTitle, { color: theme.text }]}>{selectedQuiz.title}</Text>
              <Text style={[styles.selectedQuizMeta, { color: theme.muted }]}> 
                {selectedQuiz.questions.length} questions • {selectedQuiz.difficulty}
              </Text>
            </View>
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: theme.muted, marginTop: 24 }]}>SELECT SPARRING PARTNERS</Text>
        {acceptedFriends.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}> 
            <Users color={theme.muted} size={24} />
            <Text style={[styles.emptyText, { color: theme.muted }]}>Add sparring partners first using Partner IDs on the Counselor page.</Text>
          </View>
        ) : (
          acceptedFriends.map((friend) => {
            const isSelected = selectedFriends.has(friend.userId);
            return (
              <TouchableOpacity
                key={friend.userId}
                style={[
                  styles.friendRow,
                  {
                    backgroundColor: isSelected ? theme.accent + "12" : theme.surface,
                    borderColor: isSelected ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => toggleFriend(friend.userId)}
                activeOpacity={0.7}
                testID={`battleFriendRow-${friend.userId}`}
              >
                <View style={[styles.friendAvatar, { backgroundColor: theme.tint + "20" }]}> 
                  <Text style={[styles.friendAvatarText, { color: theme.tint }]}> 
                    {(friend.displayName ?? "?")[0].toUpperCase()}
                  </Text>
                </View>
                <View style={styles.friendInfo}>
                  <Text style={[styles.friendName, { color: theme.text }]}>{friend.displayName}</Text>
                  <Text style={[styles.friendCode, { color: theme.muted }]}>{friend.friendCode}</Text>
                </View>
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: isSelected ? theme.accent : "transparent",
                      borderColor: isSelected ? theme.accent : theme.border,
                    },
                  ]}
                >
                  {isSelected && <Check color="#FFFFFF" size={14} />}
                </View>
              </TouchableOpacity>
            );
          })
        )}

        <View style={styles.statsGrid} testID="battleStatsGrid">
          {[
            { label: "Wins", value: battleStats.wins.toString(), color: theme.success },
            { label: "Losses", value: battleStats.losses.toString(), color: theme.danger },
            { label: "Active", value: battleStats.active.toString(), color: theme.warning },
            { label: "Pending", value: battleStats.pending.toString(), color: theme.accent },
          ].map((card) => (
            <View
              key={card.label}
              style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
              testID={`battleStat-${card.label}`}
            >
              <Text style={[styles.statValue, { color: card.color }]}>{card.value}</Text>
              <Text style={[styles.statLabel, { color: theme.muted }]}>{card.label}</Text>
            </View>
          ))}
        </View>

        <LinearGradient
          colors={battleActivityBorderColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.sectionGradientBorder}
        >
          <View
            style={[
              styles.historyCard,
              styles.sectionCardInner,
              { backgroundColor: theme.surface, borderColor: sectionInnerBorderColor },
            ]}
            testID="battleActivityCard"
          >
            <TouchableOpacity
              style={styles.collapsibleHeaderButton}
              onPress={() => setIsBattleActivityExpanded((previous) => !previous)}
              activeOpacity={0.8}
              testID="battleActivityToggle"
            >
              <View style={styles.collapsibleHeaderContent}>
                <Text style={[styles.historyTitle, { color: theme.text }]}>Battle Activity</Text>
                <Text style={[styles.historySubtitle, { color: theme.muted }]}>See what is active, pending, or ready to play.</Text>
              </View>
              <View style={styles.collapsibleHeaderRight}>
                {battleParticipantsQuery.isLoading || battlesLoading ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : null}
                <View style={[styles.sectionCountBadge, { backgroundColor: theme.accent + "15" }]}> 
                  <Text style={[styles.sectionCountText, { color: theme.accent }]}>{activityBattles.length}</Text>
                </View>
                <View style={isBattleActivityExpanded ? styles.collapseIconExpanded : null}>
                  <ChevronRight color={theme.muted} size={18} />
                </View>
              </View>
            </TouchableOpacity>

            {isBattleActivityExpanded ? (
              <View style={styles.sectionBody}>
                {activityBattles.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Zap color={theme.muted} size={24} />
                    <Text style={[styles.emptyText, { color: theme.muted }]}>No active or pending battles yet.</Text>
                  </View>
                ) : (
                  activityBattles.slice(0, 6).map((battle) => renderBattleItem(battle))
                )}
              </View>
            ) : null}
          </View>
        </LinearGradient>

        <LinearGradient
          colors={battleHistoryBorderColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.sectionGradientBorder}
        >
          <View
            style={[
              styles.historyCard,
              styles.sectionCardInner,
              { backgroundColor: theme.surface, borderColor: sectionInnerBorderColor },
            ]}
            testID="battleHistoryDetailCard"
          >
            <TouchableOpacity
              style={styles.collapsibleHeaderButton}
              onPress={() => setIsBattleHistoryExpanded((previous) => !previous)}
              activeOpacity={0.8}
              testID="battleHistoryToggle"
            >
              <View style={styles.collapsibleHeaderContent}>
                <Text style={[styles.historyTitle, { color: theme.text }]}>Battle History</Text>
                <Text style={[styles.historySubtitle, { color: theme.muted }]}>Review completed battles, results, and winners.</Text>
              </View>
              <View style={styles.collapsibleHeaderRight}>
                {battleParticipantsQuery.isLoading || battlesLoading ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : null}
                <View style={[styles.sectionCountBadge, { backgroundColor: theme.success + "15" }]}> 
                  <Text style={[styles.sectionCountText, { color: theme.success }]}>{battleHistory.length}</Text>
                </View>
                <View style={isBattleHistoryExpanded ? styles.collapseIconExpanded : null}>
                  <ChevronRight color={theme.muted} size={18} />
                </View>
              </View>
            </TouchableOpacity>

            {isBattleHistoryExpanded ? (
              <View style={styles.sectionBody}>
                {battleHistory.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Zap color={theme.muted} size={24} />
                    <Text style={[styles.emptyText, { color: theme.muted }]}>Completed battles will show up here.</Text>
                  </View>
                ) : (
                  battleHistory.slice(0, 6).map((battle) => renderBattleItem(battle))
                )}
              </View>
            ) : null}
          </View>
        </LinearGradient>

        <View style={{ height: 120 }} />
      </ScrollView>

      {selectedQuiz && selectedFriends.size > 0 && (
        <View style={[styles.bottomBar, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom + 12, 36) }]}>
          <TouchableOpacity
            style={[styles.startBtn, { backgroundColor: theme.danger, opacity: createBattlePending ? 0.6 : 1 }]}
            onPress={() => void handleStartBattle()}
            disabled={createBattlePending}
            activeOpacity={0.8}
            testID="battleStartButton"
          >
            <Swords color="#FFFFFF" size={20} />
            <Text style={styles.startBtnText}>
              {createBattlePending ? "Sending..." : `Battle ${selectedFriends.size} Sparring Partner${selectedFriends.size > 1 ? "s" : ""}`}
            </Text>
            <ChevronRight color="#FFFFFF" size={18} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 100 },
  heroSection: { alignItems: "center", marginBottom: 24 },
  heroBg: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  heroTitle: { fontSize: 24, fontWeight: "800" as const, letterSpacing: -0.5, textAlign: "center" },
  heroSub: { fontSize: 14, fontWeight: "500" as const, marginTop: 4, textAlign: "center", lineHeight: 20 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 18 },
  statCard: { width: "48%", borderRadius: 16, borderWidth: 1, paddingVertical: 16, paddingHorizontal: 14 },
  statValue: { fontSize: 24, fontWeight: "800" as const },
  statLabel: { fontSize: 13, fontWeight: "600" as const, marginTop: 4 },
  sectionGradientBorder: {
    borderRadius: 22,
    padding: 1.5,
    marginBottom: 24,
  },
  historyCard: { borderRadius: 20, padding: 16 },
  sectionCardInner: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  historyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  collapsibleHeaderButton: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  collapsibleHeaderContent: { flex: 1 },
  collapsibleHeaderRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  collapseIconExpanded: { transform: [{ rotate: "90deg" }] },
  sectionCountBadge: { minWidth: 28, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  sectionCountText: { fontSize: 12, fontWeight: "800" as const },
  sectionBody: { marginTop: 14 },
  historyTitle: { fontSize: 18, fontWeight: "800" as const },
  historySubtitle: { fontSize: 13, fontWeight: "500" as const, marginTop: 4, lineHeight: 18 },
  historyItem: { borderWidth: 1, borderRadius: 18, padding: 14, marginBottom: 12 },
  historyItemTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  statusBadgeText: { fontSize: 11, fontWeight: "800" as const, letterSpacing: 0.5, textTransform: "uppercase" },
  historyDifficulty: { fontSize: 11, fontWeight: "700" as const, letterSpacing: 0.8 },
  historyQuizTitle: { fontSize: 16, fontWeight: "800" as const, lineHeight: 22 },
  historyOpponentText: { fontSize: 13, fontWeight: "500" as const, marginTop: 4, lineHeight: 18 },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  metaChip: { width: "48%", borderRadius: 14, borderWidth: 1, padding: 12 },
  metaChipLabel: { fontSize: 11, fontWeight: "700" as const, textTransform: "uppercase", letterSpacing: 0.5 },
  metaChipValue: { fontSize: 15, fontWeight: "800" as const, marginTop: 4 },
  historyFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14, gap: 10 },
  historyFooterLeft: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  historyFooterText: { fontSize: 12, fontWeight: "600" as const, flex: 1 },
  inlineActionButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  inlineActionButtonText: { fontSize: 12, fontWeight: "800" as const, color: "#FFFFFF" },
  sectionLabel: { fontSize: 12, fontWeight: "700" as const, letterSpacing: 0.8, marginBottom: 10 },
  quizScroll: { marginBottom: 12 },
  quizChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    marginRight: 10,
  },
  quizChipText: { fontSize: 13, fontWeight: "600" as const, maxWidth: 160 },
  quizDiffDot: { width: 6, height: 6, borderRadius: 3 },
  selectedQuizCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 4 },
  selectedQuizInfo: {},
  selectedQuizTitle: { fontSize: 16, fontWeight: "700" as const },
  selectedQuizMeta: { fontSize: 13, fontWeight: "500" as const, marginTop: 4 },
  emptyCard: { borderRadius: 14, borderWidth: 1, padding: 24, alignItems: "center", gap: 10 },
  emptyState: { paddingVertical: 20, alignItems: "center", gap: 10 },
  emptyText: { fontSize: 14, fontWeight: "500" as const, textAlign: "center", lineHeight: 20 },
  friendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
    marginBottom: 10,
  },
  friendAvatar: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  friendAvatarText: { fontSize: 18, fontWeight: "800" as const },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 15, fontWeight: "700" as const },
  friendCode: { fontSize: 12, fontWeight: "500" as const, marginTop: 2 },
  checkbox: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  bottomBar: { position: "absolute", bottom: 0, left: 0, right: 0, padding: 20, borderTopWidth: 1 },
  startBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 16, paddingVertical: 16 },
  startBtnText: { fontSize: 17, fontWeight: "800" as const, color: "#FFFFFF" },
  lockedContainer: { flex: 1, justifyContent: "center", padding: 20 },
  lockedCard: { borderRadius: 24, borderWidth: 1, padding: 32, alignItems: "center" },
  lockedIconBg: { width: 80, height: 80, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  lockedTitle: { fontSize: 22, fontWeight: "800" as const, marginBottom: 12, textAlign: "center" },
  lockedDesc: { fontSize: 15, fontWeight: "500" as const, textAlign: "center", lineHeight: 22, marginBottom: 24 },
  upgradeBtn: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 14, paddingVertical: 16, paddingHorizontal: 28 },
  upgradeBtnText: { fontSize: 16, fontWeight: "700" as const, color: "#FFFFFF" },
});
