import React, { useEffect, useRef, useMemo, useState, useCallback } from "react";
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Swords, Trophy, Filter } from "lucide-react-native";
import { useTheme } from "@/providers/ThemeProvider";
import { useBattle } from "@/providers/BattleProvider";
import type { BattleRow } from "@/lib/battleQueries";

type DifficultyFilter = "all" | "easy" | "medium" | "hard";

const ITEM_WIDTH = 280;
const ITEM_MARGIN = 12;
const SCROLL_SPEED = 30;

export default React.memo(function BattleMarquee() {
  const { theme, mode } = useTheme();
  const { recentBattles, isPro } = useBattle();
  const scrollX = useRef(new Animated.Value(0)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const [filter, setFilter] = useState<DifficultyFilter>("all");

  const filteredBattles = useMemo(() => {
    if (filter === "all") return recentBattles;
    return recentBattles.filter((b) => b.difficulty === filter);
  }, [recentBattles, filter]);

  const totalWidth = useMemo(
    () => filteredBattles.length * (ITEM_WIDTH + ITEM_MARGIN),
    [filteredBattles.length],
  );

  const startAnimation = useCallback(() => {
    if (filteredBattles.length === 0 || totalWidth === 0) return;
    animRef.current?.stop();
    scrollX.setValue(0);
    const duration = (totalWidth / SCROLL_SPEED) * 1000;
    const anim = Animated.loop(
      Animated.timing(scrollX, {
        toValue: -totalWidth,
        duration,
        useNativeDriver: true,
      }),
    );
    animRef.current = anim;
    anim.start();
  }, [filteredBattles.length, totalWidth, scrollX]);

  useEffect(() => {
    startAnimation();
    return () => {
      animRef.current?.stop();
    };
  }, [startAnimation]);

  const cycleFilter = useCallback(() => {
    setFilter((prev) => {
      const order: DifficultyFilter[] = ["all", "easy", "medium", "hard"];
      const idx = order.indexOf(prev);
      return order[(idx + 1) % order.length];
    });
  }, []);

  if (!isPro || recentBattles.length === 0) return null;

  const getDifficultyColor = (diff: string) => {
    switch (diff) {
      case "easy": return theme.success;
      case "medium": return theme.warning;
      case "hard": return theme.danger;
      default: return theme.muted;
    }
  };

  const filterLabel = filter === "all" ? "All" : filter.charAt(0).toUpperCase() + filter.slice(1);

  const doubled = [...filteredBattles, ...filteredBattles];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Swords color={theme.accent} size={14} />
          <Text style={[styles.headerLabel, { color: theme.accent }]}>LIVE BATTLES</Text>
        </View>
        <TouchableOpacity
          onPress={cycleFilter}
          style={[styles.filterBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          activeOpacity={0.7}
        >
          <Filter color={theme.muted} size={12} />
          <Text style={[styles.filterText, { color: theme.muted }]}>{filterLabel}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.marqueeContainer}>
        <Animated.View
          style={[
            styles.marqueeInner,
            { transform: [{ translateX: scrollX }] },
          ]}
        >
          {doubled.map((battle, idx) => (
            <BattleCard
              key={`${battle.id}-${idx}`}
              battle={battle}
              getDifficultyColor={getDifficultyColor}
              theme={theme}
              mode={mode}
            />
          ))}
        </Animated.View>
      </View>
    </View>
  );
});

const BattleCard = React.memo(function BattleCard({
  battle,
  getDifficultyColor,
  theme,
  mode,
}: {
  battle: BattleRow;
  getDifficultyColor: (d: string) => string;
  theme: Record<string, string>;
  mode: string;
}) {
  const diffColor = getDifficultyColor(battle.difficulty);
  const cardBg = mode === "dark" ? "rgba(30, 41, 59, 0.9)" : "rgba(255, 255, 255, 0.95)";

  return (
    <View style={[styles.card, { backgroundColor: cardBg, borderColor: diffColor + "30" }]}>
      <View style={styles.cardTop}>
        <View style={[styles.diffBadge, { backgroundColor: diffColor + "20" }]}>
          <Text style={[styles.diffText, { color: diffColor }]}>
            {battle.difficulty.toUpperCase()}
          </Text>
        </View>
        <Trophy color={theme.accent} size={14} />
      </View>
      <Text style={[styles.quizTitle, { color: theme.text }]} numberOfLines={1}>
        {battle.quiz_title}
      </Text>
      <View style={styles.cardBottom}>
        <Text style={[styles.winnerText, { color: theme.success }]} numberOfLines={1}>
          {battle.winner_display_name ? `🏆 ${battle.winner_display_name}` : "Battle Complete"}
        </Text>
        <Text style={[styles.vsText, { color: theme.muted }]}>
          vs {battle.creator_display_name ?? "..."}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 1,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  marqueeContainer: {
    height: 80,
    overflow: "hidden",
  },
  marqueeInner: {
    flexDirection: "row",
    alignItems: "center",
    height: 80,
  },
  card: {
    width: ITEM_WIDTH,
    marginRight: ITEM_MARGIN,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    justifyContent: "space-between",
    height: 74,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  diffBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  diffText: {
    fontSize: 9,
    fontWeight: "800" as const,
    letterSpacing: 0.5,
  },
  quizTitle: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  cardBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  winnerText: {
    fontSize: 11,
    fontWeight: "700" as const,
    flex: 1,
  },
  vsText: {
    fontSize: 10,
    fontWeight: "500" as const,
    marginLeft: 6,
  },
});
