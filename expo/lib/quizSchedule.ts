export type QuizScheduleLike = {
  frequencyMinutes: number;
  startHour: number;
  endHour: number;
  daysOfWeek: number[];
  snoozedUntil?: string;
  lastFiredAt?: string;
};

export function normalizeFrequencyMinutes(value: number | string | null | undefined): number {
  const parsedValue = typeof value === "string" ? Number(value) : value;
  const numericValue = typeof parsedValue === "number" ? parsedValue : Number.NaN;

  if (!Number.isFinite(numericValue)) {
    return 1;
  }

  return Math.min(1440, Math.max(1, Math.floor(numericValue)));
}

function toValidTime(value?: string): number | null {
  if (!value) {
    return null;
  }

  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function startOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function getFrequencyMs(schedule: QuizScheduleLike): number {
  const safeMinutes = normalizeFrequencyMinutes(schedule.frequencyMinutes);
  return safeMinutes * 60 * 1000;
}

function getWindowEnd(baseDay: Date, schedule: QuizScheduleLike): Date {
  const end = new Date(baseDay);

  if (schedule.startHour === schedule.endHour || schedule.startHour > schedule.endHour) {
    end.setDate(end.getDate() + 1);
  }

  end.setHours(schedule.endHour, 0, 0, 0);
  return end;
}

function isTimeInScheduledWindow(schedule: QuizScheduleLike, timeMs: number): boolean {
  if (schedule.daysOfWeek.length === 0) {
    return false;
  }

  const time = new Date(timeMs);
  const currentBaseDay = startOfDay(time);
  const previousBaseDay = addDays(currentBaseDay, -1);
  const baseDays = [previousBaseDay, currentBaseDay];

  for (const baseDay of baseDays) {
    if (!schedule.daysOfWeek.includes(baseDay.getDay())) {
      continue;
    }

    const start = new Date(baseDay);
    start.setHours(schedule.startHour, 0, 0, 0);

    const startMs = start.getTime();
    const endMs = getWindowEnd(baseDay, schedule).getTime();

    if (timeMs >= startMs && timeMs < endMs) {
      return true;
    }
  }

  return false;
}

function getNextCadenceTimeFromLastFiredAt(schedule: QuizScheduleLike, lastFiredAtMs: number): number | null {
  if (schedule.daysOfWeek.length === 0) {
    return null;
  }

  const stepMs = getFrequencyMs(schedule);
  const maxIterations = Math.max(1, Math.ceil((14 * 24 * 60 * 60 * 1000) / stepMs));

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const candidateTime = lastFiredAtMs + stepMs * iteration;

    if (isTimeInScheduledWindow(schedule, candidateTime)) {
      return candidateTime;
    }
  }

  return null;
}

function getSlotTimesForBaseDay(schedule: QuizScheduleLike, baseDay: Date): number[] {
  if (!schedule.daysOfWeek.includes(baseDay.getDay())) {
    return [];
  }

  const start = new Date(baseDay);
  start.setHours(schedule.startHour, 0, 0, 0);

  const end = getWindowEnd(baseDay, schedule);
  const startMs = start.getTime();
  const endMs = end.getTime();
  const stepMs = getFrequencyMs(schedule);
  const slots: number[] = [];

  for (let slotMs = startMs; slotMs < endMs; slotMs += stepMs) {
    slots.push(slotMs);
  }

  return slots;
}

function getCandidateSlotTimes(schedule: QuizScheduleLike, now: Date): number[] {
  const anchorDay = startOfDay(now);
  const slots: number[] = [];

  for (let dayOffset = -7; dayOffset <= 7; dayOffset += 1) {
    const baseDay = addDays(anchorDay, dayOffset);
    slots.push(...getSlotTimesForBaseDay(schedule, baseDay));
  }

  return slots;
}

function getLatestScheduledSlotTime(schedule: QuizScheduleLike, now: Date): number | null {
  const nowMs = now.getTime();
  let latestSlotTime: number | null = null;

  for (const slotTime of getCandidateSlotTimes(schedule, now)) {
    if (slotTime <= nowMs) {
      latestSlotTime = slotTime;
      continue;
    }

    break;
  }

  return latestSlotTime;
}

function getNextScheduledSlotTime(schedule: QuizScheduleLike, now: Date): number | null {
  const nowMs = now.getTime();

  for (const slotTime of getCandidateSlotTimes(schedule, now)) {
    if (slotTime > nowMs) {
      return slotTime;
    }
  }

  return null;
}

export function isQuizDueNow(schedule: QuizScheduleLike, now: Date = new Date()): boolean {
  const nowMs = now.getTime();
  const snoozedUntilMs = toValidTime(schedule.snoozedUntil);

  if (snoozedUntilMs !== null && snoozedUntilMs > nowMs) {
    return false;
  }

  const lastFiredAtMs = toValidTime(schedule.lastFiredAt);

  if (lastFiredAtMs !== null) {
    const nextCadenceTime = getNextCadenceTimeFromLastFiredAt(schedule, lastFiredAtMs);
    return nextCadenceTime !== null && nextCadenceTime <= nowMs;
  }

  const latestSlotTime = getLatestScheduledSlotTime(schedule, now);

  if (latestSlotTime === null) {
    return false;
  }

  return true;
}

export function getNextQuizCountdownMs(schedule: QuizScheduleLike, now: Date = new Date()): number | null {
  const nowMs = now.getTime();
  const snoozedUntilMs = toValidTime(schedule.snoozedUntil);

  if (snoozedUntilMs !== null && snoozedUntilMs > nowMs) {
    return snoozedUntilMs - nowMs;
  }

  const lastFiredAtMs = toValidTime(schedule.lastFiredAt);

  if (lastFiredAtMs !== null) {
    const nextCadenceTime = getNextCadenceTimeFromLastFiredAt(schedule, lastFiredAtMs);

    if (nextCadenceTime === null) {
      return null;
    }

    return Math.max(0, nextCadenceTime - nowMs);
  }

  if (isQuizDueNow(schedule, now)) {
    return 0;
  }

  const nextSlotTime = getNextScheduledSlotTime(schedule, now);
  return nextSlotTime === null ? null : Math.max(0, nextSlotTime - nowMs);
}
