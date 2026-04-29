export type BannerAdStatusCore = "pending" | "active" | "completed";

export type BannerAdStatusExtended = BannerAdStatusCore | "paused" | "rejected";

function pad(value: number): string {
  return `${value}`.padStart(2, "0");
}

export function getLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().split("T")[0] ?? getLocalDateKey(date);
}

export function normalizeBannerAdDate(value: string | null | undefined): string {
  if (!value) return "";
  return value.split("T")[0] ?? "";
}

export function getBannerAdTodayKeys(date: Date = new Date()): string[] {
  const localToday = getLocalDateKey(date);
  const utcToday = getUtcDateKey(date);
  return localToday === utcToday ? [localToday] : [localToday, utcToday].sort();
}

function normalizeStoredStatus(status: string | null | undefined): BannerAdStatusExtended {
  if (status === "active" || status === "paused" || status === "pending" || status === "rejected" || status === "completed") {
    return status;
  }

  return "pending";
}

export function getEffectiveBannerAdStatus(params: {
  scheduledDate: string | null | undefined;
  storedStatus?: string | null | undefined;
  todayKeys?: string[];
}): BannerAdStatusExtended {
  const storedStatus = normalizeStoredStatus(params.storedStatus);

  if (storedStatus === "paused" || storedStatus === "rejected") {
    return storedStatus;
  }

  const scheduledDate = normalizeBannerAdDate(params.scheduledDate);
  const normalizedTodayKeys = (params.todayKeys ?? getBannerAdTodayKeys())
    .map((value) => normalizeBannerAdDate(value))
    .filter((value) => value.length > 0)
    .sort();

  if (!scheduledDate || normalizedTodayKeys.length === 0) {
    return storedStatus;
  }

  if (normalizedTodayKeys.includes(scheduledDate)) {
    return "active";
  }

  const earliestToday = normalizedTodayKeys[0];
  const latestToday = normalizedTodayKeys[normalizedTodayKeys.length - 1];

  if (scheduledDate < earliestToday) {
    return "completed";
  }

  if (scheduledDate > latestToday) {
    return "pending";
  }

  return "active";
}
