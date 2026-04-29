import React, { useEffect, useRef } from "react";
import { Audio } from "expo-av";
import { Platform } from "react-native";

import { APP_WELCOME_SOUND_URLS, APP_WELCOME_VOLUME } from "@/constants/app-sounds";
import { useSoundSettings } from "@/providers/SoundSettingsProvider";

type WebAudioHandle = {
  currentTime: number;
  load?: () => void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  pause: () => void;
  play: () => Promise<void>;
  preload: string;
  src: string;
  volume: number;
};

let nativeWelcomeSound: Audio.Sound | null = null;
let webWelcomeSound: WebAudioHandle | null = null;
let didAttemptWelcomePlayback = false;
let audioModeReady = false;

function areAppSoundsEnabled(settings: ReturnType<typeof useSoundSettings>["settings"]): boolean {
  return Object.entries(settings).some(([key, value]) => key !== "haptics" && value === true);
}

function getRandomWelcomeUrl(): string {
  const randomIndex = Math.floor(Math.random() * APP_WELCOME_SOUND_URLS.length);
  const soundUrl = APP_WELCOME_SOUND_URLS[randomIndex] ?? APP_WELCOME_SOUND_URLS[0];
  console.log("[AppWelcomeAudio] Selected welcome sound", { randomIndex, soundUrl });
  return soundUrl;
}

async function ensureAudioMode(): Promise<void> {
  if (Platform.OS === "web" || audioModeReady) {
    return;
  }

  try {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
    });
    audioModeReady = true;
    console.log("[AppWelcomeAudio] Audio mode initialized");
  } catch (error) {
    console.log("[AppWelcomeAudio] Failed to initialize audio mode", { error });
  }
}

async function clearNativeWelcomeSound(reason: string): Promise<void> {
  if (!nativeWelcomeSound) {
    return;
  }

  const sound = nativeWelcomeSound;
  nativeWelcomeSound = null;
  console.log("[AppWelcomeAudio] Clearing native welcome sound", { reason });

  try {
    await sound.stopAsync();
  } catch (error) {
    console.log("[AppWelcomeAudio] Native stop skipped", { reason, error });
  }

  try {
    sound.setOnPlaybackStatusUpdate(null);
  } catch (error) {
    console.log("[AppWelcomeAudio] Failed to clear native status update", { reason, error });
  }

  try {
    await sound.unloadAsync();
  } catch (error) {
    console.log("[AppWelcomeAudio] Native unload failed", { reason, error });
  }
}

function createWebAudio(url: string): WebAudioHandle | null {
  const AudioConstructor = (globalThis as typeof globalThis & {
    Audio?: new (src?: string) => unknown;
  }).Audio;

  if (!AudioConstructor) {
    return null;
  }

  return new AudioConstructor(url) as WebAudioHandle;
}

function clearWebWelcomeSound(reason: string): void {
  if (!webWelcomeSound) {
    return;
  }

  const audio = webWelcomeSound;
  webWelcomeSound = null;
  console.log("[AppWelcomeAudio] Clearing web welcome sound", { reason, src: audio.src });

  try {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.currentTime = 0;
    audio.src = "";
    audio.load?.();
  } catch (error) {
    console.log("[AppWelcomeAudio] Web clear failed", { reason, error });
  }
}

async function playNativeWelcomeSound(url: string): Promise<void> {
  await ensureAudioMode();
  await clearNativeWelcomeSound("replace");

  const { sound } = await Audio.Sound.createAsync(
    { uri: url },
    {
      shouldPlay: true,
      volume: APP_WELCOME_VOLUME,
      progressUpdateIntervalMillis: 250,
    },
    undefined,
    false,
  );

  nativeWelcomeSound = sound;
  sound.setOnPlaybackStatusUpdate((status) => {
    if (!status.isLoaded) {
      if (status.error) {
        console.log("[AppWelcomeAudio] Native playback error", { error: status.error, url });
      }
      return;
    }

    if (status.didJustFinish) {
      void clearNativeWelcomeSound("finished");
    }
  });

  console.log("[AppWelcomeAudio] Native welcome sound started", { url, volume: APP_WELCOME_VOLUME });
}

async function playWebWelcomeSound(url: string): Promise<void> {
  clearWebWelcomeSound("replace");

  const audio = createWebAudio(url);
  if (!audio) {
    console.log("[AppWelcomeAudio] Web Audio API unavailable");
    return;
  }

  webWelcomeSound = audio;
  audio.preload = "auto";
  audio.volume = APP_WELCOME_VOLUME;
  audio.onended = () => {
    clearWebWelcomeSound("finished");
  };
  audio.onerror = () => {
    console.log("[AppWelcomeAudio] Web playback error", { url });
    clearWebWelcomeSound("error");
  };

  await audio.play();
  console.log("[AppWelcomeAudio] Web welcome sound started", { url, volume: APP_WELCOME_VOLUME });
}

export const AppWelcomeAudioHandler = React.memo(function AppWelcomeAudioHandler() {
  const { settings, isLoaded } = useSoundSettings();
  const hasPlayedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isLoaded || hasPlayedRef.current || didAttemptWelcomePlayback) {
      return;
    }

    hasPlayedRef.current = true;
    didAttemptWelcomePlayback = true;

    if (!areAppSoundsEnabled(settings)) {
      console.log("[AppWelcomeAudio] Skipping welcome playback because sounds are disabled", {
        settings,
      });
      return;
    }

    const soundUrl = getRandomWelcomeUrl();

    if (Platform.OS === "web") {
      void playWebWelcomeSound(soundUrl).catch((error: unknown) => {
        console.log("[AppWelcomeAudio] Web welcome playback failed", { error, soundUrl });
      });
      return;
    }

    void playNativeWelcomeSound(soundUrl).catch((error: unknown) => {
      console.log("[AppWelcomeAudio] Native welcome playback failed", { error, soundUrl });
    });
  }, [isLoaded, settings]);

  return null;
});
