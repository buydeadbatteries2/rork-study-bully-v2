import { supabase } from "@/lib/supabase";

export type FriendCodeRow = {
  id: string;
  user_id: string;
  friend_code: string;
  display_name: string | null;
  created_at: string;
};

export type FriendRow = {
  id: string;
  user_id: string;
  friend_id: string;
  user_friend_code: string;
  friend_friend_code: string;
  user_display_name: string | null;
  friend_display_name: string | null;
  status: "pending" | "accepted" | "rejected" | "removed";
  created_at: string;
  updated_at: string;
};

export type BattleRow = {
  id: string;
  creator_id: string;
  creator_display_name: string | null;
  quiz_id: string;
  quiz_title: string;
  difficulty: string;
  status: "pending" | "active" | "completed" | "cancelled";
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  winner_id: string | null;
  winner_display_name: string | null;
};

export type BattleParticipantRow = {
  id: string;
  battle_id: string;
  user_id: string;
  display_name: string | null;
  status: "pending" | "accepted" | "declined" | "completed";
  score: number | null;
  total_questions: number | null;
  time_taken_seconds: number | null;
  completed_at: string | null;
  created_at: string;
};

function generateFriendCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "SB-";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function getOrCreateFriendCode(userId: string, displayName?: string): Promise<FriendCodeRow> {
  console.log("[battleQueries] getOrCreateFriendCode for:", userId);

  const { data: existing, error: selectError } = await supabase
    .from("friend_codes")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (selectError) {
    console.log("[battleQueries] getOrCreateFriendCode select error:", selectError.message, selectError.code, selectError.details);
    throw new Error(`Failed to check existing Sparring Partner ID: ${selectError.message}`);
  }

  if (existing) {
    console.log("[battleQueries] Found existing friend code:", existing.friend_code);
    return existing as FriendCodeRow;
  }

  let code = generateFriendCode();
  let attempts = 0;
  while (attempts < 10) {
    const { data: clash } = await supabase
      .from("friend_codes")
      .select("id")
      .eq("friend_code", code)
      .maybeSingle();
    if (!clash) break;
    code = generateFriendCode();
    attempts++;
  }

  const { data, error } = await supabase
    .from("friend_codes")
    .insert({ user_id: userId, friend_code: code, display_name: displayName ?? null })
    .select()
    .single();

  if (error) {
    console.log("[battleQueries] getOrCreateFriendCode insert error:", error.message, error.code, error.details);
    if (error.code === "23505") {
      console.log("[battleQueries] Duplicate detected, re-fetching existing code");
      const { data: refetched, error: refetchError } = await supabase
        .from("friend_codes")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (refetchError || !refetched) {
        throw new Error(`Failed to generate Sparring Partner ID. Please try again.`);
      }
      return refetched as FriendCodeRow;
    }
    throw new Error(`Failed to generate Sparring Partner ID: ${error.message}`);
  }
  console.log("[battleQueries] Created friend code:", data.friend_code);
  return data as FriendCodeRow;
}

export async function lookupFriendCode(code: string): Promise<FriendCodeRow | null> {
  console.log("[battleQueries] lookupFriendCode:", code);
  const { data, error } = await supabase
    .from("friend_codes")
    .select("*")
    .eq("friend_code", code.toUpperCase().trim())
    .maybeSingle();

  if (error) {
    console.log("[battleQueries] lookupFriendCode error:", error.message);
    return null;
  }
  return data as FriendCodeRow | null;
}

export const MAX_SPARRING_PARTNERS = 25;

export async function getUserGradeLevel(userId: string): Promise<{ registeredVersion: string | null; gradeLevel: string | null }> {
  console.log("[battleQueries] getUserGradeLevel for:", userId);
  const { data, error } = await supabase
    .from("profiles")
    .select("registered_version, grade_level, grade_level_override")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) {
    console.log("[battleQueries] getUserGradeLevel error:", error?.message);
    return { registeredVersion: null, gradeLevel: null };
  }
  return {
    registeredVersion: (data as Record<string, unknown>).registered_version as string | null,
    gradeLevel: ((data as Record<string, unknown>).grade_level_override as string | null) ?? ((data as Record<string, unknown>).grade_level as string | null),
  };
}

export async function countAcceptedFriends(userId: string): Promise<number> {
  console.log("[battleQueries] countAcceptedFriends for:", userId);
  const { data, error } = await supabase
    .from("friends")
    .select("id")
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`)
    .eq("status", "accepted");

  if (error) {
    console.log("[battleQueries] countAcceptedFriends error:", error.message);
    return 0;
  }
  return data?.length ?? 0;
}

export async function sendFriendRequest(
  userId: string,
  friendUserId: string,
  userCode: string,
  friendCode: string,
  userDisplayName?: string,
  friendDisplayName?: string,
): Promise<FriendRow> {
  console.log("[battleQueries] sendFriendRequest:", userId, "->", friendUserId);

  const { data: existing } = await supabase
    .from("friends")
    .select("*")
    .or(`and(user_id.eq.${userId},friend_id.eq.${friendUserId}),and(user_id.eq.${friendUserId},friend_id.eq.${userId})`)
    .maybeSingle();

  if (existing) {
    if (existing.status === "removed" || existing.status === "rejected") {
      const { data, error } = await supabase
        .from("friends")
        .update({ status: "pending", user_id: userId, friend_id: friendUserId, updated_at: new Date().toISOString() })
        .eq("id", existing.id)
        .select()
        .single();
      if (error) throw error;
      return data as FriendRow;
    }
    throw new Error("Friend request already exists");
  }

  const { data, error } = await supabase
    .from("friends")
    .insert({
      user_id: userId,
      friend_id: friendUserId,
      user_friend_code: userCode,
      friend_friend_code: friendCode,
      user_display_name: userDisplayName ?? null,
      friend_display_name: friendDisplayName ?? null,
      status: "pending",
    })
    .select()
    .single();

  if (error) {
    console.log("[battleQueries] sendFriendRequest error:", error.message);
    throw error;
  }
  return data as FriendRow;
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  console.log("[battleQueries] acceptFriendRequest:", friendshipId);
  const { error } = await supabase
    .from("friends")
    .update({ status: "accepted", updated_at: new Date().toISOString() })
    .eq("id", friendshipId);
  if (error) throw error;
}

export async function rejectFriendRequest(friendshipId: string): Promise<void> {
  console.log("[battleQueries] rejectFriendRequest:", friendshipId);
  const { error } = await supabase
    .from("friends")
    .update({ status: "rejected", updated_at: new Date().toISOString() })
    .eq("id", friendshipId);
  if (error) throw error;
}

export async function removeFriend(friendshipId: string): Promise<void> {
  console.log("[battleQueries] removeFriend:", friendshipId);
  const { error } = await supabase
    .from("friends")
    .update({ status: "removed", updated_at: new Date().toISOString() })
    .eq("id", friendshipId);
  if (error) throw error;
}

export async function fetchFriends(userId: string): Promise<FriendRow[]> {
  console.log("[battleQueries] fetchFriends for:", userId);
  const { data, error } = await supabase
    .from("friends")
    .select("*")
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`)
    .in("status", ["pending", "accepted"])
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[battleQueries] fetchFriends error:", error.message);
    return [];
  }
  return (data ?? []) as FriendRow[];
}

export async function createBattle(
  creatorId: string,
  creatorDisplayName: string,
  quizId: string,
  quizTitle: string,
  difficulty: string,
  participantIds: { userId: string; displayName: string }[],
): Promise<BattleRow> {
  console.log("[battleQueries] createBattle:", creatorId, quizId, participantIds.length, "participants");

  const { data: battle, error: battleError } = await supabase
    .from("battles")
    .insert({
      creator_id: creatorId,
      creator_display_name: creatorDisplayName,
      quiz_id: quizId,
      quiz_title: quizTitle,
      difficulty,
      status: "pending",
    })
    .select()
    .single();

  if (battleError) {
    console.log("[battleQueries] createBattle error:", battleError.message);
    throw battleError;
  }

  const participants = [
    { battle_id: battle.id, user_id: creatorId, display_name: creatorDisplayName, status: "accepted" },
    ...participantIds.map((p) => ({
      battle_id: battle.id,
      user_id: p.userId,
      display_name: p.displayName,
      status: "pending" as const,
    })),
  ];

  const { error: partError } = await supabase
    .from("battle_participants")
    .insert(participants);

  if (partError) {
    console.log("[battleQueries] createBattle participants error:", partError.message);
    throw partError;
  }

  console.log("[battleQueries] createBattle success:", battle.id);
  return battle as BattleRow;
}

export async function acceptBattle(battleId: string, userId: string): Promise<void> {
  console.log("[battleQueries] acceptBattle:", battleId, userId);
  const { error } = await supabase
    .from("battle_participants")
    .update({ status: "accepted" })
    .eq("battle_id", battleId)
    .eq("user_id", userId);
  if (error) throw error;

  const { data: pendingCount } = await supabase
    .from("battle_participants")
    .select("id", { count: "exact" })
    .eq("battle_id", battleId)
    .eq("status", "pending");

  if (!pendingCount || pendingCount.length === 0) {
    await supabase
      .from("battles")
      .update({ status: "active", started_at: new Date().toISOString() })
      .eq("id", battleId);
  }
}

export async function declineBattle(battleId: string, userId: string): Promise<void> {
  console.log("[battleQueries] declineBattle:", battleId, userId);
  const { error } = await supabase
    .from("battle_participants")
    .update({ status: "declined" })
    .eq("battle_id", battleId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function submitBattleScore(
  battleId: string,
  userId: string,
  score: number,
  totalQuestions: number,
  timeTakenSeconds: number,
): Promise<void> {
  console.log("[battleQueries] submitBattleScore:", battleId, userId, score, "/", totalQuestions);
  const { error } = await supabase
    .from("battle_participants")
    .update({
      status: "completed",
      score,
      total_questions: totalQuestions,
      time_taken_seconds: timeTakenSeconds,
      completed_at: new Date().toISOString(),
    })
    .eq("battle_id", battleId)
    .eq("user_id", userId);
  if (error) throw error;

  const { data: allParticipants } = await supabase
    .from("battle_participants")
    .select("*")
    .eq("battle_id", battleId)
    .in("status", ["accepted", "completed"]);

  const completed = (allParticipants ?? []).filter((p) => p.status === "completed");
  const total = (allParticipants ?? []).filter((p) => p.status !== "declined");

  if (completed.length === total.length && completed.length > 0) {
    let winner = completed[0];
    for (const p of completed) {
      const pScore = (p.score ?? 0) / (p.total_questions ?? 1);
      const wScore = (winner.score ?? 0) / (winner.total_questions ?? 1);
      if (pScore > wScore || (pScore === wScore && (p.time_taken_seconds ?? Infinity) < (winner.time_taken_seconds ?? Infinity))) {
        winner = p;
      }
    }
    await supabase
      .from("battles")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        winner_id: winner.user_id,
        winner_display_name: winner.display_name,
      })
      .eq("id", battleId);
    console.log("[battleQueries] Battle completed, winner:", winner.display_name);
  }
}

export async function fetchUserBattles(userId: string): Promise<BattleRow[]> {
  console.log("[battleQueries] fetchUserBattles for:", userId);
  const { data: participantRows } = await supabase
    .from("battle_participants")
    .select("battle_id")
    .eq("user_id", userId);

  if (!participantRows || participantRows.length === 0) return [];

  const battleIds = participantRows.map((p) => p.battle_id);
  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .in("id", battleIds)
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[battleQueries] fetchUserBattles error:", error.message);
    return [];
  }
  return (data ?? []) as BattleRow[];
}

export async function fetchBattleById(battleId: string): Promise<BattleRow | null> {
  console.log("[battleQueries] fetchBattleById:", battleId);
  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .eq("id", battleId)
    .maybeSingle();

  if (error) {
    console.log("[battleQueries] fetchBattleById error:", error.message);
    return null;
  }

  return (data ?? null) as BattleRow | null;
}

export async function fetchBattleParticipants(battleId: string): Promise<BattleParticipantRow[]> {
  const { data, error } = await supabase
    .from("battle_participants")
    .select("*")
    .eq("battle_id", battleId)
    .order("score", { ascending: false });

  if (error) {
    console.log("[battleQueries] fetchBattleParticipants error:", error.message);
    return [];
  }
  return (data ?? []) as BattleParticipantRow[];
}

export async function fetchRecentCompletedBattles(limit = 20): Promise<BattleRow[]> {
  console.log("[battleQueries] fetchRecentCompletedBattles limit:", limit);
  const activeSince = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .eq("status", "completed")
    .gte("completed_at", activeSince)
    .order("completed_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.log("[battleQueries] fetchRecentCompletedBattles error:", error.message);
    return [];
  }
  return (data ?? []) as BattleRow[];
}

export async function fetchAllBattlesAdmin(): Promise<BattleRow[]> {
  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    console.log("[battleQueries] fetchAllBattlesAdmin error:", error.message);
    return [];
  }
  return (data ?? []) as BattleRow[];
}

export async function fetchAllFriendsAdmin(): Promise<FriendRow[]> {
  const { data, error } = await supabase
    .from("friends")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    console.log("[battleQueries] fetchAllFriendsAdmin error:", error.message);
    return [];
  }
  return (data ?? []) as FriendRow[];
}
