import createContextHook from "@nkzw/create-context-hook";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/providers/AuthProvider";
import { useData, type Quiz } from "@/providers/DataProvider";
import { useSubscriptionAccess } from "@/hooks/useSubscriptionAccess";
import { encodeBattleQuizPayload } from "@/lib/battleQuiz";
import { trpcClient } from "@/lib/trpc";
import {
  getOrCreateFriendCode,
  lookupFriendCode,
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  removeFriend,
  fetchFriends,
  createBattle,
  acceptBattle,
  declineBattle,
  submitBattleScore,
  fetchUserBattles,
  fetchBattleById,
  fetchBattleParticipants,
  fetchRecentCompletedBattles,
  getUserGradeLevel,
  countAcceptedFriends,
  MAX_SPARRING_PARTNERS,
  type FriendCodeRow,
  type BattleRow,
  type BattleParticipantRow,
} from "@/lib/battleQueries";

export type Friend = {
  id: string;
  friendshipId: string;
  userId: string;
  displayName: string;
  friendCode: string;
  status: "pending" | "accepted" | "rejected" | "removed";
  isIncoming: boolean;
};

export type Battle = BattleRow & {
  participants?: BattleParticipantRow[];
};

export const [BattleProvider, useBattle] = createContextHook(() => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const currentUserId = user?.userId ?? null;
  const { isProActive, hasFreeAccess } = useSubscriptionAccess();
  const isPro = isProActive || hasFreeAccess;

  const [friendCode, setFriendCode] = useState<FriendCodeRow | null>(null);

  const friendCodeQuery = useQuery({
    queryKey: ["friendCode", currentUserId],
    queryFn: async () => {
      if (!currentUserId) return null;
      console.log("[BattleProvider] Fetching friend code for:", currentUserId);
      const code = await getOrCreateFriendCode(currentUserId, user?.displayName);
      return code;
    },
    enabled: !!currentUserId && isPro,
    staleTime: 1000 * 60 * 30,
    retry: 2,
    retryDelay: 1000,
  });

  useEffect(() => {
    if (friendCodeQuery.data) {
      setFriendCode(friendCodeQuery.data);
    }
  }, [friendCodeQuery.data]);

  const friendsQuery = useQuery({
    queryKey: ["friends", currentUserId],
    queryFn: async () => {
      if (!currentUserId) return [];
      return fetchFriends(currentUserId);
    },
    enabled: !!currentUserId && isPro,
    staleTime: 1000 * 60 * 2,
  });

  const friends = useMemo((): Friend[] => {
    if (!friendsQuery.data || !currentUserId) return [];
    return friendsQuery.data.map((row) => {
      const isIncoming = row.friend_id === currentUserId;
      return {
        id: isIncoming ? row.user_id : row.friend_id,
        friendshipId: row.id,
        userId: isIncoming ? row.user_id : row.friend_id,
        displayName: isIncoming
          ? (row.user_display_name ?? "Unknown")
          : (row.friend_display_name ?? "Unknown"),
        friendCode: isIncoming ? row.user_friend_code : row.friend_friend_code,
        status: row.status,
        isIncoming,
      };
    });
  }, [friendsQuery.data, currentUserId]);

  const acceptedFriends = useMemo(
    () => friends.filter((f) => f.status === "accepted"),
    [friends],
  );

  const pendingRequests = useMemo(
    () => friends.filter((f) => f.status === "pending" && f.isIncoming),
    [friends],
  );

  const outgoingRequests = useMemo(
    () => friends.filter((f) => f.status === "pending" && !f.isIncoming),
    [friends],
  );

  const addFriendMutation = useMutation({
    mutationFn: async (code: string) => {
      if (!currentUserId || !friendCode) throw new Error("Not ready");
      const target = await lookupFriendCode(code);
      if (!target) throw new Error("Sparring Partner code not found");
      if (target.user_id === currentUserId) throw new Error("You can't add yourself");

      const currentCount = await countAcceptedFriends(currentUserId);
      if (currentCount >= MAX_SPARRING_PARTNERS) {
        throw new Error(`You've reached the maximum of ${MAX_SPARRING_PARTNERS} Sparring Partners.`);
      }
      const targetCount = await countAcceptedFriends(target.user_id);
      if (targetCount >= MAX_SPARRING_PARTNERS) {
        throw new Error("This user has reached their maximum Sparring Partners limit.");
      }

      const userVersion = user?.registeredVersion;
      if (userVersion) {
        const myGrade = await getUserGradeLevel(currentUserId);
        const theirGrade = await getUserGradeLevel(target.user_id);
        console.log("[BattleProvider] Edition check - mine:", myGrade, "theirs:", theirGrade);
        const editionLabels: Record<string, string> = { school: "School Age", college: "College Years", careers: "Careers" };
        if (theirGrade.registeredVersion && theirGrade.registeredVersion !== userVersion) {
          throw new Error(`Sparring Partners must be from the same edition. You are on ${editionLabels[userVersion] ?? userVersion} and they are on ${editionLabels[theirGrade.registeredVersion] ?? theirGrade.registeredVersion}.`);
        }
        if (userVersion === "school" && myGrade.gradeLevel && theirGrade.gradeLevel && myGrade.gradeLevel !== theirGrade.gradeLevel) {
          const gradeLabels: Record<string, string> = { elementary: "Elementary", middle: "Middle School", high: "High School" };
          throw new Error(`Sparring Partners must be in the same grade level. You are ${gradeLabels[myGrade.gradeLevel] ?? myGrade.gradeLevel} and they are ${gradeLabels[theirGrade.gradeLevel] ?? theirGrade.gradeLevel}.`);
        }
      }

      const row = await sendFriendRequest(
        currentUserId,
        target.user_id,
        friendCode.friend_code,
        target.friend_code,
        user?.displayName,
        target.display_name ?? undefined,
      );
      const senderName = user?.displayName ?? "Someone";
      try {
        console.log("[BattleProvider] Sending sparring request push to:", target.user_id);
        await trpcClient.pushNotifications.sendToUser.mutate({
          userId: target.user_id,
          title: "New Sparring Partner Request",
          body: `${senderName} wants to be your sparring partner.`,
          data: { type: "sparring_request", friendshipId: row.id, fromUserId: currentUserId },
        });
      } catch (e) {
        console.log("[BattleProvider] sparring request push error:", e);
      }
      return row;
    },
    onSuccess: () => {
      console.log("[BattleProvider] Friend request sent");
      void queryClient.invalidateQueries({ queryKey: ["friends", currentUserId] });
    },
  });

  const acceptFriendMutation = useMutation({
    mutationFn: async (friendshipId: string) => {
      if (!currentUserId) throw new Error("Not logged in");
      const currentCount = await countAcceptedFriends(currentUserId);
      if (currentCount >= MAX_SPARRING_PARTNERS) {
        throw new Error(`You've reached the maximum of ${MAX_SPARRING_PARTNERS} Sparring Partners.`);
      }

      const friendRow = friends.find((f) => f.friendshipId === friendshipId);
      const userVersion = user?.registeredVersion;
      if (friendRow && userVersion) {
        const myGrade = await getUserGradeLevel(currentUserId);
        const theirGrade = await getUserGradeLevel(friendRow.userId);
        console.log("[BattleProvider] Accept edition check - mine:", myGrade, "theirs:", theirGrade);
        const editionLabels: Record<string, string> = { school: "School Age", college: "College Years", careers: "Careers" };
        if (theirGrade.registeredVersion && theirGrade.registeredVersion !== userVersion) {
          throw new Error(`Sparring Partners must be from the same edition. You are on ${editionLabels[userVersion] ?? userVersion} and they are on ${editionLabels[theirGrade.registeredVersion] ?? theirGrade.registeredVersion}.`);
        }
        if (userVersion === "school" && myGrade.gradeLevel && theirGrade.gradeLevel && myGrade.gradeLevel !== theirGrade.gradeLevel) {
          const gradeLabels: Record<string, string> = { elementary: "Elementary", middle: "Middle School", high: "High School" };
          throw new Error(`Sparring Partners must be in the same grade level. You are ${gradeLabels[myGrade.gradeLevel] ?? myGrade.gradeLevel} and they are ${gradeLabels[theirGrade.gradeLevel] ?? theirGrade.gradeLevel}.`);
        }
      }

      await acceptFriendRequest(friendshipId);

      if (friendRow) {
        const accepterName = user?.displayName ?? "Your sparring partner";
        try {
          console.log("[BattleProvider] Sending sparring accept push to:", friendRow.userId);
          await trpcClient.pushNotifications.sendToUser.mutate({
            userId: friendRow.userId,
            title: "Sparring Partner Accepted",
            body: `${accepterName} accepted your sparring partner request. Time to battle!`,
            data: { type: "sparring_accepted", friendshipId, fromUserId: currentUserId },
          });
        } catch (e) {
          console.log("[BattleProvider] sparring accept push error:", e);
        }
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["friends", currentUserId] });
    },
  });

  const rejectFriendMutation = useMutation({
    mutationFn: async (friendshipId: string) => {
      await rejectFriendRequest(friendshipId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["friends", currentUserId] });
    },
  });

  const removeFriendMutation = useMutation({
    mutationFn: async (friendshipId: string) => {
      await removeFriend(friendshipId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["friends", currentUserId] });
    },
  });

  const battlesQuery = useQuery({
    queryKey: ["battles", currentUserId],
    queryFn: async () => {
      if (!currentUserId) return [];
      return fetchUserBattles(currentUserId);
    },
    enabled: !!currentUserId && isPro,
    staleTime: 1000 * 60 * 1,
  });

  const recentBattlesQuery = useQuery({
    queryKey: ["recentBattles"],
    queryFn: () => fetchRecentCompletedBattles(30),
    enabled: isPro,
    staleTime: 1000 * 60 * 2,
  });

  const createBattleMutation = useMutation({
    mutationFn: async (params: {
      quizId: string;
      quizTitle: string;
      difficulty: string;
      quizSnapshot: Quiz;
      participants: { userId: string; displayName: string }[];
    }) => {
      if (!currentUserId) throw new Error("Not logged in");
      if (!isPro) throw new Error("Pro subscription required to create battles");
      const encodedQuizPayload = encodeBattleQuizPayload({
        id: params.quizSnapshot.id,
        title: params.quizSnapshot.title,
        difficulty: params.quizSnapshot.difficulty,
        questions: params.quizSnapshot.questions,
        questionsPerQuiz: params.quizSnapshot.questionsPerQuiz,
        createdAt: params.quizSnapshot.createdAt,
      });
      console.log("[BattleProvider] createBattle encoded quiz payload length:", encodedQuizPayload.length);
      const battle = await createBattle(
        currentUserId,
        user?.displayName ?? "Unknown",
        encodedQuizPayload,
        params.quizTitle,
        params.difficulty,
        params.participants,
      );
      const challengerName = user?.displayName ?? "A sparring partner";
      await Promise.all(
        params.participants.map(async (p) => {
          try {
            console.log("[BattleProvider] Sending battle invite push to:", p.userId);
            await trpcClient.pushNotifications.sendToUser.mutate({
              userId: p.userId,
              title: "New Battle Challenge",
              body: `${challengerName} challenged you to ${params.quizTitle}. Tap to accept!`,
              data: { type: "battle_created", battleId: battle.id, fromUserId: currentUserId },
            });
          } catch (e) {
            console.log("[BattleProvider] battle invite push error:", e);
          }
        }),
      );
      return battle;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["battles", currentUserId] });
    },
  });

  const acceptBattleMutation = useMutation({
    mutationFn: async (battleId: string) => {
      if (!currentUserId) throw new Error("Not logged in");
      await acceptBattle(battleId, currentUserId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["battles", currentUserId] });
    },
  });

  const declineBattleMutation = useMutation({
    mutationFn: async (battleId: string) => {
      if (!currentUserId) throw new Error("Not logged in");
      await declineBattle(battleId, currentUserId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["battles", currentUserId] });
    },
  });

  const submitScoreMutation = useMutation({
    mutationFn: async (params: {
      battleId: string;
      score: number;
      totalQuestions: number;
      timeTakenSeconds: number;
    }) => {
      if (!currentUserId) throw new Error("Not logged in");
      await submitBattleScore(
        params.battleId,
        currentUserId,
        params.score,
        params.totalQuestions,
        params.timeTakenSeconds,
      );
      try {
        const battle = await fetchBattleById(params.battleId);
        if (battle && battle.status === "completed") {
          const participants = await fetchBattleParticipants(params.battleId);
          const winnerName = battle.winner_display_name ?? "A sparring partner";
          const targets = participants.filter((p) => p.user_id !== currentUserId && p.status !== "declined");
          await Promise.all(
            targets.map(async (p) => {
              const isWinner = battle.winner_id === p.user_id;
              const title = isWinner ? "You Won the Battle!" : "Battle Results In";
              const body = isWinner
                ? `You won ${battle.quiz_title}! Open the app to see the final scores.`
                : `${winnerName} won ${battle.quiz_title}. Tap to see how you stacked up.`;
              try {
                console.log("[BattleProvider] Sending battle result push to:", p.user_id, "winner:", isWinner);
                await trpcClient.pushNotifications.sendToUser.mutate({
                  userId: p.user_id,
                  title,
                  body,
                  data: { type: "battle_completed", battleId: battle.id, winnerId: battle.winner_id },
                });
              } catch (e) {
                console.log("[BattleProvider] battle result push error:", e);
              }
            }),
          );
        }
      } catch (e) {
        console.log("[BattleProvider] post-submit notification error:", e);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["battles", currentUserId] });
      void queryClient.invalidateQueries({ queryKey: ["recentBattles"] });
    },
  });

  const getBattleParticipants = useCallback(async (battleId: string) => {
    return fetchBattleParticipants(battleId);
  }, []);

  const refreshBattles = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["battles", currentUserId] });
    void queryClient.invalidateQueries({ queryKey: ["recentBattles"] });
  }, [queryClient, currentUserId]);

  const refreshFriends = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["friends", currentUserId] });
  }, [queryClient, currentUserId]);

  const refetchFriendCode = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["friendCode", currentUserId] });
  }, [queryClient, currentUserId]);

  return useMemo(() => ({
    isPro,
    friendCode: friendCode?.friend_code ?? null,
    friendCodeLoading: friendCodeQuery.isLoading,
    friendCodeError: friendCodeQuery.error ? (friendCodeQuery.error instanceof Error ? friendCodeQuery.error.message : "Failed to generate Sparring Partner ID") : null,
    refetchFriendCode,
    friends,
    acceptedFriends,
    pendingRequests,
    outgoingRequests,
    friendsLoading: friendsQuery.isLoading,
    addFriend: addFriendMutation.mutateAsync,
    addFriendPending: addFriendMutation.isPending,
    addFriendError: addFriendMutation.error,
    acceptFriend: acceptFriendMutation.mutateAsync,
    rejectFriend: rejectFriendMutation.mutateAsync,
    removeFriend: removeFriendMutation.mutateAsync,
    battles: (battlesQuery.data ?? []) as BattleRow[],
    battlesLoading: battlesQuery.isLoading,
    recentBattles: (recentBattlesQuery.data ?? []) as BattleRow[],
    recentBattlesLoading: recentBattlesQuery.isLoading,
    createBattle: createBattleMutation.mutateAsync,
    createBattlePending: createBattleMutation.isPending,
    acceptBattle: acceptBattleMutation.mutateAsync,
    declineBattle: declineBattleMutation.mutateAsync,
    submitScore: submitScoreMutation.mutateAsync,
    submitScorePending: submitScoreMutation.isPending,
    getBattleParticipants,
    refreshBattles,
    refreshFriends,
  }), [
    isPro,
    friendCode?.friend_code,
    friendCodeQuery.isLoading,
    friendCodeQuery.error,
    refetchFriendCode,
    friends,
    acceptedFriends,
    pendingRequests,
    outgoingRequests,
    friendsQuery.isLoading,
    addFriendMutation.mutateAsync,
    addFriendMutation.isPending,
    addFriendMutation.error,
    acceptFriendMutation.mutateAsync,
    rejectFriendMutation.mutateAsync,
    removeFriendMutation.mutateAsync,
    battlesQuery.data,
    battlesQuery.isLoading,
    recentBattlesQuery.data,
    recentBattlesQuery.isLoading,
    createBattleMutation.mutateAsync,
    createBattleMutation.isPending,
    acceptBattleMutation.mutateAsync,
    declineBattleMutation.mutateAsync,
    submitScoreMutation.mutateAsync,
    submitScoreMutation.isPending,
    getBattleParticipants,
    refreshBattles,
    refreshFriends,
  ]);
});
