import { ImageSourcePropType } from "react-native";

import type { PersonaType } from "@/constants/persona-messages";

export type PersonaOption = {
  value: PersonaType;
  label: string;
  shortLabel: string;
  subtitle: string;
  description: string;
  longDescription: string;
  tone: string;
  bestFor: string;
  avatar: ImageSourcePropType;
  fullImageUri: string;
  accentColor: string;
  lightColor: string;
  sampleMessage: string;
};

export const PERSONA_AVATARS: Record<PersonaType, ImageSourcePropType> = {
  chill: require("../assets/avatars/chill_light.png"),
  sneaky: require("../assets/avatars/coach_light.png"),
  savage: require("../assets/avatars/savage_light.png"),
  coach: require("../assets/avatars/sneaky_light.png"),
  triple_og: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/gkm6wgx3ltyyu3dz8i0pz.png" },
  sassy: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/s1m3c7520n9yme8de3a83.png" },
  diva: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/n964o516f4slhg9uihr7u.png" },
};

export const PERSONA_OPTIONS: PersonaOption[] = [
  {
    value: "chill",
    label: "Chill",
    shortLabel: "Chill",
    subtitle: "Calm & low-pressure",
    description: "Friendly and low-pressure",
    longDescription: "Gentle nudges that keep studying feeling light, steady, and manageable. Chill is built for people who want reminders that feel supportive instead of intense.",
    tone: "calm",
    bestFor: "late-night review sessions and low-stress accountability",
    avatar: PERSONA_AVATARS.chill,
    fullImageUri: "https://r2-pub.rork.com/attachments/n3t5tx8ec9ol4r61fh2li",
    accentColor: "#2D66D6",
    lightColor: "#EEF4FF",
    sampleMessage: "Hey… quiz time whenever you're ready.",
  },
  {
    value: "sassy",
    label: "Sassy",
    shortLabel: "Sassy",
    subtitle: "Stylish & sharp-tongued",
    description: "Stylish and sharp-tongued",
    longDescription: "Polished, playful pressure with a side-eye. Sassy keeps reminders funny, fashionable, and just pointed enough to turn procrastination into action.",
    tone: "sassy",
    bestFor: "students who want playful shade with glam accountability",
    avatar: PERSONA_AVATARS.sassy,
    fullImageUri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/s1m3c7520n9yme8de3a83.png",
    accentColor: "#D63384",
    lightColor: "#FFF0F6",
    sampleMessage: "Bestie, the quiz is not going to take itself.",
  },
  {
    value: "savage",
    label: "Savage",
    shortLabel: "Savage",
    subtitle: "Intense & demanding",
    description: "Intense and demanding",
    longDescription: "No softness, no sugarcoating. Savage is for students who respond to pressure, urgency, and hard-hitting reminders that snap them back into focus fast.",
    tone: "aggressive",
    bestFor: "breaking procrastination and pushing through excuses",
    avatar: PERSONA_AVATARS.savage,
    fullImageUri: "https://r2-pub.rork.com/attachments/adnnkr65xe7rx1hnwx2fi",
    accentColor: "#C73737",
    lightColor: "#FFF1F1",
    sampleMessage: "GET UP. QUIZ. NOW.",
  },
  {
    value: "diva",
    label: "Diva",
    shortLabel: "Diva",
    subtitle: "Glamorous & commanding",
    description: "Glamorous and commanding",
    longDescription: "Pearls, plush fur, boxing gloves, and main-character pressure. Diva turns every reminder into a glamorous callout that makes studying feel like stepping into the ring.",
    tone: "glam",
    bestFor: "students who want stylish confidence with playful pressure",
    avatar: PERSONA_AVATARS.diva,
    fullImageUri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/n964o516f4slhg9uihr7u.png",
    accentColor: "#8E24AA",
    lightColor: "#F7E8FF",
    sampleMessage: "Gloves up, gorgeous. Time to fight for that grade.",
  },
  {
    value: "triple_og",
    label: "Triple OG",
    shortLabel: "Triple OG",
    subtitle: "Bossed-up & direct",
    description: "Bossed-up and direct",
    longDescription: "Heavy confidence, veteran swagger, and zero wasted words. Triple OG delivers reminders like a seasoned boss who expects you to show up, handle business, and finish what you started.",
    tone: "boss",
    bestFor: "students who want confident pressure with cool-headed authority",
    avatar: PERSONA_AVATARS.triple_og,
    fullImageUri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/gkm6wgx3ltyyu3dz8i0pz.png",
    accentColor: "#D9480F",
    lightColor: "#FFF1E8",
    sampleMessage: "Triple OG checking in. Handle your business.",
  },
  {
    value: "sneaky",
    label: "Sneaky",
    shortLabel: "Sneaky",
    subtitle: "Sarcastic & playful",
    description: "Sarcastic and playful",
    longDescription: "Sharp, funny, and just a little disrespectful in the best way. Sneaky turns reminder guilt into playful banter so studying feels entertaining instead of routine.",
    tone: "sneaky",
    bestFor: "people who want wit, teasing, and personality in reminders",
    avatar: PERSONA_AVATARS.sneaky,
    fullImageUri: "https://r2-pub.rork.com/attachments/tef81uv1zieewo6tszqzd",
    accentColor: "#986913",
    lightColor: "#FFF8EA",
    sampleMessage: "Oh… we skipping quizzes today too?",
  },
  {
    value: "coach",
    label: "Coach",
    shortLabel: "Coach",
    subtitle: "Confident & motivational",
    description: "Confident and motivational",
    longDescription: "High-energy encouragement with structure and momentum. Coach keeps you moving with direct, positive reminders that feel like a personal hype session before you lock in.",
    tone: "motivational",
    bestFor: "building consistency and staying fired up",
    avatar: PERSONA_AVATARS.coach,
    fullImageUri: "https://r2-pub.rork.com/attachments/zhrhcdkr9ngypdxwkkyyc",
    accentColor: "#177E49",
    lightColor: "#ECFBF2",
    sampleMessage: "Let's lock in. Quiz time.",
  },
];

export const PERSONA_OPTIONS_MAP: Record<PersonaType, PersonaOption> = {
  chill: PERSONA_OPTIONS[0],
  sassy: PERSONA_OPTIONS[1],
  savage: PERSONA_OPTIONS[2],
  diva: PERSONA_OPTIONS[3],
  triple_og: PERSONA_OPTIONS[4],
  sneaky: PERSONA_OPTIONS[5],
  coach: PERSONA_OPTIONS[6],
};

export const DEFAULT_QUIZ_PERSONA: PersonaType = "chill";

export function getQuizPersona(persona?: PersonaType | null): PersonaType {
  return persona ?? DEFAULT_QUIZ_PERSONA;
}

export function getEffectiveQuizPersona(persona: PersonaType | null | undefined, isProSubscriber: boolean): PersonaType {
  if (!isProSubscriber) {
    return DEFAULT_QUIZ_PERSONA;
  }

  return getQuizPersona(persona);
}

export function getPersonaAvatar(persona?: PersonaType | null): ImageSourcePropType {
  return PERSONA_AVATARS[getQuizPersona(persona)];
}
