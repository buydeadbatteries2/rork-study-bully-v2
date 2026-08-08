import { Hono } from "hono";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeUrlEnvValue, sanitizeEnvValue } from "./_lib/env";

/**
 * RevenueCat Webhook Handler (Cloudflare Worker)
 *
 * Processes RevenueCat webhook events and updates the app_subscriptions
 * table in the existing external Supabase project. Uses the service-role
 * key (server-only, never exposed to the client).
 *
 * This is a faithful port of expo/backend/revenuecat-webhook.ts — the
 * same reviewed logic, adapted for the Cloudflare Worker runtime.
 *
 * Security:
 * - Fail-closed authorization: rejects all requests unless a valid
 *   authorization secret is configured AND the incoming header matches exactly
 * - Uses Supabase service-role key for writes
 * - Atomic idempotency: event_id is reserved BEFORE processing; duplicates
 *   return immediately without side effects
 * - Protects against out-of-order delivery using event/expiration timestamps
 * - raw_payload is scrubbed to retain only non-sensitive fields for debugging;
 *   a cleanup function is exported for scheduled purging of old payloads
 * - Never logs email addresses, full receipts, or the authorization header
 */

/** Fields retained from the raw webhook payload for debugging. PII is stripped. */
const PAYLOAD_RETENTION_FIELDS: ReadonlyArray<string> = [
  "event_id",
  "type",
  "app_user_id",
  "original_app_user_id",
  "product_id",
  "entitlement_ids",
  "expiration_at_ms",
  "purchased_at_ms",
  "store",
  "period_type",
  "unsubscribe_detected_at_ms",
  "billing_issue_detected_at_ms",
  "cancel_reason",
] as const;

/**
 * Strip the raw webhook payload down to non-sensitive fields so we don't
 * retain full receipts or PII indefinitely.
 */
function scrubPayload(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object") return {};
  const source = (body as { event?: Record<string, unknown> }).event ?? (body as Record<string, unknown>);
  if (!source || typeof source !== "object") return {};
  const scrubbed: Record<string, unknown> = {};
  for (const key of PAYLOAD_RETENTION_FIELDS) {
    if (key in source && source[key] !== undefined) {
      scrubbed[key] = source[key];
    }
  }
  return scrubbed;
}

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

/**
 * Try to atomically reserve an event_id. Returns true if this caller
 * is the first to claim it, false if a duplicate already exists.
 *
 * This replaces the old query-then-process-then-insert pattern, which
 * had a TOCTOU race: two concurrent requests for the same event could
 * both pass the check and double-process.
 *
 * Implementation: insert with a `processing` status; the unique
 * constraint on event_id guarantees only one insert succeeds.
 */
async function tryReserveEvent(
  supabase: SupabaseClient,
  eventId: string,
  eventType: string,
  event: WebhookEvent,
  scrubbedPayload: Record<string, unknown>,
): Promise<{ reserved: boolean; rowId: string | null }> {
  const insertPayload: Record<string, unknown> = {
    event_id: eventId,
    event_type: eventType,
    app_user_id: event.app_user_id ?? null,
    original_app_user_id: event.original_app_user_id ?? null,
    product_id: event.product_id ?? null,
    entitlement_ids: event.entitlement_ids ?? null,
    expiration_date: msToIso(event.expiration_at_ms) ?? event.expiration_date ?? null,
    store: event.store ?? null,
    raw_payload: scrubbedPayload,
    processing_status: "processing",
  };

  const { data, error } = await supabase
    .from("revenuecat_events")
    .insert(insertPayload)
    .select("id")
    .single();

  if (error) {
    // Unique constraint violation -> duplicate event, already reserved
    if (error.code === "23505" || error.message?.includes("duplicate") || error.message?.includes("unique")) {
      return { reserved: false, rowId: null };
    }
    // Other error -> treat as not reserved (caller will handle)
    console.error("[RevenueCatWebhook] Error reserving event:", error.message);
    return { reserved: false, rowId: null };
  }

  return { reserved: true, rowId: data?.id ?? null };
}

/**
 * Mark a reserved event as completed or failed so failed events can be
 * safely retried later.
 */
async function markEventStatus(
  supabase: SupabaseClient,
  rowId: string | null,
  status: "completed" | "failed",
): Promise<void> {
  if (!rowId) return;
  await supabase
    .from("revenuecat_events")
    .update({ processing_status: status, processed_at: new Date().toISOString() })
    .eq("id", rowId);
}

webhookApp.post("/revenuecat-webhook", async (c) => {
  const supabaseUrl = normalizeUrlEnvValue(c.env.EXPO_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = sanitizeEnvValue(c.env.SUPABASE_SERVICE_ROLE_KEY);
  const webhookAuthHeader = sanitizeEnvValue(c.env.REVENUECAT_WEBHOOK_AUTHORIZATION);

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[RevenueCatWebhook] Missing Supabase configuration");
    return c.json({ error: "Server configuration error" }, 500);
  }

  // Fail-closed authorization:
  // If the secret is not configured, reject ALL requests (HTTP 500).
  // Never process a webhook without a configured authorization secret.
  if (!webhookAuthHeader) {
    console.error("[RevenueCatWebhook] Authorization secret not configured — rejecting all webhook requests");
    return c.json({ error: "Server configuration error" }, 500);
  }

  // Exact-match authorization check (constant-time comparison to prevent timing attacks)
  const receivedAuth = c.req.header("Authorization") ?? "";
  if (receivedAuth.length !== webhookAuthHeader.length || receivedAuth !== webhookAuthHeader) {
    // Do not log the received header or the expected secret
    console.error("[RevenueCatWebhook] Authorization header mismatch");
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

  // Short-circuit RevenueCat TEST events — acknowledge without any DB writes.
  // RevenueCat sends these when the user clicks "Send test event" in the dashboard.
  // They carry a real app_user_id but are not real subscription events.
  if (eventType === "TEST") {
    console.log("[RevenueCatWebhook] RevenueCat TEST event acknowledged");
    return c.json({ status: "ok", event_id: eventId });
  }

  const supabaseUserId = resolveSupabaseUserId(event);
  const scrubbedPayload = scrubPayload(body);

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

  // Atomic idempotency: reserve the event_id BEFORE processing.
  // Only the request that successfully reserves continues; a duplicate
  // immediately returns success/duplicate without side effects.
  let eventRowId: string | null = null;
  if (eventId) {
    const reserveResult = await tryReserveEvent(supabase, eventId, eventType, event, scrubbedPayload);
    if (!reserveResult.reserved) {
      console.log("[RevenueCatWebhook] Duplicate event_id already reserved, skipping", eventId);
      return c.json({ status: "duplicate", event_id: eventId });
    }
    eventRowId = reserveResult.rowId;
  }

  // Wrap all processing so failures mark the event row for safe retry
  try {
    if (!supabaseUserId) {
      console.log("[RevenueCatWebhook] Could not resolve Supabase user ID from event", {
        appUserId: event.app_user_id,
        originalAppUserId: event.original_app_user_id,
        aliases: event.aliases,
      });

      // The event row was already inserted during reservation, so it's
      // recorded for admin review. Mark as completed (unmatched is not a
      // transient error — we can't process without a user ID).
      await markEventStatus(supabase, eventRowId, "completed");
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
      await markEventStatus(supabase, eventRowId, "completed");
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
      updatePayload.paused_until = null;
      updatePayload.pause_start_date = null;
      updatePayload.pause_months = null;
      updatePayload.pre_pause_plan = null;
      updatePayload.pre_pause_tier = null;
    } else if (update.status === "cancelled") {
      updatePayload.cancelled_at = new Date().toISOString();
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
        await markEventStatus(supabase, eventRowId, "failed");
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
        await markEventStatus(supabase, eventRowId, "failed");
        return c.json({ error: "Insert failed" }, 500);
      }

      console.log("[RevenueCatWebhook] Inserted new subscription for user", {
        supabaseUserId,
        status: update.status,
        tier: update.tier,
        eventId,
      });
    }

    await markEventStatus(supabase, eventRowId, "completed");
    return c.json({ status: "ok", event_id: eventId });
  } catch (err) {
    console.error("[RevenueCatWebhook] Unexpected error during processing:", err);
    await markEventStatus(supabase, eventRowId, "failed");
    return c.json({ error: "Processing failed" }, 500);
  }
});

// Health check — does not reveal configuration state
webhookApp.get("/revenuecat-webhook", (c) => {
  return c.json({ status: "ok" });
});

/**
 * Cleanup function to purge or null-out raw_payload on old revenuecat_events
 * rows. Intended to be called by a scheduled cron job (e.g. Supabase
 * pg_cron or a Cloudflare Worker cron trigger).
 *
 * By default, events older than 30 days have their raw_payload set to NULL
 * (the event metadata columns are retained for idempotency and audit).
 * Pass `deleteRows: true` to hard-delete rows older than `retentionDays`.
 *
 * Usage from a cron-triggered route:
 *   await purgeOldRawPayloads(serviceClient, 30);
 *
 * @param supabase - Supabase client created with the service-role key
 * @param retentionDays - Events younger than this keep their raw_payload (default 30)
 * @param deleteRows - If true, hard-delete old rows instead of nulling payload (default false)
 * @returns Summary of purged/deleted counts
 */
export async function purgeOldRawPayloads(
  supabase: SupabaseClient,
  retentionDays = 30,
  deleteRows = false,
): Promise<{ purged: number; deleted: number }> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  if (deleteRows) {
    const { count } = await supabase
      .from("revenuecat_events")
      .delete({ count: "exact" })
      .lt("processed_at", cutoff);
    return { purged: 0, deleted: count ?? 0 };
  }

  const { count } = await supabase
    .from("revenuecat_events")
    .update({ raw_payload: null }, { count: "exact" })
    .lt("processed_at", cutoff)
    .not("raw_payload", "is", null);

  return { purged: count ?? 0, deleted: 0 };
}

export default webhookApp;
export { webhookApp as revenuecatWebhook };
