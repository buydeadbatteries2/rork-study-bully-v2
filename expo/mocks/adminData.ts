export type EditionPlan = "starter" | "pro";

export type PlanTier = "starter" | "pro";
export type PlanEdition = "school_age" | "college_years" | "careers";

export function getPlanTier(plan: EditionPlan): PlanTier {
  return plan === "pro" ? "pro" : "starter";
}

export function getPlanEdition(_plan: EditionPlan): PlanEdition {
  return "school_age";
}

export function buildEditionPlan(_edition: PlanEdition, tier: PlanTier): EditionPlan {
  return tier;
}

export function formatPlanLabel(plan: EditionPlan): string {
  return plan === "pro" ? "Pro" : "Starter";
}

export function migrateLegacyPlan(plan: string): EditionPlan {
  if (plan.endsWith("_pro")) return "pro";
  if (plan.endsWith("_starter")) return "starter";
  if (plan === "pro" || plan === "starter") return plan as EditionPlan;
  return "starter";
}

export type AdminUserData = {
  id: string;
  display_name: string;
  email: string;
  role: "student" | "admin" | "worker";
  mode_default: "school_age" | "careers" | "college_years";
  created_at: string;
  last_login_at: string | null;
  is_disabled: boolean;
  plan: EditionPlan;
  device_count: number;
  timezone?: string;
  college_name?: string;
  major?: string;
  employer?: string;
  first_name?: string;
  last_name?: string;
  classification?: string;
  degree_type?: string;
  minor?: string;
  current_gpa?: string;
  grad_year?: string;
  position?: string;
  years_active?: string;
  career_level?: string;
  work_arrangement?: string;
  avatar_url?: string;
  extracurriculars?: string;
  parent_name?: string;
  grade_level?: string;
  parent_email?: string;
  parental_consent?: boolean;
  parent_email_verified?: boolean;
  age?: string;
  date_of_birth?: string;
  grade_level_override?: string;
};

export type DeviceData = {
  id: string;
  user_id: string;
  user_email: string;
  device_id: string;
  device_label: string;
  device_fingerprint_hash: string;
  approved: boolean;
  approved_at: string | null;
  created_at: string;
  last_seen_at: string | null;
  is_suspicious: boolean;
};

export type SubscriptionData = {
  id: string;
  user_id: string;
  user_email: string;
  plan: EditionPlan;
  status: "active" | "canceled" | "past_due";
  renewal_date: string | null;
  max_devices: number;
  updated_at: string;
  free_access: boolean;
  edition: "school_age" | "college_years" | "careers";
  revenuecat_product_id?: string;
  is_free_trial?: boolean;
  trial_ends_at?: string | null;
  paused_until?: string | null;
  cancelled_at?: string | null;
};

export type TransactionData = {
  id: string;
  user_id: string;
  user_email: string;
  provider: "stripe" | "apple" | "google";
  amount: number;
  currency: string;
  transaction_id: string;
  created_at: string;
};

export type DailyMetric = {
  date: string;
  count: number;
};

export type AdSpaceData = {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string;
  image_url: string;
  scheduled_date: string;
  status: "active" | "paused" | "pending" | "rejected" | "completed";
  target_grade_level: string | null;
  target_edition: string | null;
  achievement_text: string | null;
  user_profile_image: string | null;
  parent_approval_name: string | null;
  created_at: string;
};

export type AdDailyMetric = {
  date: string;
  impressions: number;
  clicks: number;
  revenue: number;
};

export const getMaxDevicesForPlan = (plan: EditionPlan): number => {
  return plan === "pro" ? 3 : 1;
};
