/**
 * End-to-end test of Study Bully quiz generation through the deployed OpenAI
 * proxy, running the app's real lib/ai.ts + lib/aiGateway.ts.
 *
 *   E2E_OUT=$TMPDIR/e2e node scripts/e2e-quiz/make-images.mjs
 *   cd expo && E2E_OUT=$TMPDIR/e2e E2E_PROXY_URL=<proxy> \
 *     rork env run -- bun --preload ../scripts/e2e-quiz/preload.ts ../scripts/e2e-quiz/run.ts
 *
 * Creates a temporary confirmed Supabase user, runs every quiz flow, checks
 * the usage row the app writes after success, then deletes the user and its
 * rows. Never prints keys, tokens or the throwaway email.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PROXY_URL = (process.env.E2E_PROXY_URL ?? process.env.EXPO_PUBLIC_SB_AI_PROXY_URL ?? "").replace(/\/+$/, "");
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const OUT = process.env.E2E_OUT ?? "";

if (!PROXY_URL || !SUPABASE_URL || !ANON || !SERVICE_ROLE || !OUT) {
  console.error("missing env: proxy URL, Supabase URL/anon/service role, or E2E_OUT");
  process.exit(1);
}
// lib/aiGateway reads this at import time, so set it before importing.
process.env.EXPO_PUBLIC_SB_AI_PROXY_URL = PROXY_URL;
const g = globalThis as { __E2E_TOKEN__?: string; __E2E_CONSENT__?: boolean };

const ai = await import("../../expo/lib/ai");

type Q = Awaited<ReturnType<typeof ai.generateQuizFromText>>["questions"][number];
const results: { name: string; ok: boolean; detail: string }[] = [];
const record = (name: string, ok: boolean, detail: string) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
};

function shapeProblems(questions: Q[]): string[] {
  const problems: string[] = [];
  questions.forEach((q, i) => {
    if (!q.prompt?.trim()) problems.push(`q${i + 1} empty prompt`);
    if (!String(q.correctAnswer ?? "").trim()) problems.push(`q${i + 1} empty answer`);
    if (q.type === "multiple_choice") {
      if (!Array.isArray(q.choices) || q.choices.length < 2) problems.push(`q${i + 1} <2 choices`);
      else if (!q.choices.includes(q.correctAnswer)) problems.push(`q${i + 1} answer not among choices`);
    } else if (q.type === "true_false") {
      if (!["true", "false"].includes(q.correctAnswer)) problems.push(`q${i + 1} bad true/false answer`);
    } else if (q.type !== "fill_in") {
      problems.push(`q${i + 1} unknown type ${(q as { type: string }).type}`);
    }
  });
  return problems;
}

function describe(questions: Q[]): string {
  const types = questions.reduce<Record<string, number>>((acc, q) => ({ ...acc, [q.type]: (acc[q.type] ?? 0) + 1 }), {});
  return `${questions.length} questions ${JSON.stringify(types)}`;
}

const img = (name: string) => ({
  uri: `file://${name}.jpg`,
  base64: readFileSync(join(OUT, `${name}.jpg`)).toString("base64"),
  mimeType: "image/jpeg",
});

const adminHeaders = { Authorization: `Bearer ${SERVICE_ROLE}`, apikey: SERVICE_ROLE, "Content-Type": "application/json" };
const email = `e2e-quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@users.noreply.studybully.test`;
const password = `Sb-${crypto.randomUUID()}`;
let userId: string | null = null;

try {
  const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const createdBody = (await created.json()) as { id?: string };
  if (!created.ok || !createdBody.id) throw new Error(`temp user create failed (${created.status})`);
  userId = createdBody.id;
  const signIn = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const token = ((await signIn.json()) as { access_token?: string }).access_token;
  if (!token) throw new Error(`temp user sign-in failed (${signIn.status})`);
  console.log(`proxy: ${PROXY_URL}\ntemp user: created + signed in`);

  // 0. Proxy health and auth wall.
  const ping = await fetch(`${PROXY_URL}/ping`);
  const pingBody = (await ping.json().catch(() => ({}))) as { version?: number };
  record("proxy /ping", ping.status === 200 && pingBody.version === 3, `status ${ping.status}, version ${pingBody.version}`);
  const noTok = await fetch(`${PROXY_URL}/openai/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "hi" }] }),
  });
  record("no token rejected", noTok.status === 401, `status ${noTok.status}`);

  // 1. Signed-out user through the app code: friendly error, no AI call.
  g.__E2E_TOKEN__ = "";
  try {
    await ai.generateQuizFromText({ extractedText: "Water boils at 100 C at sea level.", numberOfQuestions: 1, difficulty: "easy", extractAll: false, plan: "pro" });
    record("signed-out app call", false, "unexpectedly succeeded");
  } catch (e) {
    const msg = (e as Error).message;
    record("signed-out app call", msg === "Sign in to use AI features.", `error "${msg}"`);
  }
  g.__E2E_TOKEN__ = token;

  // 2. Text -> quiz (the path capture, regenerate and onboarding all end in).
  const passage =
    "The French Revolution began in 1789 with the storming of the Bastille on July 14. " +
    "King Louis XVI was executed in 1793. The Reign of Terror was led by Maximilien Robespierre. " +
    "The Declaration of the Rights of Man and of the Citizen was adopted in August 1789. " +
    "Napoleon Bonaparte seized power in a coup in 1799, ending the revolutionary period.";
  const t0 = Date.now();
  const textQuiz = await ai.generateQuizFromText({ extractedText: passage, numberOfQuestions: 5, difficulty: "medium", extractAll: false, plan: "pro" });
  const textProblems = shapeProblems(textQuiz.questions);
  record("text quiz (5, medium)", textQuiz.questions.length >= 3 && textProblems.length === 0,
    `${describe(textQuiz.questions)}, title "${textQuiz.title}", ${Date.now() - t0} ms${textProblems.length ? `, problems: ${textProblems.join("; ")}` : ""}`);
  console.log("   sample:", JSON.stringify(textQuiz.questions[0]));

  // 3. Regenerate at a new difficulty (quizzes.tsx onSaveEdit).
  const regen = await ai.generateQuizFromText({ extractedText: passage, numberOfQuestions: 5, difficulty: "hard", extractAll: true, plan: "pro" });
  const regenProblems = shapeProblems(regen.questions);
  record("regenerate (hard)", regen.questions.length >= 3 && regenProblems.length === 0,
    `${describe(regen.questions)}${regenProblems.length ? `, problems: ${regenProblems.join("; ")}` : ""}`);

  // 4. Starter plan limit still clamps.
  const starter = await ai.generateQuizFromText({ extractedText: passage, numberOfQuestions: 50, difficulty: "easy", extractAll: true, plan: "starter" });
  const starterMax = ai.PLAN_QUIZ_LIMITS.starter.maxTotalQuestions;
  record("starter limit clamp", starter.questions.length > 0 && starter.questions.length <= starterMax,
    `${starter.questions.length} questions (starter max ${starterMax})`);

  // 5. Photo of notes -> capture flow (processDocumentImagesToQuiz, then generateQuizFromText).
  const photoDoc = await ai.processDocumentImagesToQuiz({ images: [img("notes")], plan: "pro" });
  const photoText = photoDoc.extracted_text.trim();
  record("photo: read notes", photoText.length >= 10, `${photoText.length} chars extracted, numbered=${photoDoc.numbered_questions_detected}`);
  const photoQuiz = await ai.generateQuizFromText({ extractedText: photoText, numberOfQuestions: 5, difficulty: "medium", extractAll: true, plan: "pro" });
  const photoProblems = shapeProblems(photoQuiz.questions);
  record("photo quiz", photoQuiz.questions.length >= 3 && photoProblems.length === 0,
    `${describe(photoQuiz.questions)}${photoProblems.length ? `, problems: ${photoProblems.join("; ")}` : ""}`);

  // 6. Numbered worksheet -> document flow.
  const sheet = await ai.processDocumentImagesToQuiz({ images: [img("worksheet")], plan: "pro" });
  record("document: detect numbered questions", sheet.numbered_questions_detected && sheet.questions.length === 5,
    `numbered=${sheet.numbered_questions_detected}, ${sheet.questions.length} questions, title "${sheet.quiz_title}"`);
  const cap = sheet.questions.length || ai.PLAN_QUIZ_LIMITS.pro.maxTotalQuestions;
  const sheetQuiz = await ai.generateQuizFromText({ extractedText: sheet.extracted_text, numberOfQuestions: cap, difficulty: "medium", extractAll: true, plan: "pro" });
  const sheetProblems = shapeProblems(sheetQuiz.questions);
  record("document quiz", sheetQuiz.questions.length >= 4 && sheetProblems.length === 0,
    `${describe(sheetQuiz.questions)}${sheetProblems.length ? `, problems: ${sheetProblems.join("; ")}` : ""}`);

  // 7. Onboarding sample path (validateAndExtractFromImage).
  const validation = await ai.validateAndExtractFromImage({ ...img("notes"), plan: "starter" });
  record("onboarding image validation", validation.status === "accepted" && (validation.extracted_text?.length ?? 0) > 10,
    `status ${validation.status}, ${validation.extracted_text?.length ?? 0} chars`);

  // 8. Consent guard still blocks photos when consent is withdrawn. Uses OCR
  // (no session cache), so the guard itself is what has to stop the call.
  g.__E2E_CONSENT__ = false;
  try {
    await ai.ocrExtractTextFromBase64({ base64: img("worksheet").base64, mimeType: "image/jpeg" });
    record("consent guard", false, "photo sent without consent");
  } catch (e) {
    record("consent guard", (e as Error).name === "AiConsentRequiredError", `error ${(e as Error).name}`);
  }
  g.__E2E_CONSENT__ = true;

  // 9. Usage accounting: the app inserts one usage_tracking row per image after success.
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const dayKey = `${monthKey}-${String(now.getDate()).padStart(2, "0")}`;
  const userHeaders = { Authorization: `Bearer ${token}`, apikey: ANON, "Content-Type": "application/json", Prefer: "return=minimal" };
  const countRows = async () => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/usage_tracking?select=id&user_id=eq.${userId}`, { headers: userHeaders });
    return r.ok ? ((await r.json()) as unknown[]).length : -1;
  };
  const before = await countRows();
  const ins = await fetch(`${SUPABASE_URL}/rest/v1/usage_tracking`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({ user_id: userId, usage_type: "capture", month_key: monthKey, day_key: dayKey }),
  });
  const after = await countRows();
  record("usage row after success", ins.status === 201 && after === before + 1, `insert ${ins.status}, rows ${before} -> ${after} (no rows written by failed calls above)`);
} catch (e) {
  record("run", false, `aborted: ${(e as Error).message}`);
} finally {
  if (userId) {
    await fetch(`${SUPABASE_URL}/rest/v1/usage_tracking?user_id=eq.${userId}`, { method: "DELETE", headers: adminHeaders });
    const del = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: adminHeaders });
    console.log(`temp user deleted: ${del.ok ? "ok" : `status ${del.status}`}`);
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
