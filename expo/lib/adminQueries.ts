import { syncBannerAdStatusesForTodayWindow } from "@/lib/bannerAdQueries";
import { getBannerAdTodayKeys, getEffectiveBannerAdStatus, getLocalDateKey } from "@/lib/bannerAdStatus";
import { supabase } from "@/lib/supabase";
import {
  AdminUserData,
  DeviceData,
  SubscriptionData,
  TransactionData,
  AdSpaceData,
  EditionPlan,
} from "@/mocks/adminData";

type SupabaseProfile = {
  id: string;
  email: string;
  display_name: string;
  role: string;
  registered_version: string;
  first_name: string | null;
  last_name: string | null;
  age: string | null;
  timezone: string | null;
  grade_level: string | null;
  grade_level_override: string | null;
  parent_name: string | null;
  parent_email: string | null;
  parental_consent: boolean | null;
  parent_email_verified: boolean | null;
  college_name: string | null;
  major: string | null;
  minor: string | null;
  classification: string | null;
  degree_type: string | null;
  current_gpa: string | null;
  grad_year: string | null;
  employer: string | null;
  position: string | null;
  years_active: string | null;
  career_level: string | null;
  work_arrangement: string | null;
  avatar_url: string | null;
  extracurriculars: string | null;
  date_of_birth: string | null;
  created_at: string;
  updated_at: string;
};

type SupabaseSubscription = {
  id: string;
  user_id: string;
  user_name: string | null;
  email: string | null;
  plan: string;
  tier: string;
  status: string;
  renewal_date: string | null;
  paused_until: string | null;
  cancelled_at: string | null;
  access_until: string | null;
  is_free_trial: boolean | null;
  trial_ends_at: string | null;
  trial_used: boolean | null;
  pre_pause_plan: string | null;
  pre_pause_tier: string | null;
  pause_start_date: string | null;
  pause_months: number | null;
  max_devices: number;
  free_access: boolean;
  created_at: string;
  edition: string | null;
  revenuecat_product_id: string | null;
  offering_id: string | null;
};

type SupabaseDevice = {
  id: string;
  user_id: string;
  user_email: string | null;
  device_id: string;
  device_label: string;
  device_fingerprint_hash: string | null;
  approved: boolean;
  approved_at: string | null;
  last_seen_at: string | null;
  is_suspicious: boolean;
  created_at: string;
};

type SupabaseTransaction = {
  id: string;
  user_id: string;
  user_name: string | null;
  email: string | null;
  amount_usd: number;
  description: string;
  provider: string | null;
  currency: string | null;
  external_transaction_id: string | null;
  created_at: string;
};

type SupabaseBannerAd = {
  id: string;
  user_id: string;
  image_url: string;
  scheduled_date: string;
  created_at: string;
  status: string;
  target_grade_level: string | null;
  target_edition: string | null;
  achievement_text: string | null;
  user_profile_image: string | null;
  user_name: string | null;
  parent_approval_name: string | null;
};

function mapRegisteredVersionToMode(version: string): "school_age" | "college_years" | "careers" {
  if (version === "school") return "school_age";
  if (version === "college") return "college_years";
  return "careers";
}

function mapRoleToAdminRole(role: string): "student" | "admin" | "worker" {
  if (role === "Professional") return "worker";
  if (role === "Pupil" || role === "Student") return "student";
  return "student";
}

function safeEditionPlan(plan: string | undefined | null): EditionPlan {
  if (plan === "pro" || plan === "starter") return plan;
  if (plan && plan.endsWith("_pro")) return "pro";
  if (plan && plan.endsWith("_starter")) return "starter";
  return "starter";
}

export async function fetchAdminUsers(): Promise<AdminUserData[]> {
  console.log("[adminQueries] fetchAdminUsers: starting...");

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false });

  if (profilesError) {
    console.log("[adminQueries] fetchAdminUsers profiles error:", profilesError);
    throw new Error(profilesError.message);
  }

  const { data: subs, error: subsError } = await supabase
    .from("app_subscriptions")
    .select("user_id, plan");

  if (subsError) {
    console.log("[adminQueries] fetchAdminUsers subs error:", subsError);
  }

  const { data: deviceCounts, error: devError } = await supabase
    .from("devices")
    .select("user_id");

  if (devError) {
    console.log("[adminQueries] fetchAdminUsers devices error:", devError);
  }

  const subMap = new Map<string, string>();
  (subs ?? []).forEach((s: { user_id: string; plan: string }) => {
    if (!subMap.has(s.user_id)) {
      subMap.set(s.user_id, s.plan);
    }
  });

  const deviceCountMap = new Map<string, number>();
  (deviceCounts ?? []).forEach((d: { user_id: string }) => {
    deviceCountMap.set(d.user_id, (deviceCountMap.get(d.user_id) ?? 0) + 1);
  });

  const users: AdminUserData[] = (profiles as SupabaseProfile[]).map((p) => {
    const mode = mapRegisteredVersionToMode(p.registered_version);
    const plan = safeEditionPlan(subMap.get(p.id) ?? "starter");
    return {
      id: p.id,
      display_name: p.display_name,
      email: p.email,
      role: mapRoleToAdminRole(p.role),
      mode_default: mode,
      created_at: p.created_at,
      last_login_at: p.updated_at,
      is_disabled: false,
      plan,
      device_count: deviceCountMap.get(p.id) ?? 0,
      timezone: p.timezone ?? undefined,
      college_name: p.college_name ?? undefined,
      major: p.major ?? undefined,
      employer: p.employer ?? undefined,
      first_name: p.first_name ?? undefined,
      last_name: p.last_name ?? undefined,
      classification: p.classification ?? undefined,
      degree_type: p.degree_type ?? undefined,
      minor: p.minor ?? undefined,
      current_gpa: p.current_gpa ?? undefined,
      career_level: p.career_level ?? undefined,
      work_arrangement: p.work_arrangement ?? undefined,
      position: p.position ?? undefined,
      years_active: p.years_active ?? undefined,
      grad_year: p.grad_year ?? undefined,
      avatar_url: p.avatar_url ?? undefined,
      extracurriculars: p.extracurriculars ?? undefined,
      parent_name: p.parent_name ?? undefined,
      grade_level: p.grade_level ?? undefined,
      parent_email: p.parent_email ?? undefined,
      parental_consent: p.parental_consent ?? undefined,
      parent_email_verified: p.parent_email_verified ?? undefined,
      age: p.age ?? undefined,
      date_of_birth: p.date_of_birth ?? undefined,
      grade_level_override: p.grade_level_override ?? undefined,
    };
  });

  console.log("[adminQueries] fetchAdminUsers: loaded", users.length, "users");
  return users;
}

export async function fetchAdminDevices(): Promise<DeviceData[]> {
  console.log("[adminQueries] fetchAdminDevices: starting...");

  const { data, error } = await supabase
    .from("devices")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[adminQueries] fetchAdminDevices error:", error);
    throw new Error(error.message);
  }

  const devices: DeviceData[] = (data as SupabaseDevice[]).map((d) => ({
    id: d.id,
    user_id: d.user_id,
    user_email: d.user_email ?? "",
    device_id: d.device_id,
    device_label: d.device_label,
    device_fingerprint_hash: d.device_fingerprint_hash ?? "",
    approved: d.approved,
    approved_at: d.approved_at,
    created_at: d.created_at,
    last_seen_at: d.last_seen_at,
    is_suspicious: d.is_suspicious,
  }));

  console.log("[adminQueries] fetchAdminDevices: loaded", devices.length, "devices");
  return devices;
}

function mapEditionFromRegisteredVersion(version: string | null): "school_age" | "college_years" | "careers" {
  if (version === "school") return "school_age";
  if (version === "college") return "college_years";
  if (version === "careers") return "careers";
  return "college_years";
}

export async function fetchAdminSubscriptions(): Promise<SubscriptionData[]> {
  console.log("[adminQueries] fetchAdminSubscriptions: starting...");

  const { data: subs, error: subsError } = await supabase
    .from("app_subscriptions")
    .select("*")
    .order("created_at", { ascending: false });

  if (subsError) {
    console.log("[adminQueries] fetchAdminSubscriptions error:", subsError);
    throw new Error(subsError.message);
  }

  const { data: profiles, error: profError } = await supabase
    .from("profiles")
    .select("id, email, registered_version");

  if (profError) {
    console.log("[adminQueries] fetchAdminSubscriptions profiles error:", profError);
  }

  const emailMap = new Map<string, string>();
  const editionMap = new Map<string, "school_age" | "college_years" | "careers">();
  (profiles ?? []).forEach((p: { id: string; email: string; registered_version: string | null }) => {
    emailMap.set(p.id, p.email);
    editionMap.set(p.id, mapEditionFromRegisteredVersion(p.registered_version));
  });

  const subscriptions: SubscriptionData[] = (subs as SupabaseSubscription[]).map((s) => {
    const status = (s.status === "active" || s.status === "canceled" || s.status === "past_due")
      ? s.status as "active" | "canceled" | "past_due"
      : s.status === "cancelled" ? "canceled" as const
      : s.status === "trial" ? "active" as const
      : "active" as const;

    const edition = s.edition
      ? (s.edition as "school_age" | "college_years" | "careers")
      : editionMap.get(s.user_id) ?? "college_years";

    return {
      id: s.id,
      user_id: s.user_id,
      user_email: s.email ?? emailMap.get(s.user_id) ?? "",
      plan: safeEditionPlan(s.plan),
      status,
      renewal_date: s.renewal_date,
      max_devices: s.max_devices,
      updated_at: s.created_at,
      free_access: s.free_access,
      edition,
      revenuecat_product_id: s.revenuecat_product_id ?? undefined,
      is_free_trial: s.is_free_trial ?? false,
      trial_ends_at: s.trial_ends_at ?? null,
      paused_until: s.paused_until ?? null,
      cancelled_at: s.cancelled_at ?? null,
    };
  });

  console.log("[adminQueries] fetchAdminSubscriptions: loaded", subscriptions.length, "subscriptions");
  return subscriptions;
}

export async function fetchAdminTransactions(): Promise<TransactionData[]> {
  console.log("[adminQueries] fetchAdminTransactions: starting...");

  const { data, error } = await supabase
    .from("app_transactions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[adminQueries] fetchAdminTransactions error:", error);
    throw new Error(error.message);
  }

  const { data: profiles, error: profError } = await supabase
    .from("profiles")
    .select("id, email");

  if (profError) {
    console.log("[adminQueries] fetchAdminTransactions profiles error:", profError);
  }

  const emailMap = new Map<string, string>();
  (profiles ?? []).forEach((p: { id: string; email: string }) => {
    emailMap.set(p.id, p.email);
  });

  const transactions: TransactionData[] = (data as SupabaseTransaction[]).map((t) => {
    let provider: "stripe" | "apple" | "google" = "stripe";
    if (t.provider === "apple") provider = "apple";
    else if (t.provider === "google") provider = "google";
    else if (t.provider === "revenuecat") provider = "apple";
    else if (t.provider === "stripe") provider = "stripe";

    return {
      id: t.id,
      user_id: t.user_id,
      user_email: t.email ?? emailMap.get(t.user_id) ?? "",
      provider,
      amount: t.amount_usd,
      currency: t.currency ?? "USD",
      transaction_id: t.external_transaction_id ?? t.id,
      created_at: t.created_at,
    };
  });

  console.log("[adminQueries] fetchAdminTransactions: loaded", transactions.length, "transactions");
  return transactions;
}

export async function updateUserDisabled(userId: string, isDisabled: boolean) {
  console.log("[adminQueries] updateUserDisabled:", userId, isDisabled);
  const { error } = await supabase
    .from("profiles")
    .update({ is_disabled: isDisabled, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] updateUserDisabled error:", error);
    throw new Error(error.message);
  }
}

export async function updateUserRole(userId: string, role: string) {
  console.log("[adminQueries] updateUserRole:", userId, role);
  const roleMap: Record<string, string> = {
    student: "Student",
    worker: "Professional",
    admin: "Admin",
  };
  const { error } = await supabase
    .from("profiles")
    .update({ role: roleMap[role] ?? role, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] updateUserRole error:", error);
    throw new Error(error.message);
  }
}

export async function updateUserMode(userId: string, mode: string) {
  console.log("[adminQueries] updateUserMode:", userId, mode);
  const versionMap: Record<string, string> = {
    school_age: "school",
    college_years: "college",
    careers: "careers",
  };
  const modeToRole: Record<string, string> = {
    school_age: "Pupil",
    college_years: "Student",
    careers: "Professional",
  };
  const updates: Record<string, unknown> = {
    registered_version: versionMap[mode] ?? mode,
    updated_at: new Date().toISOString(),
  };
  if (modeToRole[mode]) {
    updates.role = modeToRole[mode];
  }
  const { error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] updateUserMode error:", error);
    throw new Error(error.message);
  }
}

export async function updateUserGradeLevelOverride(userId: string, gradeLevel: string | null) {
  console.log("[adminQueries] updateUserGradeLevelOverride:", userId, gradeLevel);
  const { error } = await supabase
    .from("profiles")
    .update({
      grade_level_override: gradeLevel ? "True" : null,
      grade_level: gradeLevel,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] updateUserGradeLevelOverride error:", error);
    throw new Error(error.message);
  }
}

export async function updateDeviceApproval(deviceId: string, approved: boolean) {
  console.log("[adminQueries] updateDeviceApproval:", deviceId, approved);
  const updateData: Record<string, unknown> = { approved };
  if (approved) {
    updateData.approved_at = new Date().toISOString();
  }
  const { error } = await supabase
    .from("devices")
    .update(updateData)
    .eq("id", deviceId);
  if (error) {
    console.log("[adminQueries] updateDeviceApproval error:", error);
    throw new Error(error.message);
  }
}

export async function deleteDevice(deviceId: string) {
  console.log("[adminQueries] deleteDevice:", deviceId);
  const { error } = await supabase
    .from("devices")
    .delete()
    .eq("id", deviceId);
  if (error) {
    console.log("[adminQueries] deleteDevice error:", error);
    throw new Error(error.message);
  }
}

export async function updateDeviceSuspicious(deviceId: string, isSuspicious: boolean) {
  console.log("[adminQueries] updateDeviceSuspicious:", deviceId, isSuspicious);
  const { error } = await supabase
    .from("devices")
    .update({ is_suspicious: isSuspicious })
    .eq("id", deviceId);
  if (error) {
    console.log("[adminQueries] updateDeviceSuspicious error:", error);
    throw new Error(error.message);
  }
}

export async function resetUserDevices(userId: string) {
  console.log("[adminQueries] resetUserDevices:", userId);
  const { error } = await supabase
    .from("devices")
    .update({ approved: false, approved_at: null })
    .eq("user_id", userId);
  if (error) {
    console.log("[adminQueries] resetUserDevices error:", error);
    throw new Error(error.message);
  }
}

export async function updateSubscriptionStatus(subId: string, status: string) {
  console.log("[adminQueries] updateSubscriptionStatus:", subId, status);
  const updateData: Record<string, unknown> = { status };
  if (status === "canceled" || status === "cancelled") {
    const now = new Date().toISOString();
    updateData.status = "cancelled";
    updateData.cancelled_at = now;
    updateData.access_until = now;
    updateData.plan = "starter";
    updateData.tier = "starter";
    updateData.is_free_trial = false;
  }
  const { error } = await supabase
    .from("app_subscriptions")
    .update(updateData)
    .eq("id", subId);
  if (error) {
    console.log("[adminQueries] updateSubscriptionStatus error:", error);
    throw new Error(error.message);
  }
}

export async function updateSubscriptionPlan(subId: string, plan: string, maxDevices: number) {
  console.log("[adminQueries] updateSubscriptionPlan:", subId, plan, maxDevices);
  const tier = plan === "pro" ? "pro" : "starter";
  const { error } = await supabase
    .from("app_subscriptions")
    .update({ plan, tier, max_devices: maxDevices })
    .eq("id", subId);
  if (error) {
    console.log("[adminQueries] updateSubscriptionPlan error:", error);
    throw new Error(error.message);
  }
}

export async function updateSubscriptionFreeAccess(subId: string, freeAccess: boolean) {
  console.log("[adminQueries] updateSubscriptionFreeAccess:", subId, freeAccess);
  const updateData: Record<string, unknown> = {
    free_access: freeAccess,
  };

  if (freeAccess) {
    updateData.plan = "pro";
    updateData.tier = "pro";
    updateData.status = "active";
    updateData.max_devices = 5;
    updateData.paused_until = null;
    updateData.cancelled_at = null;
    updateData.access_until = null;
    updateData.pre_pause_plan = null;
    updateData.pre_pause_tier = null;
    updateData.pause_start_date = null;
    updateData.pause_months = null;
    updateData.is_free_trial = false;
    updateData.trial_ends_at = null;
  }

  const { error } = await supabase
    .from("app_subscriptions")
    .update(updateData)
    .eq("id", subId);
  if (error) {
    console.log("[adminQueries] updateSubscriptionFreeAccess error:", error);
    throw new Error(error.message);
  }
}

export async function updateAdSpace(adId: string, updates: Record<string, unknown>) {
  console.log("[adminQueries] updateAdSpace:", adId, updates);
  const { error } = await supabase
    .from("banner_ads")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", adId);
  if (error) {
    console.log("[adminQueries] updateAdSpace error:", error);
    throw new Error(error.message);
  }
}

export async function deleteAdSpace(adId: string) {
  console.log("[adminQueries] deleteAdSpace:", adId);
  const { error } = await supabase
    .from("banner_ads")
    .delete()
    .eq("id", adId);
  if (error) {
    console.log("[adminQueries] deleteAdSpace error:", error);
    throw new Error(error.message);
  }
}

export async function deleteUser(userId: string) {
  console.log("[adminQueries] deleteUser:", userId);
  const { error: devError } = await supabase
    .from("devices")
    .delete()
    .eq("user_id", userId);
  if (devError) console.log("[adminQueries] deleteUser devices error:", devError);

  const { error: subError } = await supabase
    .from("app_subscriptions")
    .delete()
    .eq("user_id", userId);
  if (subError) console.log("[adminQueries] deleteUser subscriptions error:", subError);

  const { error: txnError } = await supabase
    .from("app_transactions")
    .delete()
    .eq("user_id", userId);
  if (txnError) console.log("[adminQueries] deleteUser transactions error:", txnError);

  const { error: profError } = await supabase
    .from("profiles")
    .delete()
    .eq("id", userId);
  if (profError) {
    console.log("[adminQueries] deleteUser profile error:", profError);
    throw new Error(profError.message);
  }

  console.log("[adminQueries] deleteUser: user data deleted for", userId);
}

export async function banUser(userId: string, bannedUntil: string) {
  console.log("[adminQueries] banUser:", userId, "until", bannedUntil);
  const { error } = await supabase
    .from("profiles")
    .update({
      is_disabled: true,
      banned_until: bannedUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] banUser error:", error);
    throw new Error(error.message);
  }
}

export async function unbanUser(userId: string) {
  console.log("[adminQueries] unbanUser:", userId);
  const { error } = await supabase
    .from("profiles")
    .update({
      is_disabled: false,
      banned_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] unbanUser error:", error);
    throw new Error(error.message);
  }
}

export async function resetUserPassword(email: string) {
  console.log("[adminQueries] resetUserPassword:", email);
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: undefined,
  });
  if (error) {
    console.log("[adminQueries] resetUserPassword error:", error);
    throw new Error(error.message);
  }
  console.log("[adminQueries] resetUserPassword: email sent to", email);
}

export async function sendMagicLogin(email: string) {
  console.log("[adminQueries] sendMagicLogin:", email);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
    },
  });
  if (error) {
    console.log("[adminQueries] sendMagicLogin error:", error);
    throw new Error(error.message);
  }
  console.log("[adminQueries] sendMagicLogin: email sent to", email);
}

export async function updateUserProfile(
  userId: string,
  updates: {
    role?: string;
    mode?: string;
    grade_level_override?: string | null;
    grade_level?: string | null;
  }
) {
  console.log("[adminQueries] updateUserProfile:", userId, updates);
  const profileUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (updates.mode !== undefined) {
    const versionMap: Record<string, string> = {
      school_age: "school",
      college_years: "college",
      careers: "careers",
    };
    const modeToRole: Record<string, string> = {
      school_age: "Pupil",
      college_years: "Student",
      careers: "Professional",
    };
    profileUpdates.registered_version = versionMap[updates.mode] ?? updates.mode;
    if (modeToRole[updates.mode]) {
      profileUpdates.role = modeToRole[updates.mode];
    }
  } else if (updates.role !== undefined) {
    const roleMap: Record<string, string> = {
      student: "Student",
      worker: "Professional",
      admin: "Admin",
    };
    profileUpdates.role = roleMap[updates.role] ?? updates.role;
  }

  if (updates.grade_level_override !== undefined) {
    profileUpdates.grade_level_override = updates.grade_level_override ? "True" : null;
    profileUpdates.grade_level = updates.grade_level_override ?? updates.grade_level;
  }

  if (updates.grade_level !== undefined && updates.grade_level_override === undefined) {
    profileUpdates.grade_level = updates.grade_level;
  }

  const { error } = await supabase
    .from("profiles")
    .update(profileUpdates)
    .eq("id", userId);
  if (error) {
    console.log("[adminQueries] updateUserProfile error:", error);
    throw new Error(error.message);
  }
  console.log("[adminQueries] updateUserProfile: saved for", userId);
}

export async function grantFreeAdSpace(params: {
  userId: string;
  userName: string;
  userEmail: string;
  days: number;
  targetEdition: string | null;
  targetGradeLevel: string | null;
}): Promise<number> {
  console.log("[adminQueries] grantFreeAdSpace:", params.userId, params.days, "days");
  const today = new Date();
  const ads: Record<string, unknown>[] = [];

  const todayKeys = getBannerAdTodayKeys(today);

  for (let i = 0; i < params.days; i++) {
    const date = new Date(today);
    date.setDate(date.getDate() + i);
    const dateStr = getLocalDateKey(date);

    ads.push({
      user_id: params.userId,
      image_url: "",
      link_url: "",
      scheduled_date: dateStr,
      status: getEffectiveBannerAdStatus({ scheduledDate: dateStr, storedStatus: "pending", todayKeys }),
      target_edition: params.targetEdition,
      target_grade_level: params.targetGradeLevel,
      achievement_text: "Admin Rewarded Free Ad Space",
      user_name: params.userName,
      parent_approval_name: null,
    });
  }

  const { data, error } = await supabase
    .from("banner_ads")
    .insert(ads)
    .select("id");

  if (error) {
    console.log("[adminQueries] grantFreeAdSpace error:", error);
    throw new Error(error.message);
  }

  const insertedCount = data?.length ?? 0;
  console.log("[adminQueries] grantFreeAdSpace: inserted", insertedCount, "free ads");
  return insertedCount;
}

export async function fetchAdminAdSpaces(): Promise<AdSpaceData[]> {
  console.log("[adminQueries] fetchAdminAdSpaces: starting from banner_ads...");

  try {
    const syncCount = await syncBannerAdStatusesForTodayWindow(new Date());
    console.log("[adminQueries] fetchAdminAdSpaces synced banner statuses:", syncCount);
  } catch (syncError) {
    console.log("[adminQueries] fetchAdminAdSpaces sync error (non-blocking):", syncError);
  }

  const { data, error } = await supabase
    .from("banner_ads")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.log("[adminQueries] fetchAdminAdSpaces error:", error);
    throw new Error(error.message);
  }

  const { data: profiles, error: profError } = await supabase
    .from("profiles")
    .select("id, email, display_name");

  if (profError) {
    console.log("[adminQueries] fetchAdminAdSpaces profiles error:", profError);
  }

  const emailMap = new Map<string, string>();
  (profiles ?? []).forEach((p: { id: string; email: string; display_name: string }) => {
    emailMap.set(p.id, p.email);
  });

  const todayKeys = getBannerAdTodayKeys();

  const adSpaces: AdSpaceData[] = (data as SupabaseBannerAd[]).map((a) => ({
    id: a.id,
    user_id: a.user_id,
    user_name: a.user_name ?? null,
    user_email: emailMap.get(a.user_id) ?? "",
    image_url: a.image_url ?? "",
    scheduled_date: a.scheduled_date ?? "",
    status: getEffectiveBannerAdStatus({
      scheduledDate: a.scheduled_date,
      storedStatus: a.status,
      todayKeys,
    }) as AdSpaceData["status"],
    target_grade_level: a.target_grade_level ?? null,
    target_edition: a.target_edition ?? null,
    achievement_text: a.achievement_text ?? null,
    user_profile_image: a.user_profile_image ?? null,
    parent_approval_name: a.parent_approval_name ?? null,
    created_at: a.created_at,
  }));

  console.log("[adminQueries] fetchAdminAdSpaces: loaded", adSpaces.length, "ads from banner_ads");
  return adSpaces;
}
