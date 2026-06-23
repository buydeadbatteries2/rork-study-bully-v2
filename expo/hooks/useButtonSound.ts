import { useCallback, useEffect, useRef } from "react";
import { Audio } from "expo-av";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

import { APP_SOUND_URLS } from "@/constants/app-sounds";
import { useSoundSettings } from "@/providers/SoundSettingsProvider";

let audioModeInitialized = false;

async function ensureAudioMode(): Promise<void> {
  if (audioModeInitialized || Platform.OS === "web") return;
  try {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
    });
    audioModeInitialized = true;
    console.log("[ButtonSound] Audio mode initialized successfully");
  } catch (e) {
    console.log("[ButtonSound] Audio mode init failed:", e);
  }
}

export type SoundEffect =
  | "tap"
  | "select"
  | "success"
  | "navigate"
  | "toggle"
  | "edition";

const SOUND_URLS: Record<SoundEffect, string> = {
  tap: APP_SOUND_URLS.buttonClick,
  select: APP_SOUND_URLS.buttonClick,
  success: APP_SOUND_URLS.buttonClick,
  navigate: APP_SOUND_URLS.buttonClick,
  toggle: APP_SOUND_URLS.buttonClick,
  edition: APP_SOUND_URLS.buttonClick,
};

const HAPTIC_MAP: Record<SoundEffect, () => void> = {
  tap: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  select: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  navigate: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  toggle: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft),
  edition: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
};

type WebAudioElement = {
  play: () => Promise<void>;
  pause: () => void;
  volume: number;
  currentTime: number;
  src: string;
  preload: string;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  load?: () => void;
};

const soundCacheNative: Partial<Record<SoundEffect, Audio.Sound>> = {};
const soundCacheWeb: Partial<Record<SoundEffect, boolean>> = {};
let lastPlayTime = 0;
const MIN_INTERVAL_MS = 80;
const BUTTON_SOUND_VOLUME = 0.2;

function createWebAudioElement(url: string): WebAudioElement | null {
  const AudioCtor = (globalThis as typeof globalThis & { Audio?: new (src?: string) => unknown }).Audio;
  if (!AudioCtor) return null;
  return new AudioCtor(url) as WebAudioElement;
}

async function playWebSfx(effect: SoundEffect): Promise<void> {
  const url = SOUND_URLS[effect];
  const audio = createWebAudioElement(url);
  if (!audio) return;

  audio.volume = BUTTON_SOUND_VOLUME;
  audio.preload = "auto";

  try {
    await audio.play();
  } catch (e) {
    console.log("[ButtonSound] Web playback failed:", effect, e);
  }
}

async function preloadNativeSound(effect: SoundEffect): Promise<Audio.Sound | null> {
  if (soundCacheNative[effect]) return soundCacheNative[effect]!;

  try {
    const { sound } = await Audio.Sound.createAsync(
      { uri: SOUND_URLS[effect] },
      { shouldPlay: false, volume: BUTTON_SOUND_VOLUME },
      undefined,
      false
    );
    soundCacheNative[effect] = sound;
    return sound;
  } catch (e) {
    console.log("[ButtonSound] Preload failed:", effect, e);
    return null;
  }
}

async function playNativeSfx(effect: SoundEffect): Promise<void> {
  try {
    let sound = soundCacheNative[effect];

    if (sound) {
      try {
        const status = await sound.getStatusAsync();
        if (status.isLoaded) {
          await sound.setStatusAsync({ positionMillis: 0, volume: BUTTON_SOUND_VOLUME, shouldPlay: true });
          return;
        }
      } catch {
        soundCacheNative[effect] = undefined;
      }
    }

    sound = (await preloadNativeSound(effect)) ?? undefined;
    if (sound) {
      await sound.setStatusAsync({ volume: BUTTON_SOUND_VOLUME, shouldPlay: true });
    }
  } catch (e) {
    console.log("[ButtonSound] Native playback failed:", effect, e);
  }
}

type SoundSettingKey = "navigationSounds" | "buttonSounds" | "personaSounds" | "toggleSounds" | "successSounds";

const EFFECT_TO_SETTING: Record<SoundEffect, SoundSettingKey> = {
  tap: "buttonSounds",
  select: "buttonSounds",
  success: "successSounds",
  navigate: "navigationSounds",
  toggle: "toggleSounds",
  edition: "buttonSounds",
};

export function useButtonSound() {
  const isPlayingRef = useRef(false);
  const { settings } = useSoundSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    void ensureAudioMode();
  }, []);

  const playSound = useCallback(async (effect: SoundEffect = "tap") => {
    const currentSettings = settingsRef.current;
    const settingKey = EFFECT_TO_SETTING[effect];
    const soundEnabled = currentSettings[settingKey];
    const hapticsEnabled = currentSettings.haptics;

    if (!soundEnabled && !hapticsEnabled) return;

    await ensureAudioMode();
    const now = Date.now();
    if (now - lastPlayTime < MIN_INTERVAL_MS) return;
    if (isPlayingRef.current) return;

    lastPlayTime = now;
    isPlayingRef.current = true;

    if (hapticsEnabled) {
      try {
        HAPTIC_MAP[effect]();
      } catch (e) {
        console.log("[ButtonSound] Haptic failed:", e);
      }
    }

    if (soundEnabled) {
      try {
        if (Platform.OS === "web") {
          await playWebSfx(effect);
        } else {
          await playNativeSfx(effect);
        }
      } catch (e) {
        console.log("[ButtonSound] Play failed:", effect, e);
      }
    }

    isPlayingRef.current = false;
  }, []);

  const playTap = useCallback(() => { void playSound("tap"); }, [playSound]);
  const playSelect = useCallback(() => { void playSound("select"); }, [playSound]);
  const playSuccess = useCallback(() => { void playSound("success"); }, [playSound]);
  const playNavigate = useCallback(() => { void playSound("navigate"); }, [playSound]);
  const playToggle = useCallback(() => { void playSound("toggle"); }, [playSound]);
  const playEdition = useCallback(() => { void playSound("edition"); }, [playSound]);

  return {
    playSound,
    playTap,
    playSelect,
    playSuccess,
    playNavigate,
    playToggle,
    playEdition,
  };
}
