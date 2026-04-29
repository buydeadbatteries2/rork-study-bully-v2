type QuizLaunchRoute = "/quiz-time" | "/focus-lock" | "/quizzes";
type QuizLaunchSource = "notification" | "quiz_gate" | "manual";

type QuizLaunchRecord = {
  quizId: string;
  route: QuizLaunchRoute;
  source: QuizLaunchSource;
  timestamp: number;
};

const QUIZ_LAUNCH_COOLDOWN_MS = 4000;

let lastQuizLaunchRecord: QuizLaunchRecord | null = null;

export function recordQuizLaunch(input: {
  quizId: string;
  route: QuizLaunchRoute;
  source: QuizLaunchSource;
}): void {
  lastQuizLaunchRecord = {
    ...input,
    timestamp: Date.now(),
  };

  console.log("[QuizLaunchGuard] Recorded quiz launch", lastQuizLaunchRecord);
}

export function hasRecentQuizLaunch(quizId: string, route?: QuizLaunchRoute): boolean {
  if (!lastQuizLaunchRecord) {
    return false;
  }

  const isExpired = Date.now() - lastQuizLaunchRecord.timestamp > QUIZ_LAUNCH_COOLDOWN_MS;

  if (isExpired) {
    console.log("[QuizLaunchGuard] Clearing expired quiz launch", lastQuizLaunchRecord);
    lastQuizLaunchRecord = null;
    return false;
  }

  const matchesQuiz = lastQuizLaunchRecord.quizId === quizId;
  const matchesRoute = route ? lastQuizLaunchRecord.route === route : true;
  const shouldBlock = matchesQuiz && matchesRoute;

  if (shouldBlock) {
    console.log("[QuizLaunchGuard] Blocking duplicate quiz launch", {
      quizId,
      route: route ?? null,
      lastQuizLaunchRecord,
    });
  }

  return shouldBlock;
}
