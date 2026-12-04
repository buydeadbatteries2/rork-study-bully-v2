/**
 * End-to-end smoke test for the Study Bully AI proxy.
 *
 * Creates a temporary Supabase user (email confirmed), calls the proxy with
 * its access token, then deletes the user. Never prints the key, tokens or
 * the throwaway email. Run with `rork env run -- node scripts/smoke-ai-proxy.mjs`.
 */

const PROXY_URL = process.env.EXPO_PUBLIC_SB_AI_PROXY_URL;
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!PROXY_URL || !SUPABASE_URL || !SERVICE_ROLE) {
  console.error("missing env: need EXPO_PUBLIC_SB_AI_PROXY_URL, EXPO_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const email = `smoke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@users.noreply.studybully.test`;
const password = `Sb-${crypto.randomUUID()}`;

let userId = null;
let failures = 0;

try {
  // 1. Create a temporary, confirmed user via the admin API.
  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_ROLE}`, apikey: SERVICE_ROLE, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const createBody = await createRes.json();
  if (!createRes.ok) {
    console.error(`SMOKE FAIL: could not create temp user (status ${createRes.status}):`, createBody.msg ?? createBody.message);
    process.exit(1);
  }
  userId = createBody.id;
  console.log("temp user created:", userId ? "ok" : "missing id");

  // 2. Sign in to get an access token.
  const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SERVICE_ROLE, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const tokenBody = await tokenRes.json();
  if (!tokenRes.ok || !tokenBody.access_token) {
    console.error(`SMOKE FAIL: could not sign in temp user (status ${tokenRes.status})`);
    process.exit(1);
  }
  console.log("temp user sign-in: ok");

  // 3. Call the proxy WITHOUT a token -> expect 401.
  const unauthRes = await fetch(`${PROXY_URL}/openai/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "hi" }] }),
  });
  console.log(`proxy without token: status ${unauthRes.status} (expected 401)`);
  if (unauthRes.status !== 401) failures += 1;

  // 4. Call the proxy WITH the token -> expect a real OpenAI completion.
  const authedRes = await fetch(`${PROXY_URL}/openai/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenBody.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Reply with exactly the single word: ok" }],
      max_completion_tokens: 200,
    }),
  });
  const authedBody = await authedRes.json();
  const reply = authedBody?.choices?.[0]?.message?.content;
  console.log(`proxy with token: status ${authedRes.status}, reply: ${JSON.stringify(reply)}`);
  if (authedRes.status !== 200 || !reply) {
    failures += 1;
    const bodyText = JSON.stringify(authedBody);
    console.log(`proxy error body: ${bodyText.slice(0, 300)}`);
  }
} catch (error) {
  failures += 1;
  console.error("SMOKE ERROR:", error instanceof Error ? error.message : error);
} finally {
  // 5. Always delete the temporary user.
  if (userId) {
    const delRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${SERVICE_ROLE}`, apikey: SERVICE_ROLE },
    });
    console.log(`temp user deleted: status ${delRes.status}`);
  }
}

console.log(failures === 0 ? "SMOKE PASS" : `SMOKE FAIL (${failures} failure(s))`);
process.exit(failures === 0 ? 0 : 1);
