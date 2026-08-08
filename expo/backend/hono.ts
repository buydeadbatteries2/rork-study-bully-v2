import { trpcServer } from "@hono/trpc-server";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { appRouter } from "./trpc/app-router";
import { createContext } from "./trpc/create-context";
import revenuecatWebhook from "./revenuecat-webhook";

type Bindings = {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
  RESEND_API_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  REVENUECAT_WEBHOOK_AUTHORIZATION?: string;
  REVENUECAT_SECRET_API_KEY?: string;
  RECONCILIATION_ADMIN_SECRET?: string;
  ENABLE_BULK_RECONCILIATION?: string;
  [key: string]: string | undefined;
};

const app = new Hono<{ Bindings: Bindings }>();

app.use("*", cors());

app.use(
  "/trpc/*",
  trpcServer({
    endpoint: "/api/trpc",
    router: appRouter,
    createContext: (_opts, c) => {
      return createContext(_opts, c.env);
    },
  }),
);

// RevenueCat webhook endpoint — mounted before the root route
// POST /revenuecat-webhook (fail-closed auth, atomic idempotency, payload scrubbing)
app.route("/", revenuecatWebhook);

app.get("/", (c) => {
  return c.json({ status: "ok", message: "API is running", timestamp: Date.now() });
});

export default app;
