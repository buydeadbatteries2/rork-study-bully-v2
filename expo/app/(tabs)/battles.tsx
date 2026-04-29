import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Swords } from "lucide-react-native";

import HomeSparringSection from "@/components/HomeSparringSection";
import { useTheme } from "@/providers/ThemeProvider";

export default function BattlesScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]} testID="battlesRoot">
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: 120 },
        ]}
        showsVerticalScrollIndicator={false}
        testID="battlesScroll"
      >
        <View style={styles.header}>
          <View style={[styles.iconBg, { backgroundColor: (theme.danger ?? "#EF4444") + "18" }]}>
            <Swords color={theme.danger ?? "#EF4444"} size={22} />
          </View>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Battles</Text>
            <Text style={[styles.headerSubtitle, { color: theme.muted }]}>
              Sparring Partners & head-to-head quiz battles
            </Text>
          </View>
        </View>

        <HomeSparringSection />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    marginBottom: 20,
  },
  iconBg: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800" as const,
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 13,
    fontWeight: "500" as const,
    marginTop: 2,
  },
});
