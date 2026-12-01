import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle,
  ChevronRight,
  Trophy,
  BookOpen,
  Zap,
  RotateCcw,
  ArrowRight,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { validateAndExtractFromImage, generateQuizFromText } from "@/lib/ai";
import { ensureAiConsent } from "@/lib/aiConsent";
import type { GeneratedQuiz, GeneratedQuestion } from "@/lib/ai";
import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { EDITION_COLORS } from "@/constants/colors";
import { useButtonSound } from "@/hooks/useButtonSound";

type OnboardingStep = "intro" | "upload" | "generating" | "quiz" | "score";

type QuizAnswer = {
  questionIndex: number;
  selectedAnswer: string;
  isCorrect: boolean;
};

const SAMPLE_QUIZ_QUESTIONS = 5;

export default function OnboardingSampleScreen() {
  const { user } = useAuth();
  const { theme, mode } = useTheme();
  const insets = useSafeAreaInsets();

  const { playTap, playNavigate, playSelect, playSuccess } = useButtonSound();
  const editionType = user?.registeredVersion ?? "college";
  const editionColor = EDITION_COLORS[editionType]?.primary ?? "#F59E0B";

  const [step, setStep] = useState<OnboardingStep>("intro");
  const [pickedImage, setPickedImage] = useState<{ uri: string; base64: string; mimeType: string } | null>(null);
  const [generatedQuiz, setGeneratedQuiz] = useState<GeneratedQuiz | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showCorrect, setShowCorrect] = useState<boolean>(false);
  const [generatingProgress, setGeneratingProgress] = useState<number>(0);
  const [generatingMessage, setGeneratingMessage] = useState<string>("Analyzing your image...");

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scoreAnim = useRef(new Animated.Value(0)).current;
  const confettiAnim = useRef(new Animated.Value(0)).current;

  const isDark = mode === "dark";
  const cardBg = isDark ? "rgba(30, 41, 59, 0.95)" : "rgba(255, 255, 255, 0.97)";
  const borderColor = isDark ? "rgba(148, 163, 184, 0.12)" : "rgba(0, 0, 0, 0.06)";

  const animateIn = useCallback(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(30);
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  useEffect(() => {
    animateIn();
  }, [step, animateIn]);

  useEffect(() => {
    if (step === "generating") {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.05, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }
  }, [step, pulseAnim]);

  useEffect(() => {
    if (step === "score") {
      const score = answers.filter((a) => a.isCorrect).length;
      const pct = answers.length > 0 ? score / answers.length : 0;
      Animated.parallel([
        Animated.timing(scoreAnim, {
          toValue: pct,
          duration: 1200,
          useNativeDriver: false,
        }),
        Animated.timing(confettiAnim, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [step, answers, scoreAnim, confettiAnim]);

  const pickImage = useCallback(async (source: "camera" | "library") => {
    try {
      let result: ImagePicker.ImagePickerResult;
      if (source === "camera") {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== "granted") {
          Alert.alert("Permission needed", "Camera access is required to capture images.");
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          base64: true,
          quality: 0.8,
          mediaTypes: ["images"],
        });
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== "granted") {
          Alert.alert("Permission needed", "Photo library access is required.");
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync({
          base64: true,
          quality: 0.8,
          mediaTypes: ["images"],
        });
      }

      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (!asset.base64) {
          Alert.alert("Error", "Could not read image data. Please try again.");
          return;
        }
        const mimeType = asset.mimeType ?? (asset.uri.endsWith(".png") ? "image/png" : "image/jpeg");
        setPickedImage({ uri: asset.uri, base64: asset.base64, mimeType });
        if (Platform.OS !== "web") {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }
    } catch (e) {
      console.log("[OnboardingSample] pickImage error:", e);
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  }, []);

  const generateQuiz = useCallback(async () => {
    if (!pickedImage) return;
    if (!(await ensureAiConsent("your study photo"))) return;

    setStep("generating");
    setGeneratingProgress(0);
    setGeneratingMessage("Analyzing your image...");

    const progressInterval = setInterval(() => {
      setGeneratingProgress((prev) => {
        if (prev >= 90) {
          clearInterval(progressInterval);
          return 90;
        }
        return prev + Math.random() * 15;
      });
      setGeneratingMessage((prev) => {
        const messages = [
          "Analyzing your image...",
          "Extracting study content...",
          "Building quiz questions...",
          "Almost there...",
        ];
        const idx = messages.indexOf(prev);
        if (idx < messages.length - 1) return messages[idx + 1];
        return prev;
      });
    }, 1200);

    try {
      console.log("[OnboardingSample] Starting image validation...");
      const validation = await validateAndExtractFromImage({
        uri: pickedImage.uri,
        base64: pickedImage.base64,
        mimeType: pickedImage.mimeType,
        plan: "starter",
      });

      if (validation.status === "rejected") {
        clearInterval(progressInterval);
        setStep("upload");
        Alert.alert(
          "Image not suitable",
          validation.reason || "Please upload a clearer study image.",
          [{ text: "Try Again" }]
        );
        return;
      }

      setGeneratingProgress(60);
      setGeneratingMessage("Building quiz questions...");

      console.log("[OnboardingSample] Generating quiz from text...");
      const quiz = await generateQuizFromText({
        extractedText: validation.extracted_text,
        numberOfQuestions: SAMPLE_QUIZ_QUESTIONS,
        difficulty: "easy",
        plan: "starter",
        extractAll: false,
      });

      clearInterval(progressInterval);
      setGeneratingProgress(100);
      setGeneratingMessage("Quiz ready!");

      if (!quiz.questions || quiz.questions.length === 0) {
        setStep("upload");
        Alert.alert("Not enough content", "We couldn't generate quiz questions from this image. Try a different study material.");
        return;
      }

      const shuffled = [...quiz.questions].sort(() => Math.random() - 0.5);
      const limited = shuffled.slice(0, SAMPLE_QUIZ_QUESTIONS);
      setGeneratedQuiz({ ...quiz, questions: limited });

      setTimeout(() => {
        setStep("quiz");
        setCurrentQuestionIndex(0);
        setAnswers([]);
        setSelectedAnswer(null);
        setShowCorrect(false);
        if (Platform.OS !== "web") {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
      }, 600);
    } catch (e) {
      clearInterval(progressInterval);
      console.log("[OnboardingSample] generateQuiz error:", e);
      setStep("upload");
      Alert.alert("Generation failed", "Something went wrong. Please try again with a different image.");
    }
  }, [pickedImage]);

  const currentQuestion = useMemo(() => {
    if (!generatedQuiz || currentQuestionIndex >= generatedQuiz.questions.length) return null;
    return generatedQuiz.questions[currentQuestionIndex];
  }, [generatedQuiz, currentQuestionIndex]);

  const getChoicesForQuestion = useCallback((q: GeneratedQuestion): string[] => {
    if (q.type === "multiple_choice" && q.choices) {
      return [...q.choices].sort(() => Math.random() - 0.5);
    }
    if (q.type === "true_false") {
      return ["True", "False"];
    }
    return [q.correctAnswer, "Not sure"];
  }, []);

  const questionChoices = useMemo(() => {
    if (!currentQuestion) return [];
    return getChoicesForQuestion(currentQuestion);
  }, [currentQuestion, getChoicesForQuestion]);

  const handleAnswer = useCallback((answer: string) => {
    if (showCorrect || !currentQuestion) return;
    setSelectedAnswer(answer);
    setShowCorrect(true);

    const correctAnswer = currentQuestion.correctAnswer;
    const isCorrect = answer.toLowerCase().trim() === correctAnswer.toLowerCase().trim();

    if (Platform.OS !== "web") {
      if (isCorrect) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    }

    setAnswers((prev) => [
      ...prev,
      { questionIndex: currentQuestionIndex, selectedAnswer: answer, isCorrect },
    ]);
  }, [showCorrect, currentQuestion, currentQuestionIndex]);

  const handleNext = useCallback(() => {
    if (!generatedQuiz) return;

    if (currentQuestionIndex + 1 >= generatedQuiz.questions.length) {
      setStep("score");
      if (Platform.OS !== "web") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } else {
      setCurrentQuestionIndex((prev) => prev + 1);
      setSelectedAnswer(null);
      setShowCorrect(false);
      animateIn();
    }
  }, [generatedQuiz, currentQuestionIndex, animateIn]);

  const handleContinueToSubscription = useCallback(() => {
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    router.replace("/(auth)/subscription-gate");
  }, []);

  const handleSkip = useCallback(() => {
    router.replace("/(auth)/subscription-gate");
  }, []);

  const scoreData = useMemo(() => {
    const correct = answers.filter((a) => a.isCorrect).length;
    const total = answers.length;
    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    let message = "";
    if (percentage === 100) message = "Perfect score! You're a natural!";
    else if (percentage >= 80) message = "Excellent work! Keep it up!";
    else if (percentage >= 60) message = "Good effort! Practice makes perfect!";
    else if (percentage >= 40) message = "Nice try! Study Bully will help you improve!";
    else message = "Don't worry! That's exactly why Study Bully is here!";
    return { correct, total, percentage, message };
  }, [answers]);

  const renderIntro = () => (
    <Animated.View
      style={[styles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}
    >
      <View style={styles.introIconRow}>
        <View style={[styles.introIconCircle, { backgroundColor: editionColor + "20" }]}>
          <BookOpen color={editionColor} size={32} />
        </View>
        <View style={[styles.introIconCircle, { backgroundColor: editionColor + "20" }]}>
          <Camera color={editionColor} size={32} />
        </View>
        <View style={[styles.introIconCircle, { backgroundColor: editionColor + "20" }]}>
          <Zap color={editionColor} size={32} />
        </View>
      </View>

      <Text style={[styles.introTitle, { color: theme.text }]}>
        See how Study Bully works
      </Text>
      <Text style={[styles.introSubtitle, { color: theme.muted }]}>
        Take a quick test drive! Upload any study material and watch AI turn it into a quiz in seconds.
      </Text>

      <View style={[styles.stepsPreview, { backgroundColor: cardBg, borderColor }]}>
        {[
          { num: "1", label: "Upload a photo of your study material", icon: Upload },
          { num: "2", label: "AI generates a quiz instantly", icon: Sparkles },
          { num: "3", label: "Take the quiz right away", icon: BookOpen },
          { num: "4", label: "See your score!", icon: Trophy },
        ].map((s, i) => (
          <View key={s.num} style={styles.stepPreviewRow}>
            <View style={[styles.stepNumCircle, { backgroundColor: editionColor }]}>
              <Text style={styles.stepNumText}>{s.num}</Text>
            </View>
            <Text style={[styles.stepPreviewLabel, { color: theme.text }]}>{s.label}</Text>
            {i < 3 && <View style={[styles.stepDivider, { backgroundColor: borderColor }]} />}
          </View>
        ))}
      </View>

      <TouchableOpacity
        style={[styles.primaryBtn, { backgroundColor: editionColor }]}
        onPress={() => { playNavigate(); setStep("upload"); }}
        activeOpacity={0.8}
        testID="onboarding-start-btn"
      >
        <Text style={[styles.primaryBtnText, { color: editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF" }]}>
          Let's Try It
        </Text>
        <ArrowRight color={editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF"} size={20} />
      </TouchableOpacity>

      <TouchableOpacity onPress={handleSkip} style={styles.skipBtn} testID="onboarding-skip-btn">
        <Text style={[styles.skipText, { color: theme.muted }]}>Skip for now</Text>
      </TouchableOpacity>
    </Animated.View>
  );

  const renderUpload = () => (
    <Animated.View
      style={[styles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}
    >
      <View style={[styles.stepBadge, { backgroundColor: editionColor + "18" }]}>
        <Text style={[styles.stepBadgeText, { color: editionColor }]}>STEP 1 OF 4</Text>
      </View>

      <Text style={[styles.stepTitle, { color: theme.text }]}>Upload Study Material</Text>
      <Text style={[styles.stepDesc, { color: theme.muted }]}>
        Snap a photo of your homework, notes, textbook, or any study content.
      </Text>

      {pickedImage ? (
        <View style={styles.imagePreviewContainer}>
          <Image source={{ uri: pickedImage.uri }} style={styles.imagePreview} resizeMode="cover" />
          <View style={[styles.imageOverlayBadge, { backgroundColor: editionColor }]}>
            <CheckCircle color="#FFFFFF" size={16} />
            <Text style={styles.imageOverlayText}>Image ready</Text>
          </View>
          <TouchableOpacity
            style={[styles.changeImageBtn, { backgroundColor: cardBg, borderColor }]}
            onPress={() => setPickedImage(null)}
          >
            <RotateCcw color={theme.muted} size={16} />
            <Text style={[styles.changeImageText, { color: theme.muted }]}>Change</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.uploadOptions}>
          <TouchableOpacity
            style={[styles.uploadCard, { backgroundColor: cardBg, borderColor }]}
            onPress={() => pickImage("camera")}
            activeOpacity={0.7}
            testID="onboarding-camera-btn"
          >
            <View style={[styles.uploadIconCircle, { backgroundColor: editionColor + "15" }]}>
              <Camera color={editionColor} size={28} />
            </View>
            <Text style={[styles.uploadCardTitle, { color: theme.text }]}>Take Photo</Text>
            <Text style={[styles.uploadCardDesc, { color: theme.muted }]}>Use your camera</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.uploadCard, { backgroundColor: cardBg, borderColor }]}
            onPress={() => pickImage("library")}
            activeOpacity={0.7}
            testID="onboarding-library-btn"
          >
            <View style={[styles.uploadIconCircle, { backgroundColor: editionColor + "15" }]}>
              <Upload color={editionColor} size={28} />
            </View>
            <Text style={[styles.uploadCardTitle, { color: theme.text }]}>From Library</Text>
            <Text style={[styles.uploadCardDesc, { color: theme.muted }]}>Pick an existing photo</Text>
          </TouchableOpacity>
        </View>
      )}

      {!!pickedImage && (
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: editionColor, marginTop: 20 }]}
          onPress={() => { playSuccess(); generateQuiz(); }}
          activeOpacity={0.8}
          testID="onboarding-generate-btn"
        >
          <Sparkles color={editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF"} size={20} />
          <Text style={[styles.primaryBtnText, { color: editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF" }]}>
            Generate Quiz
          </Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity onPress={handleSkip} style={styles.skipBtn} testID="onboarding-upload-skip-btn">
        <Text style={[styles.skipText, { color: theme.muted }]}>Skip for now</Text>
      </TouchableOpacity>
    </Animated.View>
  );

  const renderGenerating = () => {
    const progressWidth = progressAnim.interpolate({
      inputRange: [0, 100],
      outputRange: ["0%", "100%"],
    });

    Animated.timing(progressAnim, {
      toValue: generatingProgress,
      duration: 400,
      useNativeDriver: false,
    }).start();

    return (
      <Animated.View
        style={[styles.stepContainer, styles.centerContent, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}
      >
        <Animated.View style={[styles.generatingIconContainer, { transform: [{ scale: pulseAnim }] }]}>
          <View style={[styles.generatingIconCircle, { backgroundColor: editionColor + "20" }]}>
            <Sparkles color={editionColor} size={48} />
          </View>
        </Animated.View>

        <Text style={[styles.generatingTitle, { color: theme.text }]}>Creating Your Quiz</Text>
        <Text style={[styles.generatingMessage, { color: theme.muted }]}>{generatingMessage}</Text>

        <View style={[styles.progressBarOuter, { backgroundColor: isDark ? "rgba(148,163,184,0.1)" : "rgba(0,0,0,0.06)" }]}>
          <Animated.View
            style={[styles.progressBarInner, { backgroundColor: editionColor, width: progressWidth }]}
          />
        </View>

        <Text style={[styles.progressPercent, { color: editionColor }]}>
          {Math.round(generatingProgress)}%
        </Text>
      </Animated.View>
    );
  };

  const renderQuiz = () => {
    if (!generatedQuiz || !currentQuestion) return null;
    const totalQ = generatedQuiz.questions.length;
    const progress = (currentQuestionIndex + 1) / totalQ;

    return (
      <Animated.View
        style={[styles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}
      >
        <View style={[styles.stepBadge, { backgroundColor: editionColor + "18" }]}>
          <Text style={[styles.stepBadgeText, { color: editionColor }]}>STEP 3 OF 4</Text>
        </View>

        <View style={styles.quizHeader}>
          <Text style={[styles.quizProgress, { color: theme.muted }]}>
            Question {currentQuestionIndex + 1} of {totalQ}
          </Text>
          <View style={[styles.quizProgressBarOuter, { backgroundColor: isDark ? "rgba(148,163,184,0.1)" : "rgba(0,0,0,0.06)" }]}>
            <View style={[styles.quizProgressBarInner, { backgroundColor: editionColor, width: `${progress * 100}%` }]} />
          </View>
        </View>

        <View style={[styles.questionCard, { backgroundColor: cardBg, borderColor }]}>
          <Text style={[styles.questionText, { color: theme.text }]}>{currentQuestion.prompt}</Text>
        </View>

        <View style={styles.choicesContainer}>
          {questionChoices.map((choice, idx) => {
            const isSelected = selectedAnswer === choice;
            const isCorrect = choice.toLowerCase().trim() === currentQuestion.correctAnswer.toLowerCase().trim();
            const showAsCorrect = showCorrect && isCorrect;
            const showAsWrong = showCorrect && isSelected && !isCorrect;

            let choiceBg = cardBg;
            let choiceBorder = borderColor;
            if (showAsCorrect) {
              choiceBg = isDark ? "rgba(16, 185, 129, 0.15)" : "rgba(16, 185, 129, 0.1)";
              choiceBorder = "#10B981";
            } else if (showAsWrong) {
              choiceBg = isDark ? "rgba(239, 68, 68, 0.15)" : "rgba(239, 68, 68, 0.1)";
              choiceBorder = "#EF4444";
            } else if (isSelected) {
              choiceBorder = editionColor;
            }

            return (
              <TouchableOpacity
                key={`${currentQuestionIndex}-${idx}`}
                style={[styles.choiceBtn, { backgroundColor: choiceBg, borderColor: choiceBorder }]}
                onPress={() => { playSelect(); handleAnswer(choice); }}
                activeOpacity={showCorrect ? 1 : 0.7}
                disabled={showCorrect}
                testID={`onboarding-choice-${idx}`}
              >
                <View style={[styles.choiceIndicator, {
                  backgroundColor: showAsCorrect ? "#10B981" : showAsWrong ? "#EF4444" : isSelected ? editionColor : (isDark ? "rgba(148,163,184,0.15)" : "rgba(0,0,0,0.06)"),
                }]}>
                  <Text style={[styles.choiceIndicatorText, {
                    color: (showAsCorrect || showAsWrong || isSelected) ? "#FFFFFF" : theme.muted,
                  }]}>
                    {String.fromCharCode(65 + idx)}
                  </Text>
                </View>
                <Text style={[styles.choiceText, { color: theme.text }]} numberOfLines={3}>
                  {choice}
                </Text>
                {showAsCorrect && <CheckCircle color="#10B981" size={20} />}
              </TouchableOpacity>
            );
          })}
        </View>

        {showCorrect && (
          <View style={styles.feedbackContainer}>
            {currentQuestion.rationale ? (
              <View style={[styles.rationaleCard, { backgroundColor: isDark ? "rgba(148,163,184,0.08)" : "rgba(0,0,0,0.03)", borderColor }]}>
                <Text style={[styles.rationaleText, { color: theme.text2 ?? theme.muted }]}>
                  {currentQuestion.rationale}
                </Text>
              </View>
            ) : null}
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: editionColor }]}
              onPress={() => { playNavigate(); handleNext(); }}
              activeOpacity={0.8}
              testID="onboarding-next-btn"
            >
              <Text style={[styles.primaryBtnText, { color: editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF" }]}>
                {currentQuestionIndex + 1 >= generatedQuiz.questions.length ? "See My Score" : "Next Question"}
              </Text>
              <ChevronRight color={editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF"} size={20} />
            </TouchableOpacity>
          </View>
        )}
      </Animated.View>
    );
  };

  const renderScore = () => {
    const { correct, total, percentage, message } = scoreData;

    const animatedWidth = scoreAnim.interpolate({
      inputRange: [0, 1],
      outputRange: ["0%", "100%"],
    });

    return (
      <Animated.View
        style={[styles.stepContainer, styles.centerContent, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}
      >
        <Animated.View style={{ transform: [{ scale: confettiAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 1.15, 1] }) }] }}>
          <View style={[styles.scoreCircle, { borderColor: editionColor }]}>
            <Trophy color={editionColor} size={36} />
            <Text style={[styles.scorePercent, { color: editionColor }]}>{percentage}%</Text>
            <Text style={[styles.scoreLabel, { color: theme.muted }]}>
              {correct}/{total} correct
            </Text>
          </View>
        </Animated.View>

        <Text style={[styles.scoreMessage, { color: theme.text }]}>{message}</Text>

        <View style={[styles.scoreBarContainer, { backgroundColor: isDark ? "rgba(148,163,184,0.1)" : "rgba(0,0,0,0.06)" }]}>
          <Animated.View
            style={[styles.scoreBarFill, { backgroundColor: editionColor, width: animatedWidth }]}
          />
        </View>

        <View style={[styles.scoreInfoCard, { backgroundColor: cardBg, borderColor }]}>
          <Sparkles color={editionColor} size={20} />
          <Text style={[styles.scoreInfoText, { color: theme.text }]}>
            This is just a taste! Subscribe to unlock unlimited AI-powered quizzes, schedules, and more.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: editionColor }]}
          onPress={() => { playSuccess(); handleContinueToSubscription(); }}
          activeOpacity={0.8}
          testID="onboarding-continue-btn"
        >
          <Text style={[styles.primaryBtnText, { color: editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF" }]}>
            Continue to Plans
          </Text>
          <ArrowRight color={editionColor === "#FACC15" ? "#1C1917" : "#FFFFFF"} size={20} />
        </TouchableOpacity>

        <TouchableOpacity onPress={handleSkip} style={styles.skipBtn} testID="onboarding-score-skip-btn">
          <Text style={[styles.skipText, { color: theme.muted }]}>Maybe later</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient
        colors={isDark
          ? [editionColor + "08", "transparent", editionColor + "05"] as const
          : [editionColor + "0A", "transparent", editionColor + "06"] as const
        }
        style={StyleSheet.absoluteFill}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {step === "intro" && renderIntro()}
        {step === "upload" && renderUpload()}
        {step === "generating" && renderGenerating()}
        {step === "quiz" && renderQuiz()}
        {step === "score" && renderScore()}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  stepContainer: {
    flex: 1,
  },
  centerContent: {
    justifyContent: "center",
    alignItems: "center",
  },
  introIconRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 16,
    marginBottom: 28,
    marginTop: 24,
  },
  introIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  introTitle: {
    fontSize: 28,
    fontWeight: "800" as const,
    textAlign: "center",
    letterSpacing: -0.5,
    marginBottom: 10,
  },
  introSubtitle: {
    fontSize: 16,
    fontWeight: "500" as const,
    textAlign: "center",
    lineHeight: 23,
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  stepsPreview: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    marginBottom: 28,
  },
  stepPreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
  },
  stepNumCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: {
    fontSize: 13,
    fontWeight: "800" as const,
    color: "#FFFFFF",
  },
  stepPreviewLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600" as const,
  },
  stepDivider: {
    position: "absolute",
    left: 14,
    bottom: 0,
    right: 0,
    height: 1,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 28,
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: "700" as const,
  },
  skipBtn: {
    alignItems: "center",
    paddingVertical: 14,
    marginTop: 4,
  },
  skipText: {
    fontSize: 15,
    fontWeight: "600" as const,
  },
  stepBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 16,
    marginTop: 8,
  },
  stepBadgeText: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.8,
  },
  stepTitle: {
    fontSize: 26,
    fontWeight: "800" as const,
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  stepDesc: {
    fontSize: 15,
    fontWeight: "500" as const,
    lineHeight: 22,
    marginBottom: 24,
  },
  uploadOptions: {
    flexDirection: "row",
    gap: 14,
  },
  uploadCard: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 10,
  },
  uploadIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadCardTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  uploadCardDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
  },
  imagePreviewContainer: {
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 4,
  },
  imagePreview: {
    width: "100%",
    height: 220,
    borderRadius: 20,
  },
  imageOverlayBadge: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  imageOverlayText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700" as const,
  },
  changeImageBtn: {
    position: "absolute",
    top: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  changeImageText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  generatingIconContainer: {
    marginBottom: 24,
  },
  generatingIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  generatingTitle: {
    fontSize: 24,
    fontWeight: "800" as const,
    marginBottom: 8,
  },
  generatingMessage: {
    fontSize: 15,
    fontWeight: "500" as const,
    marginBottom: 28,
  },
  progressBarOuter: {
    width: "80%",
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressBarInner: {
    height: "100%",
    borderRadius: 4,
  },
  progressPercent: {
    fontSize: 14,
    fontWeight: "700" as const,
    marginTop: 10,
  },
  quizHeader: {
    marginBottom: 20,
  },
  quizProgress: {
    fontSize: 14,
    fontWeight: "600" as const,
    marginBottom: 8,
  },
  quizProgressBarOuter: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  quizProgressBarInner: {
    height: "100%",
    borderRadius: 3,
  },
  questionCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    marginBottom: 20,
  },
  questionText: {
    fontSize: 17,
    fontWeight: "600" as const,
    lineHeight: 25,
  },
  choicesContainer: {
    gap: 10,
  },
  choiceBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 16,
  },
  choiceIndicator: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceIndicatorText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  choiceText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500" as const,
    lineHeight: 21,
  },
  feedbackContainer: {
    marginTop: 20,
    gap: 14,
  },
  rationaleCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  rationaleText: {
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 19,
  },
  scoreCircle: {
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 4,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  scorePercent: {
    fontSize: 36,
    fontWeight: "900" as const,
    marginTop: 4,
  },
  scoreLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  scoreMessage: {
    fontSize: 20,
    fontWeight: "700" as const,
    textAlign: "center",
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  scoreBarContainer: {
    width: "80%",
    height: 10,
    borderRadius: 5,
    overflow: "hidden",
    marginBottom: 24,
  },
  scoreBarFill: {
    height: "100%",
    borderRadius: 5,
  },
  scoreInfoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 24,
  },
  scoreInfoText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500" as const,
    lineHeight: 20,
  },
});
