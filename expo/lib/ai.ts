import { generateObject, generateText } from "@/lib/aiGateway";
import { z } from "zod";
import { compressAndHashImage, type OptimizedImage } from "@/lib/imageOptimizer";
import { getCachedValidation, setCachedValidation } from "@/lib/quizCache";

type ImagePart = { type: "image"; image: string };
type TextPart = { type: "text"; text: string };

type UserMessage = {
  role: "user";
  content: string | (TextPart | ImagePart)[];
};

type AssistantMessage = {
  role: "assistant";
  content: string | TextPart[];
};

export type ImageValidationResult = {
  status: "accepted" | "rejected";
  reason?: string;
  extracted_text: string;
  cacheHit?: boolean;
};

export type UserPlan = "starter" | "pro";

export const PLAN_DOCUMENT_LIMITS = {
  starter: { maxImages: 3, maxQuizQuestions: 7, maxTotalQuestions: 15 },
  pro: { maxImages: 10, maxQuizQuestions: 10, maxTotalQuestions: 25 },
} as const;

export const PLAN_QUIZ_LIMITS = {
  starter: {
    maxQuizQuestions: PLAN_DOCUMENT_LIMITS.starter.maxQuizQuestions,
    maxTotalQuestions: PLAN_DOCUMENT_LIMITS.starter.maxTotalQuestions,
  },
  pro: {
    maxQuizQuestions: PLAN_DOCUMENT_LIMITS.pro.maxQuizQuestions,
    maxTotalQuestions: PLAN_DOCUMENT_LIMITS.pro.maxTotalQuestions,
  },
} as const;

export type ExtractedDocumentQuestion = {
  question_number: number;
  question_text: string;
  options: string[];
  answer: string | null;
};

export type ExtractedDocumentQuiz = {
  quiz_title: string;
  questions: ExtractedDocumentQuestion[];
};

export type ProcessedDocumentQuiz = ExtractedDocumentQuiz & {
  extracted_text: string;
  numbered_questions_detected: boolean;
  continuation_required: boolean;
  continuation_reason?: string;
  processed_images: number;
  max_images: number;
  max_total_questions: number;
  stopped_reason?: string;
};

type DocumentImageAnalysis = ImageValidationResult & {
  quiz_title?: string;
  numbered_questions_detected: boolean;
  questions: ExtractedDocumentQuestion[];
  appears_to_continue: boolean;
  continuation_reason?: string;
  partial_question_detected: boolean;
};

type DocumentInputImage = {
  uri: string;
  base64: string;
  mimeType: string;
};

const IMAGE_VALIDATION_SYSTEM_PROMPT = `You are Study Bully's Image-to-Quiz AI.
Your job is to validate a user-submitted study image and extract text from it.

First, determine whether the image is usable for quiz generation.
Reject the image if ANY of the following are true:
- The text is too blurry to read.
- The image is too dark or too bright to read clearly.
- The image is cropped so heavily that the main study content is missing.
- The image contains little or no readable educational content.
- The image appears to be random scenery, selfies, memes, or non-study content.
- The text is too small, tilted, distorted, or obstructed to reliably extract content.
- The image is mostly handwriting that is not readable with confidence.

If the image should be rejected, return ONLY valid JSON:
{"status":"rejected","reason":"<clear reason for rejection>","extracted_text":""}

If the image is accepted, extract ALL readable text preserving line breaks.
Do not include unrelated decorative text, watermarks, or page numbers unless academically relevant.
Return ONLY valid JSON:
{"status":"accepted","extracted_text":"<extracted text here>"}

Return ONLY valid JSON. No markdown. No explanation.
Keep your entire response as short as possible. Do not exceed 800 tokens.`;

const DocumentQuestionSchema = z.object({
  question_number: z.number().int().positive(),
  question_text: z.string(),
  options: z.array(z.string()),
  answer: z.string().nullable(),
});

const DocumentImageAnalysisSchema = z.object({
  status: z.enum(["accepted", "rejected"]),
  reason: z.string().nullable(),
  extracted_text: z.string(),
  quiz_title: z.string().nullable(),
  numbered_questions_detected: z.boolean(),
  questions: z.array(DocumentQuestionSchema),
  appears_to_continue: z.boolean(),
  continuation_reason: z.string().nullable(),
  partial_question_detected: z.boolean(),
});

const documentImageSessionCache = new Map<string, DocumentImageAnalysis>();
const MAX_EXTRACTED_TEXT_CHARS = 12000;
// Enough readable text to build questions from; below this a rejection stands.
const MIN_READABLE_TEXT_CHARS = 80;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeMultilineText(value: string): string {
  return value
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line, index, lines) => line.length > 0 || (index > 0 && lines[index - 1]?.length > 0))
    .join("\n")
    .trim();
}

function buildQuestionDedupeKey(question: ExtractedDocumentQuestion): string {
  return `${question.question_number}:${normalizeWhitespace(question.question_text).toLowerCase()}`;
}

function cleanDocumentQuestion(question: ExtractedDocumentQuestion): ExtractedDocumentQuestion | null {
  const cleanedText = normalizeWhitespace(question.question_text);
  if (!cleanedText) {
    return null;
  }

  const seenOptions = new Set<string>();
  const cleanedOptions = question.options
    .map((option) => normalizeWhitespace(option))
    .filter((option) => {
      if (!option) {
        return false;
      }
      const key = option.toLowerCase();
      if (seenOptions.has(key)) {
        return false;
      }
      seenOptions.add(key);
      return true;
    });

  const cleanedAnswer = typeof question.answer === "string" ? normalizeWhitespace(question.answer) : null;

  return {
    question_number: question.question_number,
    question_text: cleanedText,
    options: cleanedOptions,
    answer: cleanedAnswer && cleanedAnswer.length > 0 ? cleanedAnswer : null,
  };
}

function buildStructuredQuestionText(questions: ExtractedDocumentQuestion[]): string {
  return questions
    .map((question) => {
      const optionsBlock = question.options.length > 0
        ? `\n${question.options.map((option) => option.trim()).join("\n")}`
        : "";
      return `${question.question_number}. ${question.question_text}${optionsBlock}`.trim();
    })
    .join("\n\n")
    .trim();
}

function containsNumberedQuestions(text: string): boolean {
  return /(^|\n)\s*\d+[.)]\s+\S/m.test(text);
}

function clampExtractedText(text: string): string {
  const normalized = normalizeMultilineText(text);
  if (normalized.length <= MAX_EXTRACTED_TEXT_CHARS) {
    return normalized;
  }
  return normalized.slice(0, MAX_EXTRACTED_TEXT_CHARS).trim();
}

async function optimizeImage(params: {
  uri: string;
  base64: string;
  mimeType: string;
  plan: UserPlan;
}): Promise<OptimizedImage> {
  const { uri, base64, mimeType, plan } = params;

  console.log("[ai] optimizeImage start", {
    mimeType,
    originalBytes: base64.length,
    plan,
  });

  try {
    const optimized = await compressAndHashImage({ uri, base64, mimeType, plan });
    console.log("[ai] optimizeImage success", {
      hash: optimized.hash.substring(0, 16),
      compressedBytes: optimized.compressedSizeBytes,
    });
    return optimized;
  } catch (e) {
    console.log("[ai] optimizeImage failed, using original", e);
    return {
      base64,
      mimeType,
      hash: `fallback_${base64.length}_${Date.now()}`,
      originalSizeBytes: base64.length,
      compressedSizeBytes: base64.length,
    };
  }
}

export async function validateAndExtractFromImage(params: {
  uri: string;
  base64: string;
  mimeType: string;
  plan?: UserPlan;
}): Promise<ImageValidationResult> {
  const { uri, base64, mimeType, plan = "starter" } = params;

  console.log("[ai] validateAndExtractFromImage start", {
    mimeType,
    originalBytes: base64.length,
  });

  const optimized = await optimizeImage({ uri, base64, mimeType, plan });

  const cached = await getCachedValidation(optimized.hash, plan);
  if (cached) {
    console.log("[ai] CACHE HIT - skipping AI call", {
      status: cached.status,
      textLength: cached.extracted_text?.length ?? 0,
    });
    return { ...cached, cacheHit: true };
  }

  console.log("[ai] CACHE MISS - calling AI");

  const messages: (UserMessage | AssistantMessage)[] = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: IMAGE_VALIDATION_SYSTEM_PROMPT + "\n\nValidate and extract text from this study image:",
        },
        {
          type: "image",
          image: `data:${optimized.mimeType};base64,${optimized.base64}`,
        },
      ],
    },
  ];

  const raw = await generateText({ messages }, { personalData: true });
  console.log("[ai] validateAndExtractFromImage raw response length:", raw?.length);

  const parsed = safeJsonParse<ImageValidationResult>(raw);

  let result: ImageValidationResult;

  if (parsed && parsed.status === "rejected") {
    console.log("[ai] Image rejected:", parsed.reason);
    result = {
      status: "rejected",
      reason: parsed.reason || "Image could not be processed. Please upload a clearer study image.",
      extracted_text: "",
    };
  } else if (parsed && parsed.status === "accepted" && parsed.extracted_text) {
    console.log("[ai] Image accepted, extracted chars:", parsed.extracted_text.length);
    result = {
      status: "accepted",
      extracted_text: parsed.extracted_text.trim(),
    };
  } else {
    const fallbackText = (raw ?? "").trim();
    if (fallbackText.length > 20) {
      console.log("[ai] Fallback: treating raw response as extracted text");
      result = {
        status: "accepted",
        extracted_text: fallbackText,
      };
    } else {
      console.log("[ai] Image validation failed, no usable text");
      result = {
        status: "rejected",
        reason: "Could not extract readable study content from this image. Please try a clearer photo.",
        extracted_text: "",
      };
    }
  }

  void setCachedValidation(optimized.hash, plan, result);
  console.log("[ai] Cached validation result", {
    status: result.status,
    hash: optimized.hash.substring(0, 16),
  });

  return { ...result, cacheHit: false };
}

async function analyzeDocumentImage(params: {
  image: DocumentInputImage;
  plan?: UserPlan;
  imageIndex: number;
  totalImages: number;
  priorQuestionNumbers: number[];
}): Promise<DocumentImageAnalysis> {
  const { image, plan = "starter", imageIndex, totalImages, priorQuestionNumbers } = params;
  const optimized = await optimizeImage({
    uri: image.uri,
    base64: image.base64,
    mimeType: image.mimeType,
    plan,
  });

  const cacheKey = `${optimized.hash}:${plan}:document-v2`;
  const cached = documentImageSessionCache.get(cacheKey);
  if (cached) {
    console.log("[ai] analyzeDocumentImage session cache hit", {
      cacheKey,
      questionCount: cached.questions.length,
      numbered: cached.numbered_questions_detected,
    });
    return { ...cached, cacheHit: true };
  }

  const planLimits = PLAN_DOCUMENT_LIMITS[plan];
  const priorContext = priorQuestionNumbers.length > 0
    ? `Question numbers already captured from earlier images: ${priorQuestionNumbers.slice(-12).join(", ")}. Avoid duplicates caused by overlap.`
    : "No earlier question numbers have been captured yet.";

  const prompt = [
    "You are an intelligent document-to-quiz processor for the Study Bully app.",
    `You are analyzing image ${imageIndex} of ${totalImages}.`,
    "First decide whether the image is readable enough for OCR and quiz extraction.",
    "Reject blurry, unreadable, low-quality, dark, overexposed, or heavily cropped images.",
    "If rejected, provide a short user-friendly reason and leave questions empty.",
    "Never reject an image only because it has no numbered questions: readable notes, textbook pages, handouts and study guides are valid input and must be accepted with their text in extracted_text.",
    "Detect whether the document contains numbered questions such as 1., 2., 3., etc.",
    "If numbered questions are detected, extract ALL complete visible questions in the exact order shown.",
    "Preserve original numbering and full question wording. Do not truncate a question mid-sentence.",
    "If options are visible, include them in the options array exactly as shown.",
    "Never include a partial or cut-off question. Exclude incomplete questions entirely.",
    "If the page appears to continue beyond the current image, set appears_to_continue to true and explain why.",
    "If numbered questions are not detected, extract readable educational text into extracted_text and leave questions empty.",
    "Ignore decorative elements, watermarks, page numbers, headers, and non-essential text unless they help identify the quiz title.",
    `Respect plan limits: maximum ${planLimits.maxTotalQuestions} total questions and ${planLimits.maxImages} images per document quiz. Prioritize complete questions over partial ones.`,
    priorContext,
    "Create a short quiz_title from the document heading or topic if possible. Otherwise use null.",
    "Return concise content only.",
  ].join("\n");

  const result = await generateObject({
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: prompt,
          },
          {
            type: "image",
            image: `data:${optimized.mimeType};base64,${optimized.base64}`,
          },
        ],
      },
    ],
    schema: DocumentImageAnalysisSchema,
  }, { personalData: true });

  const rawQuestions = result.questions
    .map((question) => cleanDocumentQuestion(question))
    .filter((question): question is ExtractedDocumentQuestion => question !== null)
    .sort((a, b) => a.question_number - b.question_number);

  // gpt-4o-mini sometimes marks readable, unnumbered notes as "rejected" while
  // still returning their text. Readable text means the image is usable.
  const extractedChars = (result.extracted_text ?? "").trim().length;
  const status = result.status === "rejected" && extractedChars >= MIN_READABLE_TEXT_CHARS ? "accepted" : result.status;
  if (status !== result.status) {
    console.log("[ai] analyzeDocumentImage overriding rejection: readable text extracted", { extractedChars });
  }

  const cleanedAnalysis: DocumentImageAnalysis = {
    status,
    reason: result.reason ?? undefined,
    extracted_text: clampExtractedText(result.extracted_text ?? ""),
    quiz_title: result.quiz_title ? normalizeWhitespace(result.quiz_title) : undefined,
    numbered_questions_detected: result.numbered_questions_detected,
    questions: rawQuestions,
    appears_to_continue: result.appears_to_continue,
    continuation_reason: result.continuation_reason ? normalizeWhitespace(result.continuation_reason) : undefined,
    partial_question_detected: result.partial_question_detected,
    cacheHit: false,
  };

  console.log("[ai] analyzeDocumentImage result", {
    status: cleanedAnalysis.status,
    numbered: cleanedAnalysis.numbered_questions_detected,
    questionCount: cleanedAnalysis.questions.length,
    appearsToContinue: cleanedAnalysis.appears_to_continue,
    partialQuestionDetected: cleanedAnalysis.partial_question_detected,
    extractedChars: cleanedAnalysis.extracted_text.length,
  });

  documentImageSessionCache.set(cacheKey, cleanedAnalysis);
  return cleanedAnalysis;
}

export async function processDocumentImagesToQuiz(params: {
  images: DocumentInputImage[];
  plan?: UserPlan;
}): Promise<ProcessedDocumentQuiz> {
  const { images, plan = "starter" } = params;
  const planLimits = PLAN_DOCUMENT_LIMITS[plan];
  const imagesToProcess = images.slice(0, planLimits.maxImages);

  console.log("[ai] processDocumentImagesToQuiz start", {
    providedImages: images.length,
    imagesToProcess: imagesToProcess.length,
    plan,
    maxImages: planLimits.maxImages,
    maxTotalQuestions: planLimits.maxTotalQuestions,
  });

  const collectedTextBlocks: string[] = [];
  const mergedQuestions: ExtractedDocumentQuestion[] = [];
  const dedupeKeys = new Set<string>();
  let quizTitle = "";
  let numberedQuestionsDetected = false;
  let continuationRequired = false;
  let continuationReason: string | undefined;
  let stoppedReason: string | undefined;

  for (let index = 0; index < imagesToProcess.length; index += 1) {
    const analysis = await analyzeDocumentImage({
      image: imagesToProcess[index],
      plan,
      imageIndex: index + 1,
      totalImages: imagesToProcess.length,
      priorQuestionNumbers: mergedQuestions.map((question) => question.question_number),
    });

    if (analysis.status === "rejected") {
      console.log("[ai] processDocumentImagesToQuiz rejected image", {
        imageIndex: index + 1,
        reason: analysis.reason,
      });
      throw new Error(analysis.reason || "This image is too blurry or incomplete to process. Please retake it.");
    }

    if (analysis.quiz_title && !quizTitle) {
      quizTitle = analysis.quiz_title;
    }

    if (analysis.extracted_text.trim().length > 0) {
      collectedTextBlocks.push(analysis.extracted_text.trim());
    }

    if (analysis.numbered_questions_detected && analysis.questions.length > 0) {
      numberedQuestionsDetected = true;

      for (const question of analysis.questions) {
        const dedupeKey = buildQuestionDedupeKey(question);
        if (dedupeKeys.has(dedupeKey)) {
          continue;
        }

        const existingIndex = mergedQuestions.findIndex(
          (existingQuestion) => existingQuestion.question_number === question.question_number,
        );

        if (existingIndex >= 0) {
          const existingQuestion = mergedQuestions[existingIndex];
          const replacement = question.question_text.length > existingQuestion.question_text.length
            ? question
            : existingQuestion;
          mergedQuestions[existingIndex] = replacement;
          dedupeKeys.add(buildQuestionDedupeKey(replacement));
          continue;
        }

        if (mergedQuestions.length >= planLimits.maxTotalQuestions) {
          stoppedReason = `Reached the ${planLimits.maxTotalQuestions} question limit for the ${plan} plan.`;
          break;
        }

        mergedQuestions.push(question);
        dedupeKeys.add(dedupeKey);
      }

      mergedQuestions.sort((a, b) => a.question_number - b.question_number);
    }

    if (mergedQuestions.length >= planLimits.maxTotalQuestions) {
      console.log("[ai] processDocumentImagesToQuiz question limit reached", {
        questionCount: mergedQuestions.length,
      });
      break;
    }

    const isLastProvidedImage = index === imagesToProcess.length - 1;
    const hasRemainingImageCapacity = imagesToProcess.length < planLimits.maxImages;
    if (
      isLastProvidedImage &&
      hasRemainingImageCapacity &&
      analysis.appears_to_continue
    ) {
      continuationRequired = true;
      continuationReason = analysis.continuation_reason ?? "The document looks like it continues beyond the current image.";
    }
  }

  const finalQuestions = mergedQuestions.slice(0, planLimits.maxTotalQuestions);
  const extractedText = numberedQuestionsDetected && finalQuestions.length > 0
    ? buildStructuredQuestionText(finalQuestions)
    : clampExtractedText(collectedTextBlocks.join("\n\n"));

  const finalQuizTitle = normalizeWhitespace(
    quizTitle || (finalQuestions.length > 0 ? `Document Quiz (${finalQuestions.length} Questions)` : "Auto-generated Document Quiz"),
  );

  console.log("[ai] processDocumentImagesToQuiz complete", {
    quizTitle: finalQuizTitle,
    numberedQuestionsDetected,
    finalQuestionCount: finalQuestions.length,
    continuationRequired,
    extractedChars: extractedText.length,
    stoppedReason,
  });

  return {
    quiz_title: finalQuizTitle,
    questions: finalQuestions,
    extracted_text: extractedText,
    numbered_questions_detected: numberedQuestionsDetected,
    continuation_required: continuationRequired,
    continuation_reason: continuationReason,
    processed_images: imagesToProcess.length,
    max_images: planLimits.maxImages,
    max_total_questions: planLimits.maxTotalQuestions,
    stopped_reason: stoppedReason,
  };
}

export async function ocrExtractTextFromBase64(params: {
  base64: string;
  mimeType: string;
}): Promise<string> {
  const { base64, mimeType } = params;

  console.log("[ai] ocrExtractTextFromBase64 start", {
    mimeType,
    bytes: base64.length,
  });

  const messages: (UserMessage | AssistantMessage)[] = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: "Extract ALL readable text from this image. Preserve line breaks. If there is no text, return an empty string.",
        },
        {
          type: "image",
          image: `data:${mimeType};base64,${base64}`,
        },
      ],
    },
  ];

  const text = await generateText({ messages }, { personalData: true });
  const cleaned = (text ?? "").trim();
  console.log("[ai] ocrExtractTextFromBase64 done", {
    chars: cleaned.length,
  });
  return cleaned;
}

export type GeneratedQuestion =
  | {
      type: "multiple_choice";
      prompt: string;
      choices: string[];
      correctAnswer: string;
      rationale: string;
    }
  | {
      type: "true_false";
      prompt: string;
      correctAnswer: "true" | "false";
      rationale: string;
    }
  | {
      type: "fill_in";
      prompt: string;
      correctAnswer: string;
      rationale: string;
    };

const CHOICE_LABEL_RE = /^\s*(?:\(?([A-Ha-h])[).:]|([A-Ha-h])\s*[-–]\s)\s*/;

function choiceKey(value: string): string {
  return normalizeWhitespace(value.replace(CHOICE_LABEL_RE, "")).toLowerCase();
}

/**
 * Repairs or drops malformed questions from the model so every saved question
 * is answerable: a multiple-choice answer must be one of its choices, and a
 * true/false answer must be "true" or "false".
 */
function sanitizeGeneratedQuestions(raw: unknown): GeneratedQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: GeneratedQuestion[] = [];
  let dropped = 0;
  for (const item of raw as Record<string, unknown>[]) {
    const prompt = typeof item?.prompt === "string" ? item.prompt.trim() : "";
    const rationale = typeof item?.rationale === "string" ? item.rationale : "";
    const answer = item?.correctAnswer;
    if (!prompt) { dropped += 1; continue; }

    if (item.type === "multiple_choice") {
      const choices = Array.isArray(item.choices)
        ? (item.choices as unknown[]).filter((c): c is string => typeof c === "string" && c.trim().length > 0)
        : [];
      const answerText = typeof answer === "string" ? answer.trim() : "";
      let match = choices.find((c) => c === answerText)
        ?? choices.find((c) => choiceKey(c) === choiceKey(answerText));
      if (!match && /^[A-Ha-h]$/.test(answerText)) {
        match = choices[answerText.toUpperCase().charCodeAt(0) - 65];
      }
      if (choices.length < 2 || !match) { dropped += 1; continue; }
      out.push({ type: "multiple_choice", prompt, choices, correctAnswer: match, rationale });
    } else if (item.type === "true_false") {
      const tf = String(answer ?? "").trim().toLowerCase();
      if (tf !== "true" && tf !== "false") { dropped += 1; continue; }
      out.push({ type: "true_false", prompt, correctAnswer: tf, rationale });
    } else if (item.type === "fill_in") {
      const text = typeof answer === "string" ? answer.trim() : "";
      if (!text) { dropped += 1; continue; }
      out.push({ type: "fill_in", prompt, correctAnswer: text, rationale });
    } else {
      dropped += 1;
    }
  }
  if (dropped > 0) {
    console.log("[ai] sanitizeGeneratedQuestions dropped malformed questions", { dropped, kept: out.length });
  }
  return out;
}

export type GeneratedQuiz = {
  title: string;
  questions: GeneratedQuestion[];
  estimatedTotalQuestions?: number;
};

function safeJsonParse<T>(raw: string): T | null {
  try {
    let cleaned = raw.trim();

    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.replace(/^```json\s*/, "").replace(/```\s*$/, "");
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```\s*/, "").replace(/```\s*$/, "");
    }

    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      cleaned = jsonMatch[0];
    }

    return JSON.parse(cleaned) as T;
  } catch (e) {
    console.log("[ai] safeJsonParse failed", e);
    console.log("[ai] raw response:", raw.substring(0, 500));
    return null;
  }
}

export type ModerationResult = {
  appropriate: boolean;
  reason?: string;
  suggestion?: string;
};

/**
 * Pre-screens achievement text for personally identifiable / contact info
 * (credit cards, phone numbers, website links, email addresses) before
 * sending to the AI moderator. Returns a ModerationResult if the text
 * should be blocked, or null if it passes the pre-check.
 */
export function preScreenAchievementText(text: string): ModerationResult | null {
  const trimmed = (text ?? "").trim();
  if (trimmed.length === 0) return null;

  // Email address
  const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  if (emailRe.test(trimmed)) {
    return {
      appropriate: false,
      reason: "Email addresses aren't allowed in achievement messages.",
      suggestion: "Please remove the email address and share your achievement instead.",
    };
  }

  // Website link / URL (http(s)://, www., or common TLDs like example.com)
  const urlRe = /(https?:\/\/|www\.)[^\s]+/i;
  const tldRe = /\b[A-Za-z0-9-]+\.(com|net|org|io|co|edu|gov|app|dev|us|uk|info|biz|me|tv|xyz)\b/i;
  if (urlRe.test(trimmed) || tldRe.test(trimmed)) {
    return {
      appropriate: false,
      reason: "Website links aren't allowed in achievement messages.",
      suggestion: "Please remove the link and share your achievement instead.",
    };
  }

  // Phone number: 10+ digits possibly separated by spaces, dashes, dots, or parentheses
  const digitOnly = trimmed.replace(/\D/g, "");
  const phoneRe = /(\+?\d[\d\s().-]{8,}\d)/;
  if (phoneRe.test(trimmed) && digitOnly.length >= 10 && digitOnly.length <= 15) {
    return {
      appropriate: false,
      reason: "Phone numbers aren't allowed in achievement messages.",
      suggestion: "Please remove the phone number and share your achievement instead.",
    };
  }

  // Credit card number: 13–19 digits (with optional spaces/dashes), Luhn-validated
  const ccCandidates = trimmed.match(/\b(?:\d[ -]?){13,19}\b/g) ?? [];
  for (const candidate of ccCandidates) {
    const digits = candidate.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19) continue;
    // Luhn check
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i -= 1) {
      let n = parseInt(digits.charAt(i), 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    if (sum % 10 === 0) {
      return {
        appropriate: false,
        reason: "Credit card numbers aren't allowed in achievement messages.",
        suggestion: "Please remove the card number and share your achievement instead.",
      };
    }
  }

  return null;
}

export async function moderateText(text: string): Promise<ModerationResult> {
  const trimmed = (text ?? "").trim();
  if (trimmed.length === 0) {
    return { appropriate: true };
  }

  const preScreen = preScreenAchievementText(trimmed);
  if (preScreen) {
    return preScreen;
  }

  const systemPrompt =
    "You are a strict content moderator for a school-age (K-12) educational app. " +
    "Review user-submitted achievement messages that will be displayed publicly to other students. " +
    "Flag the message as inappropriate if it contains ANY of the following: " +
    "profanity, vulgar or sexual language, slurs, hateful or discriminatory content, " +
    "bullying, harassment, threats, violence, drugs, alcohol, weapons, self-harm, " +
    "negative or mean-spirited statements toward others, personal contact info (phone numbers, addresses, social handles, emails, website links, credit card numbers), " +
    "or any content not suitable for children. Be conservative; when in doubt, flag it. " +
    "IMPORTANT EXCEPTION: The phrase \"Study Bully\" (case-insensitive) is the name of this app and is ALWAYS allowed. " +
    "Users are encouraged to thank or mention \"Study Bully\" in their achievement messages. " +
    "Do NOT flag a message just because it contains the word \"bully\" when it appears as part of \"Study Bully\". " +
    "Only flag the word \"bully\" when it is used in a bullying/harassment context unrelated to the app name. " +
    "Respond with ONLY a JSON object in this exact shape: " +
    '{"appropriate": boolean, "reason": string, "suggestion": string}. ' +
    "If appropriate is true, leave reason and suggestion as empty strings. " +
    "If appropriate is false, provide a short kid-friendly reason (one sentence) and a brief suggestion for how to rewrite it positively.";

  try {
    const raw = await generateText({
      messages: [
        { role: "user", content: `${systemPrompt}\n\nAchievement message to review:\n"${trimmed}"` },
      ],
    });
    console.log("[ai] moderateText raw:", raw?.substring(0, 300));
    const parsed = safeJsonParse<ModerationResult>(raw ?? "");
    if (parsed && typeof parsed.appropriate === "boolean") {
      return {
        appropriate: parsed.appropriate,
        reason: parsed.reason ?? undefined,
        suggestion: parsed.suggestion ?? undefined,
      };
    }
    console.log("[ai] moderateText: unable to parse, defaulting to appropriate");
    return { appropriate: true };
  } catch (e) {
    console.log("[ai] moderateText error", e);
    return { appropriate: true };
  }
}

export function estimateQuestionsFromText(text: string): number {
  const lines = text.split("\n").filter((line) => line.trim().length > 0);
  let count = 0;

  const numberedPattern = /^\s*(\d+)[.)\s]/;
  const questionPattern = /\?\s*$/;

  for (const line of lines) {
    if (numberedPattern.test(line)) {
      count += 1;
    } else if (questionPattern.test(line) && line.length > 10) {
      count += 1;
    }
  }

  if (count === 0) {
    const sentences = text.split(/[.!?]+/).filter((sentence) => sentence.trim().length > 20);
    count = Math.max(1, Math.floor(sentences.length / 3));
  }

  console.log("[ai] estimateQuestionsFromText", { lines: lines.length, estimated: count });
  return count;
}

/** Normalizes a question prompt into a dedupe key (letters/digits only). */
function normalizeQuestionKey(prompt: string): string {
  return (prompt ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);
}

export async function generateQuizFromText(params: {
  extractedText: string;
  numberOfQuestions: number;
  difficulty: "easy" | "medium" | "hard";
  topicFocus?: string;
  autoCorrect?: boolean;
  extractAll?: boolean;
  isSpellingBee?: boolean;
  plan?: UserPlan;
}): Promise<GeneratedQuiz> {
  const {
    extractedText,
    numberOfQuestions,
    difficulty,
    topicFocus,
    autoCorrect = false,
    extractAll = true,
    isSpellingBee = false,
    plan = "starter",
  } = params;

  const planLimits = PLAN_QUIZ_LIMITS[plan];
  const estimatedTotal = estimateQuestionsFromText(extractedText);
  const rawTarget = extractAll ? Math.max(numberOfQuestions, estimatedTotal, 10) : numberOfQuestions;
  const targetQuestions = Math.min(rawTarget, planLimits.maxTotalQuestions);

  // Scale the output token budget with the requested question count. A fixed
  // small budget makes the model self-limit to only a few questions.
  const tokenBudget = Math.min(4000, Math.max(1200, targetQuestions * 180 + 400));

  console.log("[ai] generateQuizFromText start", {
    chars: extractedText.length,
    numberOfQuestions,
    targetQuestions,
    estimatedTotal,
    difficulty,
    topicFocus,
    autoCorrect,
    extractAll,
    plan,
    maxQuizQuestions: planLimits.maxQuizQuestions,
    maxTotalQuestions: planLimits.maxTotalQuestions,
  });

  let questionTypeConstraint = "";
  let allowedTypes = "";

  if (difficulty === "easy") {
    questionTypeConstraint = "- ONLY create multiple_choice questions. Do NOT include true_false or fill_in questions.\n";
    allowedTypes = "multiple_choice only";
  } else if (difficulty === "medium") {
    questionTypeConstraint = "- Create a MIX of multiple_choice and true_false questions. Do NOT include fill_in questions. Aim for roughly 60% multiple choice and 40% true/false.\n";
    allowedTypes = "multiple_choice and true_false only";
  } else {
    questionTypeConstraint = "- Create a MIX of multiple_choice, true_false, and fill_in questions. Aim for roughly 50% multiple choice, 25% true/false, and 25% fill-in-the-blank.\n";
    allowedTypes = "multiple_choice, true_false, and fill_in";
  }

  const autoCorrectInstruction = autoCorrect
    ? "- IMPORTANT: Auto-Correct is enabled. Verify all answers for factual accuracy using your knowledge. If the source material contains incorrect information, use the CORRECT answer instead. Ensure all correctAnswer values are factually accurate.\n"
    : "- Use only information from the text as provided.\n";

  const extractAllInstruction = extractAll
    ? `- IMPORTANT: Extract ALL possible questions from the source material. Cover every topic, concept, fact, and piece of information. Create as many questions as the content allows (aim for at least ${targetQuestions} questions if there is enough content).\n`
    : `- Create exactly ${numberOfQuestions} questions.\n`;

  const preserveSourceQuestionsInstruction = containsNumberedQuestions(extractedText)
    ? "- IMPORTANT: The source already contains numbered questions. Convert each visible numbered source question into exactly one quiz item in the same order.\n" +
      "- Preserve the full wording of each source question and keep visible answer choices whenever possible.\n" +
      "- Do not merge two source questions together or split one source question into multiple quiz items.\n" +
      "- If the source includes more questions than allowed by the plan, stop at the last complete numbered question within the limit.\n" +
      "- Never invent missing partial questions or continuation content.\n"
    : "";

  let prompt: string;

  const planConstraint =
    `- User plan: ${plan}. Maximum ${planLimits.maxQuizQuestions} quiz questions and ${planLimits.maxTotalQuestions} total questions allowed.\n` +
    "- Never exceed these limits. If there is not enough information, generate fewer questions instead of inventing content.\n";

  const qualityRules =
    "- Base every question only on content visible in the source text. Do not fabricate facts.\n" +
    "- Prefer clear educational questions. Keep wording simple and student-friendly.\n" +
    "- Only one answer may be correct. Keep answer choices short. Avoid trick questions.\n" +
    "- Do not include duplicate questions or questions with ambiguous correct answers.\n";

  if (isSpellingBee) {
    prompt =
      "You are a spelling bee coach. The text below contains a list of spelling words.\n" +
      "Your job is to create a spelling quiz that helps the student learn to spell each word correctly.\n" +
      "Return ONLY valid JSON (no markdown).\n" +
      "JSON shape:\n" +
      "{\n" +
      '  "title": string,\n' +
      '  "questions": Array<\n' +
      '    { "type": "multiple_choice", "prompt": string, "choices": string[4], "correctAnswer": string, "rationale": string }\n' +
      '  | { "type": "true_false", "prompt": string, "correctAnswer": "true"|"false", "rationale": string }\n' +
      '  | { "type": "fill_in", "prompt": string, "correctAnswer": string, "rationale": string }\n' +
      "  >\n" +
      "}\n" +
      "Constraints:\n" +
      planConstraint +
      qualityRules +
      "- Treat the source text as a list of spelling words.\n" +
      "- Create questions for EVERY word found in the list (up to the plan limit).\n" +
      "- Use a variety of spelling-focused question styles:\n" +
      '  * "Which is the correct spelling?" (multiple_choice with common misspellings as wrong choices)\n' +
      '  * "True or False: [word] is spelled correctly" (true_false, sometimes show a misspelling)\n' +
      '  * "Fill in the missing letters: ___" (fill_in, blank out tricky parts of the word)\n' +
      '  * "Identify the misspelled word" (multiple_choice with one misspelled among correct ones)\n' +
      `- Difficulty: ${difficulty} (allowed question types: ${allowedTypes}).\n` +
      questionTypeConstraint +
      "- For fill_in questions, provide the word definition or use it in a sentence as the prompt, and the correctly spelled word as the correctAnswer.\n" +
      "- Rationales should include a helpful memory tip or note about tricky letter patterns in the word.\n" +
      `- IMPORTANT: Keep your ENTIRE response under ${tokenBudget} tokens. Be concise.\n` +
      (topicFocus ? `- Topic focus: ${topicFocus}.\n` : "") +
      autoCorrectInstruction +
      "\nSpelling word list:\n" +
      extractedText;
  } else {
    prompt =
      "You are Study Bully's Image-to-Quiz AI. Create a concise, useful quiz from the study text below.\n" +
      "Return ONLY valid JSON (no markdown).\n" +
      "JSON shape:\n" +
      "{\n" +
      '  "title": string,\n' +
      '  "questions": Array<\n' +
      '    { "type": "multiple_choice", "prompt": string, "choices": string[4], "correctAnswer": string, "rationale": string }\n' +
      '  | { "type": "true_false", "prompt": string, "correctAnswer": "true"|"false", "rationale": string }\n' +
      '  | { "type": "fill_in", "prompt": string, "correctAnswer": string, "rationale": string }\n' +
      "  >\n" +
      "}\n" +
      "Constraints:\n" +
      planConstraint +
      qualityRules +
      extractAllInstruction +
      preserveSourceQuestionsInstruction +
      `- Difficulty: ${difficulty} (allowed question types: ${allowedTypes}).\n` +
      questionTypeConstraint +
      (topicFocus ? `- Topic focus: ${topicFocus}.\n` : "") +
      autoCorrectInstruction +
      "- Rationales should be short and helpful (1-2 sentences).\n" +
      "- If the text contains numbered items or questions, create a question for EACH one (up to the plan limit).\n" +
      "- Keep output concise. Do not generate extra explanations, flashcards, summaries, or study plans.\n" +
      `- IMPORTANT: Keep your ENTIRE response under ${tokenBudget} tokens. Be concise in rationales and prompts.\n` +
      "\nStudy text:\n" +
      extractedText;
  }

  const firstRaw = await generateText(prompt);
  const firstParsed = safeJsonParse<GeneratedQuiz>(firstRaw);
  const collectedQuestions: GeneratedQuestion[] = sanitizeGeneratedQuestions(firstParsed?.questions);

  // The model often self-limits its output and returns fewer questions than
  // requested. Top up with additional requests so the user's requested count is
  // honored. Skipped for numbered source documents, where the visible numbered
  // questions define the exact set and inventing extras is not allowed.
  const sourceHasNumberedQuestions = containsNumberedQuestions(extractedText);
  if (!sourceHasNumberedQuestions && collectedQuestions.length > 0) {
    const seenPrompts = new Set(
      collectedQuestions.map((q) => normalizeQuestionKey(q.prompt)),
    );
    let topUpAttempts = 0;
    while (collectedQuestions.length < targetQuestions && topUpAttempts < 2) {
      topUpAttempts += 1;
      const remaining = targetQuestions - collectedQuestions.length;
      const topUpPrompt =
        prompt +
        `\n\nYou have already created ${collectedQuestions.length} questions. ` +
        `Create ${remaining} ADDITIONAL new questions that do not repeat any existing question. ` +
        `Cover parts of the source not yet quizzed. Return ONLY valid JSON with exactly ${remaining} new questions.`;
      try {
        const topUpRaw = await generateText(topUpPrompt);
        const topUpQuestions = sanitizeGeneratedQuestions(safeJsonParse<GeneratedQuiz>(topUpRaw)?.questions);
        if (!topUpQuestions.length) break;
        for (const q of topUpQuestions) {
          const key = normalizeQuestionKey(q.prompt);
          if (seenPrompts.has(key)) continue;
          seenPrompts.add(key);
          collectedQuestions.push(q);
          if (collectedQuestions.length >= targetQuestions) break;
        }
      } catch (e) {
        console.log("[ai] generateQuizFromText top-up failed", e);
        break;
      }
    }
  }

  const clampedQuestions = collectedQuestions.slice(0, planLimits.maxTotalQuestions);
  console.log("[ai] generateQuizFromText parsed", {
    title: firstParsed?.title,
    firstBatchCount: firstParsed?.questions?.length ?? 0,
    collectedCount: collectedQuestions.length,
    clampedCount: clampedQuestions.length,
    targetQuestions,
    plan,
  });

  if (clampedQuestions.length > 0) {
    return {
      title: firstParsed?.title || (topicFocus ? `Quiz: ${topicFocus}` : "Quiz"),
      questions: clampedQuestions,
      estimatedTotalQuestions: clampedQuestions.length,
    };
  }

  console.log("[ai] generateQuizFromText fallback parse");

  return {
    title: topicFocus ? `Quiz: ${topicFocus}` : "Quiz",
    questions: [],
    estimatedTotalQuestions: 0,
  };
}
