import createContextHook from "@nkzw/create-context-hook";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import {
  BULLY_BUCKS_PACKS,
  type BullyBucksPackKey,
  getBullyBucksAmountForProductId,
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

  const refetchBalance = useCallback(async (): Promise<number> => {
    if (!userId) {
      console.log("[BullyBucks] refetchBalance: no userId, skipping");
      return queryClient.getQueryData<number>(["bullyBucks", "balance", userId]) ?? 0;
    }
    await queryClient.invalidateQueries({ queryKey: ["bullyBucks", "balance", userId] });
    const result = await balanceQuery.refetch();
    const freshBalance = typeof result.data === "number" ? result.data : Number(result.data ?? 0);
    queryClient.setQueryData(["bullyBucks", "balance", userId], freshBalance);
    console.log("[BullyBucks] refreshed balance", freshBalance);
    return freshBalance;
  }, [balanceQuery, queryClient, userId]);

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
      const info = await purchaseProduct(pack.productId);
      const transactions = (info.nonSubscriptionTransactions ?? []) as {
        productIdentifier: string;
        transactionIdentifier: string;
        purchaseDate: string;
      }[];
      const matched = [...transactions]
        .filter((tx) => getBullyBucksAmountForProductId(tx.productIdentifier) === pack.amount)
        .sort((a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime())[0];
      const productId = matched?.productIdentifier ?? pack.productId;
      const amount = getBullyBucksAmountForProductId(productId) ?? pack.amount;
      const txId = matched?.transactionIdentifier ?? `rc_${productId}_${Date.now()}`;
      console.log("[BullyBucks] purchasePack txId", txId, "amount", amount, "matched?", !!matched);
      if (processedTransactionsRef.current.has(txId)) {
        console.log("[BullyBucks] tx already processed in-memory, refetching", txId);
        const currentBalance = await refetchBalance();
        return { creditedAmount: 0, balance: currentBalance };
      }
      processedTransactionsRef.current.add(txId);
      try {
        const balanceFromRpc = await creditMutation.mutateAsync({
          amount,
          reason: "revenuecat_purchase",
          source: productId,
          idempotencyKey: txId,
        });
        console.log("[BullyBucks] purchasePack credit returned", balanceFromRpc);
        const refreshed = await refetchBalance();
        const finalBalance = Math.max(balanceFromRpc, refreshed);
        queryClient.setQueryData(["bullyBucks", "balance", userId], finalBalance);
        return { creditedAmount: amount, balance: finalBalance };
      } catch (e) {
        processedTransactionsRef.current.delete(txId);
        console.log("[BullyBucks] purchase credit failed", e);
        const currentBalance = await refetchBalance();
        throw e instanceof Error ? e : new Error(`Purchase completed, but balance refresh failed. Current balance: ${currentBalance}`);
      }
    },
    [purchaseProduct, creditMutation, refetchBalance, queryClient, userId],
  );

  const creditMutateAsync = creditMutation.mutateAsync;
  useEffect(() => {
    if (!userId || !customerInfo) return;
    const transactions = (customerInfo.nonSubscriptionTransactions ?? []) as {
      productIdentifier: string;
      transactionIdentifier: string;
      purchaseDate: string;
    }[];
    if (transactions.length === 0) return;
    let cancelled = false;
    (async () => {
      let creditedAny = false;
      for (const tx of transactions) {
        if (cancelled) return;
        const amount = getBullyBucksAmountForProductId(tx.productIdentifier);
        if (!amount) continue;
        const txId = tx.transactionIdentifier;
        if (!txId || processedTransactionsRef.current.has(txId)) continue;
        processedTransactionsRef.current.add(txId);
        console.log("[BullyBucks] auto-crediting tx", txId, "amount", amount);
        try {
          await creditMutateAsync({
            amount,
            reason: "revenuecat_purchase",
            source: tx.productIdentifier,
            idempotencyKey: txId,
          });
          creditedAny = true;
        } catch (e) {
          processedTransactionsRef.current.delete(txId);
          console.log("[BullyBucks] auto-credit failed:", e);
        }
      }
      if (creditedAny && !cancelled) {
        await refetchBalance();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, customerInfo, creditMutateAsync, refetchBalance]);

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
