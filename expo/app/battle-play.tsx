import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { safeBack } from "@/lib/navigation";
import {
  Swords,
  CheckCircle,
  XCircle,
  Clock,
  Trophy,
  Zap,
} from "lucide-react-native";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";
import { useData } from "@/providers/DataProvider";
import { useBattle } from "@/providers/BattleProvider";
import { useBullyBucks } from "@/providers/BullyBucksProvider";
import { decodeBattleQuizPayload, normalizeBattleAnswer, type BattleQuizQuestion, type BattleQuizSnapshot } from "@/lib/battleQuiz";
import { fetchBattleById } from "@/lib/battleQueries";

type BattleQuizViewModel = BattleQuizSnapshot;

export default function BattlePlayScreen() {
  const { theme, mode } = useTheme();
  const { quizzes } = useData();
  const { submitScore, submitScorePending } = useBattle();
  const { rewardBattleWinner, refetchBalance: refetchBullyBucks } = useBullyBucks();
  const { playTap, playSelect, playSuccess, playNavigate } = useButtonSound();
  const insets = useSafeAreaInsets();
  const { battleId, quizId } = useLocalSearchParams<{ battleId?: string | string[]; quizId?: string | string[] }>();

  const battleIdParam = Array.isArray(battleId) ? battleId[0] : battleId;
  const quizIdParam = Array.isArray(quizId) ? quizId[0] : quizId;

  const battleQuery = useQuery({
    queryKey: ["battle", battleIdParam],
    queryFn: async () => {
      if (!battleIdParam) {
        return null;
      }

      console.log("[BattlePlay] Fetching battle row:", battleIdParam);
      return fetchBattleById(battleIdParam);
    },
    enabled: !!battleIdParam,
    staleTime: 1000 * 30,
  });

  const sharedBattleQuiz = useMemo(() => {
    const decodedQuiz = decodeBattleQuizPayload(battleQuery.data?.quiz_id);
    if (decodedQuiz) {
      console.log("[BattlePlay] Loaded shared battle quiz payload for:", decodedQuiz.id, "questions:", decodedQuiz.questions.length);
    }
    return decodedQuiz;
  }, [battleQuery.data?.quiz_id]);

  const battleQuiz = useMemo((): BattleQuizViewModel | null => {
    const localQuiz = quizzes.find((item) => item.id === quizIdParam || item.id === sharedBattleQuiz?.id);
    if (localQuiz) {
      console.log("[BattlePlay] Using local quiz for battle:", localQuiz.id);
      return {
        id: localQuiz.id,
        title: localQuiz.title,
        difficulty: localQuiz.difficulty,
        questions: localQuiz.questions,
        questionsPerQuiz: localQuiz.questionsPerQuiz,
        createdAt: localQuiz.createdAt,
      };
    }

    if (sharedBattleQuiz) {
      console.log("[BattlePlay] Using shared battle quiz payload for battle:", sharedBattleQuiz.id);
      return sharedBattleQuiz;
    }

    return null;
  }, [quizzes, quizIdParam, sharedBattleQuiz]);

  const questions = useMemo((): BattleQuizQuestion[] => {
    if (!battleQuiz) {
      return [];
    }

    const limit = Math.min(Math.max(battleQuiz.questionsPerQuiz, 1), battleQuiz.questions.length);
    const shuffled = [...battleQuiz.questions];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled.slice(0, limit);
  }, [battleQuiz]);

  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [fillInValue, setFillInValue] = useState<string>("");
  const [showResult, setShowResult] = useState<boolean>(false);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const [startTime] = useState<number>(Date.now());
  const progressAnim = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const currentQuestion = questions[currentIndex];
  const progress = questions.length > 0 ? (currentIndex + 1) / questions.length : 0;

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: progress,
      duration: 400,
      useNativeDriver: false,
    }).start();
  }, [progress, progressAnim]);

  const gradientColors = useMemo(
    () =>
      mode === "dark"
        ? (["#0F172A", "#1E293B", "#0F172A"] as const)
        : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const),
    [mode],
  );

  const triggerCorrectFeedback = useCallback(() => {
    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 1.05, duration: 100, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start();
  }, [scaleAnim]);

  const triggerWrongFeedback = useCallback(() => {
    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -6, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const handleAnswer = useCallback(
    (answer: string) => {
      if (showResult || !currentQuestion) {
        return;
      }

      const normalizedAnswer = normalizeBattleAnswer(answer);
      const normalizedCorrectAnswer = normalizeBattleAnswer(currentQuestion.correctAnswer);
      const isCorrect = normalizedAnswer === normalizedCorrectAnswer;

      console.log("[BattlePlay] Answer submitted", {
        questionId: currentQuestion.id,
        answer,
        correctAnswer: currentQuestion.correctAnswer,
        normalizedAnswer,
        normalizedCorrectAnswer,
        isCorrect,
      });

      setSelectedAnswer(answer);
      setShowResult(true);

      if (isCorrect) {
        setScore((value) => value + 1);
        triggerCorrectFeedback();
      } else {
        triggerWrongFeedback();
      }

      setTimeout(() => {
        if (currentIndex < questions.length - 1) {
          setCurrentIndex((value) => value + 1);
          setSelectedAnswer(null);
          setFillInValue("");
          setShowResult(false);
        } else {
          setIsComplete(true);
        }
      }, 1200);
    },
    [showResult, currentQuestion, currentIndex, questions.length, triggerCorrectFeedback, triggerWrongFeedback],
  );

  const handleFillInSubmit = useCallback(() => {
    if (!fillInValue.trim()) {
      return;
    }

    handleAnswer(fillInValue);
  }, [fillInValue, handleAnswer]);

  const handleSubmit = useCallback(async () => {
    if (!battleIdParam) {
      return;
    }

    const timeTaken = Math.round((Date.now() - startTime) / 1000);
    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    try {
      console.log("[BattlePlay] Submitting score", { battleIdParam, score, totalQuestions: questions.length, timeTaken });
      await submitScore({
        battleId: battleIdParam,
        score,
        totalQuestions: questions.length,
        timeTakenSeconds: timeTaken,
      });

      let rewardSuffix = "";
      try {
        const finishedBattle = await fetchBattleById(battleIdParam);
        if (finishedBattle?.status === "completed" && finishedBattle.winner_id) {
          console.log("[BattlePlay] Battle complete, winner:", finishedBattle.winner_id);
          await rewardBattleWinner({
            winnerUserId: finishedBattle.winner_id,
            battleId: battleIdParam,
          });
          await refetchBullyBucks();
          rewardSuffix = "\n\nWinner earned +1 Bully Buck!";
        }
      } catch (rewardError) {
        console.log("[BattlePlay] Reward winner error:", rewardError);
      }

      Alert.alert(
        "Score Submitted! 🏆",
        `You scored ${score}/${questions.length} in ${Math.floor(timeTaken / 60)}m ${timeTaken % 60}s${rewardSuffix}`,
        [{ text: "Back to Home", onPress: () => safeBack() }],
      );
    } catch (err) {
      console.log("[BattlePlay] Submit score error:", err);
      Alert.alert("Error", "Failed to submit score. Please try again.");
    }
  }, [battleIdParam, score, questions.length, startTime, submitScore, rewardBattleWinner, refetchBullyBucks]);

  const matchesNormalizedValue = useCallback((left: string, right: string | null | undefined): boolean => {
    if (!right) {
      return false;
    }

    return normalizeBattleAnswer(left) === normalizeBattleAnswer(right);
  }, []);

  if (battleQuery.isLoading && !battleQuiz) {
    return (
      <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={theme.danger} testID="battleLoadingIndicator" />
          <Text style={[styles.loaderText, { color: theme.muted }]}>Loading battle quiz…</Text>
        </View>
      </View>
    );
  }

  if (!battleQuiz || !currentQuestion) {
    return (
      <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}> 
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.centered}>
          <Text style={[styles.errorText, { color: theme.muted }]} testID="battleQuizNotFoundText">
            This battle quiz is not available yet.
          </Text>
          <Text style={[styles.helperText, { color: theme.muted }]}>Ask your sparring partner to resend the battle if this challenge was created before the latest fix.</Text>
          <TouchableOpacity onPress={() => safeBack()} testID="battleGoBackButton">
            <Text style={[styles.backLink, { color: theme.tint }]}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (isComplete) {
    const timeTaken = Math.round((Date.now() - startTime) / 1000);
    const pct = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;
    const isGreat = pct >= 80;
    return (
      <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}> 
        <Stack.Screen options={{ headerShown: false }} />
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
        <View style={styles.resultContainer}>
          <View style={[styles.resultIconBg, { backgroundColor: isGreat ? theme.success + "20" : theme.warning + "20" }]}> 
            {isGreat ? <Trophy color={theme.success} size={48} /> : <Zap color={theme.warning} size={48} />}
          </View>
          <Text style={[styles.resultTitle, { color: theme.text }]}>
            {isGreat ? "Awesome Battle! 🔥" : "Good Effort! 💪"}
          </Text>
          <View style={styles.resultStats}>
            <View style={[styles.resultStatCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.resultStatValue, { color: theme.success }]}>{score}/{questions.length}</Text>
              <Text style={[styles.resultStatLabel, { color: theme.muted }]}>Correct</Text>
            </View>
            <View style={[styles.resultStatCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.resultStatValue, { color: theme.accent }]}>{pct}%</Text>
              <Text style={[styles.resultStatLabel, { color: theme.muted }]}>Score</Text>
            </View>
            <View style={[styles.resultStatCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.resultStatValue, { color: theme.tint }]}>{Math.floor(timeTaken / 60)}:{(timeTaken % 60).toString().padStart(2, "0")}</Text>
              <Text style={[styles.resultStatLabel, { color: theme.muted }]}>Time</Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.submitBtn, { backgroundColor: theme.danger, opacity: submitScorePending ? 0.6 : 1 }]}
            onPress={() => void handleSubmit()}
            disabled={submitScorePending}
            activeOpacity={0.8}
            testID="battleSubmitScoreButton"
          >
            <Swords color="#FFFFFF" size={20} />
            <Text style={styles.submitBtnText}>{submitScorePending ? "Submitting..." : "Submit Battle Score"}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const choiceValues = currentQuestion.type === "true_false"
    ? (["True", "False"] as const)
    : (currentQuestion.choices ?? []);

  const getChoiceStyle = (choice: string) => {
    const isSelectedChoice = matchesNormalizedValue(choice, selectedAnswer);
    const isCorrectChoice = matchesNormalizedValue(choice, currentQuestion.correctAnswer);

    if (!showResult) {
      return {
        bg: isSelectedChoice ? theme.accent + "15" : theme.surface,
        border: isSelectedChoice ? theme.accent : theme.border,
        textColor: theme.text,
      };
    }

    if (isCorrectChoice) {
      return { bg: theme.success + "15", border: theme.success, textColor: theme.success };
    }

    if (isSelectedChoice && !isCorrectChoice) {
      return { bg: theme.danger + "15", border: theme.danger, textColor: theme.danger };
    }

    return { bg: theme.surface, border: theme.border, textColor: theme.muted };
  };

  const fillInCorrect = selectedAnswer ? matchesNormalizedValue(selectedAnswer, currentQuestion.correctAnswer) : false;

  return (
    <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}> 
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <View style={styles.topBar}>
        <View style={[styles.battleBadge, { backgroundColor: theme.danger + "15" }]}> 
          <Swords color={theme.danger} size={14} />
          <Text style={[styles.battleBadgeText, { color: theme.danger }]}>BATTLE MODE</Text>
        </View>
        <View style={styles.progressInfo}>
          <Text style={[styles.qCount, { color: theme.text }]}>
            {currentIndex + 1}/{questions.length}
          </Text>
          <Clock color={theme.muted} size={14} />
        </View>
      </View>

      <View style={[styles.progressBarBg, { backgroundColor: theme.border }]}> 
        <Animated.View
          style={[
            styles.progressBarFill,
            {
              backgroundColor: theme.danger,
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ["0%", "100%"],
              }),
            },
          ]}
        />
      </View>

      <ScrollView contentContainerStyle={styles.questionContent} showsVerticalScrollIndicator={false}>
        <Animated.View style={{ transform: [{ translateX: shakeAnim }, { scale: scaleAnim }] }}>
          <View style={[styles.questionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.questionType, { color: theme.muted }]}> 
              {currentQuestion.type === "multiple_choice" ? "Multiple Choice" : currentQuestion.type === "true_false" ? "True / False" : "Type Your Answer"}
            </Text>
            <Text style={[styles.questionText, { color: theme.text }]}>{currentQuestion.prompt}</Text>
          </View>
        </Animated.View>

        {currentQuestion.type === "fill_in" ? (
          <View style={[styles.fillInCard, { backgroundColor: theme.surface, borderColor: theme.border }]} testID="battleFillInCard">
            <TextInput
              style={[
                styles.fillInInput,
                {
                  color: theme.text,
                  borderColor: showResult
                    ? fillInCorrect
                      ? theme.success
                      : theme.danger
                    : theme.border,
                  backgroundColor: mode === "dark" ? "#0F172A" : "#FFFFFF",
                },
              ]}
              value={showResult ? (selectedAnswer ?? "") : fillInValue}
              onChangeText={setFillInValue}
              editable={!showResult}
              placeholder="Type your answer"
              placeholderTextColor={theme.muted}
              autoCapitalize="none"
              autoCorrect={false}
              testID="battleFillInInput"
            />
            {!showResult && (
              <TouchableOpacity
                style={[styles.fillInButton, { backgroundColor: fillInValue.trim() ? theme.danger : theme.muted, opacity: fillInValue.trim() ? 1 : 0.55 }]}
                onPress={handleFillInSubmit}
                disabled={!fillInValue.trim()}
                activeOpacity={0.85}
                testID="battleFillInSubmitButton"
              >
                <Text style={styles.fillInButtonText}>Lock In Answer</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.choicesContainer}>
            {choiceValues.map((choice, idx) => {
              const choiceStyle = getChoiceStyle(choice);
              const isCorrectChoice = matchesNormalizedValue(choice, currentQuestion.correctAnswer);
              const isWrongSelection = matchesNormalizedValue(choice, selectedAnswer) && !isCorrectChoice;
              return (
                <Pressable
                  key={`${currentIndex}-${idx}`}
                  onPress={() => handleAnswer(choice)}
                  disabled={showResult}
                  style={[styles.choiceBtn, { backgroundColor: choiceStyle.bg, borderColor: choiceStyle.border }]}
                  testID={`battleChoice-${currentIndex}-${idx}`}
                >
                  <View style={[styles.choiceIndex, { backgroundColor: choiceStyle.border + "30" }]}> 
                    <Text style={[styles.choiceIndexText, { color: choiceStyle.textColor }]}> 
                      {String.fromCharCode(65 + idx)}
                    </Text>
                  </View>
                  <Text style={[styles.choiceText, { color: choiceStyle.textColor }]}>{choice}</Text>
                  {showResult && isCorrectChoice && (
                    <CheckCircle color={theme.success} size={18} />
                  )}
                  {showResult && isWrongSelection && (
                    <XCircle color={theme.danger} size={18} />
                  )}
                </Pressable>
              );
            })}
          </View>
        )}

        {showResult && currentQuestion.type === "fill_in" && (
          <View style={[styles.answerSummaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]} testID="battleFillInResultCard">
            <View style={styles.answerSummaryRow}>
              <Text style={[styles.answerSummaryLabel, { color: theme.muted }]}>Your answer</Text>
              <Text style={[styles.answerSummaryValue, { color: fillInCorrect ? theme.success : theme.danger }]}>{selectedAnswer ?? "(no answer)"}</Text>
            </View>
            {!fillInCorrect && (
              <View style={styles.answerSummaryRow}>
                <Text style={[styles.answerSummaryLabel, { color: theme.muted }]}>Correct answer</Text>
                <Text style={[styles.answerSummaryValue, { color: theme.success }]}>{currentQuestion.correctAnswer}</Text>
              </View>
            )}
          </View>
        )}

        {showResult && (
          <View style={[styles.rationale, { backgroundColor: theme.tint + "10", borderColor: theme.tint + "25" }]} testID="battleRationaleCard">
            <Text style={[styles.rationaleLabel, { color: theme.tint }]}>Explanation</Text>
            <Text style={[styles.rationaleText, { color: theme.text }]}>{currentQuestion.rationale}</Text>
          </View>
        )}

        <View style={{ height: 80 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loaderContainer: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  loaderText: { fontSize: 15, fontWeight: "600" as const },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 24 },
  errorText: { fontSize: 16, fontWeight: "600" as const, textAlign: "center" },
  helperText: { fontSize: 14, fontWeight: "500" as const, textAlign: "center", lineHeight: 21 },
  backLink: { fontSize: 15, fontWeight: "700" as const },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  battleBadge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  battleBadgeText: { fontSize: 11, fontWeight: "800" as const, letterSpacing: 0.8 },
  progressInfo: { flexDirection: "row", alignItems: "center", gap: 6 },
  qCount: { fontSize: 15, fontWeight: "700" as const },
  progressBarBg: { height: 4, marginHorizontal: 20, borderRadius: 2, overflow: "hidden", marginBottom: 16 },
  progressBarFill: { height: "100%", borderRadius: 2 },
  questionContent: { paddingHorizontal: 20, paddingBottom: 40 },
  questionCard: { borderRadius: 18, borderWidth: 1, padding: 20, marginBottom: 20 },
  questionType: { fontSize: 11, fontWeight: "700" as const, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 },
  questionText: { fontSize: 18, fontWeight: "700" as const, lineHeight: 26 },
  choicesContainer: { gap: 10 },
  choiceBtn: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1.5, padding: 16 },
  choiceIndex: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  choiceIndexText: { fontSize: 14, fontWeight: "800" as const },
  choiceText: { flex: 1, fontSize: 15, fontWeight: "600" as const, lineHeight: 22 },
  fillInCard: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  fillInInput: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, fontWeight: "600" as const },
  fillInButton: { borderRadius: 14, alignItems: "center", justifyContent: "center", paddingVertical: 14 },
  fillInButtonText: { fontSize: 15, fontWeight: "800" as const, color: "#FFFFFF" },
  answerSummaryCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginTop: 16, gap: 10 },
  answerSummaryRow: { gap: 4 },
  answerSummaryLabel: { fontSize: 12, fontWeight: "700" as const, textTransform: "uppercase", letterSpacing: 0.5 },
  answerSummaryValue: { fontSize: 15, fontWeight: "700" as const, lineHeight: 22 },
  rationale: { borderRadius: 14, borderWidth: 1, padding: 14, marginTop: 16 },
  rationaleLabel: { fontSize: 12, fontWeight: "700" as const, marginBottom: 6 },
  rationaleText: { fontSize: 14, fontWeight: "500" as const, lineHeight: 20 },
  resultContainer: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  resultIconBg: { width: 96, height: 96, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  resultTitle: { fontSize: 28, fontWeight: "800" as const, letterSpacing: -0.5, marginBottom: 24, textAlign: "center" },
  resultStats: { flexDirection: "row", gap: 12, marginBottom: 32 },
  resultStatCard: { flex: 1, borderRadius: 14, borderWidth: 1, padding: 14, alignItems: "center" },
  resultStatValue: { fontSize: 22, fontWeight: "800" as const },
  resultStatLabel: { fontSize: 12, fontWeight: "600" as const, marginTop: 4 },
  submitBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 32, width: "100%" },
  submitBtnText: { fontSize: 17, fontWeight: "800" as const, color: "#FFFFFF" },
});
