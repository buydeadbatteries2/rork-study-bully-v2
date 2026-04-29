import { trpcServer } from "@hono/trpc-server";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { appRouter } from "./trpc/app-router";
import { createContext } from "./trpc/create-context";

type Bindings = {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
  RESEND_API_KEY?: string;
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

app.get("/", (c) => {
  return c.json({ status: "ok", message: "API is running", timestamp: Date.now() });
});

export default app;
