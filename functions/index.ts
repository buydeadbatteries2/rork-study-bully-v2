// functions/index.ts — Cloudflare Worker entrypoint for RevenueCat webhook.
//
// Routes inbound requests to the RevenueCat webhook handler.
// The webhook logic lives in ./revenuecat-webhook.ts — a faithful port
// of the reviewed expo/backend/revenuecat-webhook.ts, adapted for the
// Cloudflare Worker runtime.

import { Hono } from "hono";
import { revenuecatWebhook } from "./revenuecat-webhook";

const app = new Hono<{ Bindings: Record<string, string | undefined> }>();

// Mount the webhook handler at the root — it exposes POST /revenuecat-webhook
// and GET /revenuecat-webhook (health check).
app.route("/", revenuecatWebhook);

// Default health route
app.all("*", (c) => {
  return c.json({ error: "not found" }, 404);
});

export default app;
