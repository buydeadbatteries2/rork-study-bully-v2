import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { LogOut, Trash2 } from "lucide-react-native";

import type { AppTheme } from "@/constants/colors";

type AccountActionsSectionProps = {
  theme: AppTheme["colors"];
  styles: Record<string, any>;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  onPlayTap: () => void;
};

/** Renders sign-out and self-service account deletion actions. */
export function AccountActionsSection({ theme, styles, onSignOut, onDeleteAccount, onPlayTap }: AccountActionsSectionProps) {
  return (
    <>
      <TouchableOpacity
        testID="profileSignOut"
        style={[styles.signOutBtn, { backgroundColor: theme.danger + "10", borderColor: theme.danger + "25" }]}
        onPress={() => { onPlayTap(); onSignOut(); }}
        activeOpacity={0.8}
      >
        <LogOut color={theme.danger} size={18} />
        <Text style={[styles.signOutText, { color: theme.danger }]}>Sign Out</Text>
      </TouchableOpacity>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.danger + "40", marginTop: 16 }]}> 
        <View style={styles.cardHeaderMain}>
          <View style={[styles.cardIconBg, { backgroundColor: theme.danger + "15" }]}> 
            <Trash2 color={theme.danger} size={18} />
          </View>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Account</Text>
        </View>
        <Text style={[styles.adDescription, { color: theme.muted, marginTop: 8 }]}> 
          Permanently delete your Study Bully account and all associated data.
        </Text>
        <TouchableOpacity
          testID="profileDeleteAccount"
          style={[styles.deleteAccountBtn, { backgroundColor: theme.danger, borderColor: theme.danger }]}
          onPress={() => { onPlayTap(); onDeleteAccount(); }}
          activeOpacity={0.85}
        >
          <Trash2 color="#FFFFFF" size={18} />
          <Text style={styles.deleteAccountBtnText}>Delete Account</Text>
        </TouchableOpacity>
        <Text style={[styles.deleteAccountSubtext, { color: theme.muted }]}> 
          Active Apple subscriptions must be managed separately in Apple ID Settings.
        </Text>
      </View>
    </>
  );
}
