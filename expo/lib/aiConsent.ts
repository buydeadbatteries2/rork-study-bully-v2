import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Linking } from "react-native";

/**
 * One shared guard for sending personal data (study photos, counselor chats and
 * quiz performance) to the AI provider. Every AI call that carries such data
 * checks `hasAiConsent()`; screens call `ensureAiConsent()` first so the user
 * is asked once, and can withdraw from Profile at any time.
 */

// v2: provider changed to OpenAI, so earlier consent (given for Google) is asked again once.
const STORAGE_KEY = "study_bully_ai_consent_v2";
export const AI_PROVIDER_NAME = "OpenAI";
export const AI_PROVIDER_PRIVACY_URL = "https://openai.com/policies/privacy-policy/";

let cached: boolean | null = null;

export class AiConsentRequiredError extends Error {
  constructor() {
    super("AI processing needs your permission. You can allow it next time you try, or in Profile.");
    this.name = "AiConsentRequiredError";
  }
}

export async function hasAiConsent(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    cached = (await AsyncStorage.getItem(STORAGE_KEY)) === "granted";
  } catch {
    cached = false;
  }
  return cached;
}

export async function setAiConsent(granted: boolean): Promise<void> {
  cached = granted;
  try {
    if (granted) {
      await AsyncStorage.setItem(STORAGE_KEY, "granted");
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
  } catch (e) {
    console.log("[aiConsent] persist failed", e);
  }
}

/**
 * Asks once (until withdrawn). Resolves true when the user allows AI processing.
 * `what` names the data in plain words, e.g. "your study photos".
 */
export async function ensureAiConsent(what: string): Promise<boolean> {
  if (await hasAiConsent()) return true;

  return new Promise<boolean>((resolve) => {
    Alert.alert(
      "Allow AI processing?",
      `To do this, Study Bully sends ${what} to ${AI_PROVIDER_NAME} to read it and write your quiz or reply. ` +
        "It is used only to answer this request. You can turn this off anytime in Profile.",
      [
        { text: "Not now", style: "cancel", onPress: () => resolve(false) },
        {
          text: "Privacy Policy",
          onPress: () => {
            void Linking.openURL(AI_PROVIDER_PRIVACY_URL);
            resolve(false);
          },
        },
        {
          text: "Allow",
          onPress: () => {
            void setAiConsent(true).then(() => resolve(true));
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
