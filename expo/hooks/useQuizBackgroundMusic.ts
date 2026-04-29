import { useEffect, useRef } from "react";
import { Audio } from "expo-av";
import { Platform } from "react-native";

import { APP_SOUND_URLS, QUIZ_BACKGROUND_MUSIC_VOLUME } from "@/constants/app-sounds";

type WebAudioHandle = {
  currentTime: number;
  load?: () => void;
  loop: boolean;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  pause: () => void;
  play: () => Promise<void>;
  preload: string;
  src: string;
  volume: number;
};

let activeNativeMusic: Audio.Sound | null = null;
let activeWebMusic: WebAudioHandle | null = null;
let activeMusicKey: string | null = null;

function createWebAudio(sourceUri: string): WebAudioHandle | null {
  const AudioConstructor = (globalThis as typeof globalThis & {
    Audio?: new (src?: string) => unknown;
  }).Audio;

  if (!AudioConstructor) {
    return null;
  }

  return new AudioConstructor(sourceUri) as WebAudioHandle;
}

async function stopNativeMusic(reason: string): Promise<void> {
  if (!activeNativeMusic) {
    return;
  }

  const sound = activeNativeMusic;
  activeNativeMusic = null;
  activeMusicKey = null;
  console.log("[QuizMusic] Stopping native music", { reason });

  try {
    await sound.stopAsync();
  } catch (error) {
    console.log("[QuizMusic] Native stop failed", { reason, error });
  }

  try {
    await sound.unloadAsync();
  } catch (error) {
    console.log("[QuizMusic] Native unload failed", { reason, error });
  }
}

function stopWebMusic(reason: string): void {
  if (!activeWebMusic) {
    return;
  }

  const audio = activeWebMusic;
  activeWebMusic = null;
  activeMusicKey = null;
  console.log("[QuizMusic] Stopping web music", { reason, src: audio.src });

  try {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.currentTime = 0;
    audio.src = "";
    audio.load?.();
  } catch (error) {
    console.log("[QuizMusic] Web stop failed", { reason, error });
  }
}

export async function stopQuizBackgroundMusic(reason = "manual-stop"): Promise<void> {
  if (Platform.OS === "web") {
    stopWebMusic(reason);
    return;
  }

  await stopNativeMusic(reason);
}

async function startNativeMusic(musicKey: string): Promise<void> {
  if (activeNativeMusic && activeMusicKey === musicKey) {
    console.log("[QuizMusic] Native music already active", { musicKey });
    return;
  }

  await stopNativeMusic("replace-native-track");
  await Audio.setAudioModeAsync({
    playsInSilentModeIOS: true,
    allowsRecordingIOS: false,
    staysActiveInBackground: false,
  });

  const { sound } = await Audio.Sound.createAsync(
    { uri: APP_SOUND_URLS.quizBackgroundMusic },
    {
      shouldPlay: true,
      isLooping: true,
      volume: QUIZ_BACKGROUND_MUSIC_VOLUME,
      progressUpdateIntervalMillis: 1000,
    },
    undefined,
    false,
  );

  activeNativeMusic = sound;
  activeMusicKey = musicKey;
  console.log("[QuizMusic] Native music started", { musicKey, volume: QUIZ_BACKGROUND_MUSIC_VOLUME });
}

async function startWebMusic(musicKey: string): Promise<void> {
  if (activeWebMusic && activeMusicKey === musicKey) {
    console.log("[QuizMusic] Web music already active", { musicKey });
    return;
  }

  stopWebMusic("replace-web-track");

  const audio = createWebAudio(APP_SOUND_URLS.quizBackgroundMusic);
  if (!audio) {
    console.log("[QuizMusic] Web audio unavailable");
    return;
  }

  audio.preload = "auto";
  audio.loop = true;
  audio.volume = QUIZ_BACKGROUND_MUSIC_VOLUME;
  audio.onended = null;
  audio.onerror = () => {
    console.log("[QuizMusic] Web music failed", { musicKey, src: audio.src });
  };

  activeWebMusic = audio;
  activeMusicKey = musicKey;

  try {
    await audio.play();
    console.log("[QuizMusic] Web music started", { musicKey, volume: QUIZ_BACKGROUND_MUSIC_VOLUME });
  } catch (error) {
    console.log("[QuizMusic] Web play failed", { musicKey, error });
    stopWebMusic("web-play-failed");
  }
}

export function useQuizBackgroundMusic(enabled: boolean, musicKey: string) {
  const isMountedRef = useRef<boolean>(false);

  useEffect(() => {
    isMountedRef.current = true;

    if (!enabled) {
      void stopQuizBackgroundMusic("disabled");
      return () => {
        isMountedRef.current = false;
      };
    }

    console.log("[QuizMusic] Hook activating music", { enabled, musicKey, platform: Platform.OS });

    if (Platform.OS === "web") {
      void startWebMusic(musicKey);
    } else {
      void startNativeMusic(musicKey);
    }

    return () => {
      isMountedRef.current = false;
      if (activeMusicKey === musicKey) {
        void stopQuizBackgroundMusic("screen-unmount");
      }
    };
  }, [enabled, musicKey]);
}
