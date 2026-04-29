import { httpLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import superjson from "superjson";

import type { AppRouter } from "@/backend/trpc/app-router";
import { normalizeUrlEnvValue, sanitizeEnvValue } from "@/lib/env";
import { getSafeSession } from "@/lib/supabase";

export const trpc = createTRPCReact<AppRouter>();

const PROJECT_ID_FALLBACK = "cjkkkc77oww4sr0v9w17y" as const;
const TRPC_PATH_SEGMENT = "/api/trpc" as const;
const TRPC_REQUEST_TIMEOUT_MS = 12000 as const;
const TRPC_MUTATION_TIMEOUT_MS = 25000 as const;

function sanitizeBaseUrl(value: string): string {
  return normalizeUrlEnvValue(value).replace(/\/+$/, "");
}

function isWebEnvironment(): boolean {
  return typeof window !== "undefined" && typeof window.location?.origin === "string" && window.location.origin.length > 0;
}

function getWebBaseUrl(): string {
  if (isWebEnvironment()) {
    return sanitizeBaseUrl(window.location.origin);
  }

  return "";
}

function getConfiguredBaseUrl(): string {
  const envUrl = normalizeUrlEnvValue(process.env.EXPO_PUBLIC_RORK_API_BASE_URL);
  if (envUrl.length === 0) {
    return "";
  }

  try {
    const parsedUrl = new URL(envUrl);
    const normalizedPath = parsedUrl.pathname.replace(/\/+$/, "");
    const resolvedBaseUrl = `${parsedUrl.origin}${normalizedPath}`;
    console.log("[tRPC] Using EXPO_PUBLIC_RORK_API_BASE_URL base URL", resolvedBaseUrl);
    return sanitizeBaseUrl(resolvedBaseUrl);
  } catch (error) {
    console.log("[tRPC] Invalid EXPO_PUBLIC_RORK_API_BASE_URL, falling back", envUrl, error);
    return "";
  }
}

function getProjectFallbackBaseUrl(): string {
  const projectId = sanitizeEnvValue(process.env.EXPO_PUBLIC_PROJECT_ID) || PROJECT_ID_FALLBACK;
  if (!projectId) {
    return "";
  }

  const projectBaseUrl = `https://dev-${projectId}.rorktest.dev`;
  console.log("[tRPC] Using project fallback base URL", projectBaseUrl);
  return projectBaseUrl;
}

function getBaseUrlCandidates(): string[] {
  const candidates = isWebEnvironment()
    ? [getWebBaseUrl(), getConfiguredBaseUrl(), getProjectFallbackBaseUrl()]
    : [getConfiguredBaseUrl(), getProjectFallbackBaseUrl(), getWebBaseUrl()];
  const seen = new Set<string>();

  return candidates.filter((candidate) => {
    const normalizedCandidate = sanitizeBaseUrl(candidate);
    if (!normalizedCandidate || seen.has(normalizedCandidate)) {
      return false;
    }

    seen.add(normalizedCandidate);
    return true;
  });
}

function buildTrpcUrl(baseUrl: string): string {
  if (baseUrl.endsWith("/api")) {
    return `${baseUrl}/trpc`;
  }

  return `${baseUrl}${TRPC_PATH_SEGMENT}`;
}

function getTrpcUrlCandidates(): string[] {
  const candidates = getBaseUrlCandidates().map(buildTrpcUrl);
  if (candidates.length === 0) {
    throw new Error("Unable to resolve API base URL for tRPC requests");
  }

  return candidates;
}

function isNetworkFetchError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message?.trim().toLowerCase() ?? "";
  return message === "failed to fetch"
    || message === "typeerror: failed to fetch"
    || message.includes("network request failed")
    || message.includes("load failed")
    || message.includes("fetch failed")
    || message.includes("networkerror")
    || message.includes("network connection was lost");
}

function isRequestTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function getRequestPathSuffix(requestUrl: string): string {
  const trpcPathIndex = requestUrl.indexOf(TRPC_PATH_SEGMENT);
  if (trpcPathIndex >= 0) {
    return requestUrl.slice(trpcPathIndex + TRPC_PATH_SEGMENT.length);
  }

  try {
    const fallbackBaseUrl = getWebBaseUrl() || "https://placeholder.invalid";
    const parsedRequestUrl = new URL(requestUrl, fallbackBaseUrl);
    return parsedRequestUrl.search;
  } catch (error) {
    console.log("[tRPC] Failed to derive request path suffix", requestUrl, error);
    return "";
  }
}

function buildFallbackRequestUrls(requestUrl: string, candidateUrls: string[]): string[] {
  const requestPathSuffix = getRequestPathSuffix(requestUrl);
  return candidateUrls
    .filter((candidateUrl) => !requestUrl.startsWith(candidateUrl))
    .map((candidateUrl) => `${candidateUrl}${requestPathSuffix}`);
}

type RequestLike = {
  url: string;
};

function hasRequestUrl(value: unknown): value is RequestLike {
  return typeof value === "object" && value !== null && "url" in value && typeof value.url === "string";
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }

  if (typeof URL !== "undefined" && input instanceof URL) {
    return input.toString();
  }

  if (hasRequestUrl(input)) {
    return input.url;
  }

  console.log("[tRPC] Unable to determine request URL from input");
  return "";
}

function isMutationRequest(options: RequestInit | undefined): boolean {
  return options?.method?.toUpperCase() === "POST";
}

async function fetchWithTimeout(requestUrl: string, options: RequestInit | undefined): Promise<Response> {
  if (typeof AbortController === "undefined" || options?.signal) {
    return await fetch(requestUrl, options);
  }

  const timeoutMs = isMutationRequest(options) ? TRPC_MUTATION_TIMEOUT_MS : TRPC_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(requestUrl, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

function isHtmlResponse(response: Response): boolean {
  const contentType = response.headers.get("content-type") ?? "";
  return contentType.includes("text/html");
}

async function validateResponse(response: Response, requestUrl: string): Promise<Response> {
  const bodyText = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  console.log("[tRPC] Response status:", response.status, "content-type:", contentType, "body preview:", bodyText.slice(0, 300), requestUrl);

  let isValidJson = false;
  if (bodyText) {
    const trimmed = bodyText.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        JSON.parse(trimmed);
        isValidJson = true;
      } catch (parseError) {
        console.log("[tRPC] Response body looks like JSON but failed to parse:", trimmed.slice(0, 500), requestUrl, parseError);
      }
    }
  }

  if (isValidJson) {
    const jsonHeaders = new Headers(response.headers);
    jsonHeaders.set("content-type", "application/json");
    return new Response(bodyText, {
      status: response.status,
      statusText: response.statusText,
      headers: jsonHeaders,
    });
  }

  if (isHtmlResponse(response) && !response.ok) {
    console.log("[tRPC] Received HTML error response:", response.status, requestUrl);
    throw new Error(
      `The server returned an error (${response.status}). Please try again later.`
    );
  }

  if (isHtmlResponse(response)) {
    console.log("[tRPC] Received HTML response on success:", response.status, requestUrl);
    throw new Error(
      "The server returned an unexpected response. Please try again later."
    );
  }

  if (!bodyText || bodyText.trim().length === 0) {
    console.log("[tRPC] Empty response body:", response.status, requestUrl);
    throw new Error(
      "The server returned an empty response. Please try again later."
    );
  }

  console.log("[tRPC] Response body is not valid JSON:", bodyText.slice(0, 500), requestUrl);
  throw new Error(
    "The server returned an unexpected response. Please try again later."
  );
}

async function fetchTrpcRequest(requestUrl: string, options: RequestInit | undefined, candidateUrls: string[]): Promise<Response> {
  try {
    const response = await fetchWithTimeout(requestUrl, options);
    return await validateResponse(response, requestUrl);
  } catch (error) {
    console.log("[tRPC] Request failed:", requestUrl, error);
    if (!isNetworkFetchError(error) && !isRequestTimeoutError(error)) {
      throw error;
    }

    const fallbackUrls = buildFallbackRequestUrls(requestUrl, candidateUrls);
    console.log("[tRPC] Retrying request with fallbacks:", JSON.stringify(fallbackUrls));

    for (const fallbackUrl of fallbackUrls) {
      try {
        console.log("[tRPC] Retrying request:", fallbackUrl);
        const fallbackResponse = await fetchWithTimeout(fallbackUrl, options);
        return await validateResponse(fallbackResponse, fallbackUrl);
      } catch (fallbackError) {
        console.log("[tRPC] Fallback request failed:", fallbackUrl, fallbackError);
      }
    }

    throw new Error("Unable to reach the app server right now. Please check your connection and try again.");
  }
}

const trpcUrlCandidates = getTrpcUrlCandidates();
const trpcUrl = trpcUrlCandidates[0];
console.log("[tRPC] Configured client URL candidates:", JSON.stringify(trpcUrlCandidates));
console.log("[tRPC] Primary client URL:", trpcUrl);

export const trpcClient = trpc.createClient({
  links: [
    httpLink({
      url: trpcUrl,
      transformer: superjson,
      async headers() {
        const session = await getSafeSession();
        const token = session?.access_token;
        return {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        };
      },
      fetch(url, options) {
        const requestUrl = getRequestUrl(url);
        console.log("[tRPC] Request starting:", requestUrl);
        return fetchTrpcRequest(requestUrl, options, trpcUrlCandidates);
      },
    }),
  ],
});
