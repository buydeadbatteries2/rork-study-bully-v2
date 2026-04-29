import createContextHook from "@nkzw/create-context-hook";
import { useCallback, useEffect, useMemo, useRef } from "react";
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

export const [BullyBucksProvider, useBullyBucks] = createContextHook(() => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { purchaseProduct, customerInfo } = useRevenueCat();
  const userId = user?.userId ?? null;
  const processedTransactionsRef = useRef<Set<string>>(new Set<string>());

  const balanceQuery = useQuery<number>({
    queryKey: ["bullyBucks", "balance", userId],
    queryFn: async () => {
      if (!userId) return 0;
      const { data, error } = await supabase.rpc("get_bully_bucks_balance");
      if (error) {
        console.log("[BullyBucks] get_balance error:", error.message);
        throw new Error(error.message);
      }
      return typeof data === "number" ? data : Number(data ?? 0);
    },
    enabled: !!userId,
    staleTime: 1000 * 30,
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
    enabled: !!userId,
    staleTime: 1000 * 60,
  });

  const fetchWalletBalance = useCallback(async (): Promise<number> => {
    if (!userId) return 0;
    const { data, error } = await supabase
      .from("bully_bucks_wallets")
      .select("balance")
      .eq("user_id", userId)
      .single();
    if (error) {
      console.log("[BullyBucks] fetchWalletBalance error", error.message);
      throw new Error(error.message);
    }
    const bal = typeof data?.balance === "number" ? data.balance : Number(data?.balance ?? 0);
    console.log("[BullyBucks] fetchWalletBalance ->", bal);
    return bal;
  }, [userId]);

  const refetchBalance = useCallback(async (): Promise<number> => {
    if (!userId) {
      console.log("[BullyBucks] refetchBalance: no userId, skipping");
      return queryClient.getQueryData<number>(["bullyBucks", "balance", userId]) ?? 0;
    }
    try {
      const freshBalance = await fetchWalletBalance();
      queryClient.setQueryData(["bullyBucks", "balance", userId], freshBalance);
      console.log("[BullyBucks] refreshed balance", freshBalance);
      return freshBalance;
    } catch (e) {
      console.log("[BullyBucks] refetchBalance failed, falling back to RPC", e);
      await queryClient.invalidateQueries({ queryKey: ["bullyBucks", "balance", userId] });
      const result = await balanceQuery.refetch();
      const freshBalance = typeof result.data === "number" ? result.data : Number(result.data ?? 0);
      queryClient.setQueryData(["bullyBucks", "balance", userId], freshBalance);
      return freshBalance;
    }
  }, [balanceQuery, queryClient, userId, fetchWalletBalance]);

  const creditMutation = useMutation({
    mutationFn: async (args: CreditArgs) => {
      console.log("[BullyBucks] credit", args);
      const { data, error } = await supabase.rpc("credit_bully_bucks", {
        p_amount: args.amount,
        p_reason: args.reason,
        p_source: args.source ?? null,
        p_idempotency_key: args.idempotencyKey ?? null,
      });
      if (error) {
        console.log("[BullyBucks] credit RPC error", error.message);
        throw new Error(error.message);
      }
      const newBalance = typeof data === "number" ? data : Number(data ?? 0);
      console.log("[BullyBucks] credit RPC returned balance", newBalance);
      return newBalance;
    },
    onSuccess: (newBalance) => {
      console.log("[BullyBucks] credit success, setting balance", newBalance);
      queryClient.setQueryData(["bullyBucks", "balance", userId], newBalance);
      void queryClient.invalidateQueries({ queryKey: ["bullyBucks", "balance", userId] });
    },
  });

  const spendMutation = useMutation({
    mutationFn: async (args: SpendArgs) => {
      console.log("[BullyBucks] spend", args);
      const { data, error } = await supabase.rpc("spend_bully_bucks", {
        p_amount: args.amount,
        p_reason: args.reason,
        p_source: args.source ?? null,
        p_idempotency_key: args.idempotencyKey ?? null,
      });
      if (error) {
        if (error.message.includes("insufficient_balance")) {
          throw new Error("Not enough Bully Bucks. Buy more to continue.");
        }
        throw new Error(error.message);
      }
      return typeof data === "number" ? data : Number(data ?? 0);
    },
    onSuccess: (newBalance) => {
      queryClient.setQueryData(["bullyBucks", "balance", userId], newBalance);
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
        const { error: rpcError } = await supabase.rpc("credit_bully_bucks", {
          p_amount: amount,
          p_idempotency_key: txId,
          p_reason: "purchase",
          p_source: "iap",
        });
        if (rpcError) {
          console.log("[BullyBucks] credit_bully_bucks RPC error", rpcError.message);
          throw new Error("Purchase failed. Please try again.");
        }
      } catch (e) {
        processedTransactionsRef.current.delete(txId);
        if (e instanceof Error && e.message === "Purchase failed. Please try again.") throw e;
        console.log("[BullyBucks] credit RPC threw", e);
        throw new Error("Purchase failed. Please try again.");
      }

      let finalBalance: number;
      try {
        finalBalance = await fetchWalletBalance();
      } catch (e) {
        console.log("[BullyBucks] balance fetch failed", e);
        throw new Error("Balance update failed. Please refresh.");
      }

      queryClient.setQueryData(["bullyBucks", "balance", userId], finalBalance);
      void queryClient.invalidateQueries({ queryKey: ["bullyBucks", "balance", userId] });
      return { creditedAmount: amount, balance: finalBalance };
    },
    [purchaseProduct, fetchWalletBalance, queryClient, userId],
  );

  useEffect(() => {
    if (!userId || !customerInfo) return;
  }, [userId, customerInfo]);

  useEffect(() => {
    if (!userId) return;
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
            console.log("[BullyBucks] realtime balance update", newRow.balance);
            queryClient.setQueryData(["bullyBucks", "balance", userId], newRow.balance);
          }
        },
      )
      .subscribe();
    return () => {
      console.log("[BullyBucks] unsubscribing wallet realtime");
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  const isCharacterUnlocked = useCallback(
    (characterId: string): boolean => {
      const list = unlocksQuery.data ?? [];
      return list.includes(characterId);
    },
    [unlocksQuery.data],
  );

  return useMemo(
    () => ({
      balance: balanceQuery.data ?? 0,
      isLoadingBalance: balanceQuery.isLoading,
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
      balanceQuery.data,
      balanceQuery.isLoading,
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
