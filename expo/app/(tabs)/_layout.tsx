import React from "react";
import { Tabs } from "expo-router";
import { BlurView } from "expo-blur";
import { Platform, StyleSheet, View } from "react-native";
import { GraduationCap, House, Sparkles, Swords, UserRound } from "lucide-react-native";

import { useTheme } from "@/providers/ThemeProvider";
import { useButtonSound } from "@/hooks/useButtonSound";

export default function TabLayout() {
  const { theme, mode, editionColors } = useTheme();
  const { playNavigate } = useButtonSound();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: editionColors?.primary ?? theme?.tint ?? "#8B5CF6",
        tabBarInactiveTintColor: theme?.muted ?? "#78716C",
        tabBarShowLabel: true,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600" as const,
          marginTop: -2,
        },
        tabBarStyle: {
          position: "absolute" as const,
          backgroundColor: Platform.OS === "ios" 
            ? "transparent" 
            : (mode === "dark" ? "rgba(15, 23, 42, 0.95)" : "rgba(255, 255, 255, 0.95)"),
          borderTopWidth: 0,
          elevation: 0,
          shadowColor: theme?.shadow ?? "rgba(0,0,0,0.1)",
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.1,
          shadowRadius: 12,
        },
        tabBarBackground: () =>
          Platform.OS === "ios" ? (
            <BlurView
              intensity={80}
              tint={mode === "dark" ? "dark" : "light"}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, { 
              backgroundColor: mode === "dark" ? "rgba(15, 23, 42, 0.95)" : "rgba(255, 255, 255, 0.95)" 
            }]} />
          ),
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <House color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
        listeners={{ tabPress: () => { playNavigate(); } }}
      />
      <Tabs.Screen
        name="battles"
        options={{
          title: "Battles",
          tabBarIcon: ({ color, focused }) => (
            <Swords color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
        listeners={{ tabPress: () => { playNavigate(); } }}
      />
      <Tabs.Screen
        name="capture"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="quizzes"
        options={{
          title: "Quizzes",
          tabBarIcon: ({ color, focused }) => (
            <Sparkles color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
        listeners={{ tabPress: () => { playNavigate(); } }}
      />
      <Tabs.Screen
        name="counselor"
        options={{
          title: "Counselor",
          tabBarIcon: ({ color, focused }) => (
            <GraduationCap color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
        listeners={{ tabPress: () => { playNavigate(); } }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, focused }) => (
            <UserRound color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
        listeners={{ tabPress: () => { playNavigate(); } }}
      />
    </Tabs>
  );
}
