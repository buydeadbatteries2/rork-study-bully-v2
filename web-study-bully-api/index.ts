/**
 * Study Bully API — authenticated OpenAI proxy.
 *
 * The Study Bully Expo app calls this Worker instead of talking to
 * api.openai.com directly. The OpenAI key lives only here (project secret
 * OPEN_AI_KEY, server-side), never in the app bundle.
 *
 * Every request must carry a valid Supabase access token; the token is
 * verified against the Supabase Auth server before anything is forwarded.
 * Per-user daily request caps stop a compromised account from burning the
 * OpenAI balance.
 */

const OPENAI_BASE = "https://api.openai.com/v1";

/** Requests per signed-in user per calendar day (UTC). */
const DAILY_REQUEST_CAP = 500;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

/** Only these OpenAI endpoints may be proxied. */
const ALLOWED_PATHS = new Set(["chat/completions", "models"]);

interface Env {
  /** Server-side secret. Never expose to the client. */
  OPEN_AI_KEY: string;
  EXPO_PUBLIC_SUPABASE_URL: string;
  EXPO_PUBLIC_SUPABASE_ANON_KEY: string;
  RATE_LIMITER: DurableObjectNamespace;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

function httpError(status: number, message: string): Response {
  return json({ error: { message }, code: status === 429 ? "rate_limited" : undefined }, status);
}

async function verifySupabaseToken(
  request: Request,
  env: Env,
): Promise<{ userId: string } | null> {
  const authHeader = request.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || !env.EXPO_PUBLIC_SUPABASE_URL || !env.EXPO_PUBLIC_SUPABASE_ANON_KEY) return null;

  try {
    const response = await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      },
    });
    if (!response.ok) return null;
    const user = (await response.json()) as { id?: string };
    return user.id ? { userId: user.id } : null;
  } catch (error) {
    console.log("[proxy] token verification failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}

/** Per-user daily request counter backed by a Durable Object. */
export class RateLimiter implements DurableObject {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState, _env: Env) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/check") {
      return new Response("not found", { status: 404 });
    }
    const userId = url.searchParams.get("user") ?? "";
    if (!userId) {
      return Response.json({ allowed: false }, { status: 400 });
    }

    const day = new Date().toISOString().slice(0, 10);
    const key = `count:${userId}`;
    const stored = (await this.state.storage.get<{ day: string; count: number }>(key)) ?? {
      day,
      count: 0,
    };
    const count = stored.day === day ? stored.count + 1 : 1;
    await this.state.storage.put(key, { day, count });

    return Response.json({ allowed: count <= DAILY_REQUEST_CAP, count });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === "/ping") {
      return json({ ok: true, version: 3, now: new Date().toISOString() });
    }

    if (!url.pathname.startsWith("/openai/")) {
      return json({ error: "not_found" }, 404);
    }

    const caller = await verifySupabaseToken(request, env);
    if (!caller) {
      return httpError(401, "Sign in to use AI features.");
    }

    const limitResponse = await env.RATE_LIMITER.get(
      env.RATE_LIMITER.idFromName(caller.userId),
    ).fetch(`https://rate-limiter/check?user=${encodeURIComponent(caller.userId)}`);
    const limit = (await limitResponse.json()) as { allowed: boolean; count: number };
    if (!limit.allowed) {
      console.log("[proxy] daily cap reached", { count: limit.count });
      return httpError(429, "You've reached today's AI limit. Please try again tomorrow.");
    }

    // Path after "/openai/v1/" — e.g. "chat/completions".
    const openaiPath = url.pathname.slice("/openai/v1/".length).replace(/\/+$/, "");
    if (!ALLOWED_PATHS.has(openaiPath)) {
      return json({ error: "not_found" }, 404);
    }

    let upstream: Response;
    try {
      upstream = await fetch(`${OPENAI_BASE}/${openaiPath}`, {
        method: request.method,
        headers: {
          Authorization: `Bearer ${env.OPEN_AI_KEY}`,
          "Content-Type": request.headers.get("Content-Type") ?? "application/json",
        },
        body: request.method === "GET" ? undefined : await request.text(),
      });
    } catch (error) {
      console.log("[proxy] openai fetch failed", {
        message: error instanceof Error ? error.message : "unknown",
      });
      return httpError(502, "AI is temporarily unavailable. Please try again.");
    }

    console.log("[proxy] request", {
      path: openaiPath,
      status: upstream.status,
      model: url.searchParams.get("model") ?? undefined,
    });

    // Pass the response through untouched (the AI SDK parses it client-side).
    const headers = new Headers(upstream.headers);
    headers.set("Access-Control-Allow-Origin", "*");
    return new Response(upstream.body, { status: upstream.status, headers });
  },
} satisfies ExportedHandler<Env>;
