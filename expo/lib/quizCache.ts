import { supabase } from "@/lib/supabase";
import type { ImageValidationResult, UserPlan } from "@/lib/ai";

const CACHE_TTL_OK_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_TTL_REJECTED_MS = 2 * 60 * 60 * 1000;

export interface CachedValidationResult {
  id: string;
  image_hash: string;
  plan: string;
  status: "accepted" | "rejected";
  reason: string | null;
  extracted_text: string;
  created_at: string;
  expires_at: string;
}

export async function getCachedValidation(
  imageHash: string,
  plan: UserPlan
): Promise<ImageValidationResult | null> {
  try {
    console.log("[quizCache] Looking up cache for hash:", imageHash.substring(0, 16) + "...", "plan:", plan);

    const { data, error } = await supabase
      .from("quiz_image_cache")
      .select("*")
      .eq("image_hash", imageHash)
      .eq("plan", plan)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (error || !data) {
      console.log("[quizCache] Cache miss", error?.message ?? "no data");
      return null;
    }

    const cached = data as CachedValidationResult;

    console.log("[quizCache] Cache HIT", {
      status: cached.status,
      textLength: cached.extracted_text?.length ?? 0,
      createdAt: cached.created_at,
    });

    return {
      status: cached.status,
      reason: cached.reason ?? undefined,
      extracted_text: cached.extracted_text ?? "",
    };
  } catch (e) {
    console.log("[quizCache] getCachedValidation error", e);
    return null;
  }
}

export async function setCachedValidation(
  imageHash: string,
  plan: UserPlan,
  result: ImageValidationResult
): Promise<void> {
  try {
    const now = new Date();
    const ttl = result.status === "accepted" ? CACHE_TTL_OK_MS : CACHE_TTL_REJECTED_MS;
    const expiresAt = new Date(now.getTime() + ttl);

    console.log("[quizCache] Caching result", {
      hash: imageHash.substring(0, 16) + "...",
      plan,
      status: result.status,
      ttlHours: ttl / (60 * 60 * 1000),
    });

    const { error } = await supabase
      .from("quiz_image_cache")
      .upsert(
        {
          image_hash: imageHash,
          plan,
          status: result.status,
          reason: result.reason ?? null,
          extracted_text: result.extracted_text ?? "",
          created_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
        },
        {
          onConflict: "image_hash,plan",
        }
      );

    if (error) {
      console.log("[quizCache] setCachedValidation upsert error", error.message);
    } else {
      console.log("[quizCache] Cache entry saved successfully");
    }
  } catch (e) {
    console.log("[quizCache] setCachedValidation error", e);
  }
}

export async function clearExpiredCache(): Promise<number> {
  try {
    const { data, error } = await supabase
      .from("quiz_image_cache")
      .delete()
      .lt("expires_at", new Date().toISOString())
      .select("id");

    if (error) {
      console.log("[quizCache] clearExpiredCache error", error.message);
      return 0;
    }

    const count = data?.length ?? 0;
    console.log("[quizCache] Cleared", count, "expired cache entries");
    return count;
  } catch (e) {
    console.log("[quizCache] clearExpiredCache error", e);
    return 0;
  }
}
