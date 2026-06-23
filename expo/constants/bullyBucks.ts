import { Platform } from "react-native";

export type BullyBucksPackKey = "pack_5" | "pack_20" | "pack_50";

export const BULLY_BUCKS_PRICES = {
  ad_per_day_school: 5,
  ad_per_day_college_careers: 7,
  battle_entry: 1,
  battle_win_reward: 1,
  ad_purchase_gift: 1,
  character_unlock: 15,
} as const;

export type BullyBucksAdEdition = "school" | "college" | "careers" | "adult" | null | undefined;

export function getAdBullyBucksPricePerDay(edition: BullyBucksAdEdition): number {
  return edition === "school" ? BULLY_BUCKS_PRICES.ad_per_day_school : BULLY_BUCKS_PRICES.ad_per_day_college_careers;
}

export const BULLY_BUCKS_TAGLINE =
  "Bully Bucks unlock boosts, features, ads, and more.";
export const BULLY_BUCKS_DISCLAIMER =
  "Bully Bucks have no cash value and are non-transferable.";

type BullyBucksProductConfig = {
  test: string;
  ios: string;
  android?: string;
};

function resolveProductId(config: BullyBucksProductConfig): string {
  if (__DEV__ || Platform.OS === "web") {
    return config.test;
  }
  if (Platform.OS === "android") {
    return config.android ?? config.ios;
  }
  return config.ios;
}

export const BULLY_BUCKS_PACKS: Record<
  BullyBucksPackKey,
  { amount: number; productId: string; label: string; testId: string; iosId: string; priceUsd: number }
> = {
  pack_5: {
    amount: 5,
    label: "5 Bully Bucks",
    testId: "5_bucks_test",
    iosId: "5_bully_bucks",
    productId: resolveProductId({ test: "5_bucks_test", ios: "5_bully_bucks" }),
    priceUsd: 0.99,
  },
  pack_20: {
    amount: 20,
    label: "20 Bully Bucks",
    testId: "20_bucks_test",
    iosId: "20_bully_bucks",
    productId: resolveProductId({ test: "20_bucks_test", ios: "20_bully_bucks" }),
    priceUsd: 2.99,
  },
  pack_50: {
    amount: 50,
    label: "50 Bully Bucks",
    testId: "50_bucks_test",
    iosId: "50_bully_bucks",
    productId: resolveProductId({ test: "50_bucks_test", ios: "50_bully_bucks" }),
    priceUsd: 4.99,
  },
};

export function getBullyBucksAmountForProductId(productId: string | null | undefined): number | null {
  if (!productId) return null;
  const id = productId.trim();
  for (const pack of Object.values(BULLY_BUCKS_PACKS)) {
    if (id === pack.testId || id === pack.iosId || id === pack.productId) {
      return pack.amount;
    }
  }
  return null;
}

export function isBullyBucksProductId(productId: string | null | undefined): boolean {
  return getBullyBucksAmountForProductId(productId) !== null;
}
