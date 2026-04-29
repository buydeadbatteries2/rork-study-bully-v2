import { initTRPC } from "@trpc/server";
import { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { createClient } from "@supabase/supabase-js";
import superjson from "superjson";

import { normalizeUrlEnvValue, sanitizeEnvValue } from "../../lib/env";

const supabaseUrl = normalizeUrlEnvValue(process.env.EXPO_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = sanitizeEnvValue(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);

export const createContext = async (opts: FetchCreateContextFnOptions, env?: Record<string, string | undefined>) => {
  const authHeader = opts.req.headers.get("authorization") ?? "";
  const token = authHeader.replace("Bearer ", "");

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  return {
    req: opts.req,
    supabase,
    token,
    env: env ?? {},
  };
};

export type Context = Awaited<ReturnType<typeof createContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;
