/**
 * Checks that OpenAI strict structured output accepts the document-scan
 * schema shape used by expo/lib/ai.ts (every key required, nullable allowed).
 * Run with `rork env run -- node scripts/smoke-ai-schema.mjs`. Prints no secrets.
 */

const KEY = process.env.OPEN_AI_KEY;
if (!KEY) {
  console.error("missing OPEN_AI_KEY");
  process.exit(1);
}

const nullableString = { type: ["string", "null"] };
const schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "status", "reason", "extracted_text", "quiz_title", "numbered_questions_detected",
    "questions", "appears_to_continue", "continuation_reason", "partial_question_detected",
  ],
  properties: {
    status: { type: "string", enum: ["accepted", "rejected"] },
    reason: nullableString,
    extracted_text: { type: "string" },
    quiz_title: nullableString,
    numbered_questions_detected: { type: "boolean" },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question_number", "question_text", "options", "answer"],
        properties: {
          question_number: { type: "integer" },
          question_text: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          answer: nullableString,
        },
      },
    },
    appears_to_continue: { type: "boolean" },
    continuation_reason: nullableString,
    partial_question_detected: { type: "boolean" },
  },
};

const res = await fetch("https://api.openai.com/v1/chat/completions", {
  method: "POST",
  headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model: "gpt-4o-mini",
    messages: [{
      role: "user",
      content: "Analyze this study text as if it were a scanned page: '1. What is 2+2? A) 3 B) 4  2. Capital of France? A) Paris B) Rome'",
    }],
    response_format: { type: "json_schema", json_schema: { name: "response", strict: true, schema } },
  }),
});
const body = await res.json();
if (!res.ok) {
  console.log(`SCHEMA FAIL: status ${res.status}: ${body?.error?.message}`);
  process.exit(1);
}
const parsed = JSON.parse(body.choices[0].message.content);
console.log(`SCHEMA PASS: status=${parsed.status}, questions=${parsed.questions.length}, quiz_title=${JSON.stringify(parsed.quiz_title)}`);
