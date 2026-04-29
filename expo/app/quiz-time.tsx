import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { getRandomSound, getSoundKeyFromPath } from "@/constants/persona-sounds";
import { getEffectiveQuizPersona } from "@/constants/personas";
import { playSound, stopActiveSound } from "@/lib/personaAudio";
import { recordQuizLaunch } from "@/lib/quizLaunchGuard";
import { useData } from "@/providers/DataProvider";
import { useTheme } from "@/providers/ThemeProvider";

type Params = {
  quizId?: string;
};

export default function QuizTimeScreen() {
  const { quizId } = useLocalSearchParams<Params>();
  const { theme } = useTheme();
  const { quizzes, snoozeQuiz, markQuizFired, subscription } = useData();

  const quiz = useMemo(() => {
    if (!quizId) return null;
    return quizzes.find((q) => q.id === quizId) ?? null;
  }, [quizId, quizzes]);

  const [isWorking, setIsWorking] = useState<boolean>(false);
  const hasPlayedSoundRef = useRef<boolean>(false);

  useEffect(() => {
    if (Platform.OS === "web" || !quiz || hasPlayedSoundRef.current) {
      return;
    }

    hasPlayedSoundRef.current = true;

    const persona = getEffectiveQuizPersona(quiz.persona, subscription.tier === "pro");
    const soundPath = getRandomSound(persona);
    const soundKey = getSoundKeyFromPath(soundPath);

    console.log("[QuizTime] Playing study bully persona sound on popup open", {
      quizId: quiz.id,
      persona,
      soundKey,
    });

    playSound(soundKey).catch((error) => {
      console.log("[QuizTime] Failed to play persona sound", { soundKey, error });
    });

    return () => {
      stopActiveSound().catch(() => {});
    };
  }, [quiz, subscription.tier]);

  const bg = useMemo(() => {
    return theme.background === "#070A12"
      ? (["rgba(0,0,0,0.75)", "rgba(0,0,0,0.85)"] as const)
      : (["rgba(10,15,28,0.18)", "rgba(10,15,28,0.26)"] as const);
  }, [theme.background]);

  const onSnooze = useCallback(
    async (mins: number) => {
      if (!quiz) return;
      try {
        setIsWorking(true);
        await snoozeQuiz(quiz.id, mins);
        safeBack();
      } catch (e) {
        Alert.alert("Nope", e instanceof Error ? e.message : "Try again");
      } finally {
        setIsWorking(false);
      }
    },
    [quiz, snoozeQuiz],
  );

  const onStart = useCallback(async () => {
    if (!quiz) {
      console.log("[QuizTime] No quiz found, cannot start");
      return;
    }

    console.log("[QuizTime] Starting quiz:", quiz.id);
    setIsWorking(true);

    try {
      await markQuizFired(quiz.id);
      recordQuizLaunch({ quizId: quiz.id, route: "/quizzes", source: "manual" });
      router.replace({ pathname: "/(tabs)/quizzes", params: { quizId: quiz.id } });
    } catch (e) {
      console.log("[QuizTime] Error starting quiz:", e);
      setIsWorking(false);
    }
  }, [markQuizFired, quiz]);

  return (
    <View style={styles.screen} testID="quizTimeScreen">
      <Pressable style={styles.overlay} testID="quizTimeOverlay">
        <LinearGradient colors={bg} style={StyleSheet.absoluteFill} />

        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          testID="quizTimeSheet"
        >
          <Text style={[styles.kicker, { color: theme.muted }]}>QUIZ TIME</Text>
          <Text style={[styles.title, { color: theme.text }]}> {quiz?.title ?? "A quiz is due"}</Text>
          <Text style={[styles.sub, { color: theme.text2 }]}>Finish it to keep using the app.</Text>

          <ScrollView style={styles.previewScroll}>
            <Text style={[styles.preview, { color: theme.muted }]}> 
              {quiz?.questions?.[0]?.prompt ?? "(No questions yet—next step will generate them.)"}
            </Text>
          </ScrollView>

          <TouchableOpacity
            testID="quizTimeStart"
            style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
            onPress={onStart}
            disabled={isWorking}
          >
            <Text style={[styles.primaryText, { color: "#0B1220" }]}>{isWorking ? "Loading…" : "Start quiz"}</Text>
          </TouchableOpacity>

          <View style={styles.snoozeRow}>
            <TouchableOpacity
              testID="quizTimeSnooze30"
              style={[styles.snoozeBtn, { borderColor: theme.border }]}
              onPress={() => onSnooze(30)}
              disabled={isWorking}
            >
              <Text style={[styles.snoozeText, { color: theme.text }]}>Snooze 30m</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="quizTimeSnooze60"
              style={[styles.snoozeBtn, { borderColor: theme.border }]}
              onPress={() => onSnooze(60)}
              disabled={isWorking}
            >
              <Text style={[styles.snoozeText, { color: theme.text }]}>Snooze 60m</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: "center",
    padding: 18,
  },
  sheet: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    overflow: "hidden",
  },
  kicker: {
    fontSize: 12,
    letterSpacing: 2,
    fontWeight: "900",
  },
  title: {
    marginTop: 8,
    fontSize: 24,
    fontWeight: "900",
  },
  sub: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: "800",
  },
  previewScroll: {
    maxHeight: 170,
  },
  preview: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  primaryBtn: {
    marginTop: 14,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryText: {
    fontSize: 15,
    fontWeight: "900",
  },
  snoozeRow: {
    marginTop: 10,
    flexDirection: "row",
    gap: 10,
  },
  snoozeBtn: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
  },
  snoozeText: {
    fontSize: 13,
    fontWeight: "900",
  },
});
