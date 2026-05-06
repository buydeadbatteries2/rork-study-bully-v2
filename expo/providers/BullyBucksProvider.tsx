import createContextHook from "@nkzw/create-context-hook";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import {
  BULLY_BUCKS_PACKS,
  type BullyBucksPackKey,
} from "@/constants/bullyBucks";

export type BullyBucksLedgerEntry = {
  id: string;
  amount: number;
  reason: string;
  source: string | null;
  created_at: string;
};

type CreditArgs = {
  amount: number;
  reason: string;
  source?: string | null;
  idempotencyKey?: string | null;
};

type SpendArgs = {
  amount: number;
  reason: string;
  source?: string | null;
  idempotencyKey?: string | null;
};

/**
 * Fetch the current user's wallet balance.
 *
 * The wallet row is auto-created server-side (SECURITY DEFINER) by the
 * `get_bully_bucks_balance` RPC, so the frontend never needs to write to
 * `public.bully_bucks_wallets` directly. Direct frontend writes are blocked
 * by RLS and would surface as: "new row violates row-level security policy
 * for table bully_bucks_wallets".
 */
async function fetchWalletBalance(userId: string): Promise<number> {
  console.log("[BullyBucks] fetchWalletBalance for", userId);

  // Preferred path: RPC handles wallet auto-creation server-side.
  const { data: rpcData, error: rpcError } = await supabase.rpc("get_bully_bucks_balance");
  if (!rpcError) {
    const bal = typeof rpcData === "number" ? rpcData : Number(rpcData ?? 0);
    console.log("[BullyBucks] wallet balance RPC result =", bal);
    return bal;
  }
  console.log("[BullyBucks] get_bully_bucks_balance RPC error, falling back to read-only select:", rpcError.message, rpcError.code);

  // Fallback: read-only select (RLS allows SELECT). NEVER attempt insert/update
  // from the client — wallet creation must happen server-side via an RPC.
  const { data, error } = await supabase
    .from("bully_bucks_wallets")
    .select("balance")
    .eq("user_id", userId)
    .single();
  if (error) {
    const isNoRow = error.code === "PGRST116" || /0 rows/i.test(error.message ?? "");
    if (isNoRow) {
      console.log("[BullyBucks] no wallet row yet (server-side will create on first RPC); reporting 0");
      return 0;
    }
    console.log("[BullyBucks] wallet fetch error", error.message, error.code);
    throw new Error(error.message);
  }
  const bal = typeof data?.balance === "number" ? data.balance : Number(data?.balance ?? 0);
  console.log("[BullyBucks] wallet balance fallback select =", bal);
  return bal;
}

export const [BullyBucksProvider, useBullyBucks] = createContextHook(() => {
  const queryClient = useQueryClient();
  const { user, isHydrated } = useAuth();
  const { purchaseProduct, customerInfo } = useRevenueCat();
  const userId = user?.userId ?? null;
  const processedTransactionsRef = useRef<Set<string>>(new Set<string>());

  // Gate the wallet query on BOTH the hydrated auth state and a userId, so
  // we never query before the Supabase session has been restored. This is
  // what prevents the "balance briefly shows 0 on cold start" race.
  const walletReady = isHydrated && !!userId;

  const balanceQuery = useQuery<number>({
    queryKey: ["bullyBucks", "balance", userId],
    queryFn: async () => {
      if (!userId) {
        console.log("[BullyBucks] balanceQuery: no userId, aborting");
        throw new Error("no_user");
      }
      // Confirm the Supabase auth session is actually live before hitting
      // an RLS-protected table. Otherwise we'd race with auth restoration.
      const { data: sessionData } = await supabase.auth.getSession();
      const authedId = sessionData.session?.user?.id ?? null;
      console.log("[BullyBucks] authenticated user id =", authedId);
      if (!authedId) {
        throw new Error("auth_session_not_ready");
      }
      const balance = await fetchWalletBalance(authedId);
      console.log("[BullyBucks] wallet balance update ->", balance);
      return balance;
    },
    enabled: walletReady,
    staleTime: 1000 * 30,
    retry: (failureCount, err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "no_user") return false;
      // Retry a couple of times if the auth session wasn't ready yet.
      return failureCount < 3;
    },
    retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 3000),
  });

  const unlocksQuery = useQuery<string[]>({
    queryKey: ["bullyBucks", "unlocks", userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("user_character_unlocks")
        .select("character_id");
      if (error) {
        console.log("[BullyBucks] unlocks fetch error:", error.message);
        return [];
      }
      return (data ?? []).map((row) => (row as { character_id: string }).character_id);
    },
    enabled: walletReady,
    staleTime: 1000 * 60,
  });

  const refetchBalance = useCallback(async (): Promise<number> => {
    if (!userId) {
      console.log("[BullyBucks] refetchBalance: no userId, skipping");
      return queryClient.getQueryData<number>(["bullyBucks", "balance", userId]) ?? 0;
    }
    try {
      const fresh = await fetchWalletBalance(userId);
      queryClient.setQueryData(["bullyBucks", "balance", userId], fresh);
      console.log("[BullyBucks] wallet balance update (refetch) ->", fresh);
      return fresh;
    } catch (e) {
      console.log("[BullyBucks] refetchBalance failed", e);
      const result = await balanceQuery.refetch();
      return typeof result.data === "number" ? result.data : queryClient.getQueryData<number>(["bullyBucks", "balance", userId]) ?? 0;
    }
  }, [balanceQuery, queryClient, userId]);

  const creditMutation = useMutation({
    mutationFn: async (args: CreditArgs) => {
      const idempotencyKey =
        args.idempotencyKey ??
        `bb_credit_${userId ?? "anon"}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      console.log("[BullyBucks] credit", { ...args, idempotencyKey });
      // NEW signature: (p_amount, p_reason, p_source, p_idempotency_key)
      const { data, error } = await supabase.rpc("credit_bully_bucks", {
        p_amount: args.amount,
        p_reason: args.reason,
        p_source: args.source ?? null,
        p_idempotency_key: idempotencyKey,
      });
      if (error) {
        console.log("[BullyBucks] credit_bully_bucks RPC error", error.message, error.code);
        throw new Error(error.message);
      }
      const newBalance = typeof data === "number" ? data : Number(data ?? 0);
      console.log("[BullyBucks] credit_bully_bucks RPC response balance =", newBalance);
      return newBalance;
    },
    onSuccess: async (newBalance) => {
      console.log("[BullyBucks] wallet balance update (credit) ->", newBalance);
      queryClient.setQueryData(["bullyBucks", "balance", userId], newBalance);
      await refetchBalance();
    },
  });

  const inFlightSpendKeysRef = useRef<Set<string>>(new Set<string>());

  const spendMutation = useMutation({
    mutationFn: async (args: SpendArgs) => {
      const idempotencyKey =
        args.idempotencyKey ??
        `bb_spend_${userId ?? "anon"}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

      // Prevent duplicate concurrent submissions of the same idempotency key.
      if (inFlightSpendKeysRef.current.has(idempotencyKey)) {
        console.log("[BullyBucks] spend: duplicate in-flight request blocked for key", idempotencyKey);
        throw new Error("duplicate_request");
      }
      inFlightSpendKeysRef.current.add(idempotencyKey);

      const payload = {
        p_amount: args.amount,
        p_reason: args.reason,
        p_source: args.source ?? null,
        p_idempotency_key: idempotencyKey,
      } as const;
      console.log("[BullyBucks] spend_bully_bucks RPC payload", payload);
      try {
        const { data, error } = await supabase.rpc("spend_bully_bucks", payload);
        if (error) {
          console.log("[BullyBucks] spend_bully_bucks RPC error", error.message, error.code);
          if (error.message.includes("insufficient_balance")) {
            throw new Error("Not enough Bully Bucks. Buy more to continue.");
          }
          throw new Error(error.message);
        }
        const newBalance = typeof data === "number" ? data : Number(data ?? 0);
        console.log("[BullyBucks] spend_bully_bucks RPC response balance =", newBalance);
        return newBalance;
      } finally {
        inFlightSpendKeysRef.current.delete(idempotencyKey);
      }
    },
    onSuccess: async (newBalance) => {
      console.log("[BullyBucks] wallet balance update (spend) ->", newBalance);
      queryClient.setQueryData(["bullyBucks", "balance", userId], newBalance);
      await refetchBalance();
    },
  });

  const unlockCharacterMutation = useMutation({
    mutationFn: async (params: { characterId: string; characterName?: string }) => {
      const { data, error } = await supabase.rpc("unlock_bully_character", {
        p_character_id: params.characterId,
        p_character_name: params.characterName ?? null,
        p_cost: 15,
      });
      if (error) {
        if (error.message.includes("insufficient_balance")) {
          throw new Error("Not enough Bully Bucks. Buy more to continue.");
        }
        throw new Error(error.message);
      }
      const result = (data ?? {}) as { balance?: number; already_unlocked?: boolean };
      return result;
    },
    onSuccess: (result) => {
      if (typeof result.balance === "number") {
        console.log("[BullyBucks] wallet balance update (unlock) ->", result.balance);
        queryClient.setQueryData(["bullyBucks", "balance", userId], result.balance);
      }
      void queryClient.invalidateQueries({ queryKey: ["bullyBucks", "unlocks", userId] });
    },
  });

  const rewardWinnerMutation = useMutation({
    mutationFn: async (params: { winnerUserId: string; battleId: string }) => {
      const { data, error } = await supabase.rpc("reward_battle_winner", {
        p_winner_user_id: params.winnerUserId,
        p_battle_id: params.battleId,
      });
      if (error) throw new Error(error.message);
      return typeof data === "number" ? data : Number(data ?? 0);
    },
    onSuccess: (newBalance, variables) => {
      if (variables.winnerUserId === userId) {
        queryClient.setQueryData(["bullyBucks", "balance", userId], newBalance);
      }
    },
  });

  const purchasePack = useCallback(
    async (packKey: BullyBucksPackKey) => {
      const pack = BULLY_BUCKS_PACKS[packKey];
      console.log("[BullyBucks] purchasePack", packKey, pack.productId);
      await purchaseProduct(pack.productId);
      const productId = pack.productId;
      const amount = pack.amount;
      const txId = `bb_${productId}_${userId ?? "anon"}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      console.log("[BullyBucks] purchasePack fresh txId", txId, "amount", amount);
      processedTransactionsRef.current.add(txId);

      try {
        // NEW signature: (p_amount, p_reason, p_source, p_idempotency_key)
        const { data: rpcData, error: rpcError } = await supabase.rpc("credit_bully_bucks", {
          p_amount: amount,
          p_reason: "purchase",
          p_source: "iap",
          p_idempotency_key: txId,
        });
        if (rpcError) {
          console.log("[BullyBucks] credit_bully_bucks RPC error", rpcError.message, rpcError.code);
          throw new Error("Purchase failed. Please try again.");
        }
        console.log("[BullyBucks] credit_bully_bucks RPC response", rpcData);
      } catch (e) {
        processedTransactionsRef.current.delete(txId);
        if (e instanceof Error && e.message === "Purchase failed. Please try again.") throw e;
        console.log("[BullyBucks] credit RPC threw", e);
        throw new Error("Purchase failed. Please try again.");
      }

      let finalBalance: number;
      try {
        // Refresh wallet balance + global state immediately after a successful purchase.
        finalBalance = await refetchBalance();
        queryClient.setQueryData(["bullyBucks", "balance", userId], finalBalance);
        await queryClient.invalidateQueries({ queryKey: ["bullyBucks", "balance", userId] });
        console.log("[BullyBucks] post-purchase wallet balance =", finalBalance);
      } catch (e) {
        console.log("[BullyBucks] balance refetch failed", e);
        throw new Error("Balance update failed. Please refresh.");
      }
      return { creditedAmount: amount, balance: finalBalance };
    },
    [purchaseProduct, refetchBalance, userId, queryClient],
  );

  // Refresh on app foreground.
  useEffect(() => {
    if (!walletReady) return;
    const appStateRef = { current: AppState.currentState };
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && next === "active") {
        console.log("[BullyBucks] app foregrounded, refetching wallet");
        void refetchBalance();
      }
      appStateRef.current = next;
    });
    return () => {
      sub.remove();
    };
  }, [walletReady, refetchBalance]);

  // Realtime subscription so all screens stay in sync.
  useEffect(() => {
    if (!walletReady || !userId) return;
    console.log("[BullyBucks] subscribing to wallet realtime updates", userId);
    const channel = supabase
      .channel(`bully_bucks_wallets:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bully_bucks_wallets",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newRow = payload.new as { balance?: number } | null;
          if (newRow && typeof newRow.balance === "number") {
            console.log("[BullyBucks] wallet balance update (realtime) ->", newRow.balance);
            queryClient.setQueryData(["bullyBucks", "balance", userId], newRow.balance);
          }
        },
      )
      .subscribe();
    return () => {
      console.log("[BullyBucks] unsubscribing wallet realtime");
      void supabase.removeChannel(channel);
    };
  }, [walletReady, userId, queryClient]);

  useEffect(() => {
    if (!userId || !customerInfo) return;
  }, [userId, customerInfo]);

  const isCharacterUnlocked = useCallback(
    (characterId: string): boolean => {
      const list = unlocksQuery.data ?? [];
      return list.includes(characterId);
    },
    [unlocksQuery.data],
  );

  const cachedBalance = balanceQuery.data;
  const isWalletReady = walletReady && balanceQuery.isSuccess && typeof cachedBalance === "number";
  // Only fall back to 0 once we've successfully read the wallet (and the DB
  // genuinely returned 0). Until then, expose the last known cached value or
  // 0 with isLoadingBalance=true so the UI can show a placeholder.
  const balance = typeof cachedBalance === "number" ? cachedBalance : 0;
  const isLoadingBalance = !isWalletReady || balanceQuery.isLoading || balanceQuery.isFetching;

  return useMemo(
    () => ({
      balance,
      isLoadingBalance,
      isWalletReady,
      refetchBalance,
      unlocks: unlocksQuery.data ?? [],
      isCharacterUnlocked,
      purchasePack,
      isPurchasingPack: creditMutation.isPending,
      credit: creditMutation.mutateAsync,
      spend: spendMutation.mutateAsync,
      isSpending: spendMutation.isPending,
      unlockCharacter: unlockCharacterMutation.mutateAsync,
      isUnlockingCharacter: unlockCharacterMutation.isPending,
      rewardBattleWinner: rewardWinnerMutation.mutateAsync,
    }),
    [
      balance,
      isLoadingBalance,
      isWalletReady,
      refetchBalance,
      unlocksQuery.data,
      isCharacterUnlocked,
      purchasePack,
      creditMutation.isPending,
      creditMutation.mutateAsync,
      spendMutation.mutateAsync,
      spendMutation.isPending,
      unlockCharacterMutation.mutateAsync,
      unlockCharacterMutation.isPending,
      rewardWinnerMutation.mutateAsync,
    ],
  );
});
