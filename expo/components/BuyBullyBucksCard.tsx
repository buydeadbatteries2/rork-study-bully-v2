import React, { forwardRef, useCallback, useImperativeHandle, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ChevronDown, ChevronUp, Coins, Sparkles } from "lucide-react-native";

import { useTheme } from "@/providers/ThemeProvider";
import { useBullyBucks } from "@/providers/BullyBucksProvider";
import { useData } from "@/providers/DataProvider";
import {
  BULLY_BUCKS_DISCLAIMER,
  BULLY_BUCKS_PACKS,
  BULLY_BUCKS_TAGLINE,
  type BullyBucksPackKey,
} from "@/constants/bullyBucks";

export type BuyBullyBucksCardHandle = {
  expand: () => void;
};

const PACK_KEYS: BullyBucksPackKey[] = ["pack_5", "pack_20", "pack_50"];

export const BuyBullyBucksCard = forwardRef<BuyBullyBucksCardHandle>((_props, ref) => {
  const { theme } = useTheme();
  const { balance, isLoadingBalance, purchasePack, refetchBalance } = useBullyBucks();
  const { addTransaction } = useData();
  const [collapsed, setCollapsed] = useState<boolean>(true);
  const [pendingKey, setPendingKey] = useState<BullyBucksPackKey | null>(null);

  useImperativeHandle(ref, () => ({
    expand: () => setCollapsed(false),
  }), []);

  const handleBuy = useCallback(async (key: BullyBucksPackKey) => {
    if (pendingKey) return;
    const pack = BULLY_BUCKS_PACKS[key];
    setPendingKey(key);
    try {
      console.log("[BuyBullyBucksCard] Buying", pack.label, pack.productId);
      const result = await purchasePack(key);
      try {
        await addTransaction({
          amountUsd: pack.priceUsd,
          description: `Bully Bucks Purchase — ${pack.label}`,
          bullyBucks: result.pendingAmount,
        });
      } catch (txnErr) {
        console.log("[BuyBullyBucksCard] addTransaction error", txnErr);
      }
      Alert.alert(
        "Purchase Verification Started",
        `Your ${result.pendingAmount} Bully Bucks purchase is being verified. Your balance will update after secure purchase verification. Current balance: ${result.balance}.`,
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : "Purchase failed. Please try again.";
      const lower = message.toLowerCase();
      if (lower.includes("cancelled") || lower.includes("user cancelled")) {
        return;
      }
      Alert.alert("Purchase Failed", message);
      try {
        await refetchBalance();
      } catch (refreshErr) {
        console.log("[BuyBullyBucksCard] refetch after failure error", refreshErr);
      }
    } finally {
      setPendingKey(null);
    }
  }, [pendingKey, purchasePack, refetchBalance, addTransaction]);

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      testID="buyBullyBucksCard"
    >
      <TouchableOpacity
        testID="buyBullyBucksToggle"
        style={styles.header}
        onPress={() => setCollapsed((c) => !c)}
        activeOpacity={0.85}
      >
        <View style={styles.headerLeft}>
          <View style={[styles.iconBg, { backgroundColor: theme.accent + "18" }]}>
            <Coins color={theme.accent} size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>Buy Bully Bucks</Text>
            <Text style={[styles.balance, { color: theme.muted }]}
              testID="bullyBucksBalanceLabel"
            >
              Your Balance: {isLoadingBalance ? "…" : balance} Bully Bucks
            </Text>
          </View>
        </View>
        {collapsed ? <ChevronDown color={theme.muted} size={20} /> : <ChevronUp color={theme.muted} size={20} />}
      </TouchableOpacity>

      {!collapsed && (
        <View style={styles.body}>
          <View style={[styles.taglineRow, { backgroundColor: theme.tint + "10", borderColor: theme.tint + "25" }]}>
            <Sparkles color={theme.tint} size={14} />
            <Text style={[styles.taglineText, { color: theme.text }]}>{BULLY_BUCKS_TAGLINE}</Text>
          </View>

          {PACK_KEYS.map((key) => {
            const pack = BULLY_BUCKS_PACKS[key];
            const isPending = pendingKey === key;
            const disabled = pendingKey !== null;
            return (
              <TouchableOpacity
                key={key}
                testID={`buyBullyBucks_${key}`}
                onPress={() => handleBuy(key)}
                disabled={disabled}
                activeOpacity={0.85}
                style={[
                  styles.packBtn,
                  {
                    backgroundColor: theme.accent,
                    opacity: disabled && !isPending ? 0.5 : 1,
                  },
                ]}
              >
                {isPending ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <Coins color="#FFFFFF" size={16} />
                    <Text style={styles.packBtnText}>{pack.label}</Text>
                  </>
                )}
              </TouchableOpacity>
            );
          })}

          <Text style={[styles.disclaimer, { color: theme.muted }]}>{BULLY_BUCKS_DISCLAIMER}</Text>
        </View>
      )}
    </View>
  );
});

BuyBullyBucksCard.displayName = "BuyBullyBucksCard";

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconBg: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  balance: {
    fontSize: 13,
    marginTop: 2,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 10,
  },
  taglineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 4,
  },
  taglineText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500" as const,
  },
  packBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  packBtnText: {
    color: "#FFFFFF",
    fontWeight: "700" as const,
    fontSize: 15,
  },
  disclaimer: {
    fontSize: 11,
    textAlign: "center" as const,
    marginTop: 6,
  },
});
