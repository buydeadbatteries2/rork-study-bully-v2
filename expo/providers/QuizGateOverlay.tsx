import { usePathname, useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";

import { hasRecentQuizLaunch, recordQuizLaunch } from "@/lib/quizLaunchGuard";

import { useAuth } from "@/providers/AuthProvider";
import { useData } from "@/providers/DataProvider";

export function QuizGateOverlay() {
  const router = useRouter();
  const pathname = usePathname();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { user, isHydrated: authHydrated } = useAuth();
  const { isHydrated: dataHydrated, getDueQuiz } = useData();

  useEffect(() => {
    if (!authHydrated || !dataHydrated) return;
    if (!user) return;

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    const tick = () => {
      try {
        if (pathname === "/quiz-time" || pathname === "/focus-lock") {
          return;
        }

        const due = getDueQuiz();
        if (!due) {
          return;
        }

        if (hasRecentQuizLaunch(due.id)) {
          console.log("[QuizGateOverlay] Skipping duplicate due-quiz launch", {
            quizId: due.id,
            pathname,
          });
          return;
        }

        console.log("[QuizGateOverlay] due quiz", due.id);
        recordQuizLaunch({ quizId: due.id, route: "/quiz-time", source: "quiz_gate" });
        router.push({ pathname: "/quiz-time", params: { quizId: due.id } });
      } catch (e) {
        console.log("[QuizGateOverlay] tick error", e);
      }
    };

    tick();
    intervalRef.current = setInterval(tick, 15000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [authHydrated, dataHydrated, getDueQuiz, pathname, router, user]);

  return null;
}
