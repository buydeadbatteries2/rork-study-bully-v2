import { createOpenAI, type OpenAIProvider } from "@ai-sdk/openai";
import {
  APICallError,
  generateObject as sdkGenerateObject,
  generateText as sdkGenerateText,
  type ModelMessage,
  type ToolSet,
  stepCountIs,
} from "ai";
import type { z } from "zod";

import { AiConsentRequiredError, hasAiConsent } from "@/lib/aiConsent";
import { getSafeSession } from "@/lib/supabase";

/**
 * AI provider: the app talks to our own OpenAI proxy (Study Bully API), which
 * holds the OpenAI key server-side and verifies the caller's Supabase session.
 * The key never enters the app bundle.
 */
export const AI_MODEL_ID = "gpt-4o-mini";

const PROXY_BASE_URL = (process.env["EXPO_PUBLIC_SB_AI_PROXY_URL"] ?? "").replace(/\/+$/, "");
// The AI SDK requires a non-empty apiKey; the real secret lives in the proxy.
const PROXY_PLACEHOLDER_KEY = "managed-server-side";

let providerInstance: OpenAIProvider | null = null;

async function getProxyAccessToken(): Promise<string> {
  const session = await getSafeSession();
  return session?.access_token ?? "";
}

function getProvider(): OpenAIProvider {
  if (!providerInstance) {
    if (!PROXY_BASE_URL) {
      throw new Error("AI is not available right now. Please try again later.");
    }
    providerInstance = createOpenAI({
      baseURL: `${PROXY_BASE_URL}/openai/v1`,
      apiKey: PROXY_PLACEHOLDER_KEY,
      // Inject the signed-in user's Supabase token per request; the proxy
      // verifies it before forwarding anything to OpenAI.
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers);
        const token = await getProxyAccessToken();
        if (token) {
          headers.set("Authorization", `Bearer ${token}`);
        }
        return fetch(input, { ...init, headers });
      },
    });
  }
  return providerInstance;
}

// Vercel refuses request bodies over 4.5 MB; keep headroom for the prompt.
const MAX_IMAGE_BASE64_CHARS = 4_200_000;

type TextPart = { type: "text"; text: string };
type ImagePart = { type: "image"; image: string };

export type AiMessage =
  | { role: "user"; content: string | (TextPart | ImagePart)[] }
  | { role: "assistant"; content: string | TextPart[] };

export type AiCallOptions = {
  /** Set when the request carries personal data (photos, chats, performance). */
  personalData?: boolean;
  maxOutputTokens?: number;
  system?: string;
};

function parseDataUrl(value: string): { data: string; mediaType: string } {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(value);
  if (match) return { mediaType: match[1], data: match[2] };
  return { mediaType: "image/jpeg", data: value };
}

function toModelMessages(messages: AiMessage[]): ModelMessage[] {
  let imageChars = 0;
  const converted = messages.map((message): ModelMessage => {
    if (message.role === "assistant") {
      return { role: "assistant", content: message.content };
    }
    if (typeof message.content === "string") {
      return { role: "user", content: message.content };
    }
    return {
      role: "user",
      content: message.content.map((part) => {
        if (part.type === "text") return part;
        const { data, mediaType } = parseDataUrl(part.image);
        imageChars += data.length;
        return { type: "image" as const, image: data, mediaType };
      }),
    };
  });
  if (imageChars > MAX_IMAGE_BASE64_CHARS) {
    throw new Error("This image is too large to process. Please try a smaller or clearer photo.");
  }
  return converted;
}

function friendlyError(error: unknown): Error {
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    console.log("[aiGateway] API error", { status });
    if (status === 402) return new Error("AI is temporarily unavailable. Please try again later.");
    if (status === 413) return new Error("This image is too large to process. Please try a smaller photo.");
    if (status === 429) return new Error("Lots of people are studying right now. Please try again in a moment.");
    if (status === 401 || status === 403) return new Error("Sign in to use AI features.");
  }
  return error instanceof Error ? error : new Error("Something went wrong with AI. Please try again.");
}

async function guard(options?: AiCallOptions) {
  if (options?.personalData && !(await hasAiConsent())) {
    throw new AiConsentRequiredError();
  }
}

/** Drop-in for the old toolkit `generateText(prompt | { messages })`, returns the text. */
export async function generateText(
  input: string | { messages: AiMessage[] },
  options?: AiCallOptions,
): Promise<string> {
  await guard(options);
  try {
    const base = {
      model: getProvider().chat(AI_MODEL_ID),
      maxOutputTokens: options?.maxOutputTokens,
      system: options?.system,
    };
    const result =
      typeof input === "string"
        ? await sdkGenerateText({ ...base, prompt: input })
        : await sdkGenerateText({ ...base, messages: toModelMessages(input.messages) });
    return result.text;
  } catch (e) {
    throw friendlyError(e);
  }
}

/** Drop-in for the old toolkit `generateObject({ messages, schema })`, returns the object. */
export async function generateObject<S extends z.ZodType>(
  input: { messages: AiMessage[]; schema: S },
  options?: AiCallOptions,
): Promise<z.infer<S>> {
  await guard(options);
  try {
    const result = await sdkGenerateObject({
      model: getProvider().chat(AI_MODEL_ID),
      schema: input.schema,
      messages: toModelMessages(input.messages),
      system: options?.system,
    });
    return result.object as z.infer<S>;
  } catch (e) {
    throw friendlyError(e);
  }
}

export type ChatTurnResult = {
  text: string;
  toolOutputs: { toolName: string; output: unknown }[];
};

/** One chat turn with optional tools (counselor). Runs tool calls and returns the final reply. */
export async function chatWithTools(params: {
  system: string;
  messages: AiMessage[];
  tools: ToolSet;
}): Promise<ChatTurnResult> {
  await guard({ personalData: true });
  try {
    const result = await sdkGenerateText({
      model: getProvider().chat(AI_MODEL_ID),
      system: params.system,
      messages: toModelMessages(params.messages),
      tools: params.tools,
      stopWhen: stepCountIs(3),
    });
    const toolOutputs = result.steps.flatMap((step) =>
      step.toolResults.map((r) => ({ toolName: r.toolName, output: r.output as unknown })),
    );
    return { text: result.text, toolOutputs };
  } catch (e) {
    throw friendlyError(e);
  }
}
