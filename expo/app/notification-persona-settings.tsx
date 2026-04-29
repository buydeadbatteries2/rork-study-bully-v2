import { Stack, router } from "expo-router";
import {
  Bell,
  BellRing,
  Crown,
  Lock,
  Sparkles,
  Zap,
  Shield,
  Flame,
  Eye,
  MessageSquare,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/providers/ThemeProvider";
import { useRevenueCat } from "@/providers/RevenueCatProvider";
import { REVENUECAT_ENTITLEMENTS, type AppTheme } from "@/constants/colors";
import {
  fetchNotificationPreference,
  upsertNotificationPreference,
  type PersonaType,
} from "@/lib/notificationPreferences";

type ThemeColors = AppTheme["colors"];

type PersonaId = "chill" | "sneaky" | "savage" | "coach" | "triple_og" | "sassy" | "diva";

interface Persona {
  id: PersonaId;
  name: string;
  subtitle: string;
  description: string;
  image: string;
  color: string;
  colorLight: string;
  icon: typeof Bell;
  sampleNotification: string;
}

const PERSONAS: Persona[] = [
  {
    id: "chill",
    name: "Chill Bully",
    subtitle: "Calm & Low-Pressure",
    description: "Gentle nudges that keep you on track without the stress. Perfect for when you need a calm reminder.",
    image: "https://r2-pub.rork.com/attachments/n3t5tx8ec9ol4r61fh2li",
    color: "#3B82F6",
    colorLight: "#DBEAFE",
    icon: Shield,
    sampleNotification: "Hey, no rush... but your quiz is waiting whenever you're ready. 😌",
  },
  {
    id: "sneaky",
    name: "Sneaky Bully",
    subtitle: "Sarcastic & Playful",
    description: "Witty, sarcastic pokes that make you laugh while getting you to study. Mischief managed.",
    image: "https://r2-pub.rork.com/attachments/zhrhcdkr9ngypdxwkkyyc",
    color: "#8B5CF6",
    colorLight: "#EDE9FE",
    icon: Eye,
    sampleNotification: "Oh, you thought I forgot about your quiz? That's cute. 😏",
  },
  {
    id: "savage",
    name: "Savage Bully",
    subtitle: "Intense & Demanding",
    description: "No sugarcoating here. Hard-hitting reminders for those who thrive under pressure.",
    image: "https://r2-pub.rork.com/attachments/adnnkr65xe7rx1hnwx2fi",
    color: "#EF4444",
    colorLight: "#FEE2E2",
    icon: Flame,
    sampleNotification: "Your quiz score won't improve itself. Get in there NOW! 🔥",
  },
  {
    id: "coach",
    name: "Coach Bully",
    subtitle: "Confident & Motivational",
    description: "Your personal hype-person. Confident boosts and motivational fire to keep you crushing it.",
    image: "https://r2-pub.rork.com/attachments/tef81uv1zieewo6tszqzd",
    color: "#10B981",
    colorLight: "#D1FAE5",
    icon: Zap,
    sampleNotification: "Champion! Time to show that quiz who's boss. You've got this! 💪",
  },
  {
    id: "triple_og",
    name: "Triple OG",
    subtitle: "Bossed-Up & Direct",
    description: "Veteran swagger, cool pressure, and straight-to-business reminders that expect you to show up and finish strong.",
    image: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/gkm6wgx3ltyyu3dz8i0pz.png",
    color: "#D9480F",
    colorLight: "#FFF1E8",
    icon: MessageSquare,
    sampleNotification: "Triple OG checking in. Handle your business.",
  },
  {
    id: "sassy",
    name: "Sassy",
    subtitle: "Stylish & Sharp-Tongued",
    description: "Playful shade, glam confidence, and a perfectly timed side-eye to push you back into study mode.",
    image: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/s1m3c7520n9yme8de3a83.png",
    color: "#D63384",
    colorLight: "#FFF0F6",
    icon: Sparkles,
    sampleNotification: "Bestie, the quiz is not going to take itself.",
  },
  {
    id: "diva",
    name: "Diva",
    subtitle: "Glamorous & Commanding",
    description: "Pearls, plush fur, boxing gloves, and main-character pressure that makes every quiz feel like center stage.",
    image: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/n964o516f4slhg9uihr7u.png",
    color: "#8E24AA",
    colorLight: "#F7E8FF",
    icon: Crown,
    sampleNotification: "Gloves up, gorgeous. Time to fight for that grade.",
  },
];

function PersonaCard({
  persona,
  isSelected,
  onSelect,
  theme,
}: {
  persona: Persona;
  isSelected: boolean;
  onSelect: () => void;
  theme: ThemeColors;
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = useCallback(() => {
    Animated.spring(scaleAnim, {
      toValue: 0.96,
      useNativeDriver: true,
    }).start();
  }, [scaleAnim]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 3,
      tension: 100,
      useNativeDriver: true,
    }).start();
  }, [scaleAnim]);

  const handlePress = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelect();
  }, [onSelect]);

  const IconComponent = persona.icon;

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <Pressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.card,
          {
            backgroundColor: theme.card,
            borderColor: isSelected ? persona.color : theme.border,
            borderWidth: isSelected ? 2.5 : 1,
            shadowColor: isSelected ? persona.color : theme.shadow,
            shadowOpacity: isSelected ? 0.25 : 0.08,
          },
        ]}
        testID={`persona-card-${persona.id}`}
      >
        {isSelected && (
          <View style={[styles.selectedBadge, { backgroundColor: persona.color }]}>
            <Sparkles size={11} color="#FFF" />
            <Text style={styles.selectedBadgeText}>ACTIVE</Text>
          </View>
        )}

        <View style={styles.cardContent}>
          <View style={[styles.avatarContainer, { backgroundColor: persona.colorLight }]}>
            <Image
              source={{ uri: persona.image }}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          </View>

          <View style={styles.cardInfo}>
            <View style={styles.cardHeader}>
              <Text style={[styles.personaName, { color: theme.text }]}>
                {persona.name}
              </Text>
              <View style={[styles.subtitleBadge, { backgroundColor: persona.colorLight }]}>
                <IconComponent size={11} color={persona.color} />
                <Text style={[styles.subtitleText, { color: persona.color }]}>
                  {persona.subtitle}
                </Text>
              </View>
            </View>
            <Text
              style={[styles.personaDescription, { color: theme.muted }]}
              numberOfLines={2}
            >
              {persona.description}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.radioOuter,
            {
              borderColor: isSelected ? persona.color : theme.border,
            },
          ]}
        >
          {isSelected && (
            <View style={[styles.radioInner, { backgroundColor: persona.color }]} />
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}

function NotificationPreview({
  persona,
  theme,
  mode,
}: {
  persona: Persona;
  theme: ThemeColors;
  mode: string;
}) {
  return (
    <View style={styles.previewSection}>
      <View style={styles.sectionHeaderRow}>
        <BellRing size={18} color={persona.color} />
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Notification Preview
        </Text>
      </View>

      <View
        style={[
          styles.notificationCard,
          {
            backgroundColor: mode === "dark" ? "#1A2332" : "#FFF",
            borderColor: theme.border,
            shadowColor: persona.color,
          },
        ]}
      >
        <View style={[styles.notifAccent, { backgroundColor: persona.color }]} />
        <View style={styles.notifContent}>
          <View style={styles.notifHeader}>
            <View style={[styles.notifIconBg, { backgroundColor: persona.colorLight }]}>
              <Image
                source={{ uri: persona.image }}
                style={styles.notifAvatar}
                resizeMode="cover"
              />
            </View>
            <View style={styles.notifHeaderText}>
              <Text style={[styles.notifAppName, { color: persona.color }]}>
                Study Bully
              </Text>
              <Text style={[styles.notifTime, { color: theme.muted }]}>
                now
              </Text>
            </View>
          </View>
          <Text style={[styles.notifTitle, { color: theme.text }]}>
            {persona.name} says...
          </Text>
          <Text style={[styles.notifBody, { color: theme.text2 }]}>
            {persona.sampleNotification}
          </Text>
        </View>
      </View>
    </View>
  );
}

function LockedView({ theme, mode }: { theme: ThemeColors; mode: string }) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = useCallback(() => {
    Animated.spring(scaleAnim, { toValue: 0.96, useNativeDriver: true }).start();
  }, [scaleAnim]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scaleAnim, { toValue: 1, friction: 3, tension: 100, useNativeDriver: true }).start();
  }, [scaleAnim]);

  const handleUpgrade = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/(auth)/subscription-gate");
  }, []);

  return (
    <View style={[styles.lockedContainer, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ title: "Notification Persona", headerShown: true }} />
      <View style={styles.lockedContent}>
        <View style={[styles.lockedIconCircle, { backgroundColor: mode === "dark" ? "#2D1B69" : "#F3E8FF" }]}>
          <Lock size={48} color="#8B5CF6" />
        </View>
        <Text style={[styles.lockedTitle, { color: theme.text }]}>
          Pro Feature
        </Text>
        <Text style={[styles.lockedSubtitle, { color: theme.muted }]}>
          Customize your notification persona to make study reminders fun and personal.
        </Text>

        <View style={styles.lockedFeatures}>
          {["Choose from 7 unique bully personas", "Personalized notification tone", "Fun, engaging study reminders"].map((feature, i) => (
            <View key={i} style={styles.lockedFeatureRow}>
              <View style={[styles.lockedFeatureDot, { backgroundColor: "#8B5CF6" }]} />
              <Text style={[styles.lockedFeatureText, { color: theme.text2 }]}>
                {feature}
              </Text>
            </View>
          ))}
        </View>

        <Animated.View style={{ transform: [{ scale: scaleAnim }], width: "100%" as const }}>
          <Pressable
            onPress={handleUpgrade}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            style={styles.upgradeButton}
            testID="upgrade-button"
          >
            <Crown size={20} color="#FFF" />
            <Text style={styles.upgradeButtonText}>Upgrade to Pro</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

export default function NotificationPersonaSettings() {
  const { theme, mode } = useTheme();
  const { hasEntitlement } = useRevenueCat();
  const insets = useSafeAreaInsets();

  const isPro = hasEntitlement(REVENUECAT_ENTITLEMENTS.pro);

  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<PersonaId>("coach");
  const [saved, setSaved] = useState<boolean>(false);
  const [hasLoadedInitial, setHasLoadedInitial] = useState<boolean>(false);
  const saveAnim = useRef(new Animated.Value(0)).current;

  const prefQuery = useQuery({
    queryKey: ["notification-preference"],
    queryFn: fetchNotificationPreference,
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (prefQuery.data && !hasLoadedInitial) {
      const persona = prefQuery.data.persona as PersonaId;
      if (["chill", "sneaky", "savage", "coach", "triple_og", "sassy"].includes(persona)) {
        setSelectedId(persona);
        console.log("[PersonaSettings] Loaded persona from Supabase:", persona);
      }
      setHasLoadedInitial(true);
    } else if (prefQuery.isSuccess && !prefQuery.data && !hasLoadedInitial) {
      setSelectedId("coach");
      console.log("[PersonaSettings] No saved preference, defaulting to coach");
      setHasLoadedInitial(true);
    }
  }, [prefQuery.data, prefQuery.isSuccess, hasLoadedInitial]);

  const saveMutation = useMutation({
    mutationFn: (persona: PersonaType) => upsertNotificationPreference(persona),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notification-preference"] });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSaved(true);
      console.log("[PersonaSettings] Saved persona to Supabase:", selectedId);

      Animated.sequence([
        Animated.timing(saveAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.delay(1500),
        Animated.timing(saveAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
      ]).start(() => setSaved(false));
    },
    onError: (error) => {
      console.log("[PersonaSettings] Error saving persona:", error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    },
  });

  const selectedPersona = useMemo(
    () => PERSONAS.find((p) => p.id === selectedId) ?? PERSONAS[3],
    [selectedId],
  );

  const handleSave = useCallback(() => {
    saveMutation.mutate(selectedId);
  }, [selectedId, saveMutation]);

  const saveButtonScale = useRef(new Animated.Value(1)).current;

  const handleSavePressIn = useCallback(() => {
    Animated.spring(saveButtonScale, { toValue: 0.95, useNativeDriver: true }).start();
  }, [saveButtonScale]);

  const handleSavePressOut = useCallback(() => {
    Animated.spring(saveButtonScale, { toValue: 1, friction: 3, tension: 100, useNativeDriver: true }).start();
  }, [saveButtonScale]);

  if (!isPro) {
    return <LockedView theme={theme} mode={mode} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          title: "Notification Persona",
          headerShown: true,
          headerStyle: { backgroundColor: theme.background },
          headerTintColor: theme.text,
          headerTitleStyle: { fontWeight: "700" as const },
        }}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroSection}>
          <View style={[styles.heroBadge, { backgroundColor: selectedPersona.colorLight }]}>
            <MessageSquare size={14} color={selectedPersona.color} />
            <Text style={[styles.heroBadgeText, { color: selectedPersona.color }]}>
              Quiz Reminders
            </Text>
          </View>
          <Text style={[styles.heroTitle, { color: theme.text }]}>
            Pick Your Bully
          </Text>
          <Text style={[styles.heroSubtitle, { color: theme.muted }]}>
            Choose a persona to deliver your quiz reminders with style
          </Text>
        </View>

        <View style={styles.cardsContainer}>
          {PERSONAS.map((persona) => (
            <PersonaCard
              key={persona.id}
              persona={persona}
              isSelected={selectedId === persona.id}
              onSelect={() => setSelectedId(persona.id)}
              theme={theme}
            />
          ))}
        </View>

        <NotificationPreview persona={selectedPersona} theme={theme} mode={mode} />
      </ScrollView>

      <View
        style={[
          styles.saveBarOuter,
          {
            paddingBottom: insets.bottom + 12,
            backgroundColor: theme.background,
            borderTopColor: theme.border,
          },
        ]}
      >
        <Animated.View style={{ transform: [{ scale: saveButtonScale }], width: "100%" as const }}>
          <Pressable
            onPress={handleSave}
            onPressIn={handleSavePressIn}
            onPressOut={handleSavePressOut}
            disabled={saveMutation.isPending}
            style={[styles.saveButton, { backgroundColor: selectedPersona.color, opacity: saveMutation.isPending ? 0.7 : 1 }]}
            testID="save-persona-button"
          >
            {saved ? (
              <>
                <Sparkles size={20} color="#FFF" />
                <Text style={styles.saveButtonText}>Saved!</Text>
              </>
            ) : saveMutation.isPending ? (
              <>
                <Text style={styles.saveButtonText}>Saving...</Text>
              </>
            ) : (
              <>
                <Bell size={20} color="#FFF" />
                <Text style={styles.saveButtonText}>Save Persona</Text>
              </>
            )}
          </Pressable>
        </Animated.View>
      </View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.savedToast,
          {
            opacity: saveAnim,
            transform: [
              {
                translateY: saveAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-20, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={[styles.toastInner, { backgroundColor: selectedPersona.color }]}>
          <Sparkles size={16} color="#FFF" />
          <Text style={styles.toastText}>
            {selectedPersona.name} is now your reminder buddy!
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  heroSection: {
    alignItems: "center" as const,
    marginBottom: 24,
    paddingTop: 4,
  },
  heroBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 12,
  },
  heroBadgeText: {
    fontSize: 13,
    fontWeight: "600" as const,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: "800" as const,
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  heroSubtitle: {
    fontSize: 15,
    textAlign: "center" as const,
    lineHeight: 21,
    maxWidth: 280,
  },
  cardsContainer: {
    gap: 12,
    marginBottom: 28,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 3,
    position: "relative" as const,
  },
  selectedBadge: {
    position: "absolute" as const,
    top: -1,
    right: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    zIndex: 2,
  },
  selectedBadgeText: {
    color: "#FFF",
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.5,
  },
  cardContent: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
  },
  avatarContainer: {
    width: 64,
    height: 64,
    borderRadius: 16,
    overflow: "hidden" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  avatarImage: {
    width: 64,
    height: 64,
    borderRadius: 16,
  },
  cardInfo: {
    flex: 1,
    gap: 4,
  },
  cardHeader: {
    gap: 6,
  },
  personaName: {
    fontSize: 17,
    fontWeight: "700" as const,
  },
  subtitleBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    alignSelf: "flex-start" as const,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  subtitleText: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  personaDescription: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  radioOuter: {
    position: "absolute" as const,
    right: 16,
    top: "50%" as const,
    marginTop: -11,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  previewSection: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700" as const,
  },
  notificationCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden" as const,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 4,
  },
  notifAccent: {
    height: 4,
    width: "100%" as const,
  },
  notifContent: {
    padding: 16,
    gap: 8,
  },
  notifHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  notifIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    overflow: "hidden" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  notifAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  notifHeaderText: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  notifAppName: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  notifTime: {
    fontSize: 12,
  },
  notifTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  notifBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  saveBarOuter: {
    position: "absolute" as const,
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  saveButton: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    paddingVertical: 16,
    borderRadius: 14,
  },
  saveButtonText: {
    color: "#FFF",
    fontSize: 17,
    fontWeight: "700" as const,
  },
  savedToast: {
    position: "absolute" as const,
    top: 100,
    left: 20,
    right: 20,
    alignItems: "center" as const,
    zIndex: 100,
  },
  toastInner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  toastText: {
    color: "#FFF",
    fontSize: 14,
    fontWeight: "600" as const,
  },
  lockedContainer: {
    flex: 1,
  },
  lockedContent: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 32,
  },
  lockedIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 24,
  },
  lockedTitle: {
    fontSize: 26,
    fontWeight: "800" as const,
    marginBottom: 10,
  },
  lockedSubtitle: {
    fontSize: 15,
    textAlign: "center" as const,
    lineHeight: 22,
    marginBottom: 28,
    maxWidth: 300,
  },
  lockedFeatures: {
    gap: 14,
    marginBottom: 36,
    alignSelf: "stretch" as const,
  },
  lockedFeatureRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  lockedFeatureDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  lockedFeatureText: {
    fontSize: 15,
    flex: 1,
  },
  upgradeButton: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    backgroundColor: "#8B5CF6",
    paddingVertical: 16,
    borderRadius: 14,
  },
  upgradeButtonText: {
    color: "#FFF",
    fontSize: 17,
    fontWeight: "700" as const,
  },
});
