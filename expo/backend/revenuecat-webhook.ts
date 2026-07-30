import { Hono } from "hono";
import { createClient } from "@supabase/supabase-js";
import { normalizeUrlEnvValue, sanitizeEnvValue } from "../lib/env";

/**
 * RevenueCat Webhook Handler
 *
 * Processes RevenueCat webhook events and updates the app_subscriptions
 * table in Supabase. Uses the service-role key (server-only, never
 * exposed to the client).
 *
 * Security:
 * - Verifies the RevenueCat webhook authorization header
 * - Uses Supabase service-role key for writes
 * - Idempotent via event_id deduplication
 * - Protects against out-of-order delivery using event/expiration timestamps
 * - Never logs email addresses or full receipts
 */

type WebhookEvent = {
  event_id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  product_id?: string;
  entitlement_ids?: string[];
  expiration_at_ms?: number;
  expiration_date?: string;
  purchased_at_ms?: number;
  store?: string;
  unsubscribe_detected_at_ms?: number;
  billing_issue_detected_at_ms?: number;
  cancel_reason?: string;
  period_type?: string;
  [key: string]: unknown;
};

type SubscriptionUpdate = {
  tier: "starter" | "pro" | null;
  status: string;
  entitlement_id: string | null;
  product_id: string | null;
  store: string | null;
  expiration_date: string | null;
  will_renew: boolean;
  billing_issue_detected_at: string | null;
  latest_event_at: string;
  latest_event_id: string | null;
};

function msToIso(ms: number | undefined): string | null {
  if (!ms || ms <= 0) return null;
  return new Date(ms).toISOString();
}

function determineTierFromEntitlements(entitlementIds: string[] | undefined): "starter" | "pro" | null {
  if (!entitlementIds || entitlementIds.length === 0) return null;
  const ids = entitlementIds.map((id) => id.toLowerCase());
  if (ids.some((id) => id.includes("pro") || id.includes("annual"))) return "pro";
  if (ids.some((id) => id.includes("starter"))) return "starter";
  return null;
}

function determineTierFromProduct(productId: string | undefined): "starter" | "pro" | null {
  if (!productId) return null;
  const id = productId.toLowerCase();
  if (id.includes("pro") || id.includes("annual")) return "pro";
  if (id.includes("starter")) return "starter";
  return null;
}

/**
 * Resolve the Supabase user UUID from a RevenueCat event.
 * Tries app_user_id, original_app_user_id, and aliases.
 */
function resolveSupabaseUserId(event: WebhookEvent): string | null {
  const candidates = [
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    // Supabase UUIDs are 36 chars in the standard format
    const trimmed = candidate.trim();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
      return trimmed;
    }
  }

  return null;
}

function buildUpdateForEvent(event: WebhookEvent): SubscriptionUpdate {
  const eventType = event.type ?? "UNKNOWN";
  const now = new Date().toISOString();
  const expirationDate = msToIso(event.expiration_at_ms) ?? event.expiration_date ?? null;
  const tier = determineTierFromEntitlements(event.entitlement_ids) ?? determineTierFromProduct(event.product_id);

  const billingIssueDate = msToIso(event.billing_issue_detected_at_ms);
  const unsubDetected = msToIso(event.unsubscribe_detected_at_ms);

  let status = "active";
  let willRenew = true;

  switch (eventType) {
    case "INITIAL_PURCHASE":
    case "CONVERSION":
    case "RENEWAL":
    case "UNCANCELLATION":
      status = "active";
      willRenew = true;
      break;
    case "CANCELLATION":
      // Don't revoke access if the paid period remains active
      // The entitlement is still active until expiration
      status = expirationDate && new Date(expirationDate) > new Date() ? "cancelled" : "expired";
      willRenew = false;
      break;
    case "BILLING_ISSUE":
      // Preserve access during grace period (RC says entitlement active or in grace)
      status = expirationDate && new Date(expirationDate) > new Date() ? "active" : "expired";
      willRenew = false;
      break;
    case "EXPIRATION":
      status = "expired";
      willRenew = false;
      break;
    case "PRODUCT_CHANGE":
      // Update product/tier without revoking access
      status = "active";
      willRenew = !unsubDetected;
      break;
    default:
      status = "active";
      break;
  }

  return {
    tier,
    status,
    entitlement_id: event.entitlement_ids?.[0] ?? null,
    product_id: event.product_id ?? null,
    store: event.store ?? null,
    expiration_date: expirationDate,
    will_renew: willRenew,
    billing_issue_detected_at: billingIssueDate,
    latest_event_at: now,
    latest_event_id: event.event_id ?? null,
  };
}

/**
 * Reject stale events: if the existing record has a newer
 * latest_revenuecat_event_at or a later expiration_date, skip the update.
 */
function shouldSkipStaleEvent(
  existing: { latest_revenuecat_event_at?: string | null; renewal_date?: string | null; status?: string | null } | null,
  update: SubscriptionUpdate,
): boolean {
  if (!existing) return false;

  // Skip if existing event is newer
  const existingEventAt = existing.latest_revenuecat_event_at
    ? new Date(existing.latest_revenuecat_event_at).getTime()
    : 0;
  const newEventAt = new Date(update.latest_event_at).getTime();
  if (existingEventAt > newEventAt) {
    return true;
  }

  // Skip EXPIRATION if existing has a later expiration date (newer renewal already processed)
  const existingExpiration = existing.renewal_date
    ? new Date(existing.renewal_date).getTime()
    : 0;
  const newExpiration = update.expiration_date
    ? new Date(update.expiration_date).getTime()
    : 0;

  // If this is an expiration event but the existing record has a later expiration,
  // the expiration is stale (a newer renewal already came in)
  if (update.status === "expired" && existingExpiration > newExpiration && existing.status === "active") {
    return true;
  }

  return false;
}

const webhookApp = new Hono<{ Bindings: Record<string, string | undefined> }>();

webhookApp.post("/revenuecat-webhook", async (c) => {
  const supabaseUrl = normalizeUrlEnvValue(c.env.EXPO_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = sanitizeEnvValue(c.env.SUPABASE_SERVICE_ROLE_KEY);
  const webhookAuthHeader = sanitizeEnvValue(c.env.REVENUECAT_WEBHOOK_AUTHORIZATION);

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[RevenueCatWebhook] Missing Supabase configuration");
    return c.json({ error: "Server configuration error" }, 500);
  }

  // Verify webhook authorization header
  const receivedAuth = c.req.header("Authorization") ?? "";
  if (webhookAuthHeader && receivedAuth !== webhookAuthHeader) {
    console.error("[RevenueCatWebhook] Invalid authorization header");
    return c.json({ error: "Unauthorized" }, 401);
  }

  let body: { event?: WebhookEvent } | WebhookEvent;
  try {
    body = await c.req.json();
  } catch {
    console.error("[RevenueCatWebhook] Invalid JSON body");
    return c.json({ error: "Invalid JSON" }, 400);
  }

  // RevenueCat wraps the event in an "event" key
  const event = (body as { event?: WebhookEvent }).event ?? (body as WebhookEvent);
  if (!event || !event.type) {
    console.error("[RevenueCatWebhook] Missing event type");
    return c.json({ error: "Missing event" }, 400);
  }

  const eventId = event.event_id ?? null;
  const eventType = event.type;
  const supabaseUserId = resolveSupabaseUserId(event);

  console.log("[RevenueCatWebhook] Processing event", {
    eventId,
    eventType,
    appUserId: event.app_user_id,
    originalAppUserId: event.original_app_user_id,
    resolvedSupabaseUserId: supabaseUserId,
    productId: event.product_id,
    entitlementIds: event.entitlement_ids,
    expirationDate: msToIso(event.expiration_at_ms) ?? event.expiration_date ?? null,
  });

  // Use service-role client (bypasses RLS)
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Idempotency check: skip if we've already processed this event_id
  if (eventId) {
    const { data: existingEvent } = await supabase
      .from("revenuecat_events")
      .select("id")
      .eq("event_id", eventId)
      .maybeSingle();

    if (existingEvent) {
      console.log("[RevenueCatWebhook] Duplicate event_id, skipping", eventId);
      return c.json({ status: "duplicate", event_id: eventId });
    }
  }

  if (!supabaseUserId) {
    console.log("[RevenueCatWebhook] Could not resolve Supabase user ID from event", {
      appUserId: event.app_user_id,
      originalAppUserId: event.original_app_user_id,
      aliases: event.aliases,
    });

    // Record unmatched event for admin review
    await supabase.from("revenuecat_events").insert({
      event_id: eventId,
      event_type: eventType,
      app_user_id: event.app_user_id ?? null,
      original_app_user_id: event.original_app_user_id ?? null,
      product_id: event.product_id ?? null,
      entitlement_ids: event.entitlement_ids ?? null,
      expiration_date: msToIso(event.expiration_at_ms) ?? event.expiration_date ?? null,
      store: event.store ?? null,
      raw_payload: body,
    });

    return c.json({ status: "unmatched", event_id: eventId });
  }

  const update = buildUpdateForEvent(event);

  // Fetch existing subscription to check for stale events
  const { data: existingSub, error: fetchErr } = await supabase
    .from("app_subscriptions")
    .select("id, status, renewal_date, tier, latest_revenuecat_event_at, latest_revenuecat_event_id")
    .eq("user_id", supabaseUserId)
    .maybeSingle();

  if (fetchErr) {
    console.error("[RevenueCatWebhook] Error fetching existing subscription:", fetchErr.message);
  }

  if (shouldSkipStaleEvent(existingSub as { latest_revenuecat_event_at?: string | null; renewal_date?: string | null; status?: string | null } | null, update)) {
    console.log("[RevenueCatWebhook] Stale event skipped", {
      eventId,
      eventType,
      existingEventAt: (existingSub as { latest_revenuecat_event_at?: string | null })?.latest_revenuecat_event_at,
    });
    return c.json({ status: "stale_skipped", event_id: eventId });
  }

  const updatePayload: Record<string, unknown> = {
    status: update.status,
    entitlement_id: update.entitlement_id,
    revenuecat_product_id: update.product_id,
    store: update.store,
    will_renew: update.will_renew,
    billing_issue_detected_at: update.billing_issue_detected_at,
    latest_revenuecat_event_at: update.latest_event_at,
    latest_revenuecat_event_id: update.latest_event_id,
    last_verified_at: new Date().toISOString(),
    current_app_user_id: event.app_user_id ?? null,
    original_app_user_id: event.original_app_user_id ?? null,
  };

  if (update.tier) {
    updatePayload.tier = update.tier;
    updatePayload.plan = update.tier;
  }
  if (update.expiration_date) {
    // Always replace with the latest expiration date — never preserve an older one
    updatePayload.renewal_date = update.expiration_date;
  }
  if (update.status === "active") {
    updatePayload.cancelled_at = null;
    updatePayload.access_until = null;
    updatePayload.cancel_at_period_end = false;
    updatePayload.paused_until = null;
    updatePayload.pause_start_date = null;
    updatePayload.pause_months = null;
    updatePayload.pre_pause_plan = null;
    updatePayload.pre_pause_tier = null;
  } else if (update.status === "cancelled") {
    updatePayload.cancelled_at = new Date().toISOString();
    updatePayload.cancel_at_period_end = true;
    if (update.expiration_date) {
      updatePayload.access_until = update.expiration_date;
    }
  } else if (update.status === "expired") {
    updatePayload.cancelled_at = null;
    updatePayload.access_until = null;
  }

  if (existingSub) {
    const { error: updateErr } = await supabase
      .from("app_subscriptions")
      .update(updatePayload)
      .eq("id", (existingSub as { id: string }).id);

    if (updateErr) {
      console.error("[RevenueCatWebhook] Error updating subscription:", updateErr.message);
      return c.json({ error: "Update failed" }, 500);
    }

    console.log("[RevenueCatWebhook] Updated subscription for user", {
      supabaseUserId,
      status: update.status,
      tier: update.tier,
      eventId,
    });
  } else {
    // Insert new subscription record
    const { error: insertErr } = await supabase
      .from("app_subscriptions")
      .insert({
        user_id: supabaseUserId,
        plan: update.tier ?? "starter",
        tier: update.tier ?? "starter",
        status: update.status,
        max_devices: update.tier === "pro" ? 5 : 2,
        free_access: false,
        created_at: new Date().toISOString(),
        ...updatePayload,
      });

    if (insertErr) {
      console.error("[RevenueCatWebhook] Error inserting subscription:", insertErr.message);
      return c.json({ error: "Insert failed" }, 500);
    }

    console.log("[RevenueCatWebhook] Inserted new subscription for user", {
      supabaseUserId,
      status: update.status,
      tier: update.tier,
      eventId,
    });
  }

  // Record the event for idempotency
  if (eventId) {
    await supabase.from("revenuecat_events").insert({
      event_id: eventId,
      event_type: eventType,
      app_user_id: event.app_user_id ?? null,
      original_app_user_id: event.original_app_user_id ?? null,
      product_id: event.product_id ?? null,
      entitlement_ids: event.entitlement_ids ?? null,
      expiration_date: update.expiration_date,
      store: update.store,
      raw_payload: body,
    });
  }

  return c.json({ status: "ok", event_id: eventId });
});

// Health check
webhookApp.get("/revenuecat-webhook", (c) => {
  return c.json({ status: "ok", message: "RevenueCat webhook endpoint is active" });
});

export default webhookApp;
export { webhookApp as revenuecatWebhook };
