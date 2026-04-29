import { PersonaType, getRandomPersonaMessage } from "@/constants/persona-messages";
import { getRandomSoundSelection, type PersonaSoundSelection } from "@/constants/persona-sounds";
import { fetchNotificationPreference } from "@/lib/notificationPreferences";

const DEFAULT_PERSONA: PersonaType = "coach";

let cachedPersona: PersonaType | null = null;

type NotificationContentOptions = {
  quizTitle?: string;
  persona?: PersonaType | null;
};

export type PersonaNotificationContent = {
  title: string;
  body: string;
  soundKey: PersonaSoundSelection["key"];
  soundPath: PersonaSoundSelection["path"];
  soundSource: PersonaSoundSelection["source"];
};

function normalizeOptions(input?: NotificationContentOptions | string): NotificationContentOptions {
  if (typeof input === "string") {
    return { quizTitle: input };
  }

  return input ?? {};
}

export async function loadUserPersona(): Promise<PersonaType> {
  try {
    const pref = await fetchNotificationPreference();
    const persona = pref?.persona ?? DEFAULT_PERSONA;
    cachedPersona = persona;
    console.log("[NotifContent] Loaded user persona:", persona);
    return persona;
  } catch (e) {
    console.log("[NotifContent] Error loading user persona, using default:", e);
    cachedPersona = DEFAULT_PERSONA;
    return DEFAULT_PERSONA;
  }
}

export function getCachedPersona(): PersonaType {
  return cachedPersona ?? DEFAULT_PERSONA;
}

export async function getPersonaNotificationContent(input?: NotificationContentOptions | string): Promise<PersonaNotificationContent> {
  const options = normalizeOptions(input);
  const persona = options.persona ?? cachedPersona ?? await loadUserPersona();
  const body = getRandomPersonaMessage(persona);
  const soundSelection = getRandomSoundSelection(persona);

  console.log("[NotifContent] Generated notification", {
    quizTitle: options.quizTitle ?? null,
    persona,
    body,
    soundKey: soundSelection.key,
    soundPath: soundSelection.path,
  });

  return {
    title: "Study Bully",
    body,
    soundKey: soundSelection.key,
    soundPath: soundSelection.path,
    soundSource: soundSelection.source,
  };
}

export function getPersonaNotificationContentSync(input?: NotificationContentOptions | string): PersonaNotificationContent {
  const options = normalizeOptions(input);
  const persona = options.persona ?? getCachedPersona();
  const body = getRandomPersonaMessage(persona);
  const soundSelection = getRandomSoundSelection(persona);

  console.log("[NotifContent] Generated sync notification", {
    quizTitle: options.quizTitle ?? null,
    persona,
    body,
    soundKey: soundSelection.key,
    soundPath: soundSelection.path,
  });

  return {
    title: "Study Bully",
    body,
    soundKey: soundSelection.key,
    soundPath: soundSelection.path,
    soundSource: soundSelection.source,
  };
}
