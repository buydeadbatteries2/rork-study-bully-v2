export type BattleQuizQuestion = {
  id: string;
  type: "multiple_choice" | "true_false" | "fill_in";
  prompt: string;
  choices?: string[];
  correctAnswer: string;
  rationale: string;
};

export type BattleQuizSnapshot = {
  id: string;
  title: string;
  difficulty: string;
  questions: BattleQuizQuestion[];
  questionsPerQuiz: number;
  createdAt?: string;
};

const BATTLE_QUIZ_PREFIX = "sb-battle-quiz:";

export function encodeBattleQuizPayload(snapshot: BattleQuizSnapshot): string {
  try {
    const payload = JSON.stringify(snapshot);
    const encoded = `${BATTLE_QUIZ_PREFIX}${encodeURIComponent(payload)}`;
    console.log("[battleQuiz] Encoded battle quiz payload length:", encoded.length, "quiz:", snapshot.id);
    return encoded;
  } catch (error) {
    console.log("[battleQuiz] Failed to encode battle quiz payload, falling back to quiz id", error);
    return snapshot.id;
  }
}

export function decodeBattleQuizPayload(value: string | null | undefined): BattleQuizSnapshot | null {
  if (!value || !value.startsWith(BATTLE_QUIZ_PREFIX)) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(value.slice(BATTLE_QUIZ_PREFIX.length));
    const parsed = JSON.parse(decoded) as Partial<BattleQuizSnapshot>;
    if (
      typeof parsed.id !== "string"
      || typeof parsed.title !== "string"
      || typeof parsed.difficulty !== "string"
      || !Array.isArray(parsed.questions)
      || typeof parsed.questionsPerQuiz !== "number"
    ) {
      console.log("[battleQuiz] Invalid decoded battle quiz payload shape");
      return null;
    }

    return {
      id: parsed.id,
      title: parsed.title,
      difficulty: parsed.difficulty,
      questions: parsed.questions as BattleQuizQuestion[],
      questionsPerQuiz: parsed.questionsPerQuiz,
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : undefined,
    };
  } catch (error) {
    console.log("[battleQuiz] Failed to decode battle quiz payload", error);
    return null;
  }
}

export function normalizeBattleAnswer(value: string): string {
  return (value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
