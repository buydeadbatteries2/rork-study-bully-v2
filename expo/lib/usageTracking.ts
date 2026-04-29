import { supabase } from "@/lib/supabase";

export type UsageType = "counselor_message" | "capture" | "parent_progress_email";

export const USAGE_LIMITS = {
  counselor_message: {
    pro: { daily: 10, monthly: 310 },
    starter: { daily: 0, monthly: 0 },
  },
  capture: {
    pro: { monthly: 100 },
    starter: { monthly: 40 },
  },
  parent_progress_email: {
    pro: { daily: 1 },
    starter: { daily: 0 },
  },
} as const;

function getMonthKey(date?: Date): string {
  const d = date ?? new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getDayKey(date?: Date): string {
  const d = date ?? new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function recordUsage(userId: string, usageType: UsageType): Promise<boolean> {
  try {
    const now = new Date();
    const monthKey = getMonthKey(now);
    const dayKey = getDayKey(now);

    console.log("[usageTracking] recordUsage:", { userId, usageType, monthKey, dayKey });

    const { error } = await supabase
      .from("usage_tracking")
      .insert({
        user_id: userId,
        usage_type: usageType,
        month_key: monthKey,
        day_key: dayKey,
      });

    if (error) {
      console.log("[usageTracking] recordUsage error:", error.message, error.code);
      return false;
    }

    console.log("[usageTracking] recordUsage success");
    return true;
  } catch (e) {
    console.log("[usageTracking] recordUsage exception:", e);
    return false;
  }
}

export async function getDailyUsageCount(
  userId: string,
  usageType: UsageType,
  date?: Date,
): Promise<number> {
  try {
    const dayKey = getDayKey(date);
    console.log("[usageTracking] getDailyUsageCount:", { userId, usageType, dayKey });

    const { count, error } = await supabase
      .from("usage_tracking")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("usage_type", usageType)
      .eq("day_key", dayKey);

    if (error) {
      console.log("[usageTracking] getDailyUsageCount error:", error.message);
      return 0;
    }

    console.log("[usageTracking] getDailyUsageCount result:", count);
    return count ?? 0;
  } catch (e) {
    console.log("[usageTracking] getDailyUsageCount exception:", e);
    return 0;
  }
}

export async function getMonthlyUsageCount(
  userId: string,
  usageType: UsageType,
  date?: Date,
): Promise<number> {
  try {
    const monthKey = getMonthKey(date);
    console.log("[usageTracking] getMonthlyUsageCount:", { userId, usageType, monthKey });

    const { count, error } = await supabase
      .from("usage_tracking")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("usage_type", usageType)
      .eq("month_key", monthKey);

    if (error) {
      console.log("[usageTracking] getMonthlyUsageCount error:", error.message);
      return 0;
    }

    console.log("[usageTracking] getMonthlyUsageCount result:", count);
    return count ?? 0;
  } catch (e) {
    console.log("[usageTracking] getMonthlyUsageCount exception:", e);
    return 0;
  }
}

export async function getUserUsageSummary(
  userId: string,
): Promise<{
  counselorMessagesToday: number;
  counselorMessagesThisMonth: number;
  capturesThisMonth: number;
}> {
  try {
    const now = new Date();
    const monthKey = getMonthKey(now);
    const dayKey = getDayKey(now);

    console.log("[usageTracking] getUserUsageSummary:", { userId, monthKey, dayKey });

    const [counselorDaily, counselorMonthly, captureMonthly] = await Promise.all([
      getDailyUsageCount(userId, "counselor_message"),
      getMonthlyUsageCount(userId, "counselor_message"),
      getMonthlyUsageCount(userId, "capture"),
    ]);

    return {
      counselorMessagesToday: counselorDaily,
      counselorMessagesThisMonth: counselorMonthly,
      capturesThisMonth: captureMonthly,
    };
  } catch (e) {
    console.log("[usageTracking] getUserUsageSummary exception:", e);
    return {
      counselorMessagesToday: 0,
      counselorMessagesThisMonth: 0,
      capturesThisMonth: 0,
    };
  }
}

export async function fetchAllUsageForAdmin(): Promise<{
  userId: string;
  usageType: UsageType;
  monthKey: string;
  dayKey: string;
  count: number;
}[]> {
  try {
    console.log("[usageTracking] fetchAllUsageForAdmin: starting...");

    const monthKey = getMonthKey();

    const { data, error } = await supabase
      .from("usage_tracking")
      .select("user_id, usage_type, month_key, day_key")
      .eq("month_key", monthKey);

    if (error) {
      console.log("[usageTracking] fetchAllUsageForAdmin error:", error.message);
      return [];
    }

    const grouped = new Map<string, number>();
    (data ?? []).forEach((row: { user_id: string; usage_type: string; month_key: string; day_key: string }) => {
      const key = `${row.user_id}|${row.usage_type}|${row.month_key}`;
      grouped.set(key, (grouped.get(key) ?? 0) + 1);
    });

    const result = Array.from(grouped.entries()).map(([key, count]) => {
      const [userId, usageType, mk] = key.split("|");
      return {
        userId,
        usageType: usageType as UsageType,
        monthKey: mk,
        dayKey: "",
        count,
      };
    });

    console.log("[usageTracking] fetchAllUsageForAdmin: loaded", result.length, "usage summaries");
    return result;
  } catch (e) {
    console.log("[usageTracking] fetchAllUsageForAdmin exception:", e);
    return [];
  }
}

export async function fetchUserUsageForAdmin(userId: string): Promise<{
  counselorMessagesToday: number;
  counselorMessagesThisMonth: number;
  capturesThisMonth: number;
}> {
  return getUserUsageSummary(userId);
}
