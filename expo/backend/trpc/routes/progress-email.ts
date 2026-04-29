import * as z from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, publicProcedure } from "../create-context";

const FROM_EMAIL = "Study Bully <noreply@studybully.ndstriistudios.com>";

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

function parseJsonText(text: string): { id?: string } | null {
  const trimmed = text.trim();
  if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
    return null;
  }

  try {
    return JSON.parse(trimmed) as { id?: string };
  } catch (error) {
    console.log("[ProgressEmail] Failed to parse JSON text:", error);
    return null;
  }
}

function buildSchoolEmailHtml(
  childName: string,
  childAge: string | undefined,
  gradeLevel: string | undefined,
  sparringPartners: string[],
  analytics: {
    totalQuizzes: number;
    totalResults: number;
    averageScore: number;
    perfectScores: number;
    recentAverage: number;
    trend: number;
    quizzesByDifficulty: { easy: number; medium: number; hard: number };
    avgTimeTakenSeconds: number;
    avgTimePerQuestion: number;
    easiestQuiz: { quizTitle: string; scorePercent: number; timeTakenSeconds: number } | null;
    hardestQuiz: { quizTitle: string; scorePercent: number; timeTakenSeconds: number } | null;
  },
) {
  const trendText =
    analytics.trend > 0
      ? `📈 Improving by ${analytics.trend}% compared to earlier quizzes`
      : analytics.trend < 0
      ? `📉 Down ${Math.abs(analytics.trend)}% compared to earlier quizzes — may need extra support`
      : "📊 Scores are steady";

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  const gradeLabel = gradeLevel === "elementary" ? "Elementary School" : gradeLevel === "middle" ? "Middle School" : gradeLevel === "high" ? "High School" : gradeLevel ?? "School";

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #F5F5F4; }
    .container { max-width: 600px; margin: 0 auto; background: #FFFFFF; border-radius: 16px; overflow: hidden; margin-top: 20px; margin-bottom: 20px; }
    .header { background: linear-gradient(135deg, #FACC15, #F59E0B); padding: 32px 24px; text-align: center; }
    .header h1 { color: #1C1917; font-size: 24px; margin: 0 0 8px 0; }
    .header p { color: #44403C; font-size: 14px; margin: 0; }
    .content { padding: 24px; }
    .greeting { font-size: 16px; color: #1C1917; margin-bottom: 16px; line-height: 1.5; }
    .stats-grid { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 24px; }
    .stat-card { background: #FAFAF9; border: 1px solid #E7E5E4; border-radius: 12px; padding: 16px; flex: 1; min-width: 120px; text-align: center; }
    .stat-value { font-size: 28px; font-weight: 800; color: #1C1917; }
    .stat-label { font-size: 12px; color: #78716C; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.5px; }
    .section { margin-bottom: 20px; }
    .section-title { font-size: 16px; font-weight: 700; color: #1C1917; margin-bottom: 12px; border-bottom: 2px solid #FACC15; padding-bottom: 6px; }
    .trend-banner { padding: 12px 16px; border-radius: 10px; font-size: 14px; font-weight: 600; margin-bottom: 16px; }
    .trend-up { background: #ECFDF5; color: #059669; }
    .trend-down { background: #FEF2F2; color: #DC2626; }
    .trend-neutral { background: #F0F9FF; color: #0284C7; }
    .difficulty-row { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; font-size: 14px; }
    .difficulty-label { width: 70px; font-weight: 600; color: #78716C; }
    .difficulty-value { font-weight: 700; color: #1C1917; }
    .quiz-card { background: #FAFAF9; border: 1px solid #E7E5E4; border-radius: 10px; padding: 14px; margin-bottom: 10px; }
    .quiz-card-title { font-size: 13px; font-weight: 700; margin-bottom: 4px; }
    .quiz-card-details { font-size: 12px; color: #78716C; }
    .footer { padding: 20px 24px; background: #FAFAF9; border-top: 1px solid #E7E5E4; text-align: center; font-size: 12px; color: #78716C; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📚 Study Bully Progress Report</h1>
      <p>${childName}'s Learning Insights</p>
    </div>
    <div class="content">
      <p class="greeting">
        Hello,<br><br>
        Here is ${childName}'s latest study progress on Study Bully.
        ${childAge ? ` Age: ${childAge} • ` : ""}${gradeLabel}
      </p>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-value">${analytics.totalQuizzes}</div>
          <div class="stat-label">Total Quizzes</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${analytics.totalResults}</div>
          <div class="stat-label">Completed</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${analytics.averageScore}%</div>
          <div class="stat-label">Avg Score</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${analytics.perfectScores}</div>
          <div class="stat-label">Perfect Scores</div>
        </div>
      </div>

      <div class="trend-banner ${analytics.trend > 0 ? "trend-up" : analytics.trend < 0 ? "trend-down" : "trend-neutral"}">
        ${trendText}
      </div>

      <div class="section">
        <div class="section-title">Quiz Difficulty Breakdown</div>
        <div class="difficulty-row">
          <span class="difficulty-label">Easy</span>
          <span class="difficulty-value">${analytics.quizzesByDifficulty.easy} quizzes</span>
        </div>
        <div class="difficulty-row">
          <span class="difficulty-label">Medium</span>
          <span class="difficulty-value">${analytics.quizzesByDifficulty.medium} quizzes</span>
        </div>
        <div class="difficulty-row">
          <span class="difficulty-label">Hard</span>
          <span class="difficulty-value">${analytics.quizzesByDifficulty.hard} quizzes</span>
        </div>
      </div>

      <div class="section">
        <div class="section-title">Timing & Performance</div>
        <div class="difficulty-row">
          <span class="difficulty-label">Avg Quiz</span>
          <span class="difficulty-value">${formatTime(analytics.avgTimeTakenSeconds)}</span>
        </div>
        <div class="difficulty-row">
          <span class="difficulty-label">Avg/Question</span>
          <span class="difficulty-value">${analytics.avgTimePerQuestion}s</span>
        </div>
        ${analytics.recentAverage > 0 ? `
        <div class="difficulty-row">
          <span class="difficulty-label">Recent Avg</span>
          <span class="difficulty-value">${analytics.recentAverage}%</span>
        </div>
        ` : ""}
      </div>

      ${analytics.easiestQuiz ? `
      <div class="section">
        <div class="section-title">Quiz Highlights</div>
        <div class="quiz-card">
          <div class="quiz-card-title" style="color: #059669;">🏆 Best Performance</div>
          <div class="quiz-card-details">
            ${analytics.easiestQuiz.quizTitle} — Score: ${analytics.easiestQuiz.scorePercent}% • Time: ${formatTime(analytics.easiestQuiz.timeTakenSeconds)}
          </div>
        </div>
        ${analytics.hardestQuiz ? `
        <div class="quiz-card">
          <div class="quiz-card-title" style="color: #DC2626;">🎯 Needs Improvement</div>
          <div class="quiz-card-details">
            ${analytics.hardestQuiz.quizTitle} — Score: ${analytics.hardestQuiz.scorePercent}% • Time: ${formatTime(analytics.hardestQuiz.timeTakenSeconds)}
          </div>
        </div>
        ` : ""}
      </div>
      ` : ""}

      ${sparringPartners.length > 0 ? `
      <div class="section">
        <div class="section-title">🤝 Sparring Partners (${sparringPartners.length})</div>
        <p style="font-size: 13px; color: #78716C; margin-bottom: 10px;">These are ${childName}'s current study sparring partners on Study Bully:</p>
        <div style="display: flex; flex-wrap: wrap; gap: 8px;">
          ${sparringPartners.map((name) => `<span style="display: inline-block; background: #F0F9FF; border: 1px solid #BAE6FD; border-radius: 8px; padding: 6px 12px; font-size: 13px; font-weight: 600; color: #0284C7;">${name}</span>`).join("")}
        </div>
      </div>
      ` : ""}

      <p style="font-size: 14px; color: #78716C; line-height: 1.6; margin-top: 20px;">
        Keep encouraging ${childName} to study regularly! Consistent practice leads to better results. 💪
      </p>
    </div>
    <div class="footer">
      This email was sent from Study Bully at your child's request.<br>
      You are receiving this because your email was verified as a parent/guardian.
    </div>
  </div>
</body>
</html>`;
}

function buildCollegeCareersEmailHtml(
  userName: string,
  edition: string,
  editionDetails: string | undefined,
  analytics: {
    totalQuizzes: number;
    totalResults: number;
    averageScore: number;
    perfectScores: number;
    recentAverage: number;
    trend: number;
    quizzesByDifficulty: { easy: number; medium: number; hard: number };
    avgTimeTakenSeconds: number;
    avgTimePerQuestion: number;
    easiestQuiz: { quizTitle: string; scorePercent: number; timeTakenSeconds: number } | null;
    hardestQuiz: { quizTitle: string; scorePercent: number; timeTakenSeconds: number } | null;
  },
) {
  const isCollege = edition === "college";
  const headerGradient = isCollege
    ? "linear-gradient(135deg, #F59E0B, #D97706)"
    : "linear-gradient(135deg, #3B82F6, #2563EB)";
  const accentColor = isCollege ? "#F59E0B" : "#3B82F6";
  const editionLabel = isCollege ? "College Years" : "Careers";

  const trendText =
    analytics.trend > 0
      ? `📈 Improving by ${analytics.trend}% compared to earlier quizzes`
      : analytics.trend < 0
      ? `📉 Down ${Math.abs(analytics.trend)}% compared to earlier quizzes`
      : "📊 Scores are steady";

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  const encouragement = isCollege
    ? `Keep up the great work, ${userName}! Consistent studying is the key to academic success. 🎓`
    : `Keep pushing forward, ${userName}! Continuous learning drives career growth. 💼`;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #F5F5F4; }
    .container { max-width: 600px; margin: 0 auto; background: #FFFFFF; border-radius: 16px; overflow: hidden; margin-top: 20px; margin-bottom: 20px; }
    .header { background: ${headerGradient}; padding: 32px 24px; text-align: center; }
    .header h1 { color: #FFFFFF; font-size: 24px; margin: 0 0 8px 0; }
    .header p { color: rgba(255,255,255,0.85); font-size: 14px; margin: 0; }
    .content { padding: 24px; }
    .greeting { font-size: 16px; color: #1C1917; margin-bottom: 16px; line-height: 1.5; }
    .stats-grid { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 24px; }
    .stat-card { background: #FAFAF9; border: 1px solid #E7E5E4; border-radius: 12px; padding: 16px; flex: 1; min-width: 120px; text-align: center; }
    .stat-value { font-size: 28px; font-weight: 800; color: #1C1917; }
    .stat-label { font-size: 12px; color: #78716C; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.5px; }
    .section { margin-bottom: 20px; }
    .section-title { font-size: 16px; font-weight: 700; color: #1C1917; margin-bottom: 12px; border-bottom: 2px solid ${accentColor}; padding-bottom: 6px; }
    .trend-banner { padding: 12px 16px; border-radius: 10px; font-size: 14px; font-weight: 600; margin-bottom: 16px; }
    .trend-up { background: #ECFDF5; color: #059669; }
    .trend-down { background: #FEF2F2; color: #DC2626; }
    .trend-neutral { background: #F0F9FF; color: #0284C7; }
    .difficulty-row { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; font-size: 14px; }
    .difficulty-label { width: 70px; font-weight: 600; color: #78716C; }
    .difficulty-value { font-weight: 700; color: #1C1917; }
    .quiz-card { background: #FAFAF9; border: 1px solid #E7E5E4; border-radius: 10px; padding: 14px; margin-bottom: 10px; }
    .quiz-card-title { font-size: 13px; font-weight: 700; margin-bottom: 4px; }
    .quiz-card-details { font-size: 12px; color: #78716C; }
    .footer { padding: 20px 24px; background: #FAFAF9; border-top: 1px solid #E7E5E4; text-align: center; font-size: 12px; color: #78716C; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📚 Study Bully Progress Report</h1>
      <p>${userName}'s ${editionLabel} Edition Insights</p>
    </div>
    <div class="content">
      <p class="greeting">
        Hello,<br><br>
        Here is ${userName}'s latest study progress on Study Bully (${editionLabel} Edition).
        ${editionDetails ? `<br>${editionDetails}` : ""}
      </p>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-value">${analytics.totalQuizzes}</div>
          <div class="stat-label">Total Quizzes</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${analytics.totalResults}</div>
          <div class="stat-label">Completed</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${analytics.averageScore}%</div>
          <div class="stat-label">Avg Score</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${analytics.perfectScores}</div>
          <div class="stat-label">Perfect Scores</div>
        </div>
      </div>

      <div class="trend-banner ${analytics.trend > 0 ? "trend-up" : analytics.trend < 0 ? "trend-down" : "trend-neutral"}">
        ${trendText}
      </div>

      <div class="section">
        <div class="section-title">Quiz Difficulty Breakdown</div>
        <div class="difficulty-row">
          <span class="difficulty-label">Easy</span>
          <span class="difficulty-value">${analytics.quizzesByDifficulty.easy} quizzes</span>
        </div>
        <div class="difficulty-row">
          <span class="difficulty-label">Medium</span>
          <span class="difficulty-value">${analytics.quizzesByDifficulty.medium} quizzes</span>
        </div>
        <div class="difficulty-row">
          <span class="difficulty-label">Hard</span>
          <span class="difficulty-value">${analytics.quizzesByDifficulty.hard} quizzes</span>
        </div>
      </div>

      <div class="section">
        <div class="section-title">Timing & Performance</div>
        <div class="difficulty-row">
          <span class="difficulty-label">Avg Quiz</span>
          <span class="difficulty-value">${formatTime(analytics.avgTimeTakenSeconds)}</span>
        </div>
        <div class="difficulty-row">
          <span class="difficulty-label">Avg/Question</span>
          <span class="difficulty-value">${analytics.avgTimePerQuestion}s</span>
        </div>
        ${analytics.recentAverage > 0 ? `
        <div class="difficulty-row">
          <span class="difficulty-label">Recent Avg</span>
          <span class="difficulty-value">${analytics.recentAverage}%</span>
        </div>
        ` : ""}
      </div>

      ${analytics.easiestQuiz ? `
      <div class="section">
        <div class="section-title">Quiz Highlights</div>
        <div class="quiz-card">
          <div class="quiz-card-title" style="color: #059669;">🏆 Best Performance</div>
          <div class="quiz-card-details">
            ${analytics.easiestQuiz.quizTitle} — Score: ${analytics.easiestQuiz.scorePercent}% • Time: ${formatTime(analytics.easiestQuiz.timeTakenSeconds)}
          </div>
        </div>
        ${analytics.hardestQuiz ? `
        <div class="quiz-card">
          <div class="quiz-card-title" style="color: #DC2626;">🎯 Needs Improvement</div>
          <div class="quiz-card-details">
            ${analytics.hardestQuiz.quizTitle} — Score: ${analytics.hardestQuiz.scorePercent}% • Time: ${formatTime(analytics.hardestQuiz.timeTakenSeconds)}
          </div>
        </div>
        ` : ""}
      </div>
      ` : ""}

      <p style="font-size: 14px; color: #78716C; line-height: 1.6; margin-top: 20px;">
        ${encouragement}
      </p>
    </div>
    <div class="footer">
      This progress report was sent from Study Bully at the user's request.<br>
      ${editionLabel} Edition — Powered by Study Bully
    </div>
  </div>
</body>
</html>`;
}

export const progressEmailRouter = createTRPCRouter({
  sendProgressEmail: publicProcedure
    .input(
      z.object({
        parentEmail: z.string().email(),
        childName: z.string(),
        childAge: z.string().optional(),
        gradeLevel: z.string().optional(),
        edition: z.enum(["school", "college", "careers"]).optional(),
        editionDetails: z.string().optional(),
        sparringPartners: z.array(z.string()).optional(),
        analytics: z.object({
          totalQuizzes: z.number(),
          totalResults: z.number(),
          averageScore: z.number(),
          perfectScores: z.number(),
          recentAverage: z.number(),
          trend: z.number(),
          quizzesByDifficulty: z.object({
            easy: z.number(),
            medium: z.number(),
            hard: z.number(),
          }),
          avgTimeTakenSeconds: z.number(),
          avgTimePerQuestion: z.number(),
          easiestQuiz: z
            .object({
              quizTitle: z.string(),
              scorePercent: z.number(),
              timeTakenSeconds: z.number(),
            })
            .nullable(),
          hardestQuiz: z
            .object({
              quizTitle: z.string(),
              scorePercent: z.number(),
              timeTakenSeconds: z.number(),
            })
            .nullable(),
        }),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { parentEmail, childName, childAge, gradeLevel, edition, editionDetails, analytics, sparringPartners } = input;
      const resolvedEdition = edition ?? "school";
      const resendApiKey = getEnvValue("RESEND_API_KEY", ctx.env);

      console.log("[ProgressEmail] Sending progress email to", parentEmail, "for:", childName, "edition:", resolvedEdition);

      if (!resendApiKey) {
        console.log("[ProgressEmail] RESEND_API_KEY not configured");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Email service is not configured. Please contact support.",
        });
      }

      let htmlBody: string;
      let subject: string;

      if (resolvedEdition === "school") {
        htmlBody = buildSchoolEmailHtml(childName, childAge, gradeLevel, sparringPartners ?? [], analytics);
        subject = `📚 ${childName}'s Study Progress Report — Study Bully`;
      } else {
        htmlBody = buildCollegeCareersEmailHtml(childName, resolvedEdition, editionDetails, analytics);
        const editionLabel = resolvedEdition === "college" ? "College Years" : "Careers";
        subject = `📚 ${childName}'s ${editionLabel} Progress Report — Study Bully`;
      }

      try {
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 20000) : null;

        const fetchOptions: RequestInit = {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: FROM_EMAIL,
            to: [parentEmail],
            subject,
            html: htmlBody,
          }),
          ...(controller ? { signal: controller.signal } : {}),
        };

        let res: Response;
        try {
          res = await fetch("https://api.resend.com/emails", fetchOptions);
        } catch (fetchErr) {
          console.log("[ProgressEmail] Fetch to Resend failed:", fetchErr);
          const isAbort = fetchErr instanceof Error && fetchErr.name === "AbortError";
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: isAbort
              ? "Email service timed out. Please try again."
              : "Could not connect to the email service. Please check your connection and try again.",
          });
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }

        const contentType = res.headers.get("content-type") ?? "";
        let responseText = "";
        try {
          responseText = await res.text();
        } catch (readErr) {
          console.log("[ProgressEmail] Failed to read Resend response body:", readErr);
        }
        const responsePreview = responseText.trim().slice(0, 400);

        if (!res.ok) {
          console.log("[ProgressEmail] Resend API error:", res.status, contentType, responsePreview);
          const parsed = parseJsonText(responseText);
          const apiMessage = parsed && typeof (parsed as any).message === "string" ? (parsed as any).message : "";
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: apiMessage
              ? `Email service error: ${apiMessage}`
              : "Failed to send progress email. Please try again later.",
          });
        }

        const parsedData = parseJsonText(responseText);
        console.log("[ProgressEmail] Email sent successfully, id:", parsedData?.id ?? "unknown", "status:", res.status);
        return { success: true };
      } catch (e) {
        console.log("[ProgressEmail] Error sending email:", e);
        if (e instanceof TRPCError) {
          throw e;
        }
        const errMsg = e instanceof Error ? e.message : "";
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: errMsg.includes("abort") || errMsg.includes("timeout")
            ? "Email service timed out. Please try again."
            : "Failed to send progress email. Please try again later.",
        });
      }
    }),
});
