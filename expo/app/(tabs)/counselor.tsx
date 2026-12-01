import { LinearGradient } from "expo-linear-gradient";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Stack, router } from "expo-router";
import {
  BarChart3,
  BookOpen,
  Brain,
  Clock,
  Crown,
  Download,
  FileText,
  Heart,
  AlertTriangle,
  Lock,
  MessageCircle,
  Send,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  X,
  Zap,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/providers/AuthProvider";
import { useData, type Quiz, type QuizQuestion } from "@/providers/DataProvider";
import { useSubscriptionAccess } from "@/hooks/useSubscriptionAccess";
import { useTheme } from "@/providers/ThemeProvider";
import { useBattle } from "@/providers/BattleProvider";
import { tool } from "ai";
import { chatWithTools, type AiMessage } from "@/lib/aiGateway";
import { ensureAiConsent } from "@/lib/aiConsent";
import { useButtonSound } from "@/hooks/useButtonSound";
import { z } from "zod";
import { getDailyUsageCount, getMonthlyUsageCount, recordUsage, USAGE_LIMITS } from "@/lib/usageTracking";
import { getSystemPromptForVersion } from "@/lib/counselorPrompt";

type ChatPart =
  | { type: "text"; text: string }
  | { type: "tool"; state: "output-available"; output: unknown };

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  parts: ChatPart[];
};

function messageText(m: ChatMessage): string {
  return m.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("")
    .trim();
}

export default function CounselorScreen() {
  const { theme, mode } = useTheme();
  const { results, quizzes } = useData();
  const { user } = useAuth();
  const battle = useBattle();
  const insets = useSafeAreaInsets();
  const { playTap, playNavigate, playSelect } = useButtonSound();
  const scrollViewRef = useRef<ScrollView>(null);
  const chatScrollViewRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showAnswerSheetModal, setShowAnswerSheetModal] = useState(false);
  const [selectedQuizForAnswers, setSelectedQuizForAnswers] = useState<Quiz | null>(null);
  const [dailyMessageCount, setDailyMessageCount] = useState<number>(0);
  const [monthlyMessageCount, setMonthlyMessageCount] = useState<number>(0);
  const [usageLoaded, setUsageLoaded] = useState<boolean>(false);
  const [isDownloadingReport, setIsDownloadingReport] = useState<boolean>(false);
  const [pdfDownloadsToday, setPdfDownloadsToday] = useState<number>(0);

  const { isProActive, hasFreeAccess } = useSubscriptionAccess();
  const isPro = isProActive || hasFreeAccess;
  const userVersion = user?.registeredVersion ?? "college";
  const userRole = user?.role ?? "Student";
  const isSchoolAge = userVersion === "school";
  const hasVerifiedParent = !!user?.parentEmailVerified && !!user?.parentEmail;
  const canDownloadProgressReport = isPro && (!isSchoolAge || hasVerifiedParent);

  const dailyLimit = USAGE_LIMITS.counselor_message.pro.daily;
  const monthlyLimit = USAGE_LIMITS.counselor_message.pro.monthly;
  const isAtDailyLimit = dailyMessageCount >= dailyLimit;
  const isAtMonthlyLimit = monthlyMessageCount >= monthlyLimit;
  const isAtLimit = isAtDailyLimit || isAtMonthlyLimit;

  useEffect(() => {
    if (!isPro || !user?.userId) return;
    let cancelled = false;
    const loadUsage = async () => {
      try {
        const [daily, monthly, pdfDaily] = await Promise.all([
          getDailyUsageCount(user.userId, "counselor_message"),
          getMonthlyUsageCount(user.userId, "counselor_message"),
          getDailyUsageCount(user.userId, "parent_progress_email"),
        ]);
        if (!cancelled) {
          setDailyMessageCount(daily);
          setMonthlyMessageCount(monthly);
          setPdfDownloadsToday(pdfDaily);
          setUsageLoaded(true);
          console.log("[Counselor] Usage loaded - daily:", daily, "monthly:", monthly, "pdfDaily:", pdfDaily);
        }
      } catch (e) {
        console.log("[Counselor] loadUsage error", e);
        if (!cancelled) setUsageLoaded(true);
      }
    };
    void loadUsage();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPro, user?.userId]);

  const systemPrompt = useMemo(
    () => getSystemPromptForVersion(userVersion, userRole),
    [userVersion, userRole]
  );


  const gradientColors = useMemo(() => {
    return mode === "dark"
      ? (["#0F172A", "#1E293B", "#0F172A"] as const)
      : (["#FAFAF9", "#FFFFFF", "#F5F5F4"] as const);
  }, [mode]);

  const scrollChatToEnd = useCallback((animated: boolean = true) => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated });
      chatScrollViewRef.current?.scrollToEnd({ animated });
    }, 80);
  }, []);

  useEffect(() => {
    if (messages.length === 0 && !isLoading && !error) return;
    scrollChatToEnd(messages.length > 0);
  }, [messages.length, isLoading, error, scrollChatToEnd]);

  const analytics = useMemo(() => {
    const totalQuizzes = quizzes.length;
    const totalResults = results.length;
    const totalScore = results.reduce((acc, r) => acc + r.score, 0);
    const totalQuestions = results.reduce((acc, r) => acc + r.total, 0);
    const averageScore = totalQuestions > 0 ? Math.round((totalScore / totalQuestions) * 100) : 0;

    const perfectScores = results.filter((r) => r.score === r.total).length;

    const recentResults = results.slice(0, 5);
    const recentAverage =
      recentResults.length > 0
        ? Math.round(
            (recentResults.reduce((acc, r) => acc + r.score, 0) /
              recentResults.reduce((acc, r) => acc + r.total, 0)) *
              100
          )
        : 0;

    const olderResults = results.slice(5, 10);
    const olderAverage =
      olderResults.length > 0
        ? Math.round(
            (olderResults.reduce((acc, r) => acc + r.score, 0) /
              olderResults.reduce((acc, r) => acc + r.total, 0)) *
              100
          )
        : 0;

    const trend = recentResults.length > 0 && olderResults.length > 0 
      ? recentAverage - olderAverage 
      : 0;

    const quizzesByDifficulty = {
      easy: quizzes.filter((q) => q.difficulty === "easy").length,
      medium: quizzes.filter((q) => q.difficulty === "medium").length,
      hard: quizzes.filter((q) => q.difficulty === "hard").length,
    };

    const resultsWithTime = results.filter((r) => r.timeTakenSeconds != null);
    const totalTimeSeconds = resultsWithTime.reduce((acc, r) => acc + (r.timeTakenSeconds ?? 0), 0);
    const avgTimeTakenSeconds = resultsWithTime.length > 0 ? Math.round(totalTimeSeconds / resultsWithTime.length) : 0;

    const quizTimings = resultsWithTime.map((r) => {
      const quiz = quizzes.find((q) => q.id === r.quizId);
      const scorePercent = r.total > 0 ? Math.round((r.score / r.total) * 100) : 0;
      return {
        quizId: r.quizId,
        quizTitle: quiz?.title ?? "Unknown Quiz",
        timeTakenSeconds: r.timeTakenSeconds ?? 0,
        avgTimePerQuestion: r.total > 0 ? Math.round((r.timeTakenSeconds ?? 0) / r.total) : 0,
        scorePercent,
        difficulty: quiz?.difficulty ?? "medium",
      };
    });

    const easiestQuiz = quizTimings.length > 0
      ? quizTimings.reduce((best, curr) => (curr.scorePercent > best.scorePercent ? curr : best))
      : null;

    const hardestQuiz = quizTimings.length > 0
      ? quizTimings.reduce((worst, curr) => (curr.scorePercent < worst.scorePercent ? curr : worst))
      : null;

    const avgTimePerQuestion = resultsWithTime.reduce((acc, r) => acc + r.total, 0) > 0
      ? Math.round(totalTimeSeconds / resultsWithTime.reduce((acc, r) => acc + r.total, 0))
      : 0;

    return {
      totalQuizzes,
      totalResults,
      averageScore,
      perfectScores,
      recentAverage,
      trend,
      quizzesByDifficulty,
      avgTimeTakenSeconds,
      avgTimePerQuestion,
      quizTimings,
      easiestQuiz,
      hardestQuiz,
    };
  }, [quizzes, results]);

  const handleSend = useCallback(async () => {
    if (!input.trim() || isLoading) return;

    if (!isPro) {
      Alert.alert("Pro Required", "Counselor is a Pro feature. Upgrade to continue.");
      return;
    }

    if (isAtLimit) {
      const reason = isAtDailyLimit
        ? `You've reached your daily limit of ${dailyLimit} messages. Try again tomorrow!`
        : `You've reached your monthly limit of ${monthlyLimit} messages. Your limit resets next month.`;
      Alert.alert("Message Limit Reached", reason);
      return;
    }

    if (!(await ensureAiConsent("your counselor messages and quiz results"))) {
      return;
    }

    const userMessage = input.trim();
    setInput("");
    setIsLoading(true);
    setError(null);
    Keyboard.dismiss();

    const userChatMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      parts: [{ type: "text", text: userMessage }],
    };
    const history = [...messages, userChatMessage];
    setMessages(history);
    scrollChatToEnd();

    try {
      if (user?.userId) {
        void recordUsage(user.userId, "counselor_message");
        setDailyMessageCount((prev) => prev + 1);
        setMonthlyMessageCount((prev) => prev + 1);
      }

      const aiMessages: AiMessage[] = history
        .slice(-20)
        .map((m) => ({ role: m.role, content: messageText(m) }))
        .filter((m) => m.content.length > 0);

      const reply = await chatWithTools({
        system: systemPrompt,
        messages: aiMessages,
        tools: {
          getStudyTip: tool({
            description: "Get a personalized study tip based on the user's quiz performance",
            inputSchema: z.object({
              topic: z.string().describe("The topic area to get tips for"),
            }),
            execute: async (tipInput) => {
              const avgScore = analytics.averageScore;
              if (avgScore >= 80) {
                return `Great job maintaining high scores! For ${tipInput.topic}, try teaching the material to someone else to deepen understanding.`;
              } else if (avgScore >= 60) {
                return `You're making progress! For ${tipInput.topic}, try breaking study sessions into 25-minute focused blocks with 5-minute breaks.`;
              }
              return `Let's build strong foundations! For ${tipInput.topic}, start with the basics and use flashcards for key concepts.`;
            },
          }),
        },
      });

      const parts: ChatPart[] = [
        ...reply.toolOutputs.map((t): ChatPart => ({ type: "tool", state: "output-available", output: t.output })),
      ];
      if (reply.text.trim()) parts.push({ type: "text", text: reply.text.trim() });
      if (parts.length > 0) {
        setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", parts }]);
      }
    } catch (e) {
      console.log("[Counselor] chat error", e instanceof Error ? e.message : e);
      setError(e instanceof Error ? e : new Error("Something went wrong"));
    } finally {
      setIsLoading(false);
      scrollChatToEnd();
    }
  }, [input, isLoading, isPro, messages, systemPrompt, analytics.averageScore, isAtLimit, isAtDailyLimit, dailyLimit, monthlyLimit, user?.userId, scrollChatToEnd]);

  const getVersionLabel = useCallback(() => {
    switch (userVersion) {
      case "school":
        return "School Edition";
      case "careers":
        return "Careers Edition";
      default:
        return "College Edition";
    }
  }, [userVersion]);

  const handleDownloadProgressReport = useCallback(async () => {
    if (!canDownloadProgressReport || isDownloadingReport) return;
    playTap();

    if (pdfDownloadsToday >= 1) {
      Alert.alert("Daily Limit Reached", "You can download 1 progress PDF per day. Try again tomorrow.");
      return;
    }

    const userName = user?.displayName || user?.firstName || "User";
    const editionLabel = getVersionLabel();
    const gradeOrTrack = isSchoolAge
      ? (user?.gradeLevelOverride ?? user?.gradeLevel ?? "Student")
      : userVersion === "college"
        ? [user?.collegeName, user?.major, user?.classification].filter(Boolean).join(" • ") || "College Student"
        : [user?.employer, user?.position, user?.careerLevel ? `${user.careerLevel} Level` : null].filter(Boolean).join(" • ") || "Professional";
    const sparringPartnerNames = isSchoolAge ? battle.acceptedFriends.map((f) => f.displayName) : [];

    const formatTime = (seconds: number): string => {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
    };

    const safeTrendText = analytics.trend > 0
      ? `+${analytics.trend}% vs previous quizzes`
      : analytics.trend < 0
        ? `${analytics.trend}% vs previous quizzes`
        : "Steady performance";

    const generatedAt = new Date().toLocaleString();
    const reportFileName = `SBPR-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>${reportFileName}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #F5F5F4; color: #1C1917; padding: 24px; }
            .sheet { max-width: 760px; margin: 0 auto; background: #FFFFFF; border-radius: 24px; overflow: hidden; border: 1px solid #E7E5E4; }
            .hero { background: linear-gradient(135deg, #0F172A, #1E293B 55%, #334155); color: white; padding: 28px; }
            .eyebrow { font-size: 12px; text-transform: uppercase; letter-spacing: 1.4px; opacity: 0.75; margin-bottom: 10px; }
            h1 { font-size: 30px; margin: 0 0 8px 0; }
            .subtitle { font-size: 15px; opacity: 0.8; }
            .section { padding: 24px 28px 0 28px; }
            .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-top: 18px; }
            .meta-card, .stat-card, .quiz-card { background: #FAFAF9; border: 1px solid #E7E5E4; border-radius: 16px; padding: 16px; }
            .label { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #78716C; margin-bottom: 8px; }
            .value { font-size: 16px; font-weight: 700; }
            .stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
            .stat { font-size: 28px; font-weight: 800; margin-bottom: 4px; }
            .row { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 10px; font-size: 14px; }
            .pill-wrap { margin-top: 12px; }
            .pill { display: inline-block; margin: 0 8px 8px 0; padding: 8px 12px; border-radius: 999px; background: #EFF6FF; color: #1D4ED8; font-size: 12px; font-weight: 700; }
            .footer { padding: 28px; font-size: 12px; color: #78716C; }
          </style>
        </head>
        <body>
          <div class="sheet">
            <div class="hero">
              <div class="eyebrow">Study Bully</div>
              <h1>Progress Report</h1>
              <div class="subtitle">${userName} • ${editionLabel} • Generated ${generatedAt}</div>
              <div class="meta">
                <div class="meta-card"><div class="label">Profile</div><div class="value">${gradeOrTrack}</div></div>
                <div class="meta-card"><div class="label">Trend</div><div class="value">${safeTrendText}</div></div>
              </div>
            </div>
            <div class="section">
              <div class="stats">
                <div class="stat-card"><div class="label">Total Quizzes</div><div class="stat">${analytics.totalQuizzes}</div></div>
                <div class="stat-card"><div class="label">Completed</div><div class="stat">${analytics.totalResults}</div></div>
                <div class="stat-card"><div class="label">Average Score</div><div class="stat">${analytics.averageScore}%</div></div>
                <div class="stat-card"><div class="label">Perfect Scores</div><div class="stat">${analytics.perfectScores}</div></div>
              </div>
            </div>
            <div class="section">
              <div class="label">Difficulty Breakdown</div>
              <div class="row"><span>Easy</span><strong>${analytics.quizzesByDifficulty.easy}</strong></div>
              <div class="row"><span>Medium</span><strong>${analytics.quizzesByDifficulty.medium}</strong></div>
              <div class="row"><span>Hard</span><strong>${analytics.quizzesByDifficulty.hard}</strong></div>
            </div>
            <div class="section">
              <div class="label">Timing</div>
              <div class="row"><span>Average Quiz Time</span><strong>${formatTime(analytics.avgTimeTakenSeconds)}</strong></div>
              <div class="row"><span>Average Per Question</span><strong>${analytics.avgTimePerQuestion}s</strong></div>
              <div class="row"><span>Recent Average</span><strong>${analytics.recentAverage}%</strong></div>
            </div>
            ${analytics.easiestQuiz ? `<div class="section"><div class="label">Best Performance</div><div class="quiz-card"><strong>${analytics.easiestQuiz.quizTitle}</strong><div style="margin-top: 8px; font-size: 14px; color: #57534E;">Score ${analytics.easiestQuiz.scorePercent}% • Time ${formatTime(analytics.easiestQuiz.timeTakenSeconds)}</div></div></div>` : ""}
            ${analytics.hardestQuiz ? `<div class="section"><div class="label">Focus Area</div><div class="quiz-card"><strong>${analytics.hardestQuiz.quizTitle}</strong><div style="margin-top: 8px; font-size: 14px; color: #57534E;">Score ${analytics.hardestQuiz.scorePercent}% • Time ${formatTime(analytics.hardestQuiz.timeTakenSeconds)}</div></div></div>` : ""}
            ${sparringPartnerNames.length > 0 ? `<div class="section"><div class="label">Sparring Partners</div><div class="pill-wrap">${sparringPartnerNames.map((name) => `<span class="pill">${name}</span>`).join("")}</div></div>` : ""}
            <div class="footer">Downloaded from the Study Bully counselor screen.</div>
          </div>
        </body>
      </html>
    `;

    console.log("[Counselor] Generating progress report PDF", {
      userId: user?.userId ?? null,
      edition: userVersion,
      platform: Platform.OS,
      totalQuizzes: analytics.totalQuizzes,
    });

    setIsDownloadingReport(true);
    let downloadSucceeded = false;
    try {
      if (Platform.OS === "web") {
        const previousTitle = typeof document !== "undefined" ? document.title : "";
        if (typeof document !== "undefined") {
          document.title = reportFileName;
        }
        try {
          await Print.printAsync({ html });
        } finally {
          if (typeof document !== "undefined") {
            document.title = previousTitle;
          }
        }
        // On web we can't reliably detect if the user saved or cancelled the print dialog.
        // Ask the user explicitly so we only charge a download when one actually happened.
        const userSavedWeb = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "Did you save the PDF?",
            `Use your browser's save to PDF option to download the report. Suggested file name: ${reportFileName}.pdf`,
            [
              { text: "Cancelled", style: "cancel", onPress: () => resolve(false) },
              { text: "Yes, saved", onPress: () => resolve(true) },
            ],
            { cancelable: false }
          );
        });
        downloadSucceeded = userSavedWeb;
        console.log("[Counselor] Web print dialog result", { reportFileName, userSavedWeb });
        return;
      }

      const { uri } = await Print.printToFileAsync({ html });
      console.log("[Counselor] Progress report PDF created", { uri });

      let finalUri = uri;
      try {
        const FileSystem = require("expo-file-system");
        const lastSlash = uri.lastIndexOf("/");
        const dir = lastSlash >= 0 ? uri.slice(0, lastSlash + 1) : "";
        const renamedUri = `${dir}${reportFileName}.pdf`;
        if (FileSystem?.moveAsync) {
          await FileSystem.moveAsync({ from: uri, to: renamedUri });
          finalUri = renamedUri;
          console.log("[Counselor] Progress report PDF renamed", { finalUri });
        }
      } catch (renameErr) {
        console.log("[Counselor] Progress report rename failed, using original uri", renameErr);
      }

      if (Platform.OS === "ios") {
        // react-native Share.share returns the action so we can detect cancellations.
        // Only count the download if the user actually completed a share/save action.
        try {
          const result = await Share.share(
            { url: finalUri, title: `${reportFileName}.pdf` },
            { dialogTitle: "Download Progress Report" }
          );
          if (result.action === Share.sharedAction) {
            downloadSucceeded = true;
            console.log("[Counselor] iOS share completed", { activityType: result.activityType ?? null });
          } else {
            console.log("[Counselor] iOS share dismissed/cancelled — not charging download");
          }
        } catch (shareErr) {
          console.log("[Counselor] iOS share error", shareErr);
        }
      } else {
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(finalUri, {
            mimeType: "application/pdf",
            dialogTitle: "Download Progress Report",
            UTI: ".pdf",
          });
          console.log("[Counselor] Share sheet opened for progress report PDF");
          // Android share intents don't report completion back to the app.
          // Confirm with the user so cancelled shares aren't charged as downloads.
          const userSentAndroid = await new Promise<boolean>((resolve) => {
            Alert.alert(
              "Did you send or save the report?",
              "You're only charged a download when the report is sent via text, email, or saved to your device.",
              [
                { text: "Cancelled", style: "cancel", onPress: () => resolve(false) },
                { text: "Yes, completed", onPress: () => resolve(true) },
              ],
              { cancelable: false }
            );
          });
          downloadSucceeded = userSentAndroid;
          console.log("[Counselor] Android share confirmation", { userSentAndroid });
        } else {
          Alert.alert("Progress Report Ready", `PDF created at: ${finalUri}`);
          console.log("[Counselor] Sharing unavailable, PDF kept at uri", { finalUri });
        }
      }
    } catch (e) {
      console.log("[Counselor] Progress report PDF generation error", e);
      Alert.alert("Download Failed", "Unable to generate your progress report right now. Please try again.");
    } finally {
      setIsDownloadingReport(false);
      if (downloadSucceeded && user?.userId) {
        void recordUsage(user.userId, "parent_progress_email");
        setPdfDownloadsToday((prev) => prev + 1);
        console.log("[Counselor] PDF download recorded for usage tracking");
      }
    }
  }, [analytics, battle.acceptedFriends, canDownloadProgressReport, getVersionLabel, isDownloadingReport, isSchoolAge, pdfDownloadsToday, playTap, user, userVersion]);

  const handleInputFocus = useCallback(() => {
    setTimeout(() => {
      scrollChatToEnd();
    }, 260);
  }, [scrollChatToEnd]);

  const getWelcomeMessage = useCallback(() => {
    switch (userVersion) {
      case "school":
        return "Hi there! I'm your Study Buddy! Ask me anything about studying, staying healthy, or just chat when you need some encouragement! 🌟";
      case "careers":
        return "Welcome. I'm here to help optimize your professional development journey. How can I assist you today?";
      default:
        return "Hey! I'm your Counselor - think of me as that friend who actually has their life together 😄 What's on your mind?";
    }
  }, [userVersion]);

  if (!isPro) {
    return (
      <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

        <View style={styles.lockedContainer}>
          <View style={[styles.lockedCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.lockedIconBg, { backgroundColor: theme.tint + "15" }]}>
              <Lock color={theme.tint} size={36} />
            </View>
            <Text style={[styles.lockedTitle, { color: theme.text }]}>
              Counselor is Pro Only
            </Text>
            <Text style={[styles.lockedDesc, { color: theme.muted }]}>
              Upgrade to Pro to unlock your personal AI study counselor with detailed analytics and personalized advice.
            </Text>
            <View style={styles.lockedFeatures}>
              <View style={styles.lockedFeatureRow}>
                <BarChart3 color={theme.accent} size={18} />
                <Text style={[styles.lockedFeatureText, { color: theme.text }]}>
                  Detailed quiz analytics
                </Text>
              </View>
              <View style={styles.lockedFeatureRow}>
                <Brain color={theme.accent} size={18} />
                <Text style={[styles.lockedFeatureText, { color: theme.text }]}>
                  AI-powered study advice
                </Text>
              </View>
              <View style={styles.lockedFeatureRow}>
                <Heart color={theme.accent} size={18} />
                <Text style={[styles.lockedFeatureText, { color: theme.text }]}>
                  Health & wellness tips
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={[styles.upgradeBtn, { backgroundColor: theme.accent }]}
              onPress={() => { playNavigate(); router.push("/(tabs)/profile"); }}
              activeOpacity={0.8}
            >
              <Crown color="#FFFFFF" size={18} />
              <Text style={styles.upgradeBtnText}>Upgrade to Pro</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.header}>
            <View style={styles.headerRow}>
              <View style={[styles.counselorAvatar, { backgroundColor: theme.tint + "20" }]}>
                <Brain color={theme.tint} size={24} />
              </View>
              <View style={styles.headerText}>
                <Text style={[styles.title, { color: theme.text }]}>Counselor</Text>
                <Text style={[styles.versionBadge, { color: theme.tint }]}>
                  {getVersionLabel()}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.analyticsSection}>
            <View style={styles.sectionTitleRow}>
              <BarChart3 color={theme.accent} size={18} />
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Quiz Analytics</Text>
            </View>

            <View style={styles.statsGrid}>
              <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.statIconBg, { backgroundColor: theme.tint + "15" }]}>
                  <BookOpen color={theme.tint} size={18} />
                </View>
                <Text style={[styles.statValue, { color: theme.text }]}>{analytics.totalQuizzes}</Text>
                <Text style={[styles.statLabel, { color: theme.muted }]}>Total Quizzes</Text>
              </View>

              <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.statIconBg, { backgroundColor: theme.success + "15" }]}>
                  <Target color={theme.success} size={18} />
                </View>
                <Text style={[styles.statValue, { color: theme.text }]}>{analytics.totalResults}</Text>
                <Text style={[styles.statLabel, { color: theme.muted }]}>Completed</Text>
              </View>

              <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.statIconBg, { backgroundColor: theme.accent + "15" }]}>
                  <Sparkles color={theme.accent} size={18} />
                </View>
                <Text style={[styles.statValue, { color: theme.text }]}>{analytics.averageScore}%</Text>
                <Text style={[styles.statLabel, { color: theme.muted }]}>Avg Score</Text>
              </View>

              <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.statIconBg, { backgroundColor: theme.warning + "15" }]}>
                  <Trophy color={theme.warning} size={18} />
                </View>
                <Text style={[styles.statValue, { color: theme.text }]}>{analytics.perfectScores}</Text>
                <Text style={[styles.statLabel, { color: theme.muted }]}>Perfect</Text>
              </View>
            </View>

            {analytics.trend !== 0 && (
              <View style={[styles.trendCard, { 
                backgroundColor: analytics.trend > 0 ? theme.success + "10" : theme.danger + "10",
                borderColor: analytics.trend > 0 ? theme.success + "30" : theme.danger + "30"
              }]}>
                <TrendingUp 
                  color={analytics.trend > 0 ? theme.success : theme.danger} 
                  size={18} 
                  style={analytics.trend < 0 ? { transform: [{ rotate: "180deg" }] } : undefined}
                />
                <Text style={[styles.trendText, { 
                  color: analytics.trend > 0 ? theme.success : theme.danger 
                }]}>
                  {analytics.trend > 0 ? "+" : ""}{analytics.trend}% compared to previous quizzes
                </Text>
              </View>
            )}

            <View style={[styles.difficultyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.difficultyTitle, { color: theme.text }]}>Quiz Difficulty Breakdown</Text>
              <View style={styles.difficultyBars}>
                <View style={styles.difficultyRow}>
                  <Text style={[styles.difficultyLabel, { color: theme.muted }]}>Easy</Text>
                  <View style={[styles.difficultyBarBg, { backgroundColor: theme.border }]}>
                    <View 
                      style={[
                        styles.difficultyBarFill, 
                        { 
                          backgroundColor: theme.success,
                          width: analytics.totalQuizzes > 0 
                            ? `${(analytics.quizzesByDifficulty.easy / analytics.totalQuizzes) * 100}%`
                            : "0%"
                        }
                      ]} 
                    />
                  </View>
                  <Text style={[styles.difficultyCount, { color: theme.text }]}>
                    {analytics.quizzesByDifficulty.easy}
                  </Text>
                </View>
                <View style={styles.difficultyRow}>
                  <Text style={[styles.difficultyLabel, { color: theme.muted }]}>Medium</Text>
                  <View style={[styles.difficultyBarBg, { backgroundColor: theme.border }]}>
                    <View 
                      style={[
                        styles.difficultyBarFill, 
                        { 
                          backgroundColor: theme.warning,
                          width: analytics.totalQuizzes > 0 
                            ? `${(analytics.quizzesByDifficulty.medium / analytics.totalQuizzes) * 100}%`
                            : "0%"
                        }
                      ]} 
                    />
                  </View>
                  <Text style={[styles.difficultyCount, { color: theme.text }]}>
                    {analytics.quizzesByDifficulty.medium}
                  </Text>
                </View>
                <View style={styles.difficultyRow}>
                  <Text style={[styles.difficultyLabel, { color: theme.muted }]}>Hard</Text>
                  <View style={[styles.difficultyBarBg, { backgroundColor: theme.border }]}>
                    <View 
                      style={[
                        styles.difficultyBarFill, 
                        { 
                          backgroundColor: theme.danger,
                          width: analytics.totalQuizzes > 0 
                            ? `${(analytics.quizzesByDifficulty.hard / analytics.totalQuizzes) * 100}%`
                            : "0%"
                        }
                      ]} 
                    />
                  </View>
                  <Text style={[styles.difficultyCount, { color: theme.text }]}>
                    {analytics.quizzesByDifficulty.hard}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {analytics.quizTimings.length > 0 && (
            <View style={styles.timingSection}>
              <View style={styles.sectionTitleRow}>
                <Timer color={theme.accent} size={18} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Quiz Timing Details</Text>
              </View>

              <View style={styles.timingGrid}>
                <View style={[styles.timingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={[styles.timingIconBg, { backgroundColor: theme.tint + "15" }]}>
                    <Clock color={theme.tint} size={18} />
                  </View>
                  <Text style={[styles.timingValue, { color: theme.text }]}>
                    {Math.floor(analytics.avgTimeTakenSeconds / 60)}m {analytics.avgTimeTakenSeconds % 60}s
                  </Text>
                  <Text style={[styles.timingLabel, { color: theme.muted }]}>Avg Time/Quiz</Text>
                </View>

                <View style={[styles.timingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={[styles.timingIconBg, { backgroundColor: theme.accent + "15" }]}>
                    <Zap color={theme.accent} size={18} />
                  </View>
                  <Text style={[styles.timingValue, { color: theme.text }]}>
                    {analytics.avgTimePerQuestion}s
                  </Text>
                  <Text style={[styles.timingLabel, { color: theme.muted }]}>Avg Time/Question</Text>
                </View>
              </View>

              {!!analytics.easiestQuiz && (
                <View style={[styles.quizDetailCard, { backgroundColor: theme.success + "10", borderColor: theme.success + "30" }]}>
                  <View style={styles.quizDetailHeader}>
                    <Trophy color={theme.success} size={16} />
                    <Text style={[styles.quizDetailTitle, { color: theme.success }]}>Easiest Quiz</Text>
                  </View>
                  <Text style={[styles.quizDetailName, { color: theme.text }]}>
                    {analytics.easiestQuiz.quizTitle}
                  </Text>
                  <View style={styles.quizDetailStats}>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>
                      Score: {analytics.easiestQuiz.scorePercent}%
                    </Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>•</Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>
                      Time: {Math.floor(analytics.easiestQuiz.timeTakenSeconds / 60)}m {analytics.easiestQuiz.timeTakenSeconds % 60}s
                    </Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>•</Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>
                      {analytics.easiestQuiz.avgTimePerQuestion}s/q
                    </Text>
                  </View>
                </View>
              )}

              {analytics.hardestQuiz && analytics.hardestQuiz.quizId !== analytics.easiestQuiz?.quizId && (
                <View style={[styles.quizDetailCard, { backgroundColor: theme.danger + "10", borderColor: theme.danger + "30" }]}>
                  <View style={styles.quizDetailHeader}>
                    <Target color={theme.danger} size={16} />
                    <Text style={[styles.quizDetailTitle, { color: theme.danger }]}>Hardest Quiz</Text>
                  </View>
                  <Text style={[styles.quizDetailName, { color: theme.text }]}>
                    {analytics.hardestQuiz.quizTitle}
                  </Text>
                  <View style={styles.quizDetailStats}>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>
                      Score: {analytics.hardestQuiz.scorePercent}%
                    </Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>•</Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>
                      Time: {Math.floor(analytics.hardestQuiz.timeTakenSeconds / 60)}m {analytics.hardestQuiz.timeTakenSeconds % 60}s
                    </Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>•</Text>
                    <Text style={[styles.quizDetailStat, { color: theme.muted }]}>
                      {analytics.hardestQuiz.avgTimePerQuestion}s/q
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}

          <TouchableOpacity
            style={[styles.answerSheetBtn, { backgroundColor: theme.accent }]}
            onPress={() => { playTap(); setShowAnswerSheetModal(true); }}
            activeOpacity={0.8}
          >
            <FileText color="#FFFFFF" size={18} />
            <Text style={styles.answerSheetBtnText}>Answer Sheet</Text>
          </TouchableOpacity>

          {canDownloadProgressReport && (
            <View style={[styles.progressEmailCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.progressEmailHeader}>
                <View style={[styles.progressEmailIconBg, { backgroundColor: isSchoolAge ? "#FACC15" + "15" : (userVersion === "college" ? "#F59E0B" + "15" : "#3B82F6" + "15") }]}>
                  <FileText color={isSchoolAge ? "#FACC15" : (userVersion === "college" ? "#F59E0B" : "#3B82F6")} size={20} />
                </View>
                <View style={styles.progressEmailHeaderText}>
                  <Text style={[styles.progressEmailTitle, { color: theme.text }]}>
                    Progress Report
                  </Text>
                  <Text style={[styles.progressEmailSubtitle, { color: theme.muted }]}>
                    Download a PDF copy of your progress report directly to your device.
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                testID="downloadProgressReportBtn"
                style={[
                  styles.sendEmailBtn,
                  {
                    backgroundColor: isSchoolAge ? "#FACC15" : (userVersion === "college" ? "#F59E0B" : "#3B82F6"),
                    borderColor: isSchoolAge ? "#FACC15" : (userVersion === "college" ? "#F59E0B" : "#3B82F6"),
                  },
                ]}
                onPress={handleDownloadProgressReport}
                disabled={isDownloadingReport || pdfDownloadsToday >= 1}
                activeOpacity={0.8}
              >
                {isDownloadingReport ? (
                  <ActivityIndicator size="small" color={isSchoolAge ? "#1C1917" : "#FFFFFF"} />
                ) : (
                  <Download color={isSchoolAge ? "#1C1917" : "#FFFFFF"} size={16} />
                )}
                <Text style={[
                  styles.sendEmailBtnText,
                  { color: isSchoolAge ? "#1C1917" : "#FFFFFF" },
                ]}>
                  {isDownloadingReport ? "Preparing PDF..." : pdfDownloadsToday >= 1 ? "Downloaded Today" : "Download PDF"}
                </Text>
              </TouchableOpacity>

              <Text style={[styles.emailLimitHint, { color: pdfDownloadsToday >= 1 ? theme.danger : theme.muted }]}>
                {pdfDownloadsToday >= 1 ? "Daily limit reached — 1 PDF download per day." : "1 download per day. Share via email or messaging."}
              </Text>

            </View>
          )}

          <View style={styles.chatSection}>
            <View style={styles.sectionTitleRow}>
              <MessageCircle color={theme.accent} size={18} />
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Chat with Counselor</Text>
            </View>

            {!!usageLoaded && (
              <View style={[styles.usageLimitCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.usageLimitRow}>
                  <View style={styles.usageLimitItem}>
                    <Text style={[styles.usageLimitLabel, { color: theme.muted }]}>Today</Text>
                    <Text style={[styles.usageLimitValue, { color: isAtDailyLimit ? theme.danger : theme.text }]}>
                      {dailyMessageCount}/{dailyLimit}
                    </Text>
                  </View>
                  <View style={[styles.usageLimitDivider, { backgroundColor: theme.border }]} />
                  <View style={styles.usageLimitItem}>
                    <Text style={[styles.usageLimitLabel, { color: theme.muted }]}>This Month</Text>
                    <Text style={[styles.usageLimitValue, { color: isAtMonthlyLimit ? theme.danger : theme.text }]}>
                      {monthlyMessageCount}/{monthlyLimit}
                    </Text>
                  </View>
                </View>
                {isAtLimit && (
                  <View style={[styles.usageLimitWarning, { backgroundColor: theme.danger + "12" }]}>
                    <AlertTriangle color={theme.danger} size={14} />
                    <Text style={[styles.usageLimitWarningText, { color: theme.danger }]}>
                      {isAtDailyLimit ? "Daily limit reached. Try again tomorrow!" : "Monthly limit reached. Resets next month."}
                    </Text>
                  </View>
                )}
              </View>
            )}

            <View style={[styles.chatCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.chatContainer, { backgroundColor: theme.background + "70", borderColor: theme.border }]}> 
              <ScrollView
                ref={chatScrollViewRef}
                style={styles.chatScroll}
                contentContainerStyle={styles.chatContent}
                showsVerticalScrollIndicator
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={() => {
                  chatScrollViewRef.current?.scrollToEnd({ animated: false });
                }}
                testID="counselorChatMessages"
              >
              {messages.length === 0 && (
                <View style={styles.welcomeMessage}>
                  <View style={[styles.welcomeAvatar, { backgroundColor: theme.tint + "15" }]}>
                    <Brain color={theme.tint} size={20} />
                  </View>
                  <View style={[styles.welcomeBubble, { backgroundColor: theme.tint + "10" }]}>
                    <Text style={[styles.welcomeText, { color: theme.text }]}>
                      {getWelcomeMessage()}
                    </Text>
                  </View>
                </View>
              )}

              {messages.map((m) => (
                <View key={m.id} style={styles.messageRow}>
                  {m.role === "assistant" && (
                    <View style={[styles.assistantAvatar, { backgroundColor: theme.tint + "15" }]}>
                      <Brain color={theme.tint} size={16} />
                    </View>
                  )}
                  <View
                    style={[
                      styles.messageBubble,
                      m.role === "user"
                        ? [styles.userBubble, { backgroundColor: theme.accent }]
                        : [styles.assistantBubble, { backgroundColor: theme.tint + "10" }],
                    ]}
                  >
                    {m.parts.map((part, i) => {
                      if (part.type === "text") {
                        return (
                          <Text
                            key={`${m.id}-${i}`}
                            style={[
                              styles.messageText,
                              { color: m.role === "user" ? "#FFFFFF" : theme.text },
                            ]}
                          >
                            {part.text}
                          </Text>
                        );
                      }
                      if (part.type === "tool") {
                        if (part.state === "output-available") {
                          return (
                            <View key={`${m.id}-${i}`} style={[styles.toolResult, { backgroundColor: theme.success + "15" }]}>
                              <Sparkles color={theme.success} size={14} />
                              <Text style={[styles.toolResultText, { color: theme.text }]}>
                                {typeof part.output === 'string' ? part.output : JSON.stringify(part.output)}
                              </Text>
                            </View>
                          );
                        }
                        return null;
                      }
                      return null;
                    })}
                  </View>
                </View>
              ))}

              {isLoading && (
                <View style={styles.loadingRow}>
                  <View style={[styles.assistantAvatar, { backgroundColor: theme.tint + "15" }]}>
                    <Brain color={theme.tint} size={16} />
                  </View>
                  <View style={[styles.loadingBubble, { backgroundColor: theme.tint + "10" }]}>
                    <ActivityIndicator size="small" color={theme.tint} />
                  </View>
                </View>
              )}

              {!!error && (
                <View style={[styles.errorBanner, { backgroundColor: theme.danger + "15" }]}>
                  <Text style={[styles.errorText, { color: theme.danger }]}>
                    Something went wrong. Please try again.
                  </Text>
                </View>
              )}
              </ScrollView>
            </View>

            <View style={[styles.inputWrapper, { backgroundColor: theme.background, borderColor: theme.border }]}>

              <TextInput
                ref={inputRef}
                testID="counselorChatInput"
                style={[styles.input, { color: theme.text }]}
                placeholder="Ask your counselor anything..."
                placeholderTextColor={theme.muted}
                value={input}
                onChangeText={setInput}
                multiline
                scrollEnabled
                textAlignVertical="top"
                maxLength={500}
                onSubmitEditing={handleSend}
                returnKeyType="send"
                blurOnSubmit={false}
                onFocus={handleInputFocus}
              />
              <Pressable
                onPress={() => {
                  playTap();
                  void handleSend();
                  Keyboard.dismiss();
                }}
                disabled={!input.trim() || isLoading || isAtLimit}
                style={({ pressed }) => [
                  styles.sendBtn,
                  { 
                    backgroundColor: input.trim() && !isAtLimit ? theme.accent : theme.muted + "30",
                    opacity: pressed ? 0.7 : 1
                  },
                ]}
              >
                <Send color={input.trim() && !isAtLimit ? "#FFFFFF" : theme.muted} size={18} />
              </Pressable>
            </View>
            </View>
          </View>


        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showAnswerSheetModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowAnswerSheetModal(false)}
      >
        <View style={[styles.modalRoot, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Answer Sheet</Text>
            <TouchableOpacity
              onPress={() => setShowAnswerSheetModal(false)}
              style={styles.modalCloseBtn}
            >
              <X color={theme.text} size={24} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {quizzes.length === 0 ? (
              <View style={styles.emptyState}>
                <BookOpen color={theme.muted} size={48} />
                <Text style={[styles.emptyText, { color: theme.muted }]}>
                  No quizzes available yet
                </Text>
              </View>
            ) : (
              quizzes.map((quiz) => (
                <TouchableOpacity
                  key={quiz.id}
                  style={[styles.quizListItem, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  onPress={() => {
                    setSelectedQuizForAnswers(quiz);
                    setShowAnswerSheetModal(false);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={[styles.quizListIconBg, { backgroundColor: theme.tint + "15" }]}>
                    <FileText color={theme.tint} size={20} />
                  </View>
                  <View style={styles.quizListInfo}>
                    <Text style={[styles.quizListTitle, { color: theme.text }]}>
                      {quiz.title}
                    </Text>
                    <Text style={[styles.quizListMeta, { color: theme.muted }]}>
                      {quiz.questions.length} questions • {quiz.difficulty}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>

      <Modal
        visible={selectedQuizForAnswers !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedQuizForAnswers(null)}
      >
        <View style={[styles.modalRoot, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]} numberOfLines={1}>
              {selectedQuizForAnswers?.title ?? ""}
            </Text>
            <TouchableOpacity
              onPress={() => setSelectedQuizForAnswers(null)}
              style={styles.modalCloseBtn}
            >
              <X color={theme.text} size={24} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {selectedQuizForAnswers?.questions.map((question: QuizQuestion, index: number) => (
              <View
                key={question.id}
                style={[styles.answerCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <View style={styles.answerHeader}>
                  <View style={[styles.questionNumberBadge, { backgroundColor: theme.accent }]}>
                    <Text style={styles.questionNumberText}>{index + 1}</Text>
                  </View>
                  <View style={styles.answerHeaderInfo}>
                    <Text style={[styles.questionTypeLabel, { color: theme.muted }]}>
                      {question.type === "multiple_choice"
                        ? "Multiple Choice"
                        : question.type === "true_false"
                        ? "True/False"
                        : "Fill in the Blank"}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.questionPrompt, { color: theme.text }]}>
                  {question.prompt}
                </Text>
                {question.choices && question.choices.length > 0 && (
                  <View style={styles.choicesContainer}>
                    {question.choices.map((choice: string, idx: number) => (
                      <View
                        key={idx}
                        style={[
                          styles.choiceItem,
                          {
                            backgroundColor:
                              choice === question.correctAnswer
                                ? theme.success + "15"
                                : theme.border + "40",
                            borderColor:
                              choice === question.correctAnswer
                                ? theme.success
                                : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.choiceText,
                            {
                              color:
                                choice === question.correctAnswer
                                  ? theme.success
                                  : theme.text,
                              fontWeight: choice === question.correctAnswer ? "700" : "500",
                            },
                          ]}
                        >
                          {choice}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
                <View style={[styles.correctAnswerSection, { backgroundColor: theme.success + "10" }]}>
                  <Text style={[styles.correctAnswerLabel, { color: theme.success }]}>
                    Correct Answer:
                  </Text>
                  <Text style={[styles.correctAnswerText, { color: theme.text }]}>
                    {question.correctAnswer}
                  </Text>
                </View>
                {!!question.rationale && (
                  <View style={[styles.rationaleSection, { backgroundColor: theme.tint + "08" }]}>
                    <Text style={[styles.rationaleLabel, { color: theme.tint }]}>
                      Explanation:
                    </Text>
                    <Text style={[styles.rationaleText, { color: theme.text }]}>
                      {question.rationale}
                    </Text>
                  </View>
                )}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  innerContainer: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 120,
  },
  header: {
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  counselorAvatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  versionBadge: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 2,
  },
  lockedContainer: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  lockedCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 32,
    alignItems: "center",
  },
  lockedIconBg: {
    width: 80,
    height: 80,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  lockedTitle: {
    fontSize: 22,
    fontWeight: "800",
    marginBottom: 12,
    textAlign: "center",
  },
  lockedDesc: {
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
  },
  lockedFeatures: {
    width: "100%",
    gap: 12,
    marginBottom: 28,
  },
  lockedFeatureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  lockedFeatureText: {
    fontSize: 15,
    fontWeight: "600",
  },
  upgradeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 28,
  },
  upgradeBtnText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  analyticsSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  sectionTitleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 12,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  statCard: {
    width: "48%",
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: "center",
  },
  statIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statValue: {
    fontSize: 20,
    fontWeight: "800",
  },
  statLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 4,
  },
  trendCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginTop: 12,
  },
  trendText: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  difficultyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginTop: 10,
  },
  difficultyTitle: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 10,
  },
  difficultyBars: {
    gap: 10,
  },
  difficultyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  difficultyLabel: {
    width: 50,
    fontSize: 12,
    fontWeight: "600",
  },
  difficultyBarBg: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  difficultyBarFill: {
    height: "100%",
    borderRadius: 4,
  },
  difficultyCount: {
    width: 24,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "right",
  },
  timingSection: {
    marginBottom: 16,
  },
  timingGrid: {
    flexDirection: "row",
    gap: 10,
  },
  timingCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: "center",
  },
  timingIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  timingValue: {
    fontSize: 18,
    fontWeight: "800",
  },
  timingLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 4,
    textAlign: "center",
  },
  quizDetailCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginTop: 10,
  },
  quizDetailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  quizDetailTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  quizDetailName: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 6,
  },
  quizDetailStats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  quizDetailStat: {
    fontSize: 12,
    fontWeight: "600",
  },
  answerSheetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  answerSheetBtnText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  chatSection: {
    marginBottom: 80,
  },
  chatCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  chatContainer: {
    height: 320,
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 14,
  },
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    padding: 12,
    paddingBottom: 16,
  },
  welcomeMessage: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  welcomeAvatar: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  welcomeBubble: {
    flex: 1,
    borderRadius: 14,
    padding: 14,
    borderTopLeftRadius: 4,
  },
  welcomeText: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  messageRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginTop: 12,
  },
  assistantAvatar: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  messageBubble: {
    maxWidth: "80%",
    borderRadius: 14,
    padding: 12,
  },
  userBubble: {
    marginLeft: "auto",
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    borderTopLeftRadius: 4,
  },
  messageText: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  toolResult: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  toolResultText: {
    fontSize: 13,
    fontWeight: "500",
    flex: 1,
    lineHeight: 18,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginTop: 12,
  },
  loadingBubble: {
    borderRadius: 14,
    padding: 16,
    borderTopLeftRadius: 4,
  },
  errorBanner: {
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: 16,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
    marginTop: 14,
  },
  input: {
    flex: 1,
    minHeight: 40,
    fontSize: 15,
    fontWeight: "500",
    maxHeight: 96,
    paddingVertical: 8,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "800",
    flex: 1,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalContent: {
    padding: 20,
    paddingBottom: 40,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: "600",
    marginTop: 16,
  },
  quizListItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  quizListIconBg: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  quizListInfo: {
    flex: 1,
  },
  quizListTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
  },
  quizListMeta: {
    fontSize: 13,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  answerCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  answerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  questionNumberBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  questionNumberText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  answerHeaderInfo: {
    flex: 1,
  },
  questionTypeLabel: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  questionPrompt: {
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 22,
    marginBottom: 12,
  },
  choicesContainer: {
    gap: 8,
    marginBottom: 12,
  },
  choiceItem: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  choiceText: {
    fontSize: 14,
    lineHeight: 20,
  },
  correctAnswerSection: {
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  correctAnswerLabel: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 4,
  },
  correctAnswerText: {
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  },
  rationaleSection: {
    borderRadius: 10,
    padding: 12,
  },
  rationaleLabel: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 4,
  },
  rationaleText: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  usageLimitCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  usageLimitRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 0,
  },
  usageLimitItem: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  usageLimitDivider: {
    width: 1,
    height: 32,
    marginHorizontal: 12,
  },
  usageLimitLabel: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  usageLimitValue: {
    fontSize: 18,
    fontWeight: "800",
  },
  usageLimitWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  usageLimitWarningText: {
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
  },
  progressEmailCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  progressEmailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  progressEmailIconBg: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  progressEmailHeaderText: {
    flex: 1,
  },
  progressEmailTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 2,
  },
  progressEmailSubtitle: {
    fontSize: 12,
    fontWeight: "500",
  },
  sendEmailBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    marginBottom: 8,
  },
  sendEmailBtnText: {
    fontSize: 14,
    fontWeight: "700",
  },
  emailLimitHint: {
    fontSize: 11,
    fontWeight: "500",
    textAlign: "center",
  },
  friendsBattleSection: {
    marginBottom: 20,
  },
  sparringBanner: {
    borderRadius: 18,
    overflow: "hidden" as const,
    marginBottom: 2,
  },
  sparringBannerGradient: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    position: "relative" as const,
    overflow: "hidden" as const,
  },
  sparringBannerContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  sparringBannerIconRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    flex: 1,
  },
  sparringBannerIconBg: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.25)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringBannerTextBlock: {
    flex: 1,
  },
  sparringBannerTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  sparringBannerSub: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: "rgba(255,255,255,0.85)",
    marginTop: 2,
  },
  sparringBannerDots: {
    position: "absolute" as const,
    top: -10,
    right: -10,
  },
  sparringDot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    position: "absolute" as const,
    top: 0,
    right: 0,
  },
  sparringDotMd: {
    width: 60,
    height: 60,
    borderRadius: 30,
    top: -8,
    right: 20,
  },
  sparringDotLg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    top: 10,
    right: 50,
  },
  sparringBody: {
    borderLeftWidth: 3,
    borderLeftColor: "#F59E0B40",
    marginLeft: 20,
    paddingLeft: 16,
    paddingTop: 14,
  },
  sparringIdCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#3B82F618",
  },
  sparringIdBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 14,
  },
  sparringIdBadgeGradient: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringIdLabel: {
    fontSize: 15,
    fontWeight: "700" as const,
    marginBottom: 1,
  },
  sparringIdHint: {
    fontSize: 12,
    fontWeight: "500" as const,
  },
  sparringIdCodeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 12,
  },
  sparringIdCodeBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center" as const,
  },
  sparringIdCodeText: {
    fontSize: 20,
    fontWeight: "900" as const,
    letterSpacing: 2.5,
  },
  sparringCopyBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringAddRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  sparringAddInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "500" as const,
  },
  sparringAddBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringPendingCard: {
    borderRadius: 16,
    overflow: "hidden" as const,
    marginBottom: 14,
  },
  sparringPendingGradient: {
    padding: 14,
  },
  sparringPendingHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 10,
  },
  sparringPendingTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: "#92400E",
  },
  sparringPendingRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 8,
  },
  sparringPendingAvatar: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F59E0B",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringPendingAvatarText: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: "#FFFFFF",
  },
  sparringPendingName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#78350F",
  },
  sparringPendingAccept: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#10B981",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringPendingReject: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#FEE2E2",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringListCard: {
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#10B98118",
  },
  sparringListHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 12,
  },
  sparringListTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
    flex: 1,
  },
  sparringListCountBadge: {
    backgroundColor: "#10B981",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  sparringListCountText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: "#FFFFFF",
  },
  sparringFriendItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  sparringFriendAvatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sparringFriendAvatarText: {
    fontSize: 17,
    fontWeight: "900" as const,
  },
  sparringFriendInfo: {
    flex: 1,
  },
  sparringFriendName: {
    fontSize: 14,
    fontWeight: "700" as const,
  },
  sparringFriendCode: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  sparringRemoveBtn: {
    padding: 6,
  },
  sparringChallengeBtn: {
    borderRadius: 16,
    overflow: "hidden" as const,
    marginBottom: 14,
  },
  sparringChallengeBtnGradient: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  sparringChallengeBtnText: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  battleHistoryCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  battleHistoryHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 12,
  },
  battleHistoryTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  battleHistoryItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  battleStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  battleHistoryInfo: {
    flex: 1,
  },
  battleHistoryQuiz: {
    fontSize: 14,
    fontWeight: "600" as const,
  },
  battleHistoryMeta: {
    fontSize: 11,
    fontWeight: "500" as const,
    marginTop: 2,
  },
  acceptBattleBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  acceptBattleBtnText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
  playBattleBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  playBattleBtnText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
});
