import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { ChevronRight, FileText, Lock } from "lucide-react-native";

import type { AppTheme } from "@/constants/colors";

type LegalLinksSectionProps = {
  theme: AppTheme["colors"];
  styles: Record<string, any>;
  onShowTerms: () => void;
  onShowPrivacy: () => void;
};

/** Renders the legal document links shown in Profile settings. */
export function LegalLinksSection({ theme, styles, onShowTerms, onShowPrivacy }: LegalLinksSectionProps) {
  return (
    <>
      <TouchableOpacity
        testID="profileTos"
        style={[styles.settingRow, { borderBottomColor: theme.border }]}
        onPress={onShowTerms}
        activeOpacity={0.7}
      >
        <View style={styles.settingLeft}>
          <FileText color={theme.tint} size={20} />
          <Text style={[styles.settingText, { color: theme.text }]}>Terms of Service</Text>
        </View>
        <ChevronRight color={theme.muted} size={20} />
      </TouchableOpacity>

      <TouchableOpacity
        testID="profilePrivacy"
        style={[styles.settingRow, { borderBottomWidth: 0 }]}
        onPress={onShowPrivacy}
        activeOpacity={0.7}
      >
        <View style={styles.settingLeft}>
          <Lock color={theme.tint} size={20} />
          <Text style={[styles.settingText, { color: theme.text }]}>Privacy Policy</Text>
        </View>
        <ChevronRight color={theme.muted} size={20} />
      </TouchableOpacity>
    </>
  );
}
