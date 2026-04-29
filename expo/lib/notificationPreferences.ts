import { supabase } from "@/lib/supabase";

export type PersonaType = "chill" | "sneaky" | "savage" | "coach" | "triple_og" | "sassy" | "diva";

export interface NotificationPreference {
  id: string;
  user_id: string;
  persona: PersonaType;
  notifications_enabled: boolean;
  updated_at: string;
}

export async function fetchNotificationPreference(): Promise<NotificationPreference | null> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    console.log("[NotifPrefs] No authenticated user:", authError?.message);
    return null;
  }

  console.log("[NotifPrefs] Fetching preference for user:", user.id);

  const { data, error } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.log("[NotifPrefs] Error fetching preference:", error.message);
    throw new Error(error.message);
  }

  console.log("[NotifPrefs] Fetched preference:", data);
  return data as NotificationPreference | null;
}

export async function upsertNotificationPreference(
  persona: PersonaType,
  notificationsEnabled: boolean = true,
): Promise<NotificationPreference> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    console.log("[NotifPrefs] No authenticated user for upsert:", authError?.message);
    throw new Error("Not authenticated");
  }

  console.log("[NotifPrefs] Upserting preference for user:", user.id, "persona:", persona);

  const { data, error } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        user_id: user.id,
        persona,
        notifications_enabled: notificationsEnabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    )
    .select()
    .single();

  if (error) {
    console.log("[NotifPrefs] Error upserting preference:", error.message);
    throw new Error(error.message);
  }

  console.log("[NotifPrefs] Upserted preference:", data);
  return data as NotificationPreference;
}
