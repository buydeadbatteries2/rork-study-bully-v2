import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import { SchedulableTriggerInputTypes } from "expo-notifications";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router, useLocalSearchParams } from "expo-router";
import {
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  Filter,
  GraduationCap,
  PartyPopper,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  SquareIcon,
  Timer,
  Trash2,
  Trophy,
  Volume2,
  X,
  XCircle,
  Zap,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiz, QuizQuestion, ScheduleStatus, useData } from "@/providers/DataProvider";
import type { PersonaType } from "@/constants/persona-messages";
import { PERSONA_OPTIONS, PERSONA_OPTIONS_MAP, getEffectiveQuizPersona, getQuizPersona } from "@/constants/personas";
import { getRandomSoundSelection } from "@/constants/persona-sounds";
import { getRandomChillCorrectSound, getRandomChillIncorrectSound, getRandomChillPassingSound, getRandomChillFailingSound, getRandomSassyCorrectSound, getRandomSassyIncorrectSound, getRandomSassyPassingSound, getRandomSassyFailingSound, getRandomDivaCorrectSound, getRandomDivaIncorrectSound, getRandomDivaPassingSound, getRandomDivaFailingSound, getRandomSneakyCorrectSound, getRandomSneakyIncorrectSound, getRandomSneakyPassingSound, getRandomSneakyFailingSound, getRandomSavageCorrectSound, getRandomSavageIncorrectSound, getRandomSavagePassingSound, getRandomSavageFailingSound, getRandomCoachCorrectSound, getRandomCoachIncorrectSound, getRandomCoachPassingSound, getRandomCoachFailingSound, getRandomTripleOGCorrectSound, getRandomTripleOGIncorrectSound, getRandomTripleOGPassingSound, getRandomTripleOGFailingSound } from "@/constants/quiz-feedback-sounds";
import { generateQuizFromText } from "@/lib/ai";
import { getPersonaNotificationContent } from "@/lib/notificationContent";
import { playFeedbackSound, playSound, stopActiveSound } from "@/lib/personaAudio";
import { getNextQuizCountdownMs, normalizeFrequencyMinutes } from "@/lib/quizSchedule";
import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";
import { useQuizBackgroundMusic } from "@/hooks/useQuizBackgroundMusic";

type Params = {
  quizId?: string;
};

type FilterOption = "all" | "easy" | "medium" | "hard";
type SortOption = "newest" | "oldest" | "alphabetical";

const FILTER_OPTIONS: { value: FilterOption; label: string }[] = [
  { value: "all", label: "All" },
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "alphabetical", label: "A-Z" },
];

const DIFFICULTIES: { value: "easy" | "medium" | "hard"; label: string }[] = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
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

function formatTime(hour: number) {
  const option = TIME_OPTIONS.find(t => t.value === hour);
  return option?.label || `${hour}:00`;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return "Now!";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

function shuffleItems<T>(items: T[]): T[] {
  const shuffledItems = [...items];

  for (let index = shuffledItems.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const currentItem = shuffledItems[index] as T;

    shuffledItems[index] = shuffledItems[swapIndex] as T;
    shuffledItems[swapIndex] = currentItem;
  }

  return shuffledItems;
}

function getNextQuizTime(quiz: Quiz): number | null {
  if (quiz.schedule.status !== "active") return null;
  return getNextQuizCountdownMs(quiz.schedule);
}

function normalize(s: string) {
  return (s ?? "").trim().toLowerCase();
}

function getRandomCorrectAnswerSound(persona: PersonaType): string {
  switch (persona) {
    case "sassy":
      return getRandomSassyCorrectSound();
    case "diva":
      return getRandomDivaCorrectSound();
    case "sneaky":
      return getRandomSneakyCorrectSound();
    case "savage":
      return getRandomSavageCorrectSound();
    case "coach":
      return getRandomCoachCorrectSound();
    case "triple_og":
      return getRandomTripleOGCorrectSound();
    case "chill":
    default:
      return getRandomChillCorrectSound();
  }
}

function getRandomIncorrectAnswerSound(persona: PersonaType): string {
  switch (persona) {
    case "sassy":
      return getRandomSassyIncorrectSound();
    case "diva":
      return getRandomDivaIncorrectSound();
    case "sneaky":
      return getRandomSneakyIncorrectSound();
    case "savage":
      return getRandomSavageIncorrectSound();
    case "coach":
      return getRandomCoachIncorrectSound();
    case "triple_og":
      return getRandomTripleOGIncorrectSound();
    case "chill":
    default:
      return getRandomChillIncorrectSound();
  }
}

function getRandomPassingScoreSound(persona: PersonaType): string {
  switch (persona) {
    case "sassy":
      return getRandomSassyPassingSound();
    case "diva":
      return getRandomDivaPassingSound();
    case "sneaky":
      return getRandomSneakyPassingSound();
    case "savage":
      return getRandomSavagePassingSound();
    case "coach":
      return getRandomCoachPassingSound();
    case "triple_og":
      return getRandomTripleOGPassingSound();
    case "chill":
    default:
      return getRandomChillPassingSound();
  }
}

function getRandomFailingScoreSound(persona: PersonaType): string {
  switch (persona) {
    case "sassy":
      return getRandomSassyFailingSound();
    case "diva":
      return getRandomDivaFailingSound();
    case "sneaky":
      return getRandomSneakyFailingSound();
    case "savage":
      return getRandomSavageFailingSound();
    case "coach":
      return getRandomCoachFailingSound();
    case "triple_og":
      return getRandomTripleOGFailingSound();
    case "chill":
    default:
      return getRandomChillFailingSound();
  }
}

const CONFETTI_COLORS = ["#FFD700", "#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4", "#FFEAA7", "#DDA0DD", "#98D8C8"];

type QuizCardColor = {
  surface: string;
  border: string;
  selectedBorder: string;
  shadowColor: string;
  icon: string;
  mutedIcon: string;
  accent: string;
  editBg: string;
  editIcon: string;
  practiceBg: string;
  practiceText: string;
  statusActive: string;
  statusPaused: string;
  statusStopped: string;
  statusTextColor: string;
  statusPausedText: string;
  statusStoppedText: string;
  startBg: string;
  startText: string;
  starColor: string;
  divider: string;
  badgeBg: string;
  badgeText: string;
  chipBg: string;
  chipBorder: string;
  countdownBg: string;
};

const QUIZ_CARD_COLORS: Record<PersonaType, QuizCardColor> = {
  chill: {
    surface: "#FFFFFF",
    border: "#5B8DEF",
    selectedBorder: "#2D66D6",
    shadowColor: "#5B8DEF",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#EEF4FF",
    editBg: "#EEF4FF",
    editIcon: "#2D66D6",
    practiceBg: "#2D66D6",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#2D66D6",
    divider: "#ECF0F5",
    badgeBg: "#F4F8FF",
    badgeText: "#2D66D6",
    chipBg: "#FFFFFF",
    chipBorder: "#E4E8F0",
    countdownBg: "#F4F8FF",
  },
  coach: {
    surface: "#FFFFFF",
    border: "#31A36C",
    selectedBorder: "#177E49",
    shadowColor: "#31A36C",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#ECFBF2",
    editBg: "#ECFBF2",
    editIcon: "#177E49",
    practiceBg: "#177E49",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#177E49",
    divider: "#ECF0F5",
    badgeBg: "#F2FBF6",
    badgeText: "#177E49",
    chipBg: "#FFFFFF",
    chipBorder: "#E4E8F0",
    countdownBg: "#F2FBF6",
  },
  savage: {
    surface: "#FFFFFF",
    border: "#EF5A5A",
    selectedBorder: "#C73737",
    shadowColor: "#EF5A5A",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#FFF1F1",
    editBg: "#FFF1F1",
    editIcon: "#C73737",
    practiceBg: "#C73737",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#C73737",
    divider: "#ECF0F5",
    badgeBg: "#FFF5F5",
    badgeText: "#C73737",
    chipBg: "#FFFFFF",
    chipBorder: "#E4E8F0",
    countdownBg: "#FFF5F5",
  },
  sneaky: {
    surface: "#FFFFFF",
    border: "#C18A2B",
    selectedBorder: "#986913",
    shadowColor: "#C18A2B",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#FFF8EA",
    editBg: "#FFF8EA",
    editIcon: "#986913",
    practiceBg: "#986913",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#986913",
    divider: "#ECF0F5",
    badgeBg: "#FFFAF1",
    badgeText: "#986913",
    chipBg: "#FFFFFF",
    chipBorder: "#E4E8F0",
    countdownBg: "#FFFAF1",
  },
  triple_og: {
    surface: "#FFFFFF",
    border: "#F08C52",
    selectedBorder: "#D9480F",
    shadowColor: "#F08C52",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#FFF1E8",
    editBg: "#FFF1E8",
    editIcon: "#D9480F",
    practiceBg: "#D9480F",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#D9480F",
    divider: "#ECF0F5",
    badgeBg: "#FFF6F0",
    badgeText: "#D9480F",
    chipBg: "#FFFFFF",
    chipBorder: "#EFD9CC",
    countdownBg: "#FFF6F0",
  },
  sassy: {
    surface: "#FFFFFF",
    border: "#F9A8D4",
    selectedBorder: "#D63384",
    shadowColor: "#F9A8D4",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#FFF0F6",
    editBg: "#FFF0F6",
    editIcon: "#D63384",
    practiceBg: "#D63384",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#D63384",
    divider: "#ECF0F5",
    badgeBg: "#FFF0F6",
    badgeText: "#D63384",
    chipBg: "#FFFFFF",
    chipBorder: "#FBCFE8",
    countdownBg: "#FFF0F6",
  },
  diva: {
    surface: "#FFFFFF",
    border: "#C084FC",
    selectedBorder: "#8E24AA",
    shadowColor: "#C084FC",
    icon: "#17191F",
    mutedIcon: "#667085",
    accent: "#F7E8FF",
    editBg: "#F7E8FF",
    editIcon: "#8E24AA",
    practiceBg: "#8E24AA",
    practiceText: "#FFFFFF",
    statusActive: "#D9F7E8",
    statusPaused: "#FFF1BF",
    statusStopped: "#FDECEC",
    statusTextColor: "#157A55",
    statusPausedText: "#9A6800",
    statusStoppedText: "#A63D40",
    startBg: "#D9F7E8",
    startText: "#157A55",
    starColor: "#8E24AA",
    divider: "#ECF0F5",
    badgeBg: "#F7E8FF",
    badgeText: "#8E24AA",
    chipBg: "#FFFFFF",
    chipBorder: "#E9D5FF",
    countdownBg: "#F7E8FF",
  },
};

function ConfettiPiece({ delay, color, startX }: { delay: number; color: string; startX: number }) {
  const translateY = useRef(new Animated.Value(-50)).current;
  const translateX = useRef(new Animated.Value(startX)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(translateY, {
        toValue: 600,
        duration: 2500,
        delay,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: startX + (Math.random() - 0.5) * 100,
        duration: 2500,
        delay,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
      Animated.timing(rotate, {
        toValue: Math.random() * 10,
        duration: 2500,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 2500,
        delay,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
  }, [delay, opacity, rotate, startX, translateX, translateY]);

  return (
    <Animated.View
      style={[
        styles.confettiPiece,
        {
          backgroundColor: color,
          transform: [
            { translateY },
            { translateX },
            { rotate: rotate.interpolate({ inputRange: [0, 10], outputRange: ["0deg", "360deg"] }) },
          ],
          opacity,
        },
      ]}
    />
  );
}

function Confetti() {
  const pieces = useMemo(() => {
    return Array.from({ length: 50 }, (_, i) => ({
      id: i,
      delay: Math.random() * 500,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      startX: Math.random() * 350,
    }));
  }, []);

  return (
    <View style={styles.confettiContainer} pointerEvents="none">
      {pieces.map((p) => (
        <ConfettiPiece key={p.id} delay={p.delay} color={p.color} startX={p.startX} />
      ))}
    </View>
  );
}

export default function QuizzesScreen() {
  const { theme, mode } = useTheme();
  const { quizId } = useLocalSearchParams<Params>();
  const { quizzes, addResult, upsertQuiz, updateScheduleStatus, markQuizFired, deleteQuiz, studySources, subscription } = useData();
  const insets = useSafeAreaInsets();
  const isProSubscriber = subscription.tier === "pro";
  const { playTap, playSelect, playSuccess, playNavigate, playToggle } = useButtonSound();
  const previousSubscriptionTierRef = useRef(subscription.tier);
  const startedQuizSessionRef = useRef<string | null>(null);

  const [, setCountdownTick] = useState<number>(0);

  const quiz = useMemo(() => {
    if (!quizId) return null;
    return quizzes.find((q) => q.id === quizId) ?? null;
  }, [quizId, quizzes]);

  const [idx, setIdx] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showResults, setShowResults] = useState<boolean>(false);
  const [answerSubmitted, setAnswerSubmitted] = useState<boolean>(false);
  const [showConfetti, setShowConfetti] = useState<boolean>(false);
  const [streak, setStreak] = useState<number>(0);
  const [quizStartTime, setQuizStartTime] = useState<number | null>(null);
  const [sessionQuestions, setSessionQuestions] = useState<QuizQuestion[]>([]);

  const [filterDifficulty, setFilterDifficulty] = useState<FilterOption>("all");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [showPersonaGuide, setShowPersonaGuide] = useState<boolean>(false);

  const [editModalVisible, setEditModalVisible] = useState<boolean>(false);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [editTitle, setEditTitle] = useState<string>("");
  const [editDifficulty, setEditDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [editTopicFocus, setEditTopicFocus] = useState<string>("");
  
  const [editFrequencyMinutes, setEditFrequencyMinutes] = useState<number>(60);
  const [editStartHour, setEditStartHour] = useState<number>(9);
  const [editEndHour, setEditEndHour] = useState<number>(22);
  const [editDaysOfWeek, setEditDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [showEditStartTimePicker, setShowEditStartTimePicker] = useState<boolean>(false);
  const [showEditEndTimePicker, setShowEditEndTimePicker] = useState<boolean>(false);
  const [editQuestionsPerQuiz, setEditQuestionsPerQuiz] = useState<number>(8);
  const [editPassingThreshold, setEditPassingThreshold] = useState<number>(0);
  const [originalDifficulty, setOriginalDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [isRegenerating, setIsRegenerating] = useState<boolean>(false);

  const [finalExamMode, setFinalExamMode] = useState<boolean>(false);
  const [selectedQuizIds, setSelectedQuizIds] = useState<Set<string>>(new Set());
  const [showFinalExamNameModal, setShowFinalExamNameModal] = useState<boolean>(false);
  const [finalExamTitle, setFinalExamTitle] = useState<string>("Final Exam");
  const [previewingQuizId, setPreviewingQuizId] = useState<string | null>(null);

  const isQuizSessionOpen = !!quiz && !showResults;
  useQuizBackgroundMusic(isQuizSessionOpen, quiz?.id ?? "no-quiz");

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const bounceAnim = useRef(new Animated.Value(0)).current;
  const streakAnim = useRef(new Animated.Value(0)).current;


  useEffect(() => {
    const interval = setInterval(() => {
      setCountdownTick(t => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      void stopActiveSound();
    };
  }, []);

  const playHaptic = useCallback((type: "success" | "error" | "light") => {
    if (Platform.OS === "web") return;
    try {
      if (type === "success") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else if (type === "error") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } else {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (e) {
      console.log("[Quizzes] Haptic error", e);
    }
  }, []);

  const animateCorrect = useCallback(() => {
    playHaptic("success");
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 1.05, duration: 100, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start();
    Animated.sequence([
      Animated.timing(streakAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.timing(streakAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [playHaptic, scaleAnim, streakAnim]);

  const animateWrong = useCallback(() => {
    playHaptic("error");
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  }, [playHaptic, shakeAnim]);

  const animateBounce = useCallback(() => {
    Animated.sequence([
      Animated.timing(bounceAnim, { toValue: -10, duration: 150, useNativeDriver: true }),
      Animated.timing(bounceAnim, { toValue: 0, duration: 150, easing: Easing.bounce, useNativeDriver: true }),
    ]).start();
  }, [bounceAnim]);

  useEffect(() => {
    setIdx(0);
    setAnswers({});
    setShowResults(false);
    setAnswerSubmitted(false);
    setStreak(0);
    setQuizStartTime(Date.now());
    progressAnim.setValue(0);
    
    if (quiz?.questions?.length) {
      const questionsToShow = quiz.questionsPerQuiz ?? quiz.questions.length;
      const randomizedQuestions = shuffleItems(quiz.questions);
      const selected = randomizedQuestions.slice(0, Math.min(questionsToShow, randomizedQuestions.length));
      setSessionQuestions(selected);
      console.log('[Quizzes] Randomized session questions:', selected.length, 'of', quiz.questions.length, 'total for quiz', quiz.id);
    } else {
      setSessionQuestions([]);
    }
  }, [quizId, progressAnim, quiz?.id, quiz?.questions, quiz?.questionsPerQuiz]);

  useEffect(() => {
    if (sessionQuestions.length) {
      const targetProgress = ((idx + 1) / sessionQuestions.length) * 100;
      Animated.timing(progressAnim, {
        toValue: targetProgress,
        duration: 300,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }).start();
    }
  }, [idx, progressAnim, sessionQuestions.length]);

  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const);
  }, [mode]);

  const filteredQuizzes = useMemo(() => {
    let result = [...quizzes];

    if (filterDifficulty !== "all") {
      result = result.filter((q) => q.difficulty === filterDifficulty);
    }

    switch (sortBy) {
      case "newest":
        result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
      case "oldest":
        result.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        break;
      case "alphabetical":
        result.sort((a, b) => a.title.localeCompare(b.title));
        break;
    }

    return result;
  }, [quizzes, filterDifficulty, sortBy]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filterDifficulty !== "all") count++;
    if (sortBy !== "newest") count++;
    return count;
  }, [filterDifficulty, sortBy]);

  const question = useMemo(() => {
    if (!sessionQuestions.length) return null;
    return sessionQuestions[idx] ?? null;
  }, [idx, sessionQuestions]);

  const score = useMemo(() => {
    if (!sessionQuestions.length) return 0;
    let s = 0;
    for (const q of sessionQuestions) {
      const a = answers[q.id];
      if (!a) continue;
      if (normalize(a) === normalize(q.correctAnswer)) s += 1;
    }
    return s;
  }, [answers, sessionQuestions]);

  const scorePercent = useMemo(() => {
    if (!sessionQuestions.length) return 0;
    return Math.round((score / sessionQuestions.length) * 100);
  }, [score, sessionQuestions.length]);

  const currentAnswerCorrect = useMemo(() => {
    if (!question || !answers[question.id]) return null;
    return normalize(answers[question.id]) === normalize(question.correctAnswer);
  }, [answers, question]);

  const onSelect = useCallback(
    (q: QuizQuestion, value: string) => {
      if (answerSubmitted) return;
      playSelect();
      playHaptic("light");
      setAnswers((prev) => ({ ...prev, [q.id]: value }));
      animateBounce();
    },
    [answerSubmitted, playHaptic, animateBounce, playSelect]
  );

  const onSubmitAnswer = useCallback(() => {
    if (!question || !answers[question.id]) {
      Alert.alert("Select an answer", "Please choose an answer before submitting.");
      return;
    }

    playTap();
    setAnswerSubmitted(true);
    const isCorrect = normalize(answers[question.id]) === normalize(question.correctAnswer);

    if (isCorrect) {
      animateCorrect();
      setStreak((s) => s + 1);
      const feedbackPersona = getEffectiveQuizPersona(quiz?.persona, isProSubscriber);
      const correctSoundUri = getRandomCorrectAnswerSound(feedbackPersona);
      console.log("[Quizzes] Playing correct sound", { persona: feedbackPersona, uri: correctSoundUri });
      playFeedbackSound(correctSoundUri).catch((e) => {
        console.log("[Quizzes] Correct sound playback failed", e);
      });
    } else {
      animateWrong();
      setStreak(0);
      const feedbackPersona = getEffectiveQuizPersona(quiz?.persona, isProSubscriber);
      const incorrectSoundUri = getRandomIncorrectAnswerSound(feedbackPersona);
      console.log("[Quizzes] Playing incorrect sound", { persona: feedbackPersona, uri: incorrectSoundUri });
      playFeedbackSound(incorrectSoundUri).catch((e) => {
        console.log("[Quizzes] Incorrect sound playback failed", e);
      });
    }
  }, [animateCorrect, animateWrong, answers, isProSubscriber, playTap, question, quiz?.persona]);

  const onNext = useCallback(() => {
    if (!sessionQuestions.length) return;
    playTap();
    setAnswerSubmitted(false);
    if (idx < sessionQuestions.length - 1) {
      setIdx((i) => i + 1);
    } else {
      setShowResults(true);
      setShowConfetti(true);
      playSuccess();
      playHaptic("success");
      setTimeout(() => setShowConfetti(false), 3000);
      const finalScore = Object.keys(answers).reduce((s, qid) => {
        const q = sessionQuestions.find((sq) => sq.id === qid);
        return q && normalize(answers[qid]) === normalize(q.correctAnswer) ? s + 1 : s;
      }, 0);
      const finalPercent = sessionQuestions.length > 0 ? Math.round((finalScore / sessionQuestions.length) * 100) : 0;
      const threshold = quiz?.passingThreshold ?? Math.ceil(sessionQuestions.length * 0.7);
      const thresholdPercent = sessionQuestions.length > 0 ? Math.round((threshold / sessionQuestions.length) * 100) : 70;
      console.log("[Quizzes] Quiz complete - finalPercent:", finalPercent, "thresholdPercent:", thresholdPercent);
      if (finalPercent >= thresholdPercent) {
        const feedbackPersona = getEffectiveQuizPersona(quiz?.persona, isProSubscriber);
        const passUri = getRandomPassingScoreSound(feedbackPersona);
        console.log("[Quizzes] Playing passing sound", { persona: feedbackPersona, uri: passUri });
        playFeedbackSound(passUri).catch((e) => console.log("[Quizzes] Passing sound playback failed", e));
      } else {
        const feedbackPersona = getEffectiveQuizPersona(quiz?.persona, isProSubscriber);
        const failUri = getRandomFailingScoreSound(feedbackPersona);
        console.log("[Quizzes] Playing failing sound", { persona: feedbackPersona, uri: failUri });
        playFeedbackSound(failUri).catch((e) => console.log("[Quizzes] Failing sound playback failed", e));
      }
    }
  }, [answers, idx, isProSubscriber, playHaptic, playSuccess, playTap, quiz, sessionQuestions]);

  const onFinish = useCallback(async () => {
    if (!sessionQuestions.length || !quiz) return;
    const timeTakenSeconds = quizStartTime ? Math.round((Date.now() - quizStartTime) / 1000) : undefined;
    try {
      console.log("[Quizzes] Saving completed quiz with countdown already synced from quiz start", {
        quizId: quiz.id,
        scheduledFrequencyMinutes: quiz.schedule.frequencyMinutes,
      });
      await addResult({ quizId: quiz.id, score, total: sessionQuestions.length, timeTakenSeconds });
      Alert.alert("Saved!", `You scored ${score}/${sessionQuestions.length} (${scorePercent}%)`, [
        {
          text: "OK",
          onPress: () => {
            router.replace("/(tabs)/quizzes");
          },
        },
      ]);
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Try again");
    }
  }, [addResult, quiz, sessionQuestions.length, score, scorePercent, quizStartTime]);

  const onEditQuiz = useCallback((q: Quiz) => {
    console.log('[Quizzes] onEditQuiz', q.id, 'frequencyMinutes:', q.schedule.frequencyMinutes);
    setEditingQuiz(q);
    setEditTitle(q.title);
    setEditDifficulty(q.difficulty);
    setOriginalDifficulty(q.difficulty);
    setEditTopicFocus(q.topicFocus ?? "");
    setEditFrequencyMinutes(q.schedule.frequencyMinutes);
    setEditStartHour(q.schedule.startHour);
    setEditEndHour(q.schedule.endHour);
    setEditDaysOfWeek(q.schedule.daysOfWeek);
    setEditQuestionsPerQuiz(q.questionsPerQuiz ?? q.questions.length);
    setEditPassingThreshold(q.passingThreshold ?? Math.max(1, Math.ceil((q.questionsPerQuiz ?? q.questions.length) * 0.7)));
    setEditModalVisible(true);
  }, []);

  const onSaveEdit = useCallback(async () => {
    if (!editingQuiz) return;

    if (editFrequencyMinutes < 1 || editFrequencyMinutes > 1440) {
      Alert.alert("Invalid frequency", "Enter a whole number between 1 and 1440 minutes.");
      return;
    }
    
    const difficultyChanged = editDifficulty !== originalDifficulty;
    let updatedQuestions = editingQuiz.questions;
    let updatedTotalAvailable = editingQuiz.totalAvailableQuestions;
    
    if (difficultyChanged) {
      const studySource = studySources.find(s => s.id === editingQuiz.studySourceId);
      
      if (studySource?.extractedText) {
        setIsRegenerating(true);
        console.log('[Quizzes] Regenerating questions for new difficulty:', editDifficulty);
        
        try {
          const generated = await generateQuizFromText({
            extractedText: studySource.extractedText,
            numberOfQuestions: editQuestionsPerQuiz,
            difficulty: editDifficulty,
            topicFocus: editTopicFocus.trim() || undefined,
            extractAll: true,
          });
          
          if (generated.questions.length > 0) {
            updatedQuestions = generated.questions.map((q, i) => ({
              id: `q_${Date.now()}_${i}`,
              type: q.type,
              prompt: q.prompt,
              choices: q.type === "multiple_choice" ? q.choices : undefined,
              correctAnswer: q.correctAnswer,
              rationale: q.rationale,
            }));
            updatedTotalAvailable = generated.estimatedTotalQuestions ?? generated.questions.length;
            console.log('[Quizzes] Regenerated', updatedQuestions.length, 'questions');
          }
        } catch (e) {
          console.log('[Quizzes] Failed to regenerate questions:', e);
          Alert.alert("Warning", "Could not regenerate questions for new difficulty. Keeping existing questions.");
        } finally {
          setIsRegenerating(false);
        }
      } else {
        console.log('[Quizzes] No source text found, cannot regenerate questions');
        Alert.alert("Note", "Original study source not found. Question format will remain unchanged.");
      }
    }
    
    const newMaxQuestions = updatedTotalAvailable ?? updatedQuestions.length;
    const updated: Quiz = {
      ...editingQuiz,
      title: editTitle.trim() || editingQuiz.title,
      difficulty: editDifficulty,
      topicFocus: editTopicFocus.trim() || undefined,
      questions: updatedQuestions,
      totalAvailableQuestions: updatedTotalAvailable,
      questionsPerQuiz: Math.min(Math.max(1, editQuestionsPerQuiz), newMaxQuestions),
      passingThreshold: Math.min(
        Math.max(1, editPassingThreshold > 0 ? editPassingThreshold : Math.ceil(Math.min(Math.max(1, editQuestionsPerQuiz), newMaxQuestions) * 0.7)),
        Math.min(Math.max(1, editQuestionsPerQuiz), newMaxQuestions),
      ),
      schedule: {
        ...editingQuiz.schedule,
        frequencyMinutes: normalizeFrequencyMinutes(editFrequencyMinutes),
        startHour: Math.max(0, Math.min(23, editStartHour)),
        endHour: Math.max(0, Math.min(23, editEndHour)),
        daysOfWeek: editDaysOfWeek.length ? editDaysOfWeek : [1, 2, 3, 4, 5],
      },
    };
    await upsertQuiz(updated);
    setEditModalVisible(false);
    setEditingQuiz(null);
    
    if (difficultyChanged && updatedQuestions !== editingQuiz.questions) {
      Alert.alert("Saved", `Quiz updated! Questions regenerated for ${editDifficulty} difficulty.`);
    } else {
      Alert.alert("Saved", "Quiz updated successfully!");
    }
  }, [editDifficulty, editTitle, editTopicFocus, editingQuiz, upsertQuiz, editFrequencyMinutes, editStartHour, editEndHour, editDaysOfWeek, editQuestionsPerQuiz, editPassingThreshold, originalDifficulty, studySources]);
  
  const toggleEditDow = useCallback((dow: number) => {
    setEditDaysOfWeek((prev) => {
      if (prev.includes(dow)) return prev.filter((d) => d !== dow);
      return [...prev, dow].sort((a, b) => a - b);
    });
  }, []);
  
  const requestNotificationPermission = useCallback(async () => {
    if (Platform.OS === "web") return true;
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      return finalStatus === "granted";
    } catch (e) {
      console.log("[Quizzes] Notification permission error", e);
      return false;
    }
  }, []);

  const scheduleQuizNotification = useCallback(async (quiz: Quiz) => {
    if (Platform.OS === "web") return;
    try {
      await Notifications.cancelScheduledNotificationAsync(quiz.id);
      
      const personaContent = await getPersonaNotificationContent({
        quizTitle: quiz.title,
        persona: getEffectiveQuizPersona(quiz.persona, subscription.tier === "pro"),
      });
      const nextMs = getNextQuizTime(quiz);
      if (nextMs === null || nextMs <= 0) {
        const trigger = { type: SchedulableTriggerInputTypes.TIME_INTERVAL as const, seconds: quiz.schedule.frequencyMinutes * 60, repeats: false as const };
        await Notifications.scheduleNotificationAsync({
          identifier: quiz.id,
          content: {
            title: personaContent.title,
            body: personaContent.body,
            data: { quizId: quiz.id },
            sound: true,
          },
          trigger,
        });
      } else {
        const trigger = { type: SchedulableTriggerInputTypes.TIME_INTERVAL as const, seconds: Math.ceil(nextMs / 1000), repeats: false as const };
        await Notifications.scheduleNotificationAsync({
          identifier: quiz.id,
          content: {
            title: personaContent.title,
            body: personaContent.body,
            data: { quizId: quiz.id },
            sound: true,
          },
          trigger,
        });
      }
      console.log("[Quizzes] Scheduled persona notification for", quiz.title, "body:", personaContent.body);
    } catch (e) {
      console.log("[Quizzes] Schedule notification error", e);
    }
  }, [subscription.tier]);

  const syncQuizCountdownOnStart = useCallback(async (targetQuiz: Quiz) => {
    if (targetQuiz.schedule.status !== "active") {
      console.log("[Quizzes] Skipping countdown sync because schedule is not active", {
        quizId: targetQuiz.id,
        scheduleStatus: targetQuiz.schedule.status,
      });
      return;
    }

    const nowMs = Date.now();
    const previousLastFiredAt = targetQuiz.schedule.lastFiredAt;
    const previousLastFiredAtMs = previousLastFiredAt ? new Date(previousLastFiredAt).getTime() : null;
    const hasRecentLastFiredAt = previousLastFiredAtMs !== null && Number.isFinite(previousLastFiredAtMs)
      ? nowMs - previousLastFiredAtMs < 5000
      : false;
    const nextLastFiredAt = hasRecentLastFiredAt ? previousLastFiredAt ?? new Date(nowMs).toISOString() : new Date(nowMs).toISOString();

    console.log("[Quizzes] Syncing countdown from quiz schedule when quiz starts", {
      quizId: targetQuiz.id,
      frequencyMinutes: targetQuiz.schedule.frequencyMinutes,
      previousLastFiredAt: previousLastFiredAt ?? null,
      nextLastFiredAt,
      hasRecentLastFiredAt,
    });

    if (!hasRecentLastFiredAt) {
      await markQuizFired(targetQuiz.id);
    }

    await scheduleQuizNotification({
      ...targetQuiz,
      schedule: {
        ...targetQuiz.schedule,
        lastFiredAt: nextLastFiredAt,
      },
    });
  }, [markQuizFired, scheduleQuizNotification]);

  useEffect(() => {
    if (!quizId) {
      startedQuizSessionRef.current = null;
      return;
    }

    if (!quiz) {
      return;
    }

    if (startedQuizSessionRef.current === quiz.id) {
      return;
    }

    startedQuizSessionRef.current = quiz.id;
    void syncQuizCountdownOnStart(quiz);
  }, [quiz, quizId, syncQuizCountdownOnStart]);

  const cancelQuizNotification = useCallback(async (quizId: string) => {
    if (Platform.OS === "web") return;
    try {
      await Notifications.cancelScheduledNotificationAsync(quizId);
      console.log("[Quizzes] Cancelled notification for", quizId);
    } catch (e) {
      console.log("[Quizzes] Cancel notification error", e);
    }
  }, []);

  const onScheduleAction = useCallback(async (targetQuizId: string, action: "start" | "pause" | "resume" | "stop") => {
    playHaptic("light");
    let newStatus: ScheduleStatus;
    switch (action) {
      case "start":
      case "resume":
        newStatus = "active";
        break;
      case "pause":
        newStatus = "paused";
        break;
      case "stop":
        newStatus = "stopped";
        break;
    }
    
    const targetQuiz = quizzes.find(q => q.id === targetQuizId);
    
    if (newStatus === "active" && action === "start" && targetQuiz) {
      await markQuizFired(targetQuizId);
    }
    
    await updateScheduleStatus(targetQuizId, newStatus);
    
    if (newStatus === "active") {
      const hasPermission = await requestNotificationPermission();
      if (hasPermission) {
        if (targetQuiz) {
          const updatedQuiz = { ...targetQuiz, schedule: { ...targetQuiz.schedule, status: newStatus, lastFiredAt: new Date().toISOString() } };
          await scheduleQuizNotification(updatedQuiz);
          const nextMs = getNextQuizTime(updatedQuiz);
          const timeText = nextMs !== null && nextMs > 0 ? `Next notification in ${formatCountdown(nextMs)}.` : `First notification will arrive based on your schedule.`;
          Alert.alert(
            "Schedule Activated",
            `You'll receive notifications when it's time to take the "${targetQuiz.title}" quiz. ${timeText}`
          );
        }
      } else {
        Alert.alert(
          "Notifications Disabled",
          "Enable notifications in your device settings to receive quiz reminders."
        );
      }
    } else {
      await cancelQuizNotification(targetQuizId);
    }
  }, [playHaptic, updateScheduleStatus, requestNotificationPermission, scheduleQuizNotification, cancelQuizNotification, quizzes, markQuizFired]);

  const onPracticeNow = useCallback((targetQuizId: string) => {
    playHaptic("light");
    router.push({ pathname: "/(tabs)/quizzes", params: { quizId: targetQuizId } });
  }, [playHaptic]);

  const onPreviewSound = useCallback(async (targetQuiz: Quiz, persona: PersonaType) => {
    playHaptic("light");
    setPreviewingQuizId(targetQuiz.id);

    const soundSelection = getRandomSoundSelection(persona);

    console.log("[Quizzes] Previewing persona sound", {
      quizId: targetQuiz.id,
      title: targetQuiz.title,
      persona,
      soundKey: soundSelection.key,
      soundPath: soundSelection.path,
    });

    try {
      await playSound(soundSelection.key);
    } catch (error) {
      console.log("[Quizzes] Preview sound failed", {
        quizId: targetQuiz.id,
        persona,
        error,
      });
      Alert.alert("Preview unavailable", "Couldn't play this persona sound right now. Please try again.");
    } finally {
      setPreviewingQuizId((currentQuizId) => (currentQuizId === targetQuiz.id ? null : currentQuizId));
    }
  }, [playHaptic]);

  const onSetQuizPersona = useCallback(async (targetQuiz: Quiz, persona: PersonaType) => {
    if (!isProSubscriber) {
      playHaptic("light");
      Alert.alert(
        "Pro Feature",
        "Quiz reminder personas are available on Pro. Starter quizzes use Chill reminders.",
        [
          { text: "Not Now", style: "cancel" },
          {
            text: "View Plans",
            onPress: () => {
              router.push("/(tabs)/profile");
            },
          },
        ]
      );
      return;
    }

    const currentPersona = getQuizPersona(targetQuiz.persona);
    if (currentPersona === persona) {
      return;
    }

    playHaptic("light");

    const updatedQuiz: Quiz = {
      ...targetQuiz,
      persona,
    };

    console.log("[Quizzes] Updating quiz persona", {
      quizId: targetQuiz.id,
      title: targetQuiz.title,
      persona,
    });

    await upsertQuiz(updatedQuiz);

    if (updatedQuiz.schedule.status === "active") {
      const hasPermission = await requestNotificationPermission();
      if (hasPermission) {
        await scheduleQuizNotification(updatedQuiz);
      }
    }
  }, [isProSubscriber, playHaptic, requestNotificationPermission, scheduleQuizNotification, upsertQuiz]);

  useEffect(() => {
    if (previousSubscriptionTierRef.current === subscription.tier) {
      return;
    }

    previousSubscriptionTierRef.current = subscription.tier;
    const activeQuizzes = quizzes.filter((item) => item.schedule.status === "active");

    if (activeQuizzes.length === 0) {
      return;
    }

    console.log("[Quizzes] Subscription tier changed, rescheduling active quiz notifications", {
      tier: subscription.tier,
      activeQuizCount: activeQuizzes.length,
    });

    activeQuizzes.forEach((item) => {
      void scheduleQuizNotification(item);
    });
  }, [quizzes, scheduleQuizNotification, subscription.tier]);

  const onDeleteQuiz = useCallback(async () => {
    if (!editingQuiz) return;
    Alert.alert("Delete Quiz", `Are you sure you want to delete "${editingQuiz.title}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteQuiz(editingQuiz.id);
          setEditModalVisible(false);
          setEditingQuiz(null);
          Alert.alert("Deleted", "Quiz deleted successfully!");
        },
      },
    ]);
  }, [editingQuiz, deleteQuiz]);

  const toggleQuizSelection = useCallback((id: string) => {
    playHaptic("light");
    setSelectedQuizIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, [playHaptic]);

  const onEnterFinalExamMode = useCallback(() => {
    playHaptic("light");
    setFinalExamMode(true);
    setSelectedQuizIds(new Set());
  }, [playHaptic]);

  const onCancelFinalExamMode = useCallback(() => {
    setFinalExamMode(false);
    setSelectedQuizIds(new Set());
  }, []);

  const onConfirmFinalExamSelection = useCallback(() => {
    if (selectedQuizIds.size < 2) {
      Alert.alert("Select More Quizzes", "Please select at least 2 quizzes to create a Final Exam.");
      return;
    }
    setFinalExamTitle("Final Exam");
    setShowFinalExamNameModal(true);
  }, [selectedQuizIds]);

  const onGenerateFinalExam = useCallback(async () => {
    const selected = quizzes.filter((q) => selectedQuizIds.has(q.id));
    if (selected.length < 2) return;

    const allQuestions: QuizQuestion[] = [];
    const sourceIds = new Set<string>();
    for (const q of selected) {
      for (const question of q.questions) {
        allQuestions.push({
          ...question,
          id: `fe_${Date.now()}_${Math.random().toString(16).slice(2)}_${allQuestions.length}`,
        });
      }
      sourceIds.add(q.studySourceId);
    }

    const shuffled = shuffleItems(allQuestions);
    const title = finalExamTitle.trim() || "Final Exam";

    const examQuiz: Quiz = {
      id: `exam_${Date.now()}_${Math.random().toString(16).slice(2)}`,
      studySourceId: Array.from(sourceIds)[0] || "final_exam",
      title,
      difficulty: "medium",
      questions: shuffled,
      questionsPerQuiz: shuffled.length,
      totalAvailableQuestions: shuffled.length,
      persona: "chill",
      schedule: {
        id: `sched_${Date.now()}`,
        frequencyMinutes: 60,
        startHour: 9,
        endHour: 22,
        daysOfWeek: [1, 2, 3, 4, 5],
        status: "stopped",
      },
      createdAt: new Date().toISOString(),
    };

    console.log("[Quizzes] Generated Final Exam:", examQuiz.id, "with", shuffled.length, "questions from", selected.length, "quizzes");
    await upsertQuiz(examQuiz);
    playHaptic("success");

    setShowFinalExamNameModal(false);
    setFinalExamMode(false);
    setSelectedQuizIds(new Set());

    Alert.alert(
      "Final Exam Created!",
      `"${title}" has ${shuffled.length} questions from ${selected.length} quizzes. You can now schedule, edit, or practice it.`,
      [
        { text: "Practice Now", onPress: () => router.push({ pathname: "/(tabs)/quizzes", params: { quizId: examQuiz.id } }) },
        { text: "OK" },
      ]
    );
  }, [quizzes, selectedQuizIds, finalExamTitle, upsertQuiz, playHaptic]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]} testID="quizzesRoot">
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      {!quiz ? (
        <ScrollView contentContainerStyle={styles.content} testID="quizList" showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Text style={[styles.title, { color: theme.text }]}>Your Quizzes</Text>
                <Text style={[styles.sub, { color: theme.muted }]}>
                  {finalExamMode ? "Select quizzes to combine" : "Tap to start, long press to edit"}
                </Text>
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  testID="quizzesAdd"
                  onPress={() => {
                    playTap();
                    router.push("/modal");
                  }}
                  style={({ pressed }) => [
                    styles.headerBtn,
                    {
                      opacity: pressed ? 0.7 : 1,
                      backgroundColor: theme.accent,
                    },
                  ]}
                >
                  <Plus color="#FFFFFF" size={18} strokeWidth={2.5} />
                </Pressable>
                {quizzes.length >= 2 && !finalExamMode && (
                  <TouchableOpacity
                    style={[styles.finalExamBtn, { backgroundColor: theme.accent }]}
                    onPress={onEnterFinalExamMode}
                    activeOpacity={0.8}
                    testID="finalExamBtn"
                  >
                    <GraduationCap color="#FFFFFF" size={16} />
                    <Text style={styles.finalExamBtnText}>Final Exam</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            {!!finalExamMode && (
              <View style={styles.finalExamBar}>
                <Text style={[styles.finalExamBarText, { color: theme.text }]}>
                  {selectedQuizIds.size} {selectedQuizIds.size === 1 ? "quiz" : "quizzes"} selected
                </Text>
                <View style={styles.finalExamBarActions}>
                  <TouchableOpacity
                    style={[styles.finalExamCancelBtn, { borderColor: theme.border }]}
                    onPress={onCancelFinalExamMode}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.finalExamCancelText, { color: theme.muted }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.finalExamGenerateBtn,
                      { backgroundColor: selectedQuizIds.size >= 2 ? theme.accent : theme.surface2 },
                    ]}
                    onPress={onConfirmFinalExamSelection}
                    activeOpacity={0.8}
                    disabled={selectedQuizIds.size < 2}
                  >
                    <GraduationCap color={selectedQuizIds.size >= 2 ? "#FFFFFF" : theme.muted} size={16} />
                    <Text style={[
                      styles.finalExamGenerateText,
                      { color: selectedQuizIds.size >= 2 ? "#FFFFFF" : theme.muted },
                    ]}>Generate Exam</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {quizzes.length > 0 && (
            <View style={styles.filterSection}>
              <View style={styles.filterActionsRow}>
                <TouchableOpacity
                  style={[styles.filterToggle, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  onPress={() => setShowFilters(!showFilters)}
                  activeOpacity={0.7}
                  testID="filtersToggleBtn"
                >
                  <Filter color={theme.tint} size={18} />
                  <Text style={[styles.filterToggleText, { color: theme.text }]}>Filters</Text>
                  {activeFiltersCount > 0 && (
                    <View style={[styles.filterBadge, { backgroundColor: theme.tint }]}> 
                      <Text style={styles.filterBadgeText}>{activeFiltersCount}</Text>
                    </View>
                  )}
                  <ChevronDown
                    color={theme.muted}
                    size={16}
                    style={{ transform: [{ rotate: showFilters ? "180deg" : "0deg" }] }}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.personaGuideBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  onPress={() => {
                    playHaptic("light");
                    setShowPersonaGuide(true);
                  }}
                  activeOpacity={0.7}
                  testID="personaGuideOpenBtn"
                >
                  <Sparkles color={theme.accent} size={18} />
                  <Text style={[styles.personaGuideBtnText, { color: theme.text }]}>Personas</Text>
                </TouchableOpacity>
              </View>

              {showFilters && (
                <View style={[styles.filtersCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.filterGroup}>
                    <Text style={[styles.filterLabel, { color: theme.muted }]}>Difficulty</Text>
                    <View style={styles.filterChipsRow}>
                      {FILTER_OPTIONS.map((opt) => {
                        const selected = opt.value === filterDifficulty;
                        return (
                          <Pressable
                            key={opt.value}
                            onPress={() => setFilterDifficulty(opt.value)}
                            style={({ pressed }) => [
                              styles.filterChip,
                              {
                                backgroundColor: selected ? theme.tint : theme.surface2,
                                borderColor: selected ? theme.tint : theme.border,
                                opacity: pressed ? 0.7 : 1,
                              },
                            ]}
                          >
                            <Text style={[styles.filterChipText, { color: selected ? "#FFFFFF" : theme.text }]}>
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.filterGroup}>
                    <Text style={[styles.filterLabel, { color: theme.muted }]}>Sort By</Text>
                    <View style={styles.filterChipsRow}>
                      {SORT_OPTIONS.map((opt) => {
                        const selected = opt.value === sortBy;
                        return (
                          <Pressable
                            key={opt.value}
                            onPress={() => setSortBy(opt.value)}
                            style={({ pressed }) => [
                              styles.filterChip,
                              {
                                backgroundColor: selected ? theme.accent : theme.surface2,
                                borderColor: selected ? theme.accent : theme.border,
                                opacity: pressed ? 0.7 : 1,
                              },
                            ]}
                          >
                            <Text style={[styles.filterChipText, { color: selected ? "#FFFFFF" : theme.text }]}>
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {activeFiltersCount > 0 && (
                    <TouchableOpacity
                      style={[styles.clearFiltersBtn, { borderColor: theme.border }]}
                      onPress={() => {
                        setFilterDifficulty("all");
                        setSortBy("newest");
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.clearFiltersText, { color: theme.muted }]}>Clear Filters</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <Text style={[styles.resultsCount, { color: theme.muted }]}>
                {filteredQuizzes.length} {filteredQuizzes.length === 1 ? "quiz" : "quizzes"}
              </Text>
            </View>
          )}

          {quizzes.length === 0 && !finalExamMode ? (
            <View
              style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
              testID="quizEmpty"
            >
              <View style={[styles.emptyIconBg, { backgroundColor: theme.tint + "15" }]}>
                <Sparkles color={theme.tint} size={28} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No quizzes yet</Text>
              <Text style={[styles.emptyDesc, { color: theme.muted }]}>
                Go to Capture and create your first quiz from study material
              </Text>
              <TouchableOpacity
                style={[styles.emptyBtn, { backgroundColor: theme.accent }]}
                onPress={() => { playNavigate(); router.push("/(tabs)/capture"); }}
                activeOpacity={0.8}
                testID="quizEmptyStartCapturingButton"
              >
                <Text style={styles.emptyBtnText}>Start Capturing</Text>
              </TouchableOpacity>
            </View>
          ) : filteredQuizzes.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={[styles.emptyIconBg, { backgroundColor: theme.muted + "15" }]}>
                <Filter color={theme.muted} size={28} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No matches</Text>
              <Text style={[styles.emptyDesc, { color: theme.muted }]}>
                Try adjusting your filters to see more quizzes
              </Text>
              <TouchableOpacity
                style={[
                  styles.emptyBtn,
                  { backgroundColor: theme.surface2, borderColor: theme.border, borderWidth: 1 },
                ]}
                onPress={() => {
                  setFilterDifficulty("all");
                  setSortBy("newest");
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.emptyBtnText, { color: theme.text }]}>Clear Filters</Text>
              </TouchableOpacity>
            </View>
          ) : (
            filteredQuizzes.map((q) => {
              const scheduleStatus = q.schedule.status ?? "stopped";
              const nextQuizMs = getNextQuizTime(q);
              const countdownText = nextQuizMs !== null ? formatCountdown(nextQuizMs) : null;
              const isSelected = selectedQuizIds.has(q.id);
              const quizPersona = getEffectiveQuizPersona(q.persona, isProSubscriber);
              const selectedPersona = PERSONA_OPTIONS_MAP[quizPersona] ?? PERSONA_OPTIONS_MAP.chill;
              const cardColor = QUIZ_CARD_COLORS[quizPersona] ?? QUIZ_CARD_COLORS.chill;
              
              return (
              <View
                key={q.id}
                style={[
                  styles.quizCardContainer,
                  {
                    backgroundColor: cardColor.surface,
                    borderColor: finalExamMode && isSelected ? cardColor.selectedBorder : cardColor.border,
                    borderWidth: finalExamMode && isSelected ? 3 : 2,
                    shadowColor: cardColor.shadowColor,
                  },
                ]}
              >
                <TouchableOpacity
                  style={styles.quizCardMain}
                  testID={`quizCard_${q.id}`}
                  onPress={() => {
                    if (finalExamMode) {
                      toggleQuizSelection(q.id);
                    } else {
                      playNavigate();
                      router.push({ pathname: "/(tabs)/quizzes", params: { quizId: q.id } });
                    }
                  }}
                  onLongPress={() => { if (!finalExamMode) onEditQuiz(q); }}
                  activeOpacity={0.7}
                  delayLongPress={300}
                >
                  {finalExamMode ? (
                    <View
                      style={[
                        styles.quizIconBg,
                        {
                          backgroundColor: isSelected ? cardColor.selectedBorder : cardColor.accent,
                          borderColor: cardColor.border,
                        },
                      ]}
                    >
                      {isSelected ? (
                        <CheckSquare color="#FFFFFF" size={22} />
                      ) : (
                        <SquareIcon color={cardColor.icon} size={22} />
                      )}
                    </View>
                  ) : (
                    <View style={[styles.quizIconBg, { backgroundColor: cardColor.accent, borderColor: cardColor.border }]}> 
                      <Sparkles color={cardColor.starColor} size={20} />
                    </View>
                  )}
                  <View style={styles.quizInfo}>
                    <Text style={[styles.quizTitle, { color: cardColor.icon }]} numberOfLines={1}>
                      {q.title}
                    </Text>
                    <Text style={[styles.quizMeta, { color: cardColor.mutedIcon }]}>
                      {q.questionsPerQuiz ?? q.questions.length} questions • {q.difficulty}
                    </Text>
                    <View style={[styles.selectedPersonaBadge, { backgroundColor: cardColor.badgeBg, borderColor: cardColor.chipBorder }]}> 
                      <Image source={selectedPersona.avatar} style={styles.selectedPersonaAvatar} />
                      <Text style={[styles.selectedPersonaText, { color: cardColor.badgeText }]}> 
                        {selectedPersona.label} reminders
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={[styles.editBtn, { backgroundColor: cardColor.editBg, borderColor: cardColor.chipBorder }]}
                    onPress={() => onEditQuiz(q)}
                    activeOpacity={0.7}
                  >
                    <Edit3 color={cardColor.editIcon} size={18} />
                  </TouchableOpacity>
                </TouchableOpacity>
                
                <View style={[styles.practiceNowRow, { borderTopColor: cardColor.divider }]}>
                  <View style={styles.quickActionsRow}>
                    <TouchableOpacity
                      style={[styles.practiceNowBtn, styles.quickActionBtn, { backgroundColor: cardColor.practiceBg }]}
                      onPress={() => { playNavigate(); onPracticeNow(q.id); }}
                      activeOpacity={0.7}
                    >
                      <BookOpen color={cardColor.practiceText} size={16} />
                      <Text style={[styles.practiceNowText, { color: cardColor.practiceText }]}>Practice Now</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.previewSoundBtn,
                        styles.quickActionBtn,
                        {
                          backgroundColor: previewingQuizId === q.id ? cardColor.badgeBg : cardColor.editBg,
                          borderColor: cardColor.chipBorder,
                        },
                      ]}
                      onPress={() => {
                        void onPreviewSound(q, quizPersona);
                      }}
                      activeOpacity={0.7}
                      testID={`quizPreviewSound_${q.id}`}
                    >
                      <Volume2 color={previewingQuizId === q.id ? cardColor.badgeText : cardColor.editIcon} size={16} />
                      <Text
                        style={[
                          styles.previewSoundText,
                          { color: previewingQuizId === q.id ? cardColor.badgeText : cardColor.editIcon },
                        ]}
                      >
                        {previewingQuizId === q.id ? "Playing..." : "Preview Sound"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[styles.personaSelectorRow, { borderTopColor: cardColor.divider }]}> 
                  <View style={styles.personaSelectorHeader}>
                    <Text style={[styles.personaSelectorLabel, { color: cardColor.mutedIcon }]}>Reminder persona</Text>
                    {!isProSubscriber && (
                      <View style={[styles.personaPlanBadge, { backgroundColor: cardColor.badgeBg, borderColor: cardColor.chipBorder }]}>
                        <Text style={[styles.personaPlanBadgeText, { color: cardColor.badgeText }]}>PRO</Text>
                      </View>
                    )}
                  </View>
                  {isProSubscriber ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.personaOptionsRow}
                      contentContainerStyle={styles.personaOptionsRowContent}
                    >
                      {PERSONA_OPTIONS.map((option) => {
                        const selected = option.value === quizPersona;

                        return (
                          <TouchableOpacity
                            key={option.value}
                            style={[
                              styles.personaChip,
                              {
                                backgroundColor: selected ? cardColor.badgeBg : cardColor.chipBg,
                                borderColor: selected ? cardColor.border : cardColor.chipBorder,
                              },
                            ]}
                            onPress={() => {
                              playSelect();
                              void onSetQuizPersona(q, option.value);
                            }}
                            activeOpacity={0.8}
                            testID={`quizPersona_${q.id}_${option.value}`}
                          >
                            <Image source={option.avatar} style={styles.personaChipAvatar} />
                            <Text style={[styles.personaChipText, { color: selected ? cardColor.badgeText : cardColor.mutedIcon }]}
                            >
                              {option.shortLabel}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  ) : (
                    <View style={[styles.personaLockedCard, { backgroundColor: cardColor.badgeBg, borderColor: cardColor.chipBorder }]}>
                      <View style={styles.personaLockedTextWrap}>
                        <Text style={[styles.personaLockedTitle, { color: cardColor.icon }]}>Starter includes Chill only</Text>
                        <Text style={[styles.personaLockedText, { color: cardColor.mutedIcon }]}>Upgrade to Pro to unlock Coach, Savage, Sneaky, and Triple OG reminder styles on each quiz.</Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.personaUpgradeBtn, { backgroundColor: cardColor.practiceBg }]}
                        onPress={() => router.push("/(tabs)/profile")}
                        activeOpacity={0.8}
                        testID={`quizPersonaUpgrade_${q.id}`}
                      >
                        <Text style={[styles.personaUpgradeBtnText, { color: cardColor.practiceText }]}>See Pro</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
                
                <View style={[styles.scheduleSection, { borderTopColor: cardColor.divider }]}>
                  <View style={styles.scheduleInfo}>
                    <View style={[styles.statusBadge, { 
                      backgroundColor: scheduleStatus === "active" ? cardColor.statusActive : 
                                       scheduleStatus === "paused" ? cardColor.statusPaused : cardColor.statusStopped 
                    }]}>
                      <Text style={[styles.statusText, { color: scheduleStatus === "active" ? cardColor.statusTextColor : scheduleStatus === "paused" ? cardColor.statusPausedText : cardColor.statusStoppedText }]}>
                        {scheduleStatus === "active" ? "Active" : scheduleStatus === "paused" ? "Paused" : "Stopped"}
                      </Text>
                    </View>
                    {!!countdownText && scheduleStatus === "active" && (
                      <View style={[styles.countdownBadge, { backgroundColor: cardColor.countdownBg }]}>
                        <Clock color={cardColor.icon} size={12} />
                        <Text style={[styles.countdownText, { color: cardColor.icon }]}>
                          {countdownText}
                        </Text>
                      </View>
                    )}
                    <Text style={[styles.scheduleTime, { color: cardColor.mutedIcon }]}>
                      {formatTime(q.schedule.startHour)} - {formatTime(q.schedule.endHour)}
                    </Text>
                  </View>
                  
                  <View style={styles.scheduleControls}>
                    {scheduleStatus === "stopped" && (
                      <TouchableOpacity
                        style={[styles.scheduleBtn, { backgroundColor: cardColor.startBg }]}
                        onPress={() => onScheduleAction(q.id, "start")}
                        activeOpacity={0.7}
                      >
                        <Play color={cardColor.startText} size={14} fill={cardColor.startText} />
                        <Text style={[styles.scheduleBtnText, { color: cardColor.startText }]}>Start</Text>
                      </TouchableOpacity>
                    )}
                    {scheduleStatus === "active" && (
                      <>
                        <TouchableOpacity
                          style={[styles.scheduleBtn, { backgroundColor: cardColor.statusPaused }]}
                          onPress={() => onScheduleAction(q.id, "pause")}
                          activeOpacity={0.7}
                        >
                          <Pause color={cardColor.statusPausedText} size={14} />
                          <Text style={[styles.scheduleBtnText, { color: cardColor.statusPausedText }]}>Pause</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.scheduleBtn, { backgroundColor: cardColor.statusStopped }]}
                          onPress={() => onScheduleAction(q.id, "stop")}
                          activeOpacity={0.7}
                          testID={`quizStop_${q.id}`}
                        >
                          <Square color={cardColor.statusStoppedText} size={12} fill={cardColor.statusStoppedText} />
                          <Text style={[styles.scheduleBtnText, { color: cardColor.statusStoppedText }]}>Stop</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    {scheduleStatus === "paused" && (
                      <>
                        <TouchableOpacity
                          style={[styles.scheduleBtn, { backgroundColor: cardColor.startBg }]}
                          onPress={() => onScheduleAction(q.id, "resume")}
                          activeOpacity={0.7}
                        >
                          <Play color={cardColor.startText} size={14} fill={cardColor.startText} />
                          <Text style={[styles.scheduleBtnText, { color: cardColor.startText }]}>Resume</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.scheduleBtn, { backgroundColor: cardColor.statusStopped }]}
                          onPress={() => onScheduleAction(q.id, "stop")}
                          activeOpacity={0.7}
                          testID={`quizStop_${q.id}`}
                        >
                          <Square color={cardColor.statusStoppedText} size={12} fill={cardColor.statusStoppedText} />
                          <Text style={[styles.scheduleBtnText, { color: cardColor.statusStoppedText }]}>Stop</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>
              </View>
            );})
          )}

          <View style={{ height: 100 }} />
        </ScrollView>
      ) : (
        <View style={styles.runner} testID="quizRunner">
          {showConfetti && <Confetti />}

          {!showResults ? (
            <View style={styles.quizContainer}>
              <View style={styles.progressSection}>
                <View style={styles.progressHeader}>
                  <TouchableOpacity onPress={() => {
                    Alert.alert(
                      "Exit Quiz?",
                      "Your progress will not be saved. Are you sure you want to exit?",
                      [
                        { text: "Cancel", style: "cancel" },
                        { text: "Exit", style: "destructive", onPress: () => router.replace("/(tabs)/quizzes") },
                      ]
                    );
                  }} style={styles.backBtn}>
                    <X color={theme.muted} size={20} />
                  </TouchableOpacity>
                  {streak >= 2 && (
                    <Animated.View
                      style={[
                        styles.streakBadge,
                        {
                          backgroundColor: theme.warning + "20",
                          transform: [{ scale: streakAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.2] }) }],
                        },
                      ]}
                    >
                      <Zap color={theme.warning} size={14} />
                      <Text style={[styles.streakText, { color: theme.warning }]}>{streak} streak!</Text>
                    </Animated.View>
                  )}
                </View>
                <View style={[styles.progressBg, { backgroundColor: theme.surface2 }]}>
                  <Animated.View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: theme.tint,
                        width: progressAnim.interpolate({
                          inputRange: [0, 100],
                          outputRange: ["0%", "100%"],
                        }),
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.progressText, { color: theme.muted }]}>
                  Question {idx + 1} of {sessionQuestions.length}
                </Text>
              </View>

              <ScrollView 
                style={styles.questionScrollContainer} 
                contentContainerStyle={styles.questionScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Animated.View
                  style={[
                    styles.questionCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                    { transform: [{ scale: scaleAnim }, { translateX: shakeAnim }] },
                  ]}
                >
                  <View style={styles.questionHeader}>
                    <Text style={[styles.questionTitle, { color: theme.muted }]}>{quiz.title}</Text>
                    <View
                      style={[
                        styles.questionBadge,
                        {
                          backgroundColor:
                            question?.type === "multiple_choice"
                              ? theme.tint + "20"
                              : question?.type === "true_false"
                                ? theme.accent + "20"
                                : theme.success + "20",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.questionBadgeText,
                          {
                            color:
                              question?.type === "multiple_choice"
                                ? theme.tint
                                : question?.type === "true_false"
                                  ? theme.accent
                                  : theme.success,
                          },
                        ]}
                      >
                        {question?.type === "multiple_choice"
                          ? "Multiple Choice"
                          : question?.type === "true_false"
                            ? "True/False"
                            : "Fill In"}
                      </Text>
                    </View>
                  </View>

                  {!question ? (
                    <Text style={[styles.noQuestion, { color: theme.muted }]}>This quiz has no questions yet.</Text>
                  ) : (
                    <View>
                      <Text style={[styles.prompt, { color: theme.text }]} testID="quizPrompt">
                        {question.prompt}
                      </Text>

                      {question.type === "multiple_choice" ? (
                        <View style={styles.choices} testID="quizChoices">
                          {(question.choices ?? []).map((c, i) => {
                            const selected = answers[question.id] === c;
                            const isCorrectChoice = answerSubmitted && normalize(c) === normalize(question.correctAnswer);
                            const isWrongSelection =
                              answerSubmitted && selected && normalize(c) !== normalize(question.correctAnswer);

                            return (
                              <Animated.View
                                key={`${c}-${i}`}
                                style={{ transform: [{ translateY: selected ? bounceAnim : 0 }] }}
                              >
                                <Pressable
                                  testID={`choice_${c}`}
                                  onPress={() => onSelect(question, c)}
                                  disabled={answerSubmitted}
                                  style={({ pressed }) => [
                                    styles.choice,
                                    {
                                      backgroundColor: isCorrectChoice
                                        ? theme.success + "20"
                                        : isWrongSelection
                                          ? theme.danger + "20"
                                          : selected
                                            ? theme.tint
                                            : theme.surface2,
                                      borderColor: isCorrectChoice
                                        ? theme.success
                                        : isWrongSelection
                                          ? theme.danger
                                          : selected
                                            ? theme.tint
                                            : theme.border,
                                      opacity: pressed ? 0.8 : 1,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.choiceText,
                                      {
                                        color: isCorrectChoice
                                          ? theme.success
                                          : isWrongSelection
                                            ? theme.danger
                                            : selected
                                              ? "#FFFFFF"
                                              : theme.text,
                                      },
                                    ]}
                                  >
                                    {c}
                                  </Text>
                                  {isCorrectChoice && <CheckCircle2 color={theme.success} size={20} />}
                                  {isWrongSelection && <XCircle color={theme.danger} size={20} />}
                                </Pressable>
                              </Animated.View>
                            );
                          })}
                        </View>
                      ) : question.type === "true_false" ? (
                        <View style={styles.tfRow} testID="quizTF">
                          {["true", "false"].map((c) => {
                            const selected = answers[question.id] === c;
                            const isCorrectChoice = answerSubmitted && normalize(c) === normalize(question.correctAnswer);
                            const isWrongSelection =
                              answerSubmitted && selected && normalize(c) !== normalize(question.correctAnswer);

                            return (
                              <Animated.View
                                key={c}
                                style={[styles.tfBtnWrap, { transform: [{ translateY: selected ? bounceAnim : 0 }] }]}
                              >
                                <Pressable
                                  testID={`tf_${c}`}
                                  onPress={() => onSelect(question, c)}
                                  disabled={answerSubmitted}
                                  style={({ pressed }) => [
                                    styles.tfBtn,
                                    {
                                      backgroundColor: isCorrectChoice
                                        ? theme.success + "20"
                                        : isWrongSelection
                                          ? theme.danger + "20"
                                          : selected
                                            ? c === "true"
                                              ? theme.success
                                              : theme.danger
                                            : theme.surface2,
                                      borderColor: isCorrectChoice
                                        ? theme.success
                                        : isWrongSelection
                                          ? theme.danger
                                          : selected
                                            ? c === "true"
                                              ? theme.success
                                              : theme.danger
                                            : theme.border,
                                      opacity: pressed ? 0.8 : 1,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.tfText,
                                      {
                                        color: isCorrectChoice
                                          ? theme.success
                                          : isWrongSelection
                                            ? theme.danger
                                            : selected
                                              ? "#FFFFFF"
                                              : theme.text,
                                      },
                                    ]}
                                  >
                                    {c.toUpperCase()}
                                  </Text>
                                </Pressable>
                              </Animated.View>
                            );
                          })}
                        </View>
                      ) : (
                        <View style={styles.fillWrap} testID="quizFill">
                          <Text style={[styles.fillHint, { color: theme.muted }]}>Type your answer below</Text>
                          <TextInput
                            testID="fillInput"
                            style={[
                              styles.fillInput,
                              {
                                color: theme.text,
                                backgroundColor: theme.surface2,
                                borderColor: answerSubmitted
                                  ? currentAnswerCorrect
                                    ? theme.success
                                    : theme.danger
                                  : theme.border,
                              },
                            ]}
                            placeholder="Enter your answer..."
                            placeholderTextColor={theme.muted}
                            value={answers[question.id] ?? ""}
                            onChangeText={(text) => {
                              if (!answerSubmitted) {
                                setAnswers((prev) => ({ ...prev, [question.id]: text }));
                              }
                            }}
                            editable={!answerSubmitted}
                            autoCapitalize="none"
                            autoCorrect={false}
                            returnKeyType="done"
                          />
                          {!!answerSubmitted && (
                            <View
                              style={[
                                styles.revealedBox,
                                {
                                  backgroundColor: currentAnswerCorrect
                                    ? theme.success + "15"
                                    : theme.danger + "15",
                                  borderColor: currentAnswerCorrect
                                    ? theme.success + "30"
                                    : theme.danger + "30",
                                },
                              ]}
                            >
                              {currentAnswerCorrect ? (
                                <View style={styles.fillResultRow}>
                                  <CheckCircle2 color={theme.success} size={18} />
                                  <Text style={[styles.revealed, { color: theme.success }]}>Correct!</Text>
                                </View>
                              ) : (
                                <View>
                                  <View style={styles.fillResultRow}>
                                    <XCircle color={theme.danger} size={18} />
                                    <Text style={[styles.revealed, { color: theme.danger }]}>Incorrect</Text>
                                  </View>
                                  <Text style={[styles.fillCorrectLabel, { color: theme.muted }]}>Correct answer:</Text>
                                  <Text style={[styles.revealed, { color: theme.success }]}>{question.correctAnswer}</Text>
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      )}

                      {answerSubmitted && !!question.rationale && (
                        <View style={[styles.rationaleBox, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
                          <Text style={[styles.rationaleLabel, { color: theme.muted }]}>Explanation</Text>
                          <Text style={[styles.rationaleText, { color: theme.text }]}>{question.rationale}</Text>
                        </View>
                      )}
                    </View>
                  )}
                </Animated.View>

                <View style={styles.actionButtons}>
                  {!answerSubmitted ? (
                    <TouchableOpacity
                      testID="quizSubmit"
                      style={[
                        styles.submitBtn,
                        {
                          backgroundColor: answers[question?.id ?? ""] ? theme.tint : theme.surface2,
                          borderColor: answers[question?.id ?? ""] ? theme.tint : theme.border,
                        },
                      ]}
                      onPress={() => { playTap(); onSubmitAnswer(); }}
                      activeOpacity={0.8}
                      disabled={!answers[question?.id ?? ""]}
                    >
                      <Text
                        style={[styles.submitText, { color: answers[question?.id ?? ""] ? "#FFFFFF" : theme.muted }]}
                      >
                        Submit Answer
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      testID="quizNext"
                      style={[styles.nextBtn, { backgroundColor: theme.accent }]}
                      onPress={() => { playNavigate(); onNext(); }}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.nextText}>
                        {idx < sessionQuestions.length - 1 ? "Next Question" : "See Results"}
                      </Text>
                      <ChevronRight color="#FFFFFF" size={20} />
                    </TouchableOpacity>
                  )}
                </View>

                <View style={{ height: 40 }} />
              </ScrollView>
            </View>
          ) : (
            <ScrollView style={styles.resultsScroll} contentContainerStyle={styles.resultsContent} showsVerticalScrollIndicator={false}>
              <View style={[styles.scoreCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.trophyBg, { backgroundColor: scorePercent >= 70 ? theme.success + "20" : theme.accent + "20" }]}>
                  {scorePercent >= 90 ? (
                    <PartyPopper color={theme.success} size={40} />
                  ) : scorePercent >= 70 ? (
                    <Trophy color={theme.success} size={40} />
                  ) : (
                    <Sparkles color={theme.accent} size={40} />
                  )}
                </View>
                <Text style={[styles.scoreLabel, { color: theme.muted }]}>
                  {scorePercent >= 90 ? "AMAZING!" : scorePercent >= 70 ? "GREAT JOB!" : "KEEP PRACTICING!"}
                </Text>
                <Text style={[styles.scoreValue, { color: scorePercent >= 70 ? theme.success : theme.accent }]}>
                  {scorePercent}%
                </Text>
                <Text style={[styles.scoreFraction, { color: theme.text }]}>
                  {score} / {sessionQuestions.length} correct
                </Text>
              </View>

              <Text style={[styles.reviewTitle, { color: theme.text }]}>Review</Text>

              {sessionQuestions.map((q, qIdx) => {
                const isCorrect = normalize(answers[q.id] ?? "") === normalize(q.correctAnswer);
                return (
                  <View
                    key={q.id}
                    style={[styles.reviewCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                    testID={`result_${q.id}`}
                  >
                    <View style={styles.reviewHeader}>
                      <View style={[styles.reviewNumber, { backgroundColor: isCorrect ? theme.success + "20" : theme.danger + "20" }]}>
                        <Text style={[styles.reviewNumberText, { color: isCorrect ? theme.success : theme.danger }]}>
                          {qIdx + 1}
                        </Text>
                      </View>
                      <View style={styles.reviewHeaderRight}>
                        {isCorrect ? <CheckCircle2 color={theme.success} size={20} /> : <XCircle color={theme.danger} size={20} />}
                      </View>
                    </View>
                    <Text style={[styles.reviewQ, { color: theme.text }]} numberOfLines={3}>
                      {q.prompt}
                    </Text>
                    <View style={styles.reviewAnswers}>
                      <View style={styles.reviewAnswerRow}>
                        <Text style={[styles.reviewLabel, { color: theme.muted }]}>Your answer:</Text>
                        <Text style={[styles.reviewAnswer, { color: isCorrect ? theme.success : theme.danger }]}>
                          {answers[q.id] || "(no answer)"}
                        </Text>
                      </View>
                      {!isCorrect && (
                        <View style={styles.reviewAnswerRow}>
                          <Text style={[styles.reviewLabel, { color: theme.muted }]}>Correct:</Text>
                          <Text style={[styles.reviewAnswer, { color: theme.success }]}>{q.correctAnswer}</Text>
                        </View>
                      )}
                    </View>
                    {!!q.rationale && (
                      <Text style={[styles.reviewRationale, { color: theme.text2 }]}>{q.rationale}</Text>
                    )}
                  </View>
                );
              })}

              <TouchableOpacity
                testID="quizFinish"
                style={[styles.finishBtn, { backgroundColor: theme.accent }]}
                onPress={() => { playSuccess(); onFinish(); }}
                activeOpacity={0.8}
              >
                <Text style={styles.finishText}>Save Result & Exit</Text>
              </TouchableOpacity>

              <View style={{ height: 100 }} />
            </ScrollView>
          )}
        </View>
      )}

      <Modal
        visible={showPersonaGuide}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowPersonaGuide(false)}
        testID="personaGuideModal"
      >
        <View style={[styles.personaGuideScreen, { backgroundColor: theme.background }]}> 
          <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

          <View style={[styles.personaGuideHeader, { paddingTop: insets.top + 12 }]}> 
            <View style={styles.personaGuideHeaderText}>
              <Text style={[styles.personaGuideEyebrow, { color: theme.accent }]}>Reminder personas</Text>
              <Text style={[styles.personaGuideTitle, { color: theme.text }]}>Meet our Study Bullies</Text>
              <Text style={[styles.personaGuideSubtitle, { color: theme.muted }]}>See the full artwork, tone, and descriptions for every reminder style.</Text>
            </View>

            <TouchableOpacity
              style={[styles.personaGuideCloseBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => setShowPersonaGuide(false)}
              activeOpacity={0.7}
              testID="personaGuideCloseBtn"
            >
              <X color={theme.text} size={18} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.personaGuideContent, { paddingBottom: insets.bottom + 32 }]}
          >
            {PERSONA_OPTIONS.map((option) => (
              <View
                key={option.value}
                style={[
                  styles.personaGuideCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: option.accentColor + "2A",
                    shadowColor: option.accentColor,
                  },
                ]}
                testID={`personaGuideCard_${option.value}`}
              >
                <View style={styles.personaGuideImageWrap}>
                  <Image source={{ uri: option.fullImageUri }} style={styles.personaGuideImage} resizeMode="cover" />
                  <View
                    style={[
                      styles.personaGuideImageBadge,
                      {
                        backgroundColor: option.lightColor,
                        borderColor: option.accentColor + "30",
                      },
                    ]}
                  >
                    <Text style={[styles.personaGuideImageBadgeText, { color: option.accentColor }]}>{option.subtitle}</Text>
                  </View>
                </View>

                <View style={styles.personaGuideBody}>
                  <View style={styles.personaGuideTitleRow}>
                    <Image source={option.avatar} style={styles.personaGuideAvatar} />
                    <View style={styles.personaGuideTitleText}>
                      <Text style={[styles.personaGuideName, { color: theme.text }]}>{option.label}</Text>
                      <Text style={[styles.personaGuideShortDescription, { color: theme.muted }]}>{option.description}</Text>
                    </View>
                  </View>

                  <Text style={[styles.personaGuideDescription, { color: theme.text2 }]}>{option.longDescription}</Text>

                  <View style={[styles.personaGuideMetaCard, { backgroundColor: option.lightColor }]}> 
                    <Text style={[styles.personaGuideMetaLabel, { color: option.accentColor }]}>Best for</Text>
                    <Text style={[styles.personaGuideMetaText, { color: theme.text }]}>{option.bestFor}</Text>
                  </View>

                  <View
                    style={[
                      styles.personaGuideQuote,
                      {
                        backgroundColor: theme.surface2,
                        borderColor: option.accentColor + "25",
                      },
                    ]}
                  >
                    <Text style={[styles.personaGuideQuoteLabel, { color: option.accentColor }]}>Example reminder</Text>
                    <Text style={[styles.personaGuideQuoteText, { color: theme.text }]}>{option.sampleMessage}</Text>
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={showFinalExamNameModal} animationType="fade" transparent testID="finalExamNameModal">
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={[styles.modalOverlay, { justifyContent: "center" }]}>
            <View style={[styles.finalExamNameCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={[styles.finalExamIconCircle, { backgroundColor: theme.accent + "20" }]}>
                <GraduationCap color={theme.accent} size={32} />
              </View>
              <Text style={[styles.finalExamNameTitle, { color: theme.text }]}>Name Your Final Exam</Text>
              <Text style={[styles.finalExamNameSub, { color: theme.muted }]}>
                Combining {selectedQuizIds.size} quizzes into one exam
              </Text>
              <TextInput
                value={finalExamTitle}
                onChangeText={setFinalExamTitle}
                placeholder="Final Exam"
                placeholderTextColor={theme.muted}
                style={[styles.modalInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border, marginTop: 16 }]}
                returnKeyType="done"
                autoFocus
              />
              <View style={styles.finalExamNameActions}>
                <TouchableOpacity
                  style={[styles.finalExamCancelBtn, { borderColor: theme.border, flex: 1 }]}
                  onPress={() => setShowFinalExamNameModal(false)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.finalExamCancelText, { color: theme.muted }]}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.finalExamCreateBtn, { backgroundColor: theme.accent, flex: 2 }]}
                  onPress={onGenerateFinalExam}
                  activeOpacity={0.8}
                >
                  <GraduationCap color="#FFFFFF" size={18} />
                  <Text style={styles.finalExamCreateText}>Create Exam</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <Modal visible={editModalVisible} animationType="slide" transparent testID="editQuizModal">
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <KeyboardAvoidingView 
            style={styles.modalOverlay} 
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={[styles.modalContent, { backgroundColor: theme.surface, borderColor: theme.border, maxHeight: "90%" }]}>
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: theme.text }]}>Edit Quiz</Text>
                <TouchableOpacity onPress={() => setEditModalVisible(false)} activeOpacity={0.7}>
                  <X color={theme.muted} size={24} />
                </TouchableOpacity>
              </View>

              <ScrollView 
                showsVerticalScrollIndicator={false} 
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.modalScrollContent}
              >
                <Text style={[styles.modalLabel, { color: theme.muted, marginTop: 0 }]}>Title</Text>
                <TextInput
                  value={editTitle}
                  onChangeText={setEditTitle}
                  placeholder="Quiz title"
                  placeholderTextColor={theme.muted}
                  style={[styles.modalInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  returnKeyType="done"
                />

                <Text style={[styles.modalLabel, { color: theme.muted }]}>Difficulty</Text>
                <View style={styles.modalChipsRow}>
                  {DIFFICULTIES.map((d) => {
                    const selected = d.value === editDifficulty;
                    return (
                      <Pressable
                        key={d.value}
                        onPress={() => setEditDifficulty(d.value)}
                        style={({ pressed }) => [
                          styles.modalChip,
                          {
                            backgroundColor: selected ? theme.tint : theme.surface2,
                            borderColor: selected ? theme.tint : theme.border,
                            opacity: pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text style={[styles.modalChipText, { color: selected ? "#FFFFFF" : theme.text }]}>{d.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.modalLabel, { color: theme.muted }]}>Topic Focus (optional)</Text>
                <TextInput
                  value={editTopicFocus}
                  onChangeText={setEditTopicFocus}
                  placeholder="e.g., Krebs cycle"
                  placeholderTextColor={theme.muted}
                  style={[styles.modalInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                  returnKeyType="done"
                />

                <Text style={[styles.modalLabel, { color: theme.muted }]}>Questions per quiz</Text>
                <TextInput
                  value={editQuestionsPerQuiz === 0 ? "" : `${editQuestionsPerQuiz}`}
                  onChangeText={(t) => {
                    const num = parseInt(t, 10);
                    setEditQuestionsPerQuiz(isNaN(num) ? 0 : num);
                  }}
                  placeholder="8"
                  placeholderTextColor={theme.muted}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  style={[styles.modalInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                />
                {!!editingQuiz && (
                  <Text style={[styles.questionsAvailableHint, { color: theme.muted }]}>
                    {editingQuiz.totalAvailableQuestions ?? editingQuiz.questions.length} total questions available • Will randomize {Math.min(editQuestionsPerQuiz, editingQuiz.totalAvailableQuestions ?? editingQuiz.questions.length)} per session
                  </Text>
                )}

                <Text style={[styles.modalLabel, { color: theme.muted }]}>Passing Score Threshold</Text>
                <TextInput
                  value={editPassingThreshold === 0 ? "" : `${editPassingThreshold}`}
                  onChangeText={(t) => {
                    const num = parseInt(t, 10);
                    setEditPassingThreshold(isNaN(num) ? 0 : num);
                  }}
                  placeholder={`${Math.max(1, Math.ceil(editQuestionsPerQuiz * 0.7))}`}
                  placeholderTextColor={theme.muted}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  style={[styles.modalInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                />
                <Text style={[styles.questionsAvailableHint, { color: theme.muted }]}>
                  Minimum correct answers needed to pass (out of {editQuestionsPerQuiz})
                </Text>
                
                <View style={[styles.scheduleDivider, { backgroundColor: theme.border }]} />
                
                <View style={styles.scheduleEditHeader}>
                  <Timer color={theme.accent} size={18} />
                  <Text style={[styles.scheduleEditTitle, { color: theme.text }]}>Schedule Settings</Text>
                </View>
                
                <Text style={[styles.modalLabel, { color: theme.muted }]}>Every (minutes)</Text>
                <TextInput
                  value={editFrequencyMinutes === 0 ? "" : `${editFrequencyMinutes}`}
                  onChangeText={(t) => {
                    const num = parseInt(t, 10);
                    setEditFrequencyMinutes(isNaN(num) ? 0 : num);
                  }}
                  placeholder="60"
                  placeholderTextColor={theme.muted}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  style={[styles.modalInput, { color: theme.text, backgroundColor: theme.surface2, borderColor: theme.border }]}
                />
                
                <Text style={[styles.modalLabel, { color: theme.muted }]}>Active Hours</Text>
                <View style={styles.timeRangeRow}>
                  <TouchableOpacity
                    style={[styles.timePickerBtnModal, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                    onPress={() => {
                      Keyboard.dismiss();
                      setShowEditStartTimePicker(true);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.timePickerTextModal, { color: theme.text }]}>{formatTime(editStartHour)}</Text>
                  </TouchableOpacity>
                  <Text style={[styles.toTextModal, { color: theme.muted }]}>to</Text>
                  <TouchableOpacity
                    style={[styles.timePickerBtnModal, { backgroundColor: theme.surface2, borderColor: theme.border }]}
                    onPress={() => {
                      Keyboard.dismiss();
                      setShowEditEndTimePicker(true);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.timePickerTextModal, { color: theme.text }]}>{formatTime(editEndHour)}</Text>
                  </TouchableOpacity>
                </View>
                
                <Text style={[styles.modalLabel, { color: theme.muted }]}>Days</Text>
                <View style={styles.daysRow}>
                  {[
                    { k: 0, l: "S" },
                    { k: 1, l: "M" },
                    { k: 2, l: "T" },
                    { k: 3, l: "W" },
                    { k: 4, l: "T" },
                    { k: 5, l: "F" },
                    { k: 6, l: "S" },
                  ].map((d, i) => {
                    const selected = editDaysOfWeek.includes(d.k);
                    return (
                      <Pressable
                        key={`${d.k}-${i}`}
                        onPress={() => toggleEditDow(d.k)}
                        style={({ pressed }) => [
                          styles.dayChipModal,
                          {
                            backgroundColor: selected ? theme.accent : theme.surface2,
                            borderColor: selected ? theme.accent : theme.border,
                            opacity: pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text style={[styles.dayChipTextModal, { color: selected ? "#FFFFFF" : theme.text }]}>
                          {d.l}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={[styles.modalDeleteBtn, { backgroundColor: theme.danger + "15", borderColor: theme.danger + "30" }]}
                    onPress={onDeleteQuiz}
                    activeOpacity={0.7}
                  >
                    <Trash2 color={theme.danger} size={18} />
                    <Text style={[styles.modalDeleteText, { color: theme.danger }]}>Delete</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modalSaveBtn, { backgroundColor: theme.accent, opacity: isRegenerating ? 0.6 : 1 }]}
                    onPress={onSaveEdit}
                    activeOpacity={0.8}
                    disabled={isRegenerating}
                  >
                    <Text style={styles.modalSaveText}>{isRegenerating ? "Regenerating..." : "Save Changes"}</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
            
            {showEditStartTimePicker && (
              <Pressable 
                style={styles.timePickerOverlayModal} 
                onPress={() => setShowEditStartTimePicker(false)}
              >
                <Pressable 
                  style={[styles.timePickerModalInner, { backgroundColor: theme.surface }]}
                  onPress={(e) => e.stopPropagation()}
                >
                  <Text style={[styles.timePickerTitleModal, { color: theme.text }]}>Start Time</Text>
                  <ScrollView style={styles.timePickerScrollModal} showsVerticalScrollIndicator={false}>
                    {TIME_OPTIONS.map((t) => (
                      <TouchableOpacity
                        key={t.value}
                        style={[
                          styles.timeOptionModal,
                          { 
                            backgroundColor: t.value === editStartHour ? theme.tint : "transparent",
                            borderColor: theme.border,
                          }
                        ]}
                        onPress={() => {
                          setEditStartHour(t.value);
                          setShowEditStartTimePicker(false);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={[
                          styles.timeOptionTextModal,
                          { color: t.value === editStartHour ? "#FFFFFF" : theme.text }
                        ]}>{t.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </Pressable>
              </Pressable>
            )}
            
            {showEditEndTimePicker && (
              <Pressable 
                style={styles.timePickerOverlayModal} 
                onPress={() => setShowEditEndTimePicker(false)}
              >
                <Pressable 
                  style={[styles.timePickerModalInner, { backgroundColor: theme.surface }]}
                  onPress={(e) => e.stopPropagation()}
                >
                  <Text style={[styles.timePickerTitleModal, { color: theme.text }]}>End Time</Text>
                  <ScrollView style={styles.timePickerScrollModal} showsVerticalScrollIndicator={false}>
                    {TIME_OPTIONS.map((t) => (
                      <TouchableOpacity
                        key={t.value}
                        style={[
                          styles.timeOptionModal,
                          { 
                            backgroundColor: t.value === editEndHour ? theme.tint : "transparent",
                            borderColor: theme.border,
                          }
                        ]}
                        onPress={() => {
                          setEditEndHour(t.value);
                          setShowEditEndTimePicker(false);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={[
                          styles.timeOptionTextModal,
                          { color: t.value === editEndHour ? "#FFFFFF" : theme.text }
                        ]}>{t.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </Pressable>
              </Pressable>
            )}
          </KeyboardAvoidingView>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: 26,
  },
  header: {
    marginBottom: 20,
  },
  title: {
    fontSize: 26,
    fontWeight: "800" as const,
    letterSpacing: -0.5,
  },
  sub: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "500" as const,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: "center" as const,
  },
  emptyIconBg: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700" as const,
    marginBottom: 8,
  },
  emptyDesc: {
    fontSize: 14,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 24,
  },
  emptyBtnText: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  quizCardContainer: {
    borderRadius: 22,
    borderWidth: 2,
    marginBottom: 14,
    overflow: "visible" as const,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  quizCardMain: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 18,
  },
  quizIconBg: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 1,
  },
  quizInfo: {
    flex: 1,
  },
  quizTitle: {
    fontSize: 16,
    fontWeight: "600" as const,
  },
  quizMeta: {
    fontSize: 13,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  selectedPersonaBadge: {
    marginTop: 8,
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  selectedPersonaAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  selectedPersonaText: {
    fontSize: 12,
    fontWeight: "700" as const,
  },
  editBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 1,
  },
  difficultyBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  difficultyText: {
    fontSize: 12,
    fontWeight: "700" as const,
  },
  filterSection: {
    marginBottom: 16,
  },
  filterActionsRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    flexWrap: "wrap" as const,
  },
  filterToggle: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignSelf: "flex-start" as const,
  },
  filterToggleText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  personaGuideBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  personaGuideBtnText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  filterBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  filterBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700" as const,
  },
  filtersCard: {
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  filterGroup: {
    marginBottom: 14,
  },
  filterLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
    marginBottom: 8,
  },
  filterChipsRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  filterChip: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  clearFiltersBtn: {
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 4,
    alignItems: "center" as const,
  },
  clearFiltersText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  resultsCount: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 10,
  },
  runner: {
    flex: 1,
    padding: 20,
  },
  quizContainer: {
    flex: 1,
  },
  questionScrollContainer: {
    flex: 1,
  },
  questionScrollContent: {
    paddingBottom: 20,
  },
  progressSection: {
    marginBottom: 16,
  },
  progressHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 12,
  },
  backBtn: {
    padding: 4,
  },
  streakBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  streakText: {
    fontSize: 12,
    fontWeight: "700" as const,
  },
  progressBg: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden" as const,
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
  },
  progressText: {
    fontSize: 12,
    fontWeight: "600" as const,
    marginTop: 8,
    textAlign: "center" as const,
  },
  questionCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  questionHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 16,
  },
  questionTitle: {
    fontSize: 14,
    fontWeight: "600" as const,
    flex: 1,
  },
  questionBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  questionBadgeText: {
    fontSize: 11,
    fontWeight: "700" as const,
  },
  questionScroll: {
  },
  noQuestion: {
    fontSize: 14,
    fontWeight: "500" as const,
  },
  prompt: {
    fontSize: 18,
    fontWeight: "700" as const,
    lineHeight: 26,
    marginBottom: 20,
  },
  choices: {
    gap: 10,
  },
  choice: {
    borderRadius: 14,
    borderWidth: 1.5,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  choiceText: {
    fontSize: 15,
    fontWeight: "600" as const,
    flex: 1,
  },
  tfRow: {
    flexDirection: "row" as const,
    gap: 12,
  },
  tfBtnWrap: {
    flex: 1,
  },
  tfBtn: {
    borderRadius: 14,
    borderWidth: 1.5,
    paddingVertical: 16,
    alignItems: "center" as const,
  },
  tfText: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  fillWrap: {
    gap: 12,
  },
  fillHint: {
    fontSize: 13,
    fontWeight: "500" as const,
    marginBottom: 4,
  },
  fillInput: {
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: "600" as const,
  },
  fillResultRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  fillCorrectLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    marginTop: 10,
    marginBottom: 4,
  },
  revealedBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  revealed: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  rationaleBox: {
    marginTop: 16,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  rationaleLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  rationaleText: {
    fontSize: 14,
    fontWeight: "500" as const,
    lineHeight: 20,
  },
  actionButtons: {
    marginTop: 16,
  },
  submitBtn: {
    borderRadius: 16,
    borderWidth: 1.5,
    paddingVertical: 16,
    alignItems: "center" as const,
  },
  submitText: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  nextBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  nextText: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  resultsScroll: {
    flex: 1,
  },
  resultsContent: {
    paddingBottom: 20,
  },
  scoreCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: "center" as const,
    marginBottom: 24,
  },
  trophyBg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 16,
  },
  scoreLabel: {
    fontSize: 13,
    fontWeight: "700" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
  },
  scoreValue: {
    fontSize: 56,
    fontWeight: "800" as const,
    marginTop: 4,
  },
  scoreFraction: {
    fontSize: 16,
    fontWeight: "600" as const,
    marginTop: 4,
  },
  reviewTitle: {
    fontSize: 18,
    fontWeight: "700" as const,
    marginBottom: 14,
  },
  reviewCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  reviewHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 12,
  },
  reviewNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  reviewNumberText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  reviewHeaderRight: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  reviewQ: {
    fontSize: 14,
    fontWeight: "600" as const,
    lineHeight: 20,
    marginBottom: 12,
  },
  reviewAnswers: {
    gap: 8,
  },
  reviewAnswerRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  reviewLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  reviewAnswer: {
    fontSize: 14,
    fontWeight: "700" as const,
    flex: 1,
  },
  reviewRationale: {
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 18,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.05)",
  },
  finishBtn: {
    marginTop: 8,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center" as const,
  },
  finishText: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  confettiContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    pointerEvents: "none" as const,
  },
  confettiPiece: {
    position: "absolute" as const,
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  personaGuideScreen: {
    flex: 1,
  },
  personaGuideHeader: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    justifyContent: "space-between" as const,
    gap: 16,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  personaGuideHeaderText: {
    flex: 1,
    gap: 6,
  },
  personaGuideEyebrow: {
    fontSize: 12,
    fontWeight: "800" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.8,
  },
  personaGuideTitle: {
    fontSize: 28,
    fontWeight: "800" as const,
    letterSpacing: -0.8,
    lineHeight: 32,
  },
  personaGuideSubtitle: {
    fontSize: 14,
    fontWeight: "500" as const,
    lineHeight: 20,
  },
  personaGuideCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginTop: 2,
  },
  personaGuideContent: {
    paddingHorizontal: 20,
    gap: 18,
  },
  personaGuideCard: {
    borderRadius: 26,
    overflow: "hidden" as const,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 4,
  },
  personaGuideImageWrap: {
    position: "relative" as const,
  },
  personaGuideImage: {
    width: "100%" as const,
    height: 240,
  },
  personaGuideImageBadge: {
    position: "absolute" as const,
    left: 16,
    bottom: 16,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  personaGuideImageBadgeText: {
    fontSize: 12,
    fontWeight: "800" as const,
  },
  personaGuideBody: {
    padding: 18,
    gap: 16,
  },
  personaGuideTitleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  personaGuideTitleText: {
    flex: 1,
    gap: 4,
  },
  personaGuideAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  personaGuideName: {
    fontSize: 22,
    fontWeight: "800" as const,
    letterSpacing: -0.4,
  },
  personaGuideShortDescription: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  personaGuideDescription: {
    fontSize: 15,
    fontWeight: "500" as const,
    lineHeight: 23,
  },
  personaGuideMetaCard: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 6,
  },
  personaGuideMetaLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.8,
  },
  personaGuideMetaText: {
    fontSize: 15,
    fontWeight: "700" as const,
    lineHeight: 21,
  },
  personaGuideQuote: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 8,
  },
  personaGuideQuoteLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.8,
  },
  personaGuideQuoteText: {
    fontSize: 15,
    fontWeight: "700" as const,
    lineHeight: 21,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end" as const,
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 40,
  },
  modalScrollContent: {
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700" as const,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: "600" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 16,
  },
  modalInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600" as const,
  },
  modalChipsRow: {
    flexDirection: "row" as const,
    gap: 8,
  },
  modalChip: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
  },
  modalChipText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  modalActions: {
    flexDirection: "row" as const,
    gap: 12,
    marginTop: 28,
  },
  modalDeleteBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
  },
  modalDeleteText: {
    fontSize: 15,
    fontWeight: "600" as const,
  },
  modalSaveBtn: {
    flex: 2,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center" as const,
  },
  modalSaveText: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  practiceNowRow: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.15)",
  },
  quickActionsRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  quickActionBtn: {
    flex: 1,
  },
  practiceNowBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
  },
  practiceNowText: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  previewSoundBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  previewSoundText: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  personaSelectorRow: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.15)",
  },
  personaSelectorHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 8,
    gap: 8,
  },
  personaSelectorLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  personaPlanBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
  },
  personaPlanBadgeText: {
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.6,
  },
  personaOptionsRow: {
    marginHorizontal: -4,
  },
  personaOptionsRowContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    paddingHorizontal: 4,
    minWidth: "100%" as const,
  },
  personaChip: {
    width: 78,
    minHeight: 92,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  personaChipAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  personaChipText: {
    fontSize: 12,
    fontWeight: "700" as const,
    textAlign: "center" as const,
  },
  personaLockedCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  personaLockedTextWrap: {
    flex: 1,
    gap: 4,
  },
  personaLockedTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
  },
  personaLockedText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500" as const,
  },
  personaUpgradeBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  personaUpgradeBtnText: {
    fontSize: 13,
    fontWeight: "800" as const,
  },
  scheduleSection: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.15)",
  },
  scheduleInfo: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    flexWrap: "wrap" as const,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "700" as const,
  },
  countdownBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  countdownText: {
    fontSize: 11,
    fontWeight: "700" as const,
  },
  scheduleTime: {
    fontSize: 10,
    fontWeight: "600" as const,
  },
  scheduleControls: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  scheduleBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  scheduleBtnText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700" as const,
  },
  headerRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    justifyContent: "space-between" as const,
  },
  headerLeft: {
    flex: 1,
  },
  headerActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    shadowColor: "#000000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    marginTop: 2,
  },
  finalExamBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 2,
  },
  finalExamBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700" as const,
  },
  finalExamBar: {
    marginTop: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  finalExamBarText: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  finalExamBarActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  finalExamCancelBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center" as const,
  },
  finalExamCancelText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  finalExamGenerateBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  finalExamGenerateText: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  finalExamNameCard: {
    marginHorizontal: 24,
    borderRadius: 24,
    borderWidth: 1,
    padding: 28,
    alignItems: "center" as const,
  },
  finalExamIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 16,
  },
  finalExamNameTitle: {
    fontSize: 20,
    fontWeight: "700" as const,
    marginBottom: 6,
  },
  finalExamNameSub: {
    fontSize: 14,
    fontWeight: "500" as const,
  },
  finalExamNameActions: {
    flexDirection: "row" as const,
    gap: 10,
    marginTop: 20,
    width: "100%" as const,
  },
  finalExamCreateBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    borderRadius: 14,
    paddingVertical: 14,
  },
  finalExamCreateText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700" as const,
  },
  scheduleDivider: {
    height: 1,
    marginVertical: 16,
  },
  scheduleEditHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 8,
  },
  scheduleEditTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  timeRangeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  timePickerBtnModal: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: "center" as const,
  },
  timePickerTextModal: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  toTextModal: {
    fontSize: 12,
    fontWeight: "600" as const,
  },
  daysRow: {
    flexDirection: "row" as const,
    gap: 6,
  },
  dayChipModal: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 1,
  },
  dayChipTextModal: {
    fontSize: 12,
    fontWeight: "700" as const,
  },
  timePickerOverlayModal: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center" as const,
    alignItems: "center" as const,
    zIndex: 200,
  },
  timePickerModalInner: {
    width: "80%",
    maxHeight: 400,
    borderRadius: 20,
    padding: 20,
  },
  timePickerTitleModal: {
    fontSize: 18,
    fontWeight: "700" as const,
    textAlign: "center" as const,
    marginBottom: 16,
  },
  timePickerScrollModal: {
    maxHeight: 320,
  },
  timeOptionModal: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginBottom: 6,
  },
  timeOptionTextModal: {
    fontSize: 15,
    fontWeight: "600" as const,
    textAlign: "center" as const,
  },
  questionsAvailableHint: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 8,
    lineHeight: 16,
    fontStyle: "italic" as const,
  },
});
