import React from "react";
import { Image, Text, TouchableOpacity, View } from "react-native";
import { Camera } from "lucide-react-native";

import type { AppTheme } from "@/constants/colors";
import type { UserProfile } from "@/providers/AuthProvider";

type ProfileHeaderSectionProps = {
  user: UserProfile | null;
  theme: AppTheme["colors"];
  styles: Record<string, any>;
  onPickProfileImage: () => void;
};

/** Displays the user's profile identity summary at the top of Profile. */
export function ProfileHeaderSection({ user, theme, styles, onPickProfileImage }: ProfileHeaderSectionProps) {
  return (
    <View style={styles.profileHeader}>
      <TouchableOpacity
        style={[styles.avatarContainer]}
        onPress={onPickProfileImage}
        activeOpacity={0.8}
      >
        {user?.avatarUrl ? (
          <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} />
        ) : (
          <View style={[styles.avatarBg, { backgroundColor: theme.tint }]}> 
            <Text style={styles.avatarText}>{(user?.displayName?.[0] || "S").toUpperCase()}</Text>
          </View>
        )}
        <View style={[styles.cameraIconBg, { backgroundColor: theme.accent }]}> 
          <Camera color="#FFFFFF" size={14} />
        </View>
      </TouchableOpacity>
      <Text style={[styles.profileName, { color: theme.text }]}>{user?.displayName || "Student"}</Text>
      <Text style={[styles.profileEmail, { color: theme.muted }]}>{user?.email || "student@college.edu"}</Text>
      {!!user?.registeredVersion && (
        <View style={[styles.editionBadge, { backgroundColor: theme.accent + "20" }]}> 
          <Text style={[styles.editionBadgeText, { color: theme.accent }]}> 
            {user.registeredVersion === "school" ? "Teen Path" : user.registeredVersion === "adult" ? "Adult Path" : user.registeredVersion === "college" ? "College Edition" : "Careers Edition"}
          </Text>
        </View>
      )}
    </View>
  );
}
