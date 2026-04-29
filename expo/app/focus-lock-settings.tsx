import { LinearGradient } from "expo-linear-gradient";
import { Stack } from "expo-router";
import {
  BarChart3,
  Bell,
  Check,
  ChevronRight,
  Clock,
  Gamepad2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  Smartphone,
  Target,
  Zap,
} from "lucide-react-native";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { safeBack } from "@/lib/navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFocusLock, COMMON_APPS } from "@/providers/FocusLockProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { useData } from "@/providers/DataProvider";
import { Crown } from "lucide-react-native";

const GRACE_OPTIONS = [0, 1, 2, 3, 5];
const UNLOCK_DURATIONS = [15, 30, 45, 60, 90, 120];

export default function FocusLockSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { theme, mode } = useTheme();
  const { settings, updateSettings, getEventStats, scheduleQuizNotifications } = useFocusLock();
  const { subscription } = useData();
  const isPro = subscription.tier === "pro";

  const [showAppPicker, setShowAppPicker] = useState<boolean>(false);

  const stats = useMemo(() => getEventStats(), [getEventStats]);

  const handleToggleEnabled = useCallback(async (value: boolean) => {
    if (value && Platform.OS !== "web") {
      const { status } = await (await import("expo-notifications")).getPermissionsAsync();
      if (status !== "granted") {
        const { status: newStatus } = await (await import("expo-notifications")).requestPermissionsAsync();
        if (newStatus !== "granted") {
          Alert.alert(
            "Notifications Required",
            "Focus Lock Mode needs notification permissions to schedule quiz reminders. Please enable notifications in your device settings.",
          );
          return;
        }
      }
    }
    await updateSettings({ enabled: value });
    if (value) {
      setTimeout(() => { void scheduleQuizNotifications(); }, 500);
    }
  }, [updateSettings, scheduleQuizNotifications]);

  const handleToggleApp = useCallback((appId: string) => {
    const current = settings.restrictedApps;
    const next = current.includes(appId)
      ? current.filter(id => id !== appId)
      : [...current, appId];
    void updateSettings({ restrictedApps: next });
  }, [settings.restrictedApps, updateSettings]);

  const handlePassingScoreChange = useCallback((delta: number) => {
    const next = Math.max(50, Math.min(100, settings.passingScore + delta));
    void updateSettings({ passingScore: next });
  }, [settings.passingScore, updateSettings]);

  const handleMaxRetriesChange = useCallback((delta: number) => {
    const next = Math.max(0, Math.min(5, settings.maxRetries + delta));
    void updateSettings({ maxRetries: next });
  }, [settings.maxRetries, updateSettings]);

  const isDark = mode === "dark";
  const cardBg = isDark ? "#1E293B" : "#FFFFFF";
  const borderColor = isDark ? "rgba(148, 163, 184, 0.12)" : "#E7E5E4";
  const accentColor = "#F59E0B";

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]} testID="focusLockSettings">
      <Stack.Screen
        options={{
          title: "Focus Lock Mode",
          headerStyle: { backgroundColor: theme.background },
          headerTintColor: theme.text,
          headerTitleStyle: { fontWeight: "800" as const },
        }}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {!isPro && (
          <View style={[styles.proGateCard, { backgroundColor: cardBg, borderColor: accentColor + "40" }]}>
            <LinearGradient
              colors={[accentColor + "15", "transparent"]}
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            />
            <View style={[styles.proGateIcon, { backgroundColor: accentColor + "20" }]}>
              <Crown color={accentColor} size={28} />
            </View>
            <Text style={[styles.proGateTitle, { color: theme.text }]}>Pro Feature</Text>
            <Text style={[styles.proGateDesc, { color: theme.muted }]}>
              Focus Lock Mode is available exclusively for Pro subscribers. Upgrade to unlock scheduled app restrictions and quiz-based unlocking.
            </Text>
            <TouchableOpacity
              style={[styles.proGateBtn, { backgroundColor: accentColor }]}
              onPress={() => safeBack()}
              activeOpacity={0.8}
            >
              <Text style={styles.proGateBtnText}>Go Back</Text>
            </TouchableOpacity>
          </View>
        )}

        {isPro && (
          <View style={[styles.heroCard, { backgroundColor: cardBg, borderColor }]}>
          <LinearGradient
            colors={[accentColor + "12", "transparent"]}
            style={StyleSheet.absoluteFill}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          />
          <View style={[styles.heroIcon, { backgroundColor: accentColor + "20" }]}>
            <Shield color={accentColor} size={28} />
          </View>
          <Text style={[styles.heroTitle, { color: theme.text }]}>Scheduled Focus Lock</Text>
          <Text style={[styles.heroDesc, { color: theme.muted }]}>
            When a scheduled quiz notification fires, selected apps become restricted until you complete the quiz.
          </Text>

          <View style={[styles.toggleRow, { borderTopColor: borderColor }]}>
            <View style={styles.toggleInfo}>
              <Lock color={settings.enabled ? accentColor : theme.muted} size={20} />
              <Text style={[styles.toggleLabel, { color: theme.text }]}>
                {settings.enabled ? "Enabled" : "Disabled"}
              </Text>
            </View>
            <Switch
              testID="focusLockToggle"
              value={settings.enabled}
              onValueChange={handleToggleEnabled}
              trackColor={{ false: theme.border, true: accentColor + "60" }}
              thumbColor={settings.enabled ? accentColor : isDark ? "#64748B" : "#D6D3D1"}
            />
          </View>
          </View>
        )}

        {isPro && settings.enabled && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.muted }]}>RESTRICTED APPS</Text>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
              <TouchableOpacity
                testID="focusLockAppPicker"
                style={styles.cardRow}
                onPress={() => setShowAppPicker(!showAppPicker)}
                activeOpacity={0.7}
              >
                <View style={[styles.cardIcon, { backgroundColor: "#8B5CF6" + "18" }]}>
                  <Smartphone color="#8B5CF6" size={18} />
                </View>
                <View style={styles.cardRowContent}>
                  <Text style={[styles.cardRowTitle, { color: theme.text }]}>Select Apps to Restrict</Text>
                  <Text style={[styles.cardRowSub, { color: theme.muted }]}>
                    {settings.restrictedApps.length} app{settings.restrictedApps.length !== 1 ? "s" : ""} selected
                  </Text>
                </View>
                <ChevronRight color={theme.muted} size={18} />
              </TouchableOpacity>

              {showAppPicker && (
                <View style={[styles.appGrid, { borderTopColor: borderColor }]}>
                  {COMMON_APPS.map(app => {
                    const isSelected = settings.restrictedApps.includes(app.id);
                    return (
                      <TouchableOpacity
                        key={app.id}
                        testID={`focusLockApp-${app.id}`}
                        style={[
                          styles.appChip,
                          {
                            backgroundColor: isSelected ? accentColor + "18" : isDark ? "#334155" : "#F5F5F4",
                            borderColor: isSelected ? accentColor + "50" : "transparent",
                          },
                        ]}
                        onPress={() => handleToggleApp(app.id)}
                        activeOpacity={0.7}
                      >
                        {isSelected && <Check color={accentColor} size={14} />}
                        <Text style={[styles.appChipText, { color: isSelected ? accentColor : theme.text }]}>
                          {app.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>

            <Text style={[styles.sectionTitle, { color: theme.muted }]}>QUIZ RULES</Text>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
              <View style={styles.cardRow}>
                <View style={[styles.cardIcon, { backgroundColor: "#10B981" + "18" }]}>
                  <Target color="#10B981" size={18} />
                </View>
                <View style={styles.cardRowContent}>
                  <Text style={[styles.cardRowTitle, { color: theme.text }]}>Passing Score</Text>
                  <Text style={[styles.cardRowSub, { color: theme.muted }]}>Minimum score to unlock</Text>
                </View>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={[styles.stepperBtn, { backgroundColor: isDark ? "#334155" : "#F5F5F4" }]}
                    onPress={() => handlePassingScoreChange(-5)}
                  >
                    <Minus color={theme.text} size={14} />
                  </TouchableOpacity>
                  <Text style={[styles.stepperValue, { color: accentColor }]}>{settings.passingScore}%</Text>
                  <TouchableOpacity
                    style={[styles.stepperBtn, { backgroundColor: isDark ? "#334155" : "#F5F5F4" }]}
                    onPress={() => handlePassingScoreChange(5)}
                  >
                    <Plus color={theme.text} size={14} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: borderColor }]} />

              <View style={styles.cardRow}>
                <View style={[styles.cardIcon, { backgroundColor: "#3B82F6" + "18" }]}>
                  <RotateCcw color="#3B82F6" size={18} />
                </View>
                <View style={styles.cardRowContent}>
                  <Text style={[styles.cardRowTitle, { color: theme.text }]}>Retry Allowed</Text>
                  <Text style={[styles.cardRowSub, { color: theme.muted }]}>Allow retries if quiz is failed</Text>
                </View>
                <Switch
                  value={settings.retryAllowed}
                  onValueChange={(v) => void updateSettings({ retryAllowed: v })}
                  trackColor={{ false: theme.border, true: accentColor + "60" }}
                  thumbColor={settings.retryAllowed ? accentColor : isDark ? "#64748B" : "#D6D3D1"}
                />
              </View>

              {settings.retryAllowed && (
                <>
                  <View style={[styles.divider, { backgroundColor: borderColor }]} />
                  <View style={styles.cardRow}>
                    <View style={[styles.cardIcon, { backgroundColor: "#F43F5E" + "18" }]}>
                      <Zap color="#F43F5E" size={18} />
                    </View>
                    <View style={styles.cardRowContent}>
                      <Text style={[styles.cardRowTitle, { color: theme.text }]}>Max Retries</Text>
                      <Text style={[styles.cardRowSub, { color: theme.muted }]}>Attempts before temp unlock</Text>
                    </View>
                    <View style={styles.stepper}>
                      <TouchableOpacity
                        style={[styles.stepperBtn, { backgroundColor: isDark ? "#334155" : "#F5F5F4" }]}
                        onPress={() => handleMaxRetriesChange(-1)}
                      >
                        <Minus color={theme.text} size={14} />
                      </TouchableOpacity>
                      <Text style={[styles.stepperValue, { color: accentColor }]}>{settings.maxRetries}</Text>
                      <TouchableOpacity
                        style={[styles.stepperBtn, { backgroundColor: isDark ? "#334155" : "#F5F5F4" }]}
                        onPress={() => handleMaxRetriesChange(1)}
                      >
                        <Plus color={theme.text} size={14} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              )}
            </View>

            <Text style={[styles.sectionTitle, { color: theme.muted }]}>TIMING</Text>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
              <View style={styles.cardRow}>
                <View style={[styles.cardIcon, { backgroundColor: "#06B6D4" + "18" }]}>
                  <Clock color="#06B6D4" size={18} />
                </View>
                <View style={styles.cardRowContent}>
                  <Text style={[styles.cardRowTitle, { color: theme.text }]}>Grace Period</Text>
                  <Text style={[styles.cardRowSub, { color: theme.muted }]}>Delay before lock fully applies</Text>
                </View>
              </View>
              <View style={[styles.optionChips, { borderTopColor: borderColor }]}>
                {GRACE_OPTIONS.map(mins => (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      styles.optionChip,
                      {
                        backgroundColor: settings.gracePeriodMinutes === mins ? accentColor + "18" : isDark ? "#334155" : "#F5F5F4",
                        borderColor: settings.gracePeriodMinutes === mins ? accentColor + "50" : "transparent",
                      },
                    ]}
                    onPress={() => void updateSettings({ gracePeriodMinutes: mins })}
                  >
                    <Text style={[
                      styles.optionChipText,
                      { color: settings.gracePeriodMinutes === mins ? accentColor : theme.text },
                    ]}>
                      {mins === 0 ? "None" : `${mins}m`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={[styles.divider, { backgroundColor: borderColor }]} />

              <View style={styles.cardRow}>
                <View style={[styles.cardIcon, { backgroundColor: "#F97316" + "18" }]}>
                  <Bell color="#F97316" size={18} />
                </View>
                <View style={styles.cardRowContent}>
                  <Text style={[styles.cardRowTitle, { color: theme.text }]}>Unlock Duration</Text>
                  <Text style={[styles.cardRowSub, { color: theme.muted }]}>Temp unlock if all retries used</Text>
                </View>
              </View>
              <View style={[styles.optionChips, { borderTopColor: borderColor }]}>
                {UNLOCK_DURATIONS.map(mins => (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      styles.optionChip,
                      {
                        backgroundColor: settings.unlockDurationMinutes === mins ? accentColor + "18" : isDark ? "#334155" : "#F5F5F4",
                        borderColor: settings.unlockDurationMinutes === mins ? accentColor + "50" : "transparent",
                      },
                    ]}
                    onPress={() => void updateSettings({ unlockDurationMinutes: mins })}
                  >
                    <Text style={[
                      styles.optionChipText,
                      { color: settings.unlockDurationMinutes === mins ? accentColor : theme.text },
                    ]}>
                      {mins}m
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <Text style={[styles.sectionTitle, { color: theme.muted }]}>TRACKING STATS</Text>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
              <View style={styles.statsGrid}>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: accentColor }]}>{stats.total}</Text>
                  <Text style={[styles.statLabel, { color: theme.muted }]}>Total Events</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#10B981" }]}>{stats.passed}</Text>
                  <Text style={[styles.statLabel, { color: theme.muted }]}>Passed</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#EF4444" }]}>{stats.failed}</Text>
                  <Text style={[styles.statLabel, { color: theme.muted }]}>Failed</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#8B5CF6" }]}>{stats.notificationOpened}</Text>
                  <Text style={[styles.statLabel, { color: theme.muted }]}>Opened</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#F97316" }]}>{stats.missed}</Text>
                  <Text style={[styles.statLabel, { color: theme.muted }]}>Missed</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#06B6D4" }]}>{stats.completed}</Text>
                  <Text style={[styles.statLabel, { color: theme.muted }]}>Completed</Text>
                </View>
              </View>
            </View>

            <View style={[styles.infoCard, { backgroundColor: cardBg, borderColor }]}>
              <View style={[styles.cardIcon, { backgroundColor: "#3B82F6" + "18" }]}>
                <Gamepad2 color="#3B82F6" size={18} />
              </View>
              <View style={styles.infoContent}>
                <Text style={[styles.infoTitle, { color: theme.text }]}>How It Works</Text>
                <Text style={[styles.infoText, { color: theme.muted }]}>
                  Focus Lock activates only when a scheduled quiz notification fires. At that moment, selected apps become restricted. Complete the quiz with the passing score to unlock. On iOS, this uses Screen Time-style restrictions. On Android, app usage restrictions are applied.
                </Text>
              </View>
            </View>

            <View style={[styles.infoCard, { backgroundColor: cardBg, borderColor }]}>
              <View style={[styles.cardIcon, { backgroundColor: accentColor + "18" }]}>
                <BarChart3 color={accentColor} size={18} />
              </View>
              <View style={styles.infoContent}>
                <Text style={[styles.infoTitle, { color: theme.text }]}>Subscription Limits</Text>
                <Text style={[styles.infoText, { color: theme.muted }]}>
                  {subscription.tier === "pro"
                    ? "Pro: Up to 10 questions per quiz session."
                    : "Starter: Up to 7 questions per quiz session. Upgrade to Pro for 10."}
                </Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 8,
  },
  heroCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    overflow: "hidden" as const,
    alignItems: "center",
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: "900" as const,
    textAlign: "center" as const,
  },
  heroDesc: {
    fontSize: 13,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    marginTop: 6,
    lineHeight: 19,
    maxWidth: 300,
  },
  toggleRow: {
    flexDirection: "row" as const,
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  toggleInfo: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 10,
  },
  toggleLabel: {
    fontSize: 16,
    fontWeight: "700" as const,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700" as const,
    letterSpacing: 1,
    marginTop: 16,
    marginBottom: 4,
    marginLeft: 4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden" as const,
  },
  cardRow: {
    flexDirection: "row" as const,
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardRowContent: {
    flex: 1,
  },
  cardRowTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  cardRowSub: {
    fontSize: 12,
    fontWeight: "500" as const,
    marginTop: 1,
  },
  divider: {
    height: 1,
    marginHorizontal: 14,
  },
  stepper: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 8,
  },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperValue: {
    fontSize: 16,
    fontWeight: "900" as const,
    minWidth: 40,
    textAlign: "center" as const,
  },
  appGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    padding: 14,
    borderTopWidth: 1,
  },
  appChip: {
    flexDirection: "row" as const,
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  appChipText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  optionChips: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    padding: 14,
    borderTopWidth: 1,
  },
  optionChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  optionChipText: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  statsGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    padding: 14,
  },
  statItem: {
    width: "33.33%",
    alignItems: "center",
    paddingVertical: 10,
  },
  statValue: {
    fontSize: 24,
    fontWeight: "900" as const,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    marginTop: 2,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  infoCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: "row" as const,
    gap: 12,
    marginTop: 4,
  },
  infoContent: {
    flex: 1,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: "700" as const,
    marginBottom: 4,
  },
  infoText: {
    fontSize: 13,
    fontWeight: "500" as const,
    lineHeight: 19,
  },
  proGateCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 28,
    overflow: "hidden" as const,
    alignItems: "center" as const,
  },
  proGateIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 16,
  },
  proGateTitle: {
    fontSize: 22,
    fontWeight: "900" as const,
    textAlign: "center" as const,
    marginBottom: 8,
  },
  proGateDesc: {
    fontSize: 14,
    fontWeight: "500" as const,
    textAlign: "center" as const,
    lineHeight: 21,
    maxWidth: 300,
    marginBottom: 20,
  },
  proGateBtn: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 14,
  },
  proGateBtnText: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: "#0F172A",
  },
});
