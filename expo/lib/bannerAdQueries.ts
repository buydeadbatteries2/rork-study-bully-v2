import { getBannerAdTodayKeys } from "@/lib/bannerAdStatus";
import { supabase } from "@/lib/supabase";
import "react-native-get-random-values";
import { v4 as uuidv4 } from "uuid";

export type BannerAdRow = {
  id: string;
  user_id: string;
  image_url: string;
  link_url: string;
  scheduled_date: string;
  created_at: string;
  status: "pending" | "active" | "completed";
  target_grade_level: string | null;
  target_edition: string | null;
  achievement_text: string | null;
  user_profile_image: string | null;
  user_name: string | null;
  parent_approval_name: string | null;
  bully_bucks_cost?: number | null;
  is_active?: boolean | null;
  moderation_status?: string | null;
};

export type BannerAdReactionRow = {
  id: string;
  ad_id: string;
  emoji: string;
  count: number;
  created_at: string;
};

export async function syncBannerAdStatusesForTodayWindow(date: Date = new Date()): Promise<number> {
  const todayKeys = getBannerAdTodayKeys(date);
  let totalUpdated = 0;

  for (const todayKey of todayKeys) {
    totalUpdated += await syncBannerAdStatuses(todayKey);
  }

  console.log("[bannerAdQueries] syncBannerAdStatusesForTodayWindow todayKeys:", todayKeys, "totalUpdated:", totalUpdated);
  return totalUpdated;
}

export async function fetchAllBannerAds(): Promise<BannerAdRow[]> {
  console.log("[bannerAdQueries] fetchAllBannerAds");
  const { data, error } = await supabase
    .from("banner_ads")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchAllBannerAds error:", error);
    throw error;
  }
  return data ?? [];
}

export async function fetchBannerAdsByDate(date: string): Promise<BannerAdRow[]> {
  console.log("[bannerAdQueries] fetchBannerAdsByDate", date);
  const { data, error } = await supabase
    .from("banner_ads")
    .select("*")
    .eq("scheduled_date", date)
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchBannerAdsByDate error:", error);
    throw error;
  }
  return data ?? [];
}

export async function fetchTodayActiveAds(date: string): Promise<BannerAdRow[]> {
  console.log("[bannerAdQueries] fetchTodayActiveAds for date:", date);
  const { data, error } = await supabase
    .from("banner_ads")
    .select("*")
    .eq("scheduled_date", date)
    .eq("status", "active")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchTodayActiveAds error:", error);
    console.log("[bannerAdQueries] error code:", error.code, "message:", error.message, "hint:", error.hint);
    throw error;
  }
  console.log("[bannerAdQueries] fetchTodayActiveAds returned", data?.length ?? 0, "ads");
  return data ?? [];
}

export async function fetchTodayAllAds(dates: string[]): Promise<BannerAdRow[]> {
  console.log("[bannerAdQueries] fetchTodayAllAds for dates:", dates);
  const uniqueDates = [...new Set(dates)];
  const { data, error } = await supabase
    .from("banner_ads")
    .select("*")
    .in("scheduled_date", uniqueDates)
    .in("status", ["active", "pending"])
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchTodayAllAds error:", error);
    console.log("[bannerAdQueries] error code:", error.code, "message:", error.message, "hint:", error.hint);
    throw error;
  }
  console.log("[bannerAdQueries] fetchTodayAllAds returned", data?.length ?? 0, "ads");
  if (data && data.length > 0) {
    console.log("[bannerAdQueries] fetchTodayAllAds sample:", data.slice(0, 3).map(r => ({ id: r.id, status: r.status, scheduled_date: r.scheduled_date, target_edition: r.target_edition })));
  }
  return data ?? [];
}

export async function fetchBannerAdsByUser(userId: string): Promise<BannerAdRow[]> {
  console.log("[bannerAdQueries] fetchBannerAdsByUser", userId);
  const { data, error } = await supabase
    .from("banner_ads")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchBannerAdsByUser error:", error);
    throw error;
  }
  return data ?? [];
}

export async function fetchAdCountForDate(date: string): Promise<number> {
  console.log("[bannerAdQueries] fetchAdCountForDate", date);
  const { count, error } = await supabase
    .from("banner_ads")
    .select("*", { count: "exact", head: true })
    .eq("scheduled_date", date);

  if (error) {
    console.log("[bannerAdQueries] fetchAdCountForDate error:", error);
    throw error;
  }
  return count ?? 0;
}

export async function insertBannerAd(ad: {
  user_id: string;
  image_url: string;
  link_url: string;
  scheduled_date: string;
  status: string;
  target_grade_level?: string;
  target_edition?: string;
  achievement_text?: string;
  user_profile_image?: string;
  user_name?: string;
  parent_approval_name?: string;
  bully_bucks_cost?: number;
}): Promise<BannerAdRow> {
  const cleanAd: Record<string, unknown> = {
    id: uuidv4(),
    user_id: ad.user_id,
    image_url: ad.image_url || "",
    link_url: ad.link_url || "",
    scheduled_date: ad.scheduled_date,
    status: ad.status,
    target_grade_level: ad.target_grade_level ?? null,
    target_edition: ad.target_edition ?? null,
    achievement_text: ad.achievement_text ?? null,
    user_profile_image: ad.user_profile_image ?? null,
    user_name: ad.user_name ?? null,
    parent_approval_name: ad.parent_approval_name ?? null,
    bully_bucks_cost: ad.bully_bucks_cost ?? 0,
  };

  console.log("[bannerAdQueries] insertBannerAd payload:", JSON.stringify(cleanAd));
  const { data, error } = await supabase
    .from("banner_ads")
    .insert(cleanAd)
    .select()
    .single();

  if (error) {
    console.log("[bannerAdQueries] insertBannerAd error code:", error.code, "message:", error.message, "details:", error.details, "hint:", error.hint);
    throw new Error(`Failed to save ad: ${error.message}`);
  }
  if (!data) {
    console.log("[bannerAdQueries] insertBannerAd returned no data");
    throw new Error("Failed to save ad: no data returned");
  }
  return data;
}

export async function fetchReactionsForAd(adId: string): Promise<BannerAdReactionRow[]> {
  console.log("[bannerAdQueries] fetchReactionsForAd", adId);
  const { data, error } = await supabase
    .from("banner_ad_reactions")
    .select("*")
    .eq("ad_id", adId)
    .order("count", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchReactionsForAd error:", error);
    throw error;
  }
  return data ?? [];
}

export async function fetchReactionsForAds(adIds: string[]): Promise<BannerAdReactionRow[]> {
  if (adIds.length === 0) return [];
  console.log("[bannerAdQueries] fetchReactionsForAds", adIds.length, "ads");
  const { data, error } = await supabase
    .from("banner_ad_reactions")
    .select("*")
    .in("ad_id", adIds)
    .order("count", { ascending: false });

  if (error) {
    console.log("[bannerAdQueries] fetchReactionsForAds error:", error);
    throw error;
  }
  return data ?? [];
}

export async function updateBannerAdStatus(adId: string, status: "pending" | "active" | "completed"): Promise<void> {
  console.log("[bannerAdQueries] updateBannerAdStatus", adId, status);
  const { error } = await supabase
    .from("banner_ads")
    .update({ status })
    .eq("id", adId);

  if (error) {
    console.log("[bannerAdQueries] updateBannerAdStatus error:", error);
    throw error;
  }
}

export async function syncBannerAdStatuses(today: string): Promise<number> {
  console.log("[bannerAdQueries] syncBannerAdStatuses via RPC for date:", today);
  try {
    const { data, error } = await supabase.rpc("sync_banner_ad_statuses", {
      target_date: today,
    });

    if (error) {
      console.log("[bannerAdQueries] syncBannerAdStatuses RPC error:", error);
      console.log("[bannerAdQueries] falling back to direct updates");
      return await syncBannerAdStatusesFallback(today);
    }

    const result = data as { activated: number; completed: number; reverted: number } | null;
    const total = (result?.activated ?? 0) + (result?.completed ?? 0) + (result?.reverted ?? 0);
    console.log("[bannerAdQueries] syncBannerAdStatuses RPC result:", JSON.stringify(result), "total:", total);
    return total;
  } catch (e) {
    console.log("[bannerAdQueries] syncBannerAdStatuses RPC exception:", e);
    return await syncBannerAdStatusesFallback(today);
  }
}

async function syncBannerAdStatusesFallback(today: string): Promise<number> {
  console.log("[bannerAdQueries] syncBannerAdStatusesFallback for date:", today);
  let updatedCount = 0;

  const { data: pendingToday, error: e1 } = await supabase
    .from("banner_ads")
    .update({ status: "active" })
    .eq("status", "pending")
    .eq("scheduled_date", today)
    .select("id");

  if (e1) {
    console.log("[bannerAdQueries] fallback activate error:", e1);
  } else {
    updatedCount += pendingToday?.length ?? 0;
    console.log("[bannerAdQueries] fallback activated", pendingToday?.length ?? 0, "ads");
  }

  const { data: expiredAds, error: e2 } = await supabase
    .from("banner_ads")
    .update({ status: "completed" })
    .in("status", ["pending", "active"])
    .lt("scheduled_date", today)
    .select("id");

  if (e2) {
    console.log("[bannerAdQueries] fallback complete error:", e2);
  } else {
    updatedCount += expiredAds?.length ?? 0;
    console.log("[bannerAdQueries] fallback completed", expiredAds?.length ?? 0, "expired ads");
  }

  const { data: activeNotToday, error: e3 } = await supabase
    .from("banner_ads")
    .update({ status: "pending" })
    .eq("status", "active")
    .neq("scheduled_date", today)
    .gt("scheduled_date", today)
    .select("id");

  if (e3) {
    console.log("[bannerAdQueries] fallback revert-to-pending error:", e3);
  } else {
    updatedCount += activeNotToday?.length ?? 0;
    console.log("[bannerAdQueries] fallback reverted", activeNotToday?.length ?? 0, "future ads back to pending");
  }

  return updatedCount;
}

export type BannerAdReportReason =
  | "inappropriate"
  | "bullying"
  | "harassment"
  | "spam"
  | "hate_speech"
  | "other";

export async function isUserAdPurchaseBlocked(userId: string): Promise<{ blocked: boolean; until: string | null; permanent: boolean; reason: string | null } > {
  console.log("[bannerAdQueries] isUserAdPurchaseBlocked", userId);
  const { data, error } = await supabase
    .from("banner_ad_purchase_blocks")
    .select("blocked_until,is_permanent,reason")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.log("[bannerAdQueries] isUserAdPurchaseBlocked error:", error);
    return { blocked: false, until: null, permanent: false, reason: null };
  }
  if (!data) return { blocked: false, until: null, permanent: false, reason: null };
  const permanent = !!data.is_permanent;
  const untilStr = data.blocked_until as string | null;
  const stillActive = permanent || (untilStr ? new Date(untilStr).getTime() > Date.now() : false);
  return { blocked: stillActive, until: untilStr, permanent, reason: (data.reason as string) ?? null };
}

export type BannerAdReportRow = {
  id: string;
  ad_id: string;
  reporter_user_id: string;
  reason: BannerAdReportReason;
  details: string | null;
  status: "pending" | "reviewed" | "dismissed" | "actioned";
  created_at: string;
};

/**
 * Submit a report against a banner ad. Backed by the `report_banner_ad`
 * SECURITY DEFINER RPC, which enforces auth, validates the reason,
 * deduplicates reports from the same user against the same ad, and returns
 * the inserted row.
 */
export async function reportBannerAd(
  adId: string,
  reason: BannerAdReportReason,
  details?: string,
): Promise<BannerAdReportRow> {
  console.log("[bannerAdQueries] reportBannerAd", adId, reason);

  const trimmedDetails = details?.trim();
  const { data, error } = await supabase.rpc("report_banner_ad", {
    p_ad_id: adId,
    p_reason: reason,
    p_details: trimmedDetails && trimmedDetails.length > 0 ? trimmedDetails : null,
  });

  if (error) {
    console.log(
      "[bannerAdQueries] reportBannerAd RPC error code:",
      error.code,
      "message:",
      error.message,
      "details:",
      error.details,
      "hint:",
      error.hint,
    );
    throw new Error(error.message || "Failed to submit report");
  }

  const row = (Array.isArray(data) ? data[0] : data) as BannerAdReportRow | null;
  if (!row) {
    throw new Error("Report submission returned no data");
  }
  return row;
}

export async function upsertReaction(adId: string, emoji: string): Promise<BannerAdReactionRow> {
  console.log("[bannerAdQueries] upsertReaction", adId, emoji);

  const { data: existing, error: fetchError } = await supabase
    .from("banner_ad_reactions")
    .select("*")
    .eq("ad_id", adId)
    .eq("emoji", emoji)
    .maybeSingle();

  if (fetchError) {
    console.log("[bannerAdQueries] upsertReaction fetch error:", fetchError);
    throw fetchError;
  }

  if (existing) {
    const { data, error } = await supabase
      .from("banner_ad_reactions")
      .update({ count: existing.count + 1 })
      .eq("id", existing.id)
      .select()
      .single();

    if (error) {
      console.log("[bannerAdQueries] upsertReaction update error:", error);
      throw error;
    }
    return data;
  } else {
    const { data, error } = await supabase
      .from("banner_ad_reactions")
      .insert({ ad_id: adId, emoji, count: 1 })
      .select()
      .single();

    if (error) {
      console.log("[bannerAdQueries] upsertReaction insert error:", error);
      throw error;
    }
    return data;
  }
}
