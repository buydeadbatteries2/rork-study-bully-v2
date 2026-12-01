import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router } from "expo-router";
import {
  AlertTriangle,
  Camera,
  Check,
  Crown,
  FileText,
  Sparkles,
  Timer,
  Upload,
  Wand2,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { safeCanGoBack } from "@/lib/navigation";

import {
  estimateQuestionsFromText,
  generateQuizFromText,
  PLAN_DOCUMENT_LIMITS,
  PLAN_QUIZ_LIMITS,
  processDocumentImagesToQuiz,
} from "@/lib/ai";
import { normalizeFrequencyMinutes } from "@/lib/quizSchedule";
import type { UserPlan } from "@/lib/ai";
import { ensureAiConsent } from "@/lib/aiConsent";
import {
  Quiz,
  QuizQuestion,
  QuizSchedule,
  StudySourceType,
  useData,
} from "@/providers/DataProvider";
import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";
import { recordUsage, getMonthlyUsageCount, USAGE_LIMITS } from "@/lib/usageTracking";

type PickedImage = {
  uri: string;
  base64: string;
  mimeType: string;
};

type CaptureFormErrors = {
  title?: string;
  totalQuestionsToGenerate?: string;
  questionCount?: string;
  passingThreshold?: string;
  frequencyMinutes?: string;
};

type CaptureScreenProps = {
  isModal?: boolean;
};

function randomId(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}

const SOURCE_TYPES: { value: StudySourceType; label: string }[] = [
  { value: "homework", label: "Homework" },
  { value: "notes", label: "Notes" },
  { value: "book", label: "Book" },
  { value: "study_guide", label: "Guide" },
  { value: "spelling_bee", label: "Spelling Bee" },
];

const DIFFICULTIES: { value: "easy" | "medium" | "hard"; label: string; description: string }[] = [
  { value: "easy", label: "Easy", description: "Multiple Choice Answers" },
  { value: "medium", label: "Medium", description: "A Mix of Multiple Choice & True or False" },
  { value: "hard", label: "Hard", description: "A Mix of Multiple Choice, True or False, and Fill-in-the-blank" },
];

const SCHOOL_CATEGORIES = [
  "Math",
  "Science",
  "English",
  "History",
  "Geography",
  "Art",
  "Music",
  "Physical Education",
  "Social Studies",
  "Foreign Language",
];

const COLLEGE_CATEGORIES = [
  "Math",
  "Science",
  "Engineering",
  "Business",
  "Literature",
  "History",
  "Psychology",
  "Economics",
  "Computer Science",
  "Biology",
  "Chemistry",
  "Physics",
];

const CAREERS_CATEGORIES = [
  "SOPs",
  "Manuals",
  "Reports",
  "Emails",
  "Procedures",
  "Safety Rules",
  "Guidelines",
  "Policies",
  "Training Materials",
  "Technical Docs",
];

const TIME_OPTIONS = [
  { value: 0, label: "12:00 AM" },
  { value: 1, label: "1:00 AM" },
  { value: 2, label: "2:00 AM" },
  { value: 3, label: "3:00 AM" },
  { value: 4, label: "4:00 AM" },
  { value: 5, label: "5:00 AM" },
  { value: 6, label: "6:00 AM" },
  { value: 7, label: "7:00 AM" },
  { value: 8, label: "8:00 AM" },
  { value: 9, label: "9:00 AM" },
  { value: 10, label: "10:00 AM" },
  { value: 11, label: "11:00 AM" },
  { value: 12, label: "12:00 PM" },
  { value: 13, label: "1:00 PM" },
  { value: 14, label: "2:00 PM" },
  { value: 15, label: "3:00 PM" },
  { value: 16, label: "4:00 PM" },
  { value: 17, label: "5:00 PM" },
  { value: 18, label: "6:00 PM" },
  { value: 19, label: "7:00 PM" },
  { value: 20, label: "8:00 PM" },
  { value: 21, label: "9:00 PM" },
  { value: 22, label: "10:00 PM" },
  { value: 23, label: "11:00 PM" },
];

export default function CaptureScreen({ isModal = false }: CaptureScreenProps) {
  const { theme, mode } = useTheme();
  const { user } = useAuth();
  const { addStudySource, upsertQuiz, limits, studySources, quizzes, subscription, subscriptionAccess } = useData();
  const insets = useSafeAreaInsets();
  const { playTap, playSelect, playSuccess, playToggle } = useButtonSound();

  const [pickedImages, setPickedImages] = useState<PickedImage[]>([]);
  const [title, setTitle] = useState<string>("");
  const [type, setType] = useState<StudySourceType>("notes");

  const [category, setCategory] = useState<string>("");
  const [totalQuestionsToGenerate, setTotalQuestionsToGenerate] = useState<string>("");
  const [questionCount, setQuestionCount] = useState<string>("");
  const [passingThreshold, setPassingThreshold] = useState<string>("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [topicFocus, setTopicFocus] = useState<string>("");

  const [frequencyMinutes, setFrequencyMinutes] = useState<string>("");
  const [startHour, setStartHour] = useState<number>(9);
  const [endHour, setEndHour] = useState<number>(22);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);

  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [fieldErrors, setFieldErrors] = useState<CaptureFormErrors>({});
  const [showStartTimePicker, setShowStartTimePicker] = useState<boolean>(false);
  const [showEndTimePicker, setShowEndTimePicker] = useState<boolean>(false);
  const [categoryScrollIndex, setCategoryScrollIndex] = useState<number>(0);
  const categoryScrollRef = useRef<ScrollView>(null);
  const [autoCorrect, setAutoCorrect] = useState<boolean>(false);
  const [monthlyCaptureCount, setMonthlyCaptureCount] = useState<number>(0);
  const [captureUsageLoaded, setCaptureUsageLoaded] = useState<boolean>(false);

  const monthlyCaptureLimit = useMemo(() => {
    return subscriptionAccess.activeTier === "pro"
      ? USAGE_LIMITS.capture.pro.monthly
      : USAGE_LIMITS.capture.starter.monthly;
  }, [subscriptionAccess.activeTier]);

  const capturesRemaining = Math.max(0, monthlyCaptureLimit - monthlyCaptureCount);
  const isAtCaptureLimit = monthlyCaptureCount >= monthlyCaptureLimit;

  useEffect(() => {
    if (!user?.userId) return;
    let cancelled = false;
    const loadCaptureUsage = async () => {
      try {
        const count = await getMonthlyUsageCount(user.userId, "capture");
        if (!cancelled) {
          setMonthlyCaptureCount(count);
          setCaptureUsageLoaded(true);
          console.log("[Capture] Monthly capture usage loaded:", count);
        }
      } catch (e) {
        console.log("[Capture] loadCaptureUsage error", e);
        if (!cancelled) setCaptureUsageLoaded(true);
      }
    };
    void loadCaptureUsage();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  const formatTime = useCallback((hour: number) => {
    const option = TIME_OPTIONS.find(t => t.value === hour);
    return option?.label || `${hour}:00`;
  }, []);

  const categories = useMemo(() => {
    if (!user) return [];
    if (user.registeredVersion === "school") return SCHOOL_CATEGORIES;
    if (user.registeredVersion === "college") return COLLEGE_CATEGORIES;
    if (user.registeredVersion === "careers") return CAREERS_CATEGORIES;
    return [];
  }, [user]);

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const);
  }, [mode]);

  const canCreateStudySource = useMemo(() => {
    return studySources.length < limits.studySourcesPerMonth;
  }, [limits.studySourcesPerMonth, studySources.length]);

  const canCreateQuiz = useMemo(() => {
    return quizzes.length < limits.quizzesPerMonth;
  }, [limits.quizzesPerMonth, quizzes.length]);

  const maxImages = useMemo(() => {
    const currentPlan: UserPlan = subscriptionAccess.activeTier === "pro" ? "pro" : "starter";
    return PLAN_DOCUMENT_LIMITS[currentPlan].maxImages;
  }, [subscriptionAccess.activeTier]);

  const canAddMoreImages = useMemo(() => {
    return pickedImages.length < maxImages;
  }, [pickedImages.length, maxImages]);

  const removeImage = useCallback((index: number) => {
    setPickedImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const pickFromLibrary = useCallback(async () => {
    if (!canAddMoreImages) {
      Alert.alert("Limit reached", `You can add up to ${maxImages} images per quiz.${subscriptionAccess.activeTier === "starter" ? " Upgrade to Pro for more!" : ""}`);
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.9,
        base64: true,
      });

      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.uri || !asset.base64) {
        Alert.alert("Couldn't read image", "Please try another image.");
        return;
      }

      setPickedImages((prev) => [...prev, {
        uri: asset.uri,
        base64: asset.base64!,
        mimeType: asset.mimeType ?? "image/jpeg",
      }]);

      if (!title.trim()) {
        setTitle("Study Source");
      }
    } catch (e) {
      console.log("[Capture] pickFromLibrary error", e);
      Alert.alert("Error", "Couldn't open photo library.");
    }
  }, [title, canAddMoreImages, maxImages, subscriptionAccess.activeTier]);

  const captureWithCamera = useCallback(async () => {
    if (!canAddMoreImages) {
      Alert.alert("Limit reached", `You can add up to ${maxImages} images per quiz.${subscriptionAccess.activeTier === "starter" ? " Upgrade to Pro for more!" : ""}`);
      return;
    }
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Camera permission", "Please allow camera access.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        quality: 0.9,
        base64: true,
      });

      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.uri || !asset.base64) {
        Alert.alert("Couldn't read photo", "Please retake.");
        return;
      }

      setPickedImages((prev) => [...prev, {
        uri: asset.uri,
        base64: asset.base64!,
        mimeType: asset.mimeType ?? "image/jpeg",
      }]);

      if (!title.trim()) {
        setTitle("New Capture");
      }
    } catch (e) {
      console.log("[Capture] captureWithCamera error", e);
      Alert.alert("Error", "Couldn't open camera.");
    }
  }, [title, canAddMoreImages, maxImages, subscriptionAccess.activeTier]);

  const toggleDow = useCallback((dow: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(dow)) return prev.filter((d) => d !== dow);
      return [...prev, dow].sort((a, b) => a - b);
    });
  }, []);

  const validateRequiredFields = useCallback(() => {
    const nextErrors: CaptureFormErrors = {};

    if (!title.trim()) {
      nextErrors.title = "Title is required.";
    }

    if (!totalQuestionsToGenerate.trim()) {
      nextErrors.totalQuestionsToGenerate = "Total questions is required.";
    } else {
      const parsedTotalQuestions = Number(totalQuestionsToGenerate);
      if (!Number.isFinite(parsedTotalQuestions) || parsedTotalQuestions <= 0) {
        nextErrors.totalQuestionsToGenerate = "Enter a number greater than 0.";
      }
    }

    if (!questionCount.trim()) {
      nextErrors.questionCount = "Questions per quiz is required.";
    } else {
      const parsedQuestionCount = Number(questionCount);
      if (!Number.isFinite(parsedQuestionCount) || parsedQuestionCount <= 0) {
        nextErrors.questionCount = "Enter a number greater than 0.";
      }
    }

    if (passingThreshold.trim()) {
      const parsedThreshold = Number(passingThreshold);
      const parsedQuestionCount = Number(questionCount);
      if (!Number.isFinite(parsedThreshold) || parsedThreshold <= 0) {
        nextErrors.passingThreshold = "Enter a number greater than 0.";
      } else if (Number.isFinite(parsedQuestionCount) && parsedQuestionCount > 0 && parsedThreshold > parsedQuestionCount) {
        nextErrors.passingThreshold = "Cannot exceed Questions Per Quiz.";
      }
    }

    if (!frequencyMinutes.trim()) {
      nextErrors.frequencyMinutes = "Frequency is required.";
    } else {
      const parsedFrequency = Number(frequencyMinutes);
      if (!Number.isFinite(parsedFrequency) || parsedFrequency <= 0 || parsedFrequency > 1440) {
        nextErrors.frequencyMinutes = "Enter a whole number between 1 and 1440.";
      }
    }

    console.log("[Capture] Required field validation", nextErrors);
    setFieldErrors(nextErrors);

    const hasErrors = Object.keys(nextErrors).length > 0;
    if (hasErrors) {
      Alert.alert(
        "Required fields missing",
        "Please complete Title, Total Questions to Generate, Questions Per Quiz, and Frequency.",
      );
    }

    return !hasErrors;
  }, [frequencyMinutes, questionCount, passingThreshold, title, totalQuestionsToGenerate]);

  const confirmContinueWithCurrentDocument = useCallback((params: {
    completeQuestions: number;
    remainingSlots: number;
    reason?: string;
  }) => {
    const { completeQuestions, remainingSlots, reason } = params;

    return new Promise<boolean>((resolve) => {
      const questionLabel = `${completeQuestions} complete question${completeQuestions === 1 ? "" : "s"}`;
      const remainingLabel = `${remainingSlots} more image${remainingSlots === 1 ? "" : "s"}`;

      Alert.alert(
        "Document continues",
        `${reason ?? "This document appears to continue beyond the current image."} You can add ${remainingLabel} or continue now with ${questionLabel}.`,
        [
          {
            text: "Add More Images",
            style: "cancel",
            onPress: () => resolve(false),
          },
          {
            text: "Continue",
            onPress: () => resolve(true),
          },
        ]
      );
    });
  }, []);

  const onCreate = useCallback(async () => {
    if (!canCreateStudySource) {
      Alert.alert("Limit reached", "You've hit your Study Sources limit for this month.");
      return;
    }
    if (!canCreateQuiz) {
      Alert.alert("Limit reached", "You've hit your Quizzes limit for this month.");
      return;
    }
    if (isAtCaptureLimit) {
      Alert.alert(
        "Capture Limit Reached",
        `You've used all ${monthlyCaptureLimit} captures for this month. ${subscriptionAccess.activeTier === "starter" ? "Upgrade to Pro for 100 captures/month!" : "Your limit resets next month."}`
      );
      return;
    }

    if (pickedImages.length === 0) {
      Alert.alert("Add an image", "Capture or upload a photo first.");
      return;
    }

    if (!validateRequiredFields()) {
      return;
    }

    if (!(await ensureAiConsent("your study photos"))) {
      return;
    }

    const requestedTitle = title.trim();

    try {
      setIsWorking(true);

      const currentPlan: UserPlan = subscriptionAccess.activeTier === "pro" ? "pro" : "starter";
      const processedDocument = await processDocumentImagesToQuiz({
        images: pickedImages,
        plan: currentPlan,
      });

      const extractedText = processedDocument.extracted_text.trim();
      const extractedQuestionCount = processedDocument.questions.length;
      const estimatedQuestionCount = processedDocument.numbered_questions_detected && extractedQuestionCount > 0
        ? extractedQuestionCount
        : estimateQuestionsFromText(extractedText);

      console.log("[Capture] Document processed", {
        quizTitle: processedDocument.quiz_title,
        extractedChars: extractedText.length,
        numberedQuestionsDetected: processedDocument.numbered_questions_detected,
        extractedQuestionCount,
        estimatedQuestionCount,
        continuationRequired: processedDocument.continuation_required,
      });

      if (processedDocument.continuation_required && pickedImages.length < maxImages) {
        const shouldContinue = await confirmContinueWithCurrentDocument({
          completeQuestions: Math.max(1, estimatedQuestionCount),
          remainingSlots: maxImages - pickedImages.length,
          reason: processedDocument.continuation_reason,
        });

        if (!shouldContinue) {
          console.log("[Capture] User chose to add more document images before generating quiz");
          return;
        }
      }

      if (extractedText.length < 10) {
        Alert.alert(
          "Not Enough Content",
          "Could not extract enough readable study content from the image(s). Please try clearer photos."
        );
        return;
      }

      const safeTitle = requestedTitle;
      const totalEstimated = estimatedQuestionCount;
      console.log("[Capture] Estimated total questions from content:", totalEstimated);

      const source = await addStudySource({
        title: safeTitle,
        type,
        originalImageUrl: pickedImages[0].uri,
        extractedText,
      });

      const finalTopicFocus = category
        ? (topicFocus.trim() ? `${category}: ${topicFocus.trim()}` : category)
        : topicFocus.trim() || undefined;

      const planLimits = PLAN_QUIZ_LIMITS[currentPlan];
      const parsedTotal = Number(totalQuestionsToGenerate);
      const hasRequestedTotal = totalQuestionsToGenerate.trim().length > 0 && Number.isFinite(parsedTotal) && parsedTotal > 0;
      const sourceQuestionCap = processedDocument.numbered_questions_detected && extractedQuestionCount > 0
        ? extractedQuestionCount
        : planLimits.maxTotalQuestions;
      const defaultTotal = Math.min(planLimits.maxTotalQuestions, Math.max(1, sourceQuestionCap));
      const requestedTotal = hasRequestedTotal ? parsedTotal : defaultTotal;
      const minimumTotal = processedDocument.numbered_questions_detected ? 1 : 3;
      const clampedTotal = Math.max(
        minimumTotal,
        Math.min(planLimits.maxTotalQuestions, sourceQuestionCap, requestedTotal)
      );

      console.log("[Capture] Plan:", currentPlan, "Max quiz questions:", planLimits.maxQuizQuestions, "Max total:", planLimits.maxTotalQuestions, "Source cap:", sourceQuestionCap, "Requesting:", clampedTotal);

      const generated = await generateQuizFromText({
        extractedText,
        numberOfQuestions: clampedTotal,
        difficulty,
        topicFocus: finalTopicFocus,
        autoCorrect,
        extractAll: true,
        isSpellingBee: type === "spelling_bee",
        plan: currentPlan,
      });

      if (!generated.questions.length) {
        Alert.alert(
          "Couldn't build quiz",
          processedDocument.numbered_questions_detected
            ? "The document was read, but quiz questions could not be generated. Try adding a clearer page or more images."
            : "Try a clearer document image or add more study content."
        );
        return;
      }

      const parsedPerQuiz = Number(questionCount);
      const hasRequestedPerQuiz = questionCount.trim().length > 0 && Number.isFinite(parsedPerQuiz) && parsedPerQuiz > 0;
      const questionsPerQuizTarget = Math.min(
        planLimits.maxQuizQuestions,
        hasRequestedPerQuiz ? parsedPerQuiz : planLimits.maxQuizQuestions
      );
      console.log("[Capture] Generated", generated.questions.length, "total questions (requested", requestedTotal, "), will show", questionsPerQuizTarget, "per quiz");

      const questions: QuizQuestion[] = (generated.questions ?? []).map((q, idx) => {
        return {
          id: randomId(`q${idx}`),
          type: q.type,
          prompt: q.prompt,
          choices: "choices" in q ? q.choices : undefined,
          correctAnswer: q.correctAnswer,
          rationale: q.rationale,
        };
      });

      const schedule: QuizSchedule = {
        id: randomId("sch"),
        frequencyMinutes: normalizeFrequencyMinutes(frequencyMinutes),
        startHour: Math.max(0, Math.min(23, startHour)),
        endHour: Math.max(0, Math.min(23, endHour)),
        daysOfWeek: daysOfWeek.length ? daysOfWeek : [1, 2, 3, 4, 5],
        status: "stopped",
      };

      const quiz: Quiz = {
        id: randomId("quiz"),
        studySourceId: source.id,
        title: safeTitle,
        difficulty,
        topicFocus: topicFocus.trim() || undefined,
        questions,
        questionsPerQuiz: Math.min(questionsPerQuizTarget, questions.length),
        passingThreshold: (() => {
          const finalPerQuiz = Math.min(questionsPerQuizTarget, questions.length);
          const parsedThreshold = Number(passingThreshold);
          const hasThreshold = passingThreshold.trim().length > 0 && Number.isFinite(parsedThreshold) && parsedThreshold > 0;
          const defaultThreshold = Math.max(1, Math.ceil(finalPerQuiz * 0.7));
          return hasThreshold ? Math.min(Math.max(1, Math.floor(parsedThreshold)), finalPerQuiz) : defaultThreshold;
        })(),
        totalAvailableQuestions: questions.length,
        persona: "chill",
        schedule,
        createdAt: new Date().toISOString(),
      };

      await upsertQuiz(quiz);

      if (user?.userId) {
        const imageCount = pickedImages.length;
        for (let i = 0; i < imageCount; i++) {
          void recordUsage(user.userId, "capture");
        }
        setMonthlyCaptureCount((prev) => prev + imageCount);
        console.log("[Capture] Recorded", imageCount, "capture usage entries");
      }

      // Reset all form values
      setPickedImages([]);
      setTitle("");
      setType("notes");
      setCategory("");
      setTotalQuestionsToGenerate("");
      setQuestionCount("");
      setPassingThreshold("");
      setDifficulty("medium");
      setTopicFocus("");
      setFrequencyMinutes("");
      setStartHour(9);
      setEndHour(22);
      setDaysOfWeek([1, 2, 3, 4, 5]);
      setAutoCorrect(false);

      const shortfallNote =
        questions.length < clampedTotal
          ? `\n\nGenerated ${questions.length} of ${clampedTotal} requested questions — the source may not have had enough content. Add more pages or richer material for additional questions.`
          : "";
      Alert.alert(
        "Ready",
        (processedDocument.numbered_questions_detected
          ? "Document quiz extracted and quiz created."
          : "Study Source captured and quiz created.") + shortfallNote
      );
      if (isModal && safeCanGoBack()) {
        router.back();
      } else {
        router.replace("/(tabs)/quizzes");
      }
    } catch (e) {
      console.log("[Capture] onCreate error", e);
      Alert.alert("Couldn't create quiz", e instanceof Error ? e.message : "Try again");
    } finally {
      setIsWorking(false);
    }
  }, [
    addStudySource,
    canCreateQuiz,
    autoCorrect,
    confirmContinueWithCurrentDocument,
    canCreateStudySource,
    category,
    daysOfWeek,
    difficulty,
    endHour,
    frequencyMinutes,
    isAtCaptureLimit,
    monthlyCaptureLimit,
    maxImages,
    pickedImages,
    questionCount,
    passingThreshold,
    subscriptionAccess.activeTier,
    totalQuestionsToGenerate,
    startHour,
    title,
    validateRequiredFields,
    topicFocus,
    type,
    user?.userId,
    upsertQuiz,
    isModal,
  ]);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.background,
          paddingTop: isModal ? 0 : insets.top,
        },
      ]}
      testID="captureRoot"
    >
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.root}
      >
        <ScrollView 
          contentContainerStyle={styles.content} 
          testID="captureScroll"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.header, isModal ? styles.modalHeader : null]}>
            <Text style={[styles.title, { color: theme.text }]}>New Study Source</Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              Snap it, extract it, get quizzed on it.
            </Text>
          </View>

          {captureUsageLoaded && (
            <View style={[styles.captureCountdownCard, {
              backgroundColor: isAtCaptureLimit ? theme.danger + "12" : theme.tint + "10",
              borderColor: isAtCaptureLimit ? theme.danger + "30" : theme.tint + "25",
            }]}>
              <View style={styles.captureCountdownRow}>
                <View style={[styles.captureCountdownIconBg, {
                  backgroundColor: isAtCaptureLimit ? theme.danger + "20" : theme.tint + "20",
                }]}>
                  {isAtCaptureLimit ? (
                    <AlertTriangle color={theme.danger} size={18} />
                  ) : (
                    <Camera color={theme.tint} size={18} />
                  )}
                </View>
                <View style={styles.captureCountdownInfo}>
                  <Text style={[styles.captureCountdownLabel, {
                    color: isAtCaptureLimit ? theme.danger : theme.text,
                  }]}>
                    {isAtCaptureLimit ? "Monthly Capture Limit Reached" : "Captures Remaining"}
                  </Text>
                  <Text style={[styles.captureCountdownValue, {
                    color: isAtCaptureLimit ? theme.danger : theme.tint,
                  }]}>
                    {capturesRemaining} / {monthlyCaptureLimit}
                  </Text>
                </View>
                <View style={[styles.captureCountdownBadge, {
                  backgroundColor: subscriptionAccess.activeTier === "pro" ? "#10B981" + "20" : "#F59E0B" + "20",
                }]}>
                  {subscriptionAccess.activeTier === "pro" && <Crown color="#10B981" size={12} />}
                  <Text style={[styles.captureCountdownBadgeText, {
                    color: subscriptionAccess.activeTier === "pro" ? "#10B981" : "#F59E0B",
                  }]}>
                    {subscriptionAccess.activeTier === "pro" ? "Pro" : "Starter"}
                  </Text>
                </View>
              </View>
              {!isAtCaptureLimit && (
                <View style={[styles.captureProgressBar, { backgroundColor: theme.border }]}>
                  <View style={[styles.captureProgressFill, {
                    backgroundColor: capturesRemaining <= 5 ? theme.warning : theme.tint,
                    width: `${Math.min(100, (monthlyCaptureCount / monthlyCaptureLimit) * 100)}%`,
                  }]} />
                </View>
              )}
              {isAtCaptureLimit && subscriptionAccess.activeTier === "starter" && (
                <Text style={[styles.captureUpgradeHint, { color: theme.danger }]}>
                  Upgrade to Pro for 100 captures/month
                </Text>
              )}
            </View>
          )}

          <View style={styles.pickersRow}>
            <TouchableOpacity
              testID="captureCamera"
              style={[styles.pickerBtn, { backgroundColor: theme.tint }]}
              onPress={() => { playTap(); captureWithCamera(); }}
              disabled={isWorking}
              activeOpacity={0.8}
            >
              <Camera color="#FFFFFF" size={20} strokeWidth={2.5} />
              <Text style={styles.pickerTextLight}>Camera</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="captureLibrary"
              style={[styles.pickerBtn, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}
              onPress={() => { playTap(); pickFromLibrary(); }}
              disabled={isWorking}
              activeOpacity={0.8}
            >
              <Upload color={theme.text} size={20} strokeWidth={2} />
              <Text style={[styles.pickerText, { color: theme.text }]}>Upload</Text>
            </TouchableOpacity>
          </View>

          <View
            style={[styles.previewCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            testID="capturePreviewCard"
          >
            {pickedImages.length > 0 ? (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.imageScrollContent}
              >
                {pickedImages.map((img, index) => (
                  <View key={`${img.uri}-${index}`} style={styles.imageThumbContainer}>
                    <Image source={{ uri: img.uri }} style={styles.imageThumb} resizeMode="cover" />
                    <TouchableOpacity
                      style={[styles.removeImageBtn, { backgroundColor: theme.danger }]}
                      onPress={() => removeImage(index)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.removeImageText}>×</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                {canAddMoreImages && (
                  <TouchableOpacity
                    style={[styles.addMoreBtn, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                    onPress={captureWithCamera}
                    activeOpacity={0.7}
                  >
                    <Camera color={theme.muted} size={24} />
                    <Text style={[styles.addMoreText, { color: theme.muted }]}>Add</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            ) : (
              <View style={styles.previewEmpty}>
                <View style={[styles.previewIconBg, { backgroundColor: theme.muted + "15" }]}>
                  <FileText color={theme.muted} size={28} />
                </View>
                <Text style={[styles.previewEmptyText, { color: theme.muted }]}>
                  Add up to {maxImages} photos{subscriptionAccess.activeTier === "starter" ? ` (Pro: ${PLAN_DOCUMENT_LIMITS.pro.maxImages} photos per quiz)` : ""}
                </Text>
              </View>
            )}
          </View>

          <Text style={[styles.imageCounter, { color: theme.muted }]}>
            {pickedImages.length} / {maxImages} images
          </Text>

          <View
            style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
            testID="captureMeta"
          >
            <Text style={[styles.cardTitle, { color: theme.text }]}>Details</Text>

            <Text style={[styles.label, { color: theme.muted }]}>Title *</Text>
            <TextInput
              testID="captureTitle"
              value={title}
              onChangeText={(value) => {
                setTitle(value);
                if (fieldErrors.title) {
                  setFieldErrors((previous) => ({ ...previous, title: undefined }));
                }
              }}
              placeholder="e.g., Bio 101 — Chapter 3"
              placeholderTextColor={theme.muted}
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surface2,
                  borderColor: fieldErrors.title ? theme.danger : theme.border,
                },
                fieldErrors.title ? styles.inputError : null,
              ]}
            />
            {fieldErrors.title ? (
              <Text style={[styles.errorText, { color: theme.danger }]} testID="captureTitleError">{fieldErrors.title}</Text>
            ) : null}

            <Text style={[styles.label, { color: theme.muted }]}>Type</Text>
            <View style={styles.chipsRow} testID="captureTypeRow">
              {SOURCE_TYPES.map((t) => {
                const selected = t.value === type;
                return (
                  <Pressable
                    key={t.value}
                    testID={`captureType_${t.value}`}
                    onPress={() => { playSelect(); setType(t.value); }}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        backgroundColor: selected ? theme.accent : theme.surface2,
                        borderColor: selected ? theme.accent : theme.border,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: selected ? "#FFFFFF" : theme.text }]}>
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {categories.length > 0 && (
            <View
              style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
              testID="captureCategory"
            >
              <Text style={[styles.cardTitle, { color: theme.text }]}>Category</Text>
              <Text style={[styles.categorySubtitle, { color: theme.muted }]}>
                {user?.registeredVersion === "school" && "Select a school subject"}
                {user?.registeredVersion === "college" && "Select a subject area"}
                {user?.registeredVersion === "careers" && "Select a document type"}
              </Text>
              <ScrollView 
                ref={categoryScrollRef}
                horizontal 
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoryScroll}
                onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
                  const scrollX = e.nativeEvent.contentOffset.x;
                  const itemWidth = 120;
                  const index = Math.round(scrollX / itemWidth);
                  setCategoryScrollIndex(index);
                }}
                scrollEventThrottle={16}
                snapToInterval={120}
                decelerationRate="fast"
              >
                {categories.map((cat) => {
                  const selected = cat === category;
                  return (
                    <Pressable
                      key={cat}
                      testID={`captureCategory_${cat}`}
                      onPress={() => setCategory(cat)}
                      style={({ pressed }) => [
                        styles.categoryChip,
                        {
                          backgroundColor: selected ? theme.tint : theme.surface2,
                          borderColor: selected ? theme.tint : theme.border,
                          opacity: pressed ? 0.7 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.categoryChipText, { color: selected ? "#FFFFFF" : theme.text }]}>
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {categories.length > 3 && (
                <View style={styles.paginationDots}>
                  {Array.from({ length: Math.min(categories.length, 10) }).map((_, index) => (
                    <View
                      key={index}
                      style={[
                        styles.paginationDot,
                        {
                          backgroundColor: index === categoryScrollIndex ? theme.tint : theme.muted + "30",
                          width: index === categoryScrollIndex ? 20 : 6,
                        },
                      ]}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          <View
            style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
            testID="captureQuizSettings"
          >
            <View style={styles.cardHeader}>
              <View style={[styles.cardIconBg, { backgroundColor: theme.tint + "15" }]}>
                <Sparkles color={theme.tint} size={18} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Quiz Settings</Text>
            </View>

            <Text style={[styles.label, { color: theme.muted }]}>Total Questions to Generate *</Text>
            <TextInput
              testID="captureTotalQuestions"
              value={totalQuestionsToGenerate}
              onChangeText={(value) => {
                setTotalQuestionsToGenerate(value.replace(/[^0-9]/g, ""));
                if (fieldErrors.totalQuestionsToGenerate) {
                  setFieldErrors((previous) => ({ ...previous, totalQuestionsToGenerate: undefined }));
                }
              }}
              placeholder={`e.g., ${PLAN_QUIZ_LIMITS[subscriptionAccess.activeTier === "pro" ? "pro" : "starter"].maxTotalQuestions}`}
              placeholderTextColor={theme.muted}
              keyboardType="number-pad"
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surface2,
                  borderColor: fieldErrors.totalQuestionsToGenerate ? theme.danger : theme.border,
                },
                fieldErrors.totalQuestionsToGenerate ? styles.inputError : null,
              ]}
            />
            {fieldErrors.totalQuestionsToGenerate ? (
              <Text style={[styles.errorText, { color: theme.danger }]} testID="captureTotalQuestionsError">{fieldErrors.totalQuestionsToGenerate}</Text>
            ) : null}
            <Text style={[styles.questionHint, { color: theme.muted }]}>
              Total number of questions AI will generate from your captured images
            </Text>

            <Text style={[styles.label, { color: theme.muted }]}>Questions Per Quiz *</Text>
            <TextInput
              testID="captureQuestionCount"
              value={questionCount}
              onChangeText={(value) => {
                setQuestionCount(value.replace(/[^0-9]/g, ""));
                if (fieldErrors.questionCount) {
                  setFieldErrors((previous) => ({ ...previous, questionCount: undefined }));
                }
              }}
              placeholder={`e.g., ${PLAN_QUIZ_LIMITS[subscriptionAccess.activeTier === "pro" ? "pro" : "starter"].maxQuizQuestions}`}
              placeholderTextColor={theme.muted}
              keyboardType="number-pad"
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surface2,
                  borderColor: fieldErrors.questionCount ? theme.danger : theme.border,
                },
                fieldErrors.questionCount ? styles.inputError : null,
              ]}
            />
            {fieldErrors.questionCount ? (
              <Text style={[styles.errorText, { color: theme.danger }]} testID="captureQuestionCountError">{fieldErrors.questionCount}</Text>
            ) : null}
            <Text style={[styles.questionHint, { color: theme.muted }]}>
              Each quiz session will randomize {questionCount || PLAN_QUIZ_LIMITS[subscriptionAccess.activeTier === "pro" ? "pro" : "starter"].maxQuizQuestions} questions from the {totalQuestionsToGenerate || PLAN_QUIZ_LIMITS[subscriptionAccess.activeTier === "pro" ? "pro" : "starter"].maxTotalQuestions} generated
            </Text>

            <Text style={[styles.label, { color: theme.muted }]}>Passing Score Threshold</Text>
            <TextInput
              testID="capturePassingThreshold"
              value={passingThreshold}
              onChangeText={(value) => {
                setPassingThreshold(value.replace(/[^0-9]/g, ""));
                if (fieldErrors.passingThreshold) {
                  setFieldErrors((previous) => ({ ...previous, passingThreshold: undefined }));
                }
              }}
              placeholder={questionCount ? `e.g., ${Math.max(1, Math.ceil(Number(questionCount) * 0.7))}` : "e.g., 7"}
              placeholderTextColor={theme.muted}
              keyboardType="number-pad"
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surface2,
                  borderColor: fieldErrors.passingThreshold ? theme.danger : theme.border,
                },
                fieldErrors.passingThreshold ? styles.inputError : null,
              ]}
            />
            {fieldErrors.passingThreshold ? (
              <Text style={[styles.errorText, { color: theme.danger }]} testID="capturePassingThresholdError">{fieldErrors.passingThreshold}</Text>
            ) : null}
            <Text style={[styles.questionHint, { color: theme.muted }]}>
              Minimum correct answers needed to pass{questionCount ? ` (out of ${questionCount})` : ""}. Leave empty to default to 70%.
            </Text>

            <Text style={[styles.label, { color: theme.muted }]}>Difficulty</Text>
            <View style={styles.chipsRow}>
              {DIFFICULTIES.map((d) => {
                const selected = d.value === difficulty;
                return (
                  <Pressable
                    key={d.value}
                    testID={`captureDifficulty_${d.value}`}
                    onPress={() => { playSelect(); setDifficulty(d.value); }}
                    style={({ pressed }) => [
                      styles.difficultyChip,
                      {
                        backgroundColor: selected ? theme.tint : theme.surface2,
                        borderColor: selected ? theme.tint : theme.border,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.difficultyChipText, { color: selected ? "#FFFFFF" : theme.text }]}>
                      {d.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {DIFFICULTIES.map((d) => {
              const selected = d.value === difficulty;
              if (!selected) return null;
              return (
                <View key={d.value} style={[styles.difficultyHint, { backgroundColor: theme.tint + "10", borderColor: theme.tint + "30" }]}>
                  <Text style={[styles.difficultyHintText, { color: theme.tint }]}>
                    {d.description}
                  </Text>
                </View>
              );
            })}

            <Text style={[styles.label, { color: theme.muted }]}>Topic Focus (optional)</Text>
            <TextInput
              testID="captureTopicFocus"
              value={topicFocus}
              onChangeText={setTopicFocus}
              placeholder="e.g., Krebs cycle"
              placeholderTextColor={theme.muted}
              style={[styles.input, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
            />

            <View style={styles.autoCorrectRow}>
              <View style={styles.autoCorrectInfo}>
                <View style={[styles.autoCorrectIconBg, { backgroundColor: theme.accent + "15" }]}>
                  <Wand2 color={theme.accent} size={16} />
                </View>
                <View style={styles.autoCorrectTextContainer}>
                  <Text style={[styles.autoCorrectLabel, { color: theme.text }]}>Auto Correct</Text>
                  <Text style={[styles.autoCorrectDesc, { color: theme.muted }]}>
                    AI verifies and corrects answers
                  </Text>
                </View>
              </View>
              <Pressable
                testID="captureAutoCorrect"
                onPress={() => { playToggle(); setAutoCorrect(!autoCorrect); }}
                style={[styles.toggleTrack, { backgroundColor: autoCorrect ? theme.accent : theme.surface2, borderColor: autoCorrect ? theme.accent : theme.border }]}
              >
                <View style={[styles.toggleThumb, { backgroundColor: "#FFFFFF", transform: [{ translateX: autoCorrect ? 20 : 2 }] }]}>
                  {!!autoCorrect && <Check color={theme.accent} size={12} strokeWidth={3} />}
                </View>
              </Pressable>
            </View>
          </View>

          <View
            style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
            testID="captureSchedule"
          >
            <View style={styles.cardHeader}>
              <View style={[styles.cardIconBg, { backgroundColor: theme.accent + "15" }]}>
                <Timer color={theme.accent} size={18} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Schedule</Text>
            </View>

            <Text style={[styles.label, { color: theme.muted }]}>Frequency *</Text>
            <View style={styles.frequencyRow}>
              <TextInput
                testID="captureFrequency"
                value={frequencyMinutes}
                onChangeText={(value) => {
                  setFrequencyMinutes(value.replace(/[^0-9]/g, ""));
                  if (fieldErrors.frequencyMinutes) {
                    setFieldErrors((previous) => ({ ...previous, frequencyMinutes: undefined }));
                  }
                }}
                placeholder="e.g., 60"
                placeholderTextColor={theme.muted}
                keyboardType="number-pad"
                style={[
                  styles.input,
                  styles.frequencyInput,
                  {
                    color: theme.text,
                    backgroundColor: theme.surface2,
                    borderColor: fieldErrors.frequencyMinutes ? theme.danger : theme.border,
                  },
                  fieldErrors.frequencyMinutes ? styles.inputError : null,
                ]}
              />
              <Text style={[styles.frequencyLabel, { color: theme.muted }]}>minutes</Text>
            </View>
            {fieldErrors.frequencyMinutes ? (
              <Text style={[styles.errorText, { color: theme.danger }]} testID="captureFrequencyError">{fieldErrors.frequencyMinutes}</Text>
            ) : null}

            <Text style={[styles.label, { color: theme.muted }]}>Active Hours</Text>
            <View style={styles.activeHoursRow}>
              <TouchableOpacity
                testID="captureStartHour"
                style={[styles.timePickerBtnFull, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                onPress={() => setShowStartTimePicker(true)}
                activeOpacity={0.7}
              >
                <Text style={[styles.timePickerText, { color: theme.text }]}>{formatTime(startHour)}</Text>
              </TouchableOpacity>
              <View style={styles.timeRangeDivider}>
                <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
                <Text style={[styles.toText, { color: theme.muted }]}>to</Text>
                <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
              </View>
              <TouchableOpacity
                testID="captureEndHour"
                style={[styles.timePickerBtnFull, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                onPress={() => setShowEndTimePicker(true)}
                activeOpacity={0.7}
              >
                <Text style={[styles.timePickerText, { color: theme.text }]}>{formatTime(endHour)}</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.label, { color: theme.muted }]}>Active Days</Text>
            <View style={styles.daysRow} testID="captureDaysRow">
              {[
                { k: 0, l: "S" },
                { k: 1, l: "M" },
                { k: 2, l: "T" },
                { k: 3, l: "W" },
                { k: 4, l: "T" },
                { k: 5, l: "F" },
                { k: 6, l: "S" },
              ].map((d, i) => {
                const selected = daysOfWeek.includes(d.k);
                return (
                  <Pressable
                    key={`${d.k}-${i}`}
                    testID={`captureDow_${d.k}`}
                    onPress={() => toggleDow(d.k)}
                    style={({ pressed }) => [
                      styles.dayChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.surface2,
                        borderColor: selected ? theme.accent : theme.border,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.dayChipText, { color: selected ? "#FFFFFF" : theme.text }]}>
                      {d.l}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <TouchableOpacity
            testID="captureCreate"
            style={[styles.createBtn, { backgroundColor: theme.accent }]}
            onPress={() => { playSuccess(); onCreate(); }}
            disabled={isWorking}
            activeOpacity={0.8}
          >
            <Sparkles color="#FFFFFF" size={18} strokeWidth={2.5} />
            <Text style={styles.createText}>
              {isWorking ? "Building your quiz…" : "Extract + Generate Quiz"}
            </Text>
          </TouchableOpacity>

          {!canCreateStudySource || !canCreateQuiz ? (
            <View style={[styles.limitBanner, { backgroundColor: theme.warning + "15", borderColor: theme.warning + "30" }]}>
              <Text style={[styles.limitText, { color: theme.warning }]} testID="captureLimit">
                Starter limits: {studySources.length}/{limits.studySourcesPerMonth} sources, {quizzes.length}/{limits.quizzesPerMonth} quizzes
              </Text>
            </View>
          ) : null}

          <View style={{ height: 100 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {showStartTimePicker && (
        <Pressable 
          style={styles.timePickerOverlay} 
          onPress={() => setShowStartTimePicker(false)}
        >
          <Pressable 
            style={[styles.timePickerModal, { backgroundColor: theme.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.timePickerTitle, { color: theme.text }]}>Start Time</Text>
            <ScrollView style={styles.timePickerScroll} showsVerticalScrollIndicator={false}>
              {TIME_OPTIONS.map((t) => (
                <TouchableOpacity
                  key={t.value}
                  style={[
                    styles.timeOption,
                    { 
                      backgroundColor: t.value === startHour ? theme.tint : "transparent",
                      borderColor: theme.border,
                    }
                  ]}
                  onPress={() => {
                    setStartHour(t.value);
                    setShowStartTimePicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[
                    styles.timeOptionText,
                    { color: t.value === startHour ? "#FFFFFF" : theme.text }
                  ]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      )}

      {showEndTimePicker && (
        <Pressable 
          style={styles.timePickerOverlay} 
          onPress={() => setShowEndTimePicker(false)}
        >
          <Pressable 
            style={[styles.timePickerModal, { backgroundColor: theme.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.timePickerTitle, { color: theme.text }]}>End Time</Text>
            <ScrollView style={styles.timePickerScroll} showsVerticalScrollIndicator={false}>
              {TIME_OPTIONS.map((t) => (
                <TouchableOpacity
                  key={t.value}
                  style={[
                    styles.timeOption,
                    { 
                      backgroundColor: t.value === endHour ? theme.tint : "transparent",
                      borderColor: theme.border,
                    }
                  ]}
                  onPress={() => {
                    setEndHour(t.value);
                    setShowEndTimePicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[
                    styles.timeOptionText,
                    { color: t.value === endHour ? "#FFFFFF" : theme.text }
                  ]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  header: {
    marginBottom: 20,
  },
  modalHeader: {
    paddingTop: 44,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "500",
  },
  pickersRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 16,
  },
  pickerBtn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  pickerText: {
    fontSize: 15,
    fontWeight: "700",
  },
  pickerTextLight: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  previewCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden",
    height: 200,
    marginBottom: 16,
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  previewEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  previewIconBg: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  previewEmptyText: {
    textAlign: "center",
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  imageScrollContent: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  imageThumbContainer: {
    position: "relative" as const,
  },
  imageThumb: {
    width: 140,
    height: 176,
    borderRadius: 12,
  },
  removeImageBtn: {
    position: "absolute" as const,
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  removeImageText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700" as const,
    lineHeight: 18,
  },
  addMoreBtn: {
    width: 80,
    height: 176,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
  },
  addMoreText: {
    fontSize: 12,
    fontWeight: "600" as const,
  },
  imageCounter: {
    fontSize: 12,
    fontWeight: "600" as const,
    textAlign: "center" as const,
    marginBottom: 12,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },
  cardIconBg: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  label: {
    marginTop: 12,
    marginBottom: 6,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600",
  },
  inputError: {
    borderWidth: 1.5,
  },
  errorText: {
    fontSize: 12,
    fontWeight: "600" as const,
    marginTop: 6,
    lineHeight: 16,
  },
  row2: {
    flexDirection: "row",
    gap: 12,
  },
  flex1: {
    flex: 1,
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chipsRowSmall: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  chip: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  chipSmall: {
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
  },
  chipTextSmall: {
    fontSize: 11,
    fontWeight: "700",
  },
  dayChip: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  dayChipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  frequencyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  frequencyInput: {
    flex: 1,
  },
  frequencyLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  activeHoursRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  timePickerBtnFull: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 14,
    alignItems: "center" as const,
  },
  timeRangeDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dividerLine: {
    width: 12,
    height: 1,
  },
  timeRangeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  timePickerBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 12,
    alignItems: "center" as const,
  },
  timePickerText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  toText: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  daysRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
  },
  timePickerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center" as const,
    alignItems: "center" as const,
    zIndex: 100,
  },
  timePickerModal: {
    width: "80%",
    maxHeight: 400,
    borderRadius: 20,
    padding: 20,
  },
  timePickerTitle: {
    fontSize: 18,
    fontWeight: "700" as const,
    textAlign: "center" as const,
    marginBottom: 16,
  },
  timePickerScroll: {
    maxHeight: 320,
  },
  timeOption: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  timeOptionText: {
    fontSize: 16,
    fontWeight: "600" as const,
    textAlign: "center" as const,
  },
  createBtn: {
    marginTop: 6,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  createText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  limitBanner: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  limitText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  categorySubtitle: {
    fontSize: 13,
    fontWeight: "500" as const,
    marginTop: 4,
    marginBottom: 12,
  },
  categoryScroll: {
    paddingVertical: 4,
    gap: 8,
  },
  categoryChip: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1.5,
  },
  categoryChipText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  difficultyHint: {
    marginTop: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  difficultyChip: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
  },
  difficultyChipText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  difficultyHintText: {
    fontSize: 12,
    fontWeight: "600" as const,
    lineHeight: 16,
  },
  paginationDots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
  paginationDot: {
    height: 6,
    borderRadius: 3,

  },
  autoCorrectRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.05)",
  },
  autoCorrectInfo: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 12,
  },
  autoCorrectIconBg: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  autoCorrectTextContainer: {
    flex: 1,
  },
  autoCorrectLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  autoCorrectDesc: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  questionHint: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 8,
    lineHeight: 16,
    fontStyle: "italic" as const,
  },
  toggleTrack: {
    width: 46,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    justifyContent: "center",
  },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  captureCountdownCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  captureCountdownRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  captureCountdownIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  captureCountdownInfo: {
    flex: 1,
  },
  captureCountdownLabel: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  captureCountdownValue: {
    fontSize: 18,
    fontWeight: "800" as const,
    marginTop: 2,
  },
  captureCountdownBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  captureCountdownBadgeText: {
    fontSize: 11,
    fontWeight: "700" as const,
  },
  captureProgressBar: {
    height: 6,
    borderRadius: 3,
    marginTop: 12,
    overflow: "hidden" as const,
  },
  captureProgressFill: {
    height: "100%" as const,
    borderRadius: 3,
  },
  captureUpgradeHint: {
    fontSize: 12,
    fontWeight: "600" as const,
    marginTop: 8,
    textAlign: "center" as const,
  },
});
