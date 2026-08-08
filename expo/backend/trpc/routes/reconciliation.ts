import * as z from "zod";
import { createTRPCRouter, publicProcedure } from "../create-context";
import { createClient } from "@supabase/supabase-js";
import { normalizeUrlEnvValue, sanitizeEnvValue } from "../../../lib/env";

/** Rate limit for bulk reconciliation: one operation per 60 seconds globally. */
const BULK_RECONCILE_RATE_LIMIT_MS = 60_000;
let lastBulkReconcileAt = 0;

/**
 * Server-side RevenueCat reconciliation endpoint.
 *
 * Queries RevenueCat from the server using the authenticated user's
 * Supabase UUID and updates Supabase from the current RC subscriber state.
 * Used to repair records when webhooks are delayed, missed, or failed.
 *
 * Security:
 * - Verifies the Supabase JWT (only the requesting user can reconcile themselves)
 * - Uses RC secret API key on the server only (never exposed to client)
 * - Uses Supabase service-role key for writes
 */

const PRO_ENTITLEMENT_ID = "study_bully_pro";
const PRO_ANNUAL_ENTITLEMENT_ID = "study_bully_pro_annual";
const STARTER_ENTITLEMENT_ID = "study_bully_starter";

type RCEntitlement = {
  expires_date?: string | null;
  product_identifier?: string;
  purchase_date?: string | null;
  unsubscribe_detected_at?: string | null;
  billing_issue_detected_at?: string | null;
  store?: string;
};

type RCSubscriberResponse = {
  subscriber?: {
    entitlements?: Record<string, RCEntitlement | undefined>;
    original_app_user_id?: string;
    [key: string]: unknown;
  };
};

function isEntitlementActive(entitlement: RCEntitlement | undefined): boolean {
  if (!entitlement) return false;
  const expiresDate = entitlement.expires_date ? new Date(entitlement.expires_date) : null;
  return !expiresDate || expiresDate > new Date();
}

function getServiceRoleKey(env: Record<string, string | undefined>): string {
  return sanitizeEnvValue(env.SUPABASE_SERVICE_ROLE_KEY);
}

function getRcSecretKey(env: Record<string, string | undefined>): string {
  return sanitizeEnvValue(env.REVENUECAT_SECRET_API_KEY);
}

export const reconciliationRouter = createTRPCRouter({
  /**
   * Reconcile the calling user's Supabase subscription record
   * with their current RevenueCat subscriber state.
   *
   * Verifies the Supabase JWT from the context and only reconciles
   * the requesting user.
   */
  reconcileMySubscription: publicProcedure
    .mutation(async ({ ctx }) => {
      const supabaseUrl = normalizeUrlEnvValue(ctx.env.EXPO_PUBLIC_SUPABASE_URL);
      const serviceRoleKey = getServiceRoleKey(ctx.env);
      const rcSecretKey = getRcSecretKey(ctx.env);

      if (!supabaseUrl || !serviceRoleKey) {
        return { success: false, error: "Server configuration error" };
      }

      if (!rcSecretKey) {
        return { success: false, error: "RevenueCat secret key not configured" };
      }

      // Verify the user's JWT and get their UUID
      const token = ctx.token;
      if (!token) {
        return { success: false, error: "Not authenticated" };
      }

      const authClient = createClient(supabaseUrl, sanitizeEnvValue(ctx.env.EXPO_PUBLIC_SUPABASE_ANON_KEY), {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });

      const { data: { user }, error: userError } = await authClient.auth.getUser();

      if (userError || !user) {
        console.log("[Reconciliation] JWT verification failed:", userError?.message);
        return { success: false, error: "Not authenticated" };
      }

      const userId = user.id;
      console.log("[Reconciliation] Reconciling for user:", userId);

      // Query RevenueCat from the server
      try {
        const rcResponse = await fetch(
          `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${rcSecretKey}`,
            },
          },
        );

        if (!rcResponse.ok) {
          console.log("[Reconciliation] RevenueCat API error:", rcResponse.status, rcResponse.statusText);
          return { success: false, error: `RevenueCat API error: ${rcResponse.status}` };
        }

        const rcData = await rcResponse.json() as RCSubscriberResponse;
        const entitlements = rcData.subscriber?.entitlements ?? {};
        const originalAppUserId = rcData.subscriber?.original_app_user_id ?? null;

        const proEntitlement = entitlements[PRO_ENTITLEMENT_ID];
        const proAnnualEntitlement = entitlements[PRO_ANNUAL_ENTITLEMENT_ID];
        const starterEntitlement = entitlements[STARTER_ENTITLEMENT_ID];

        const isProActive = isEntitlementActive(proEntitlement) || isEntitlementActive(proAnnualEntitlement);
        const isStarterActive = isEntitlementActive(starterEntitlement);
        const hasActiveEntitlement = isProActive || isStarterActive;

        const primaryEntitlement = isEntitlementActive(proAnnualEntitlement)
          ? proAnnualEntitlement
          : isEntitlementActive(proEntitlement)
            ? proEntitlement
            : starterEntitlement;

        const entitlementId = isEntitlementActive(proAnnualEntitlement)
          ? PRO_ANNUAL_ENTITLEMENT_ID
          : isEntitlementActive(proEntitlement)
            ? PRO_ENTITLEMENT_ID
            : STARTER_ENTITLEMENT_ID;
        const tier = isProActive ? "pro" : isStarterActive ? "starter" : null;
        const status = hasActiveEntitlement ? "active" : "expired";
        const expirationDate = primaryEntitlement?.expires_date ?? null;
        const productId = primaryEntitlement?.product_identifier ?? null;
        const store = primaryEntitlement?.store ?? null;
        const willRenew = hasActiveEntitlement && !primaryEntitlement?.unsubscribe_detected_at;

        console.log("[Reconciliation] RC state for user:", {
          userId,
          isProActive,
          isStarterActive,
          tier,
          status,
          expirationDate,
          productId,
        });

        // Use service-role client to update Supabase
        const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        // Fetch existing subscription
        const { data: existing } = await serviceClient
          .from("app_subscriptions")
          .select("id, status, renewal_date, tier")
          .eq("user_id", userId)
          .maybeSingle();

        const updatePayload: Record<string, unknown> = {
          status,
          last_verified_at: new Date().toISOString(),
          current_app_user_id: userId,
          original_app_user_id: originalAppUserId,
        };

        if (tier) {
          updatePayload.tier = tier;
          updatePayload.plan = tier;
        }
        if (expirationDate) {
          updatePayload.renewal_date = expirationDate;
        }
        if (productId) {
          updatePayload.revenuecat_product_id = productId;
        }
        if (store) {
          updatePayload.store = store;
        }
        if (entitlementId) {
          updatePayload.entitlement_id = entitlementId;
        }
        updatePayload.will_renew = willRenew;

        if (status === "active") {
          updatePayload.cancelled_at = null;
          updatePayload.access_until = null;
          updatePayload.paused_until = null;
        }

        if (existing) {
          const { error: updateErr } = await serviceClient
            .from("app_subscriptions")
            .update(updatePayload)
            .eq("id", (existing as { id: string }).id);

          if (updateErr) {
            console.log("[Reconciliation] Update error:", updateErr.message);
            return { success: false, error: "Failed to update subscription" };
          }

          console.log("[Reconciliation] Updated subscription for user:", userId);
        } else if (hasActiveEntitlement) {
          // Only insert if RC has an active entitlement
          const { error: insertErr } = await serviceClient
            .from("app_subscriptions")
            .insert({
              user_id: userId,
              plan: tier ?? "starter",
              tier: tier ?? "starter",
              status,
              max_devices: tier === "pro" ? 5 : 2,
              free_access: false,
              created_at: new Date().toISOString(),
              ...updatePayload,
            });

          if (insertErr) {
            console.log("[Reconciliation] Insert error:", insertErr.message);
            return { success: false, error: "Failed to create subscription" };
          }

          console.log("[Reconciliation] Inserted subscription for user:", userId);
        }

        return {
          success: true,
          reconciled: true,
          isProActive,
          isStarterActive,
          tier,
          status,
          expirationDate,
        };
      } catch (error) {
        console.log("[Reconciliation] Exception:", error);
        return { success: false, error: "RevenueCat query failed" };
      }
    }),

  /**
   * Bulk reconciliation for users marked expired/inactive in Supabase.
   *
   * Security (layered — ALL must pass):
   * 1. The caller must be an authenticated Supabase user (valid JWT)
   * 2. ENABLE_BULK_RECONCILIATION env flag must be exactly "true"
   * 3. RECONCILIATION_ADMIN_SECRET must be configured and match the
   *    request's adminSecret field exactly
   * 4. Rate limited: at most one bulk operation per 60 seconds globally
   *
   * This is a one-time admin tool for repairing affected users.
   * It finds users currently marked expired or inactive in Supabase
   * and checks their actual RevenueCat status.
   */
  bulkReconcile: publicProcedure
    .input(
      z.object({
        dryRun: z.boolean().default(true),
        adminSecret: z.string().min(1),
        limit: z.number().min(1).max(500).default(100),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      // Gate 1: Env flag must be exactly "true" — unavailable by default
      const enableFlag = sanitizeEnvValue(ctx.env.ENABLE_BULK_RECONCILIATION);
      if (enableFlag !== "true") {
        return { success: false, error: "Bulk reconciliation is not available" };
      }

      // Gate 2: Authenticated Supabase user required
      const token = ctx.token;
      if (!token) {
        return { success: false, error: "Authentication required" };
      }

      const supabaseUrl = normalizeUrlEnvValue(ctx.env.EXPO_PUBLIC_SUPABASE_URL);
      const serviceRoleKey = getServiceRoleKey(ctx.env);
      const rcSecretKey = getRcSecretKey(ctx.env);
      const anonKey = sanitizeEnvValue(ctx.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);

      if (!supabaseUrl || !serviceRoleKey || !rcSecretKey || !anonKey) {
        return { success: false, error: "Server configuration error" };
      }

      // Verify the JWT and get the caller's identity
      const authClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: { user: caller }, error: authError } = await authClient.auth.getUser();

      if (authError || !caller) {
        return { success: false, error: "Authentication required" };
      }

      // Gate 3: Admin secret must be configured and match exactly
      const adminSecretEnv = sanitizeEnvValue(ctx.env.RECONCILIATION_ADMIN_SECRET);
      if (!adminSecretEnv || input.adminSecret !== adminSecretEnv) {
        // Do not reveal whether the secret is configured
        return { success: false, error: "Admin authorization required" };
      }

      // Gate 4: Rate limiting — at most one bulk operation per 60 seconds
      const now = Date.now();
      if (now - lastBulkReconcileAt < BULK_RECONCILE_RATE_LIMIT_MS) {
        const waitSec = Math.ceil((BULK_RECONCILE_RATE_LIMIT_MS - (now - lastBulkReconcileAt)) / 1000);
        return { success: false, error: `Rate limited — try again in ${waitSec}s` };
      }
      lastBulkReconcileAt = now;

      console.log("[Reconciliation] Bulk reconcile initiated by authenticated admin", {
        callerId: caller.id,
        dryRun: input.dryRun,
      });

      const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      // Find users marked expired or inactive
      const { data: staleUsers, error: fetchErr } = await serviceClient
        .from("app_subscriptions")
        .select("user_id, tier, status, renewal_date")
        .in("status", ["expired", "inactive"])
        .limit(input.limit);

      if (fetchErr) {
        return { success: false, error: "Failed to fetch stale users" };
      }

      const report: Array<{
        userId: string;
        supabaseStatus: string;
        supabaseTier: string;
        rcStatus: string;
        rcTier: string | null;
        rcExpiration: string | null;
        action: "repair" | "skip" | "error";
      }> = [];

      for (const row of staleUsers ?? []) {
        const userId = (row as { user_id: string }).user_id;
        const supabaseStatus = (row as { status: string }).status;
        const supabaseTier = (row as { tier: string }).tier;

        try {
          const rcResponse = await fetch(
            `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
            {
              method: "GET",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${rcSecretKey}`,
              },
            },
          );

          if (!rcResponse.ok) {
            report.push({
              userId,
              supabaseStatus,
              supabaseTier,
              rcStatus: "error",
              rcTier: null,
              rcExpiration: null,
              action: "error",
            });
            continue;
          }

          const rcData = await rcResponse.json() as RCSubscriberResponse;
          const entitlements = rcData.subscriber?.entitlements ?? {};

          const isProActive = isEntitlementActive(entitlements[PRO_ENTITLEMENT_ID])
            || isEntitlementActive(entitlements[PRO_ANNUAL_ENTITLEMENT_ID]);
          const isStarterActive = isEntitlementActive(entitlements[STARTER_ENTITLEMENT_ID]);
          const hasActiveEntitlement = isProActive || isStarterActive;

          const rcTier = isProActive ? "pro" : isStarterActive ? "starter" : null;
          const primaryEntitlement = isEntitlementActive(entitlements[PRO_ANNUAL_ENTITLEMENT_ID])
            ? entitlements[PRO_ANNUAL_ENTITLEMENT_ID]
            : isEntitlementActive(entitlements[PRO_ENTITLEMENT_ID])
              ? entitlements[PRO_ENTITLEMENT_ID]
              : entitlements[STARTER_ENTITLEMENT_ID];
          const rcExpiration = primaryEntitlement?.expires_date ?? null;
          const rcEntitlementId = isEntitlementActive(entitlements[PRO_ANNUAL_ENTITLEMENT_ID])
            ? PRO_ANNUAL_ENTITLEMENT_ID
            : isEntitlementActive(entitlements[PRO_ENTITLEMENT_ID])
              ? PRO_ENTITLEMENT_ID
              : STARTER_ENTITLEMENT_ID;

          if (hasActiveEntitlement && rcTier) {
            // RevenueCat confirms active entitlement — repair needed
            if (!input.dryRun) {
              const updatePayload: Record<string, unknown> = {
                status: "active",
                tier: rcTier,
                plan: rcTier,
                last_verified_at: new Date().toISOString(),
                cancelled_at: null,
                access_until: null,
                will_renew: !primaryEntitlement?.unsubscribe_detected_at,
              };
              if (rcExpiration) {
                updatePayload.renewal_date = rcExpiration;
              }
              if (primaryEntitlement?.product_identifier) {
                updatePayload.revenuecat_product_id = primaryEntitlement.product_identifier;
              }
              if (rcEntitlementId) {
                updatePayload.entitlement_id = rcEntitlementId;
              }

              await serviceClient
                .from("app_subscriptions")
                .update(updatePayload)
                .eq("user_id", userId);
            }

            report.push({
              userId,
              supabaseStatus,
              supabaseTier,
              rcStatus: "active",
              rcTier,
              rcExpiration,
              action: "repair",
            });
          } else {
            // RC confirms no active entitlement — skip
            report.push({
              userId,
              supabaseStatus,
              supabaseTier,
              rcStatus: "inactive",
              rcTier: null,
              rcExpiration: null,
              action: "skip",
            });
          }
        } catch {
          report.push({
            userId,
            supabaseStatus,
            supabaseTier,
            rcStatus: "error",
            rcTier: null,
            rcExpiration: null,
            action: "error",
          });
        }
      }

      const repaired = report.filter((r) => r.action === "repair").length;
      const skipped = report.filter((r) => r.action === "skip").length;
      const errors = report.filter((r) => r.action === "error").length;

      console.log("[Reconciliation] Bulk reconcile complete", {
        dryRun: input.dryRun,
        total: report.length,
        repaired,
        skipped,
        errors,
      });

      return {
        success: true,
        dryRun: input.dryRun,
        totalChecked: report.length,
        repaired,
        skipped,
        errors,
        report,
      };
    }),
});
