import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import { Lock, Shield, Zap, CheckCircle2, XCircle, RotateCcw, Clock, Target } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useData, QuizQuestion } from "@/providers/DataProvider";
import { useFocusLock, getRandomMotivationalMessage } from "@/providers/FocusLockProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";
import { useQuizBackgroundMusic } from "@/hooks/useQuizBackgroundMusic";

function shuffleArray<T>(arr: T[]): T[] {
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export default function FocusLockScreen() {
  const insets = useSafeAreaInsets();
  const { mode } = useTheme();
  const { quizzes, addResult } = useData();
  const { playTap, playSelect, playSuccess } = useButtonSound();
  const {
    lockState,
    settings,
    maxQuestions,
    updateQuizProgress,
    completeQuiz,
    markEventQuizStarted,
    deactivateLock,
  } = useFocusLock();

  const [phase, setPhase] = useState<"intro" | "quiz" | "result">("intro");
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState<boolean>(false);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [startTime] = useState<number>(Date.now());
  const [quizStartTime, setQuizStartTime] = useState<number>(0);
  const [motivationalMsg] = useState<string>(getRandomMotivationalMessage());
  const [resultData, setResultData] = useState<{ passed: boolean; canRetry: boolean } | null>(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const quiz = useMemo(() => {
    if (!lockState.activeQuizId) return null;
    return quizzes.find(q => q.id === lockState.activeQuizId) ?? null;
  }, [lockState.activeQuizId, quizzes]);

  const shuffledQuestions = useMemo<QuizQuestion[]>(() => {
    if (!quiz) return [];
    const questions = shuffleArray(quiz.questions).slice(0, maxQuestions);
    return questions;
  }, [quiz, maxQuestions]);

  const currentQuestion = useMemo(() => {
    return shuffledQuestions[currentIndex] ?? null;
  }, [shuffledQuestions, currentIndex]);

  const totalQuestions = shuffledQuestions.length;

  useQuizBackgroundMusic(phase === "quiz" && totalQuestions > 0, quiz?.id ?? "focus-lock-quiz");

  const [graceRemaining, setGraceRemaining] = useState<number>(0);
  const isInGracePeriod = graceRemaining > 0;

  useEffect(() => {
    if (!lockState.graceEndTime) return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, new Date(lockState.graceEndTime!).getTime() - Date.now());
      setGraceRemaining(Math.ceil(remaining / 1000));
      if (remaining <= 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [lockState.graceEndTime]);

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    ).start();
  }, [pulseAnim]);

  useEffect(() => {
    if (phase === "quiz" && totalQuestions > 0) {
      Animated.timing(progressAnim, {
        toValue: (currentIndex) / totalQuestions,
        duration: 400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    }
  }, [phase, currentIndex, totalQuestions, progressAnim]);

  const handleStartQuiz = useCallback(() => {
    playTap();
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    markEventQuizStarted();
    setQuizStartTime(Date.now());
    setPhase("quiz");
    Animated.timing(slideAnim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [markEventQuizStarted, playTap, slideAnim]);

  const handleSelectAnswer = useCallback((answer: string) => {
    if (isAnswerRevealed) return;
    playSelect();
    setSelectedAnswer(answer);
  }, [isAnswerRevealed, playSelect]);

  const handleConfirmAnswer = useCallback(() => {
    if (!selectedAnswer || !currentQuestion || isAnswerRevealed) return;

    playTap();
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    setIsAnswerRevealed(true);
    const isCorrect = selectedAnswer.trim().toLowerCase() === currentQuestion.correctAnswer.trim().toLowerCase();

    if (isCorrect) {
      setCorrectCount(prev => prev + 1);
      updateQuizProgress(currentIndex + 1, correctCount + 1);
      if (Platform.OS !== "web") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } else {
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
      if (Platform.OS !== "web") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    }
  }, [selectedAnswer, currentQuestion, isAnswerRevealed, currentIndex, correctCount, playTap, updateQuizProgress, shakeAnim]);

  const handleNext = useCallback(async () => {
    playTap();
    if (currentIndex + 1 >= totalQuestions) {
      const timeTaken = Math.round((Date.now() - quizStartTime) / 1000);
      const result = completeQuiz(correctCount, totalQuestions, timeTaken);
      setResultData(result);

      if (quiz) {
        await addResult({
          quizId: quiz.id,
          score: correctCount,
          total: totalQuestions,
          timeTakenSeconds: timeTaken,
        });
      }

      setPhase("result");

      playSuccess();
      if (Platform.OS !== "web") {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }
      return;
    }

    Animated.timing(fadeAnim, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setCurrentIndex(prev => prev + 1);
      setSelectedAnswer(null);
      setIsAnswerRevealed(false);
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    });
  }, [currentIndex, totalQuestions, correctCount, completeQuiz, quiz, addResult, playSuccess, playTap, quizStartTime, fadeAnim]);

  const handleRetry = useCallback(() => {
    playTap();
    setCurrentIndex(0);
    setSelectedAnswer(null);
    setIsAnswerRevealed(false);
    setCorrectCount(0);
    setQuizStartTime(Date.now());
    setResultData(null);
    setPhase("quiz");
  }, [playTap]);

  const handleDismiss = useCallback(() => {
    if (resultData?.passed) {
      playSuccess();
      deactivateLock();
      safeBack();
    }
  }, [resultData, deactivateLock, playSuccess]);

  const scorePercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const isDark = mode === "dark";
  const lockBg = isDark ? "#0A0E1A" : "#0F172A";
  const lockSurface = isDark ? "#151B2E" : "#1E293B";
  const lockAccent = "#F59E0B";
  const lockSuccess = "#10B981";
  const lockDanger = "#EF4444";
  const lockText = "#F8FAFC";
  const lockMuted = "#94A3B8";

  if (!lockState.isLockActive && !resultData?.passed) {
    return null;
  }

  return (
    <View style={[styles.container, { backgroundColor: lockBg, paddingTop: insets.top, paddingBottom: insets.bottom }]} testID="focusLockScreen">
      <LinearGradient
        colors={["rgba(245, 158, 11, 0.08)", "transparent", "rgba(245, 158, 11, 0.04)"]}
        style={StyleSheet.absoluteFill}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />

      {phase === "intro" && (
        <View style={styles.introContainer}>
          <View style={styles.lockBadge}>
            <View style={[styles.lockIconCircle, { backgroundColor: lockAccent + "20" }]}>
              <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
                <Lock color={lockAccent} size={40} strokeWidth={2.5} />
              </Animated.View>
            </View>
            <View style={[styles.shieldBadge, { backgroundColor: lockSurface }]}>
              <Shield color={lockAccent} size={16} />
            </View>
          </View>

          <Text style={[styles.introHeadline, { color: lockText }]}>
            Time to knock out{"\n"}your quiz
          </Text>

          <Text style={[styles.introSubtext, { color: lockMuted }]}>
            Complete your scheduled Study Bully quiz to unlock your apps
          </Text>

          {isInGracePeriod && (
            <View style={[styles.graceCard, { backgroundColor: lockSurface, borderColor: lockAccent + "30" }]}>
              <Clock color={lockAccent} size={18} />
              <Text style={[styles.graceText, { color: lockAccent }]}>
                Grace period: {graceRemaining}s remaining
              </Text>
            </View>
          )}

          <View style={[styles.triggerBadge, { backgroundColor: lockSurface }]}>
            <Target color={lockMuted} size={14} />
            <Text style={[styles.triggerText, { color: lockMuted }]}>
              Triggered by scheduled quiz session
            </Text>
          </View>

          {!!quiz && (
            <View style={[styles.quizInfoCard, { backgroundColor: lockSurface }]}>
              <Text style={[styles.quizInfoTitle, { color: lockText }]}>{quiz.title}</Text>
              <View style={styles.quizInfoRow}>
                <View style={styles.quizInfoItem}>
                  <Text style={[styles.quizInfoValue, { color: lockAccent }]}>{totalQuestions}</Text>
                  <Text style={[styles.quizInfoLabel, { color: lockMuted }]}>Questions</Text>
                </View>
                <View style={[styles.quizInfoDivider, { backgroundColor: lockMuted + "20" }]} />
                <View style={styles.quizInfoItem}>
                  <Text style={[styles.quizInfoValue, { color: lockAccent }]}>{settings.passingScore}%</Text>
                  <Text style={[styles.quizInfoLabel, { color: lockMuted }]}>To pass</Text>
                </View>
                <View style={[styles.quizInfoDivider, { backgroundColor: lockMuted + "20" }]} />
                <View style={styles.quizInfoItem}>
                  <Text style={[styles.quizInfoValue, { color: lockAccent }]}>{settings.maxRetries}</Text>
                  <Text style={[styles.quizInfoLabel, { color: lockMuted }]}>Retries</Text>
                </View>
              </View>
            </View>
          )}

          <Text style={[styles.motivationalText, { color: lockAccent }]}>
            "{motivationalMsg}"
          </Text>

          <TouchableOpacity
            testID="focusLockStartQuiz"
            style={[styles.startButton, { backgroundColor: lockAccent }]}
            onPress={handleStartQuiz}
            activeOpacity={0.8}
          >
            <Zap color="#0F172A" size={20} strokeWidth={2.5} />
            <Text style={styles.startButtonText}>Start Quiz Now</Text>
          </TouchableOpacity>

          <View style={[styles.restrictedNote, { backgroundColor: lockSurface }]}>
            <Lock color={lockMuted} size={14} />
            <Text style={[styles.restrictedNoteText, { color: lockMuted }]}>
              {settings.restrictedApps.length} app{settings.restrictedApps.length !== 1 ? "s" : ""} restricted until completion
            </Text>
          </View>
        </View>
      )}

      {phase === "quiz" && currentQuestion && (
        <Animated.View style={[styles.quizContainer, { opacity: fadeAnim, transform: [{ translateX: shakeAnim }] }]}>
          <View style={styles.quizHeader}>
            <View style={[styles.questionCounter, { backgroundColor: lockSurface }]}>
              <Text style={[styles.questionCounterText, { color: lockText }]}>
                {currentIndex + 1} / {totalQuestions}
              </Text>
            </View>
            <View style={[styles.scoreChip, { backgroundColor: lockAccent + "20" }]}>
              <CheckCircle2 color={lockAccent} size={14} />
              <Text style={[styles.scoreChipText, { color: lockAccent }]}>{correctCount}</Text>
            </View>
          </View>

          <View style={[styles.progressBarBg, { backgroundColor: lockSurface }]}>
            <Animated.View
              style={[
                styles.progressBarFill,
                { backgroundColor: lockAccent, width: progressWidth },
              ]}
            />
          </View>

          <View style={styles.questionArea}>
            <Text style={[styles.questionPrompt, { color: lockText }]}>
              {currentQuestion.prompt}
            </Text>
          </View>

          <View style={styles.answersArea}>
            {(currentQuestion.choices ?? [currentQuestion.correctAnswer]).map((choice, idx) => {
              const isSelected = selectedAnswer === choice;
              const isCorrectChoice = choice.trim().toLowerCase() === currentQuestion.correctAnswer.trim().toLowerCase();
              let choiceBg = lockSurface;
              let choiceBorder = lockMuted + "20";
              let choiceTextColor = lockText;

              if (isAnswerRevealed) {
                if (isCorrectChoice) {
                  choiceBg = lockSuccess + "20";
                  choiceBorder = lockSuccess + "60";
                  choiceTextColor = lockSuccess;
                } else if (isSelected && !isCorrectChoice) {
                  choiceBg = lockDanger + "20";
                  choiceBorder = lockDanger + "60";
                  choiceTextColor = lockDanger;
                }
              } else if (isSelected) {
                choiceBg = lockAccent + "15";
                choiceBorder = lockAccent + "50";
                choiceTextColor = lockAccent;
              }

              return (
                <Pressable
                  key={`${idx}-${choice}`}
                  testID={`focusLockChoice-${idx}`}
                  style={[styles.choiceButton, { backgroundColor: choiceBg, borderColor: choiceBorder }]}
                  onPress={() => handleSelectAnswer(choice)}
                  disabled={isAnswerRevealed}
                >
                  <View style={[styles.choiceIndex, { backgroundColor: isSelected && !isAnswerRevealed ? lockAccent : lockMuted + "30" }]}>
                    <Text style={[styles.choiceIndexText, { color: isSelected && !isAnswerRevealed ? "#0F172A" : lockMuted }]}>
                      {String.fromCharCode(65 + idx)}
                    </Text>
                  </View>
                  <Text style={[styles.choiceText, { color: choiceTextColor }]} numberOfLines={3}>
                    {choice}
                  </Text>
                  {isAnswerRevealed && isCorrectChoice && (
                    <CheckCircle2 color={lockSuccess} size={18} style={{ marginLeft: "auto" as const }} />
                  )}
                  {isAnswerRevealed && isSelected && !isCorrectChoice && (
                    <XCircle color={lockDanger} size={18} style={{ marginLeft: "auto" as const }} />
                  )}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.quizActions}>
            {!isAnswerRevealed ? (
              <TouchableOpacity
                testID="focusLockConfirm"
                style={[styles.confirmButton, { backgroundColor: selectedAnswer ? lockAccent : lockMuted + "30" }]}
                onPress={handleConfirmAnswer}
                disabled={!selectedAnswer}
                activeOpacity={0.8}
              >
                <Text style={[styles.confirmButtonText, { color: selectedAnswer ? "#0F172A" : lockMuted }]}>
                  Confirm Answer
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                testID="focusLockNext"
                style={[styles.confirmButton, { backgroundColor: lockAccent }]}
                onPress={handleNext}
                activeOpacity={0.8}
              >
                <Text style={[styles.confirmButtonText, { color: "#0F172A" }]}>
                  {currentIndex + 1 >= totalQuestions ? "See Results" : "Next Question"}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {isAnswerRevealed && currentQuestion.rationale && (
            <View style={[styles.rationaleBox, { backgroundColor: lockSurface }]}>
              <Text style={[styles.rationaleText, { color: lockMuted }]}>
                {currentQuestion.rationale}
              </Text>
            </View>
          )}
        </Animated.View>
      )}

      {phase === "result" && resultData && (
        <View style={styles.resultContainer}>
          <View style={[styles.resultIconCircle, { backgroundColor: resultData.passed ? lockSuccess + "20" : lockDanger + "20" }]}>
            {resultData.passed ? (
              <CheckCircle2 color={lockSuccess} size={56} strokeWidth={2} />
            ) : (
              <XCircle color={lockDanger} size={56} strokeWidth={2} />
            )}
          </View>

          <Text style={[styles.resultHeadline, { color: lockText }]}>
            {resultData.passed ? "Quiz Passed!" : "Not Quite..."}
          </Text>

          <Text style={[styles.resultSubtext, { color: lockMuted }]}>
            {resultData.passed
              ? "Great job! Your apps are now unlocked."
              : resultData.canRetry
                ? "You didn't meet the passing score. Try again!"
                : "You've used all retries. Apps unlocked temporarily."
            }
          </Text>

          <View style={[styles.resultScoreCard, { backgroundColor: lockSurface }]}>
            <View style={styles.resultScoreRow}>
              <Text style={[styles.resultScoreLabel, { color: lockMuted }]}>Score</Text>
              <Text style={[styles.resultScoreValue, { color: resultData.passed ? lockSuccess : lockDanger }]}>
                {correctCount} / {totalQuestions} ({scorePercent}%)
              </Text>
            </View>
            <View style={[styles.resultDivider, { backgroundColor: lockMuted + "15" }]} />
            <View style={styles.resultScoreRow}>
              <Text style={[styles.resultScoreLabel, { color: lockMuted }]}>Required</Text>
              <Text style={[styles.resultScoreValue, { color: lockAccent }]}>
                {settings.passingScore}%
              </Text>
            </View>
            <View style={[styles.resultDivider, { backgroundColor: lockMuted + "15" }]} />
            <View style={styles.resultScoreRow}>
              <Text style={[styles.resultScoreLabel, { color: lockMuted }]}>Time</Text>
              <Text style={[styles.resultScoreValue, { color: lockText }]}>
                {Math.round((Date.now() - startTime) / 1000)}s
              </Text>
            </View>
          </View>

          {resultData.passed && (
            <TouchableOpacity
              testID="focusLockDone"
              style={[styles.resultButton, { backgroundColor: lockSuccess }]}
              onPress={handleDismiss}
              activeOpacity={0.8}
            >
              <CheckCircle2 color="#FFF" size={20} />
              <Text style={styles.resultButtonText}>Done — Apps Unlocked</Text>
            </TouchableOpacity>
          )}

          {resultData.canRetry && (
            <TouchableOpacity
              testID="focusLockRetry"
              style={[styles.resultButton, { backgroundColor: lockAccent }]}
              onPress={handleRetry}
              activeOpacity={0.8}
            >
              <RotateCcw color="#0F172A" size={20} />
              <Text style={[styles.resultButtonText, { color: "#0F172A" }]}>Retry Quiz</Text>
            </TouchableOpacity>
          )}

          {!resultData.passed && !resultData.canRetry && (
            <TouchableOpacity
              testID="focusLockTempUnlock"
              style={[styles.resultButton, { backgroundColor: lockSurface, borderWidth: 1, borderColor: lockMuted + "30" }]}
              onPress={() => { playTap(); deactivateLock(); safeBack(); }}
              activeOpacity={0.8}
            >
              <Clock color={lockMuted} size={20} />
              <Text style={[styles.resultButtonText, { color: lockMuted }]}>
                Temp Unlock ({settings.unlockDurationMinutes}m)
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  introContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  lockBadge: {
    position: "relative" as const,
    marginBottom: 28,
  },
  lockIconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  shieldBadge: {
    position: "absolute" as const,
    bottom: -4,
    right: -4,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  introHeadline: {
    fontSize: 28,
    fontWeight: "900" as const,
    textAlign: "center" as const,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  introSubtext: {
    fontSize: 15,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    marginTop: 10,
    lineHeight: 22,
    maxWidth: 300,
  },
  graceCard: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 20,
  },
  graceText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  triggerBadge: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginTop: 16,
  },
  triggerText: {
    fontSize: 12,
    fontWeight: "600" as const,
  },
  quizInfoCard: {
    width: "100%",
    borderRadius: 16,
    padding: 18,
    marginTop: 24,
  },
  quizInfoTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    textAlign: "center" as const,
    marginBottom: 14,
  },
  quizInfoRow: {
    flexDirection: "row" as const,
    alignItems: "center",
    justifyContent: "center",
  },
  quizInfoItem: {
    flex: 1,
    alignItems: "center",
  },
  quizInfoValue: {
    fontSize: 22,
    fontWeight: "900" as const,
  },
  quizInfoLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    marginTop: 2,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  quizInfoDivider: {
    width: 1,
    height: 32,
    marginHorizontal: 8,
  },
  motivationalText: {
    fontSize: 14,
    fontWeight: "600" as const,
    fontStyle: "italic" as const,
    textAlign: "center" as const,
    marginTop: 20,
  },
  startButton: {
    flexDirection: "row" as const,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 24,
  },
  startButtonText: {
    fontSize: 17,
    fontWeight: "900" as const,
    color: "#0F172A",
  },
  restrictedNote: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 16,
  },
  restrictedNoteText: {
    fontSize: 12,
    fontWeight: "500" as const,
  },
  quizContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  quizHeader: {
    flexDirection: "row" as const,
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  questionCounter: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  questionCounterText: {
    fontSize: 14,
    fontWeight: "800" as const,
  },
  scoreChip: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  scoreChipText: {
    fontSize: 14,
    fontWeight: "800" as const,
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden" as const,
    marginBottom: 20,
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  questionArea: {
    marginBottom: 20,
  },
  questionPrompt: {
    fontSize: 18,
    fontWeight: "700" as const,
    lineHeight: 26,
  },
  answersArea: {
    gap: 10,
  },
  choiceButton: {
    flexDirection: "row" as const,
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  choiceIndex: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceIndexText: {
    fontSize: 13,
    fontWeight: "800" as const,
  },
  choiceText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600" as const,
    lineHeight: 20,
  },
  quizActions: {
    marginTop: 20,
  },
  confirmButton: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: "900" as const,
  },
  rationaleBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
  },
  rationaleText: {
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 19,
  },
  resultContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  resultIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  resultHeadline: {
    fontSize: 28,
    fontWeight: "900" as const,
    textAlign: "center" as const,
  },
  resultSubtext: {
    fontSize: 15,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    marginTop: 8,
    lineHeight: 22,
    maxWidth: 300,
  },
  resultScoreCard: {
    width: "100%",
    borderRadius: 16,
    padding: 18,
    marginTop: 24,
  },
  resultScoreRow: {
    flexDirection: "row" as const,
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  resultScoreLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  resultScoreValue: {
    fontSize: 16,
    fontWeight: "800" as const,
  },
  resultDivider: {
    height: 1,
    width: "100%",
  },
  resultButton: {
    flexDirection: "row" as const,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 16,
  },
  resultButtonText: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: "#FFFFFF",
  },
});
