import * as z from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, publicProcedure } from "../create-context";

const FROM_EMAIL = "Study Bully <noreply@studybully.ndstriistudios.com>";
const PARENT_VERIFICATION_RATE_LIMIT_MS = 60 * 1000;
const PARENT_VERIFICATION_EXPIRY_MS = 10 * 60 * 1000;
const parentVerificationLastSentAt = new Map<string, number>();
const parentVerificationCodeStore = new Map<string, {
  code: string;
  expiresAt: number;
  childUserId: string;
}>();

function getEnvValue(key: string, env: Record<string, string | undefined> | undefined): string {
  const contextValue = env?.[key]?.trim();
  if (contextValue) {
    return contextValue;
  }

  if (typeof process !== "undefined") {
    return process.env[key]?.trim() ?? "";
  }

  return "";
}

function parseJsonText(text: string): { id?: string; message?: string } | null {
  const trimmed = text.trim();
  if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
    return null;
  }

  try {
    return JSON.parse(trimmed) as { id?: string; message?: string };
  } catch (error) {
    console.log("[Verification] Failed to parse JSON response:", error);
    return null;
  }
}

function generateVerificationCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function buildVerificationEmailHtml(childName: string, code: string): string {
  return `
    <div style="background:#f5f7fb;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px;border:1px solid #e5e7eb;box-shadow:0 18px 40px rgba(15,23,42,0.08);">
        <div style="display:inline-block;padding:8px 14px;border-radius:999px;background:#e0f2fe;color:#075985;font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">Parent Verification</div>
        <h1 style="font-size:28px;line-height:1.1;margin:18px 0 10px;color:#0f172a;">Confirm access for ${childName}</h1>
        <p style="font-size:15px;line-height:1.7;color:#475569;margin:0 0 22px;">Your child is registering for Study Bully and needs your email verified before entering the app.</p>
        <div style="margin:28px 0;padding:24px;border-radius:20px;background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 100%);text-align:center;">
          <div style="font-size:12px;line-height:1;color:#bfdbfe;font-weight:700;letter-spacing:0.24em;text-transform:uppercase;margin-bottom:12px;">Verification Code</div>
          <div style="font-size:40px;line-height:1;color:#ffffff;font-weight:800;letter-spacing:0.28em;">${code}</div>
        </div>
        <p style="font-size:14px;line-height:1.7;color:#475569;margin:0;">This code expires in 10 minutes. If you did not expect this request, you can ignore this email.</p>
      </div>
    </div>
  `;
}

export const verificationRouter = createTRPCRouter({
  sendCode: publicProcedure
    .input(
      z.object({
        parentEmail: z.string().email(),
        childUserId: z.string(),
        childName: z.string().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { parentEmail, childName, childUserId } = input;
      const normalizedParentEmail = parentEmail.trim().toLowerCase();
      const now = Date.now();
      const lastSentAt = parentVerificationLastSentAt.get(normalizedParentEmail) ?? 0;
      const msSinceLastSend = lastSentAt > 0 ? now - lastSentAt : null;
      const resendApiKey = getEnvValue("RESEND_API_KEY", ctx.env);

      console.log("[Verification] sendCode called", {
        parentEmail: normalizedParentEmail,
        childUserId,
        msSinceLastSend,
      });

      if (!resendApiKey) {
        console.log("[Verification] RESEND_API_KEY not configured");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Email service is not configured. Please try again later.",
        });
      }

      if (lastSentAt > 0 && now - lastSentAt < PARENT_VERIFICATION_RATE_LIMIT_MS) {
        console.log("[Verification] sendCode blocked by server cooldown for", normalizedParentEmail);
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many attempts. Please wait a minute before trying again.",
        });
      }

      const verificationCode = generateVerificationCode();
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 20000) : null;

      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: FROM_EMAIL,
            to: [normalizedParentEmail],
            subject: `Parent verification code for ${childName ?? "your child"}`,
            html: buildVerificationEmailHtml(childName ?? "Your child", verificationCode),
          }),
          ...(controller ? { signal: controller.signal } : {}),
        });

        const contentType = response.headers.get("content-type") ?? "";
        const responseText = await response.text();
        const responsePreview = responseText.trim().slice(0, 400);
        const parsed = parseJsonText(responseText);

        if (!response.ok) {
          console.log("[Verification] Resend API error:", response.status, contentType, responsePreview);
          const apiMessage = parsed?.message ?? "";
          const loweredMessage = apiMessage.toLowerCase();
          const isRateLimit = response.status === 429 || loweredMessage.includes("rate") || loweredMessage.includes("too many");
          throw new TRPCError({
            code: isRateLimit ? "TOO_MANY_REQUESTS" : "INTERNAL_SERVER_ERROR",
            message: isRateLimit
              ? "Too many attempts. Please wait a minute before trying again."
              : apiMessage || "Failed to send verification email. Please try again later.",
          });
        }

        parentVerificationLastSentAt.set(normalizedParentEmail, now);
        parentVerificationCodeStore.set(normalizedParentEmail, {
          code: verificationCode,
          expiresAt: now + PARENT_VERIFICATION_EXPIRY_MS,
          childUserId,
        });
        console.log("[Verification] Parent verification email sent successfully", {
          parentEmail: normalizedParentEmail,
          childUserId,
          resendId: parsed?.id ?? "unknown",
        });
        return { success: true };
      } catch (error) {
        console.log("[Verification] sendCode error:", error);
        if (error instanceof TRPCError) {
          throw error;
        }

        const isAbort = error instanceof Error && error.name === "AbortError";
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: isAbort
            ? "Email service timed out. Please try again."
            : "Failed to send verification email. Please try again later.",
        });
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }
    }),

  verifyCode: publicProcedure
    .input(
      z.object({
        parentEmail: z.string().email(),
        code: z.string().length(6),
        childUserId: z.string(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const normalizedParentEmail = input.parentEmail.trim().toLowerCase();
      const normalizedCode = input.code.trim();
      const storedVerification = parentVerificationCodeStore.get(normalizedParentEmail);

      console.log("[Verification] Verifying OTP for", normalizedParentEmail, "child:", input.childUserId, {
        hasStoredVerification: Boolean(storedVerification),
      });

      if (!storedVerification) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No verification code was found. Please request a new one.",
        });
      }

      if (storedVerification.childUserId !== input.childUserId) {
        console.log("[Verification] Stored verification child mismatch", {
          expectedChildUserId: storedVerification.childUserId,
          receivedChildUserId: input.childUserId,
        });
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "This verification code does not match the current account.",
        });
      }

      if (Date.now() > storedVerification.expiresAt) {
        parentVerificationCodeStore.delete(normalizedParentEmail);
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "The verification code has expired. Please request a new one.",
        });
      }

      if (storedVerification.code !== normalizedCode) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid or expired verification code. Please request a new one.",
        });
      }

      const { error: profileError } = await ctx.supabase
        .from("profiles")
        .update({ parent_email_verified: true, parental_consent: true })
        .eq("id", input.childUserId);

      if (profileError) {
        console.log("[Verification] Profile update error:", profileError.message);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Verification succeeded, but we could not finish updating the account. Please try again.",
        });
      }

      parentVerificationCodeStore.delete(normalizedParentEmail);
      console.log("[Verification] Profile updated for child:", input.childUserId);
      return { success: true };
    }),
});
