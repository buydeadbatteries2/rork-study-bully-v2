import React, { memo, useCallback, useState, type ReactNode } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";

import type { AppTheme } from "@/constants/colors";

type CollapsibleCardProps = {
  title: string;
  icon: ReactNode;
  iconBgColor: string;
  theme: AppTheme["colors"];
  styles: Record<string, any>;
  testID?: string;
  toggleTestID?: string;
  initialCollapsed?: boolean;
  onToggleSound?: () => void;
  /** Lazily-built content. Only invoked while the card is expanded, so hidden
   * content is never rendered and toggling re-renders only this card. */
  children: () => ReactNode;
};

/**
 * Self-contained accordion card that owns its collapsed state.
 *
 * Keeping the open/closed state local means tapping the header re-renders only
 * this card — never the parent Profile screen and its heavy modals — which is
 * what keeps dropdowns opening instantly.
 */
function CollapsibleCardComponent({
  title,
  icon,
  iconBgColor,
  theme,
  styles,
  testID,
  toggleTestID,
  initialCollapsed = true,
  onToggleSound,
  children,
}: CollapsibleCardProps) {
  const [collapsed, setCollapsed] = useState<boolean>(initialCollapsed);

  const handleToggle = useCallback(() => {
    onToggleSound?.();
    setCollapsed((prev) => !prev);
  }, [onToggleSound]);

  return (
    <View
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      testID={testID}
    >
      <TouchableOpacity
        testID={toggleTestID}
        style={styles.cardHeaderToggle}
        onPress={handleToggle}
        activeOpacity={0.8}
      >
        <View style={styles.cardHeaderMain}>
          <View style={[styles.cardIconBg, { backgroundColor: iconBgColor }]}>{icon}</View>
          <Text style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
        </View>
        {collapsed ? (
          <ChevronDown color={theme.muted} size={20} />
        ) : (
          <ChevronUp color={theme.muted} size={20} />
        )}
      </TouchableOpacity>

      {!collapsed && children()}
    </View>
  );
}

export const CollapsibleCard = memo(CollapsibleCardComponent);
CollapsibleCard.displayName = "CollapsibleCard";
