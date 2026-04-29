import { Audio } from "expo-av";
import { Platform } from "react-native";

import { getSoundPlaybackUri, SOUND_SOURCES, type PersonaSoundKey } from "@/constants/persona-sounds";

type WebAudioHandle = {
  currentTime: number;
  load?: () => void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  pause: () => void;
  play: () => Promise<void>;
  preload: string;
  src: string;
};

let activeSound: Audio.Sound | null = null;
let activeSoundCleanup: (() => void) | null = null;
let activeWebAudio: WebAudioHandle | null = null;

async function unloadSoundInstance(sound: Audio.Sound, reason: string): Promise<void> {
  console.log("[PersonaAudio] Unloading sound", { reason });

  try {
    sound.setOnPlaybackStatusUpdate(null);
  } catch (error) {
    console.log("[PersonaAudio] Failed to clear playback listener", { reason, error });
  }

  try {
    await sound.stopAsync();
  } catch (error) {
    console.log("[PersonaAudio] stopAsync skipped or failed", { reason, error });
  }

  try {
    await sound.unloadAsync();
  } catch (error) {
    console.log("[PersonaAudio] unloadAsync failed", { reason, error });
  }
}

function createWebAudio(sourceUri: string): WebAudioHandle {
  const AudioConstructor = (globalThis as typeof globalThis & {
    Audio?: new (src?: string) => unknown;
  }).Audio;

  if (!AudioConstructor) {
    throw new Error("Web Audio API is unavailable");
  }

  return new AudioConstructor(sourceUri) as WebAudioHandle;
}

function clearWebAudio(audio: WebAudioHandle, reason: string): void {
  console.log("[PersonaAudio] Clearing web audio", { reason, src: audio.src });

  try {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.currentTime = 0;
    audio.src = "";
    audio.load?.();
  } catch (error) {
    console.log("[PersonaAudio] Failed to clear web audio", { reason, error });
  }

  if (activeWebAudio === audio) {
    activeWebAudio = null;
  }
}

async function playWebSound(soundFile: PersonaSoundKey): Promise<void> {
  const sourceUri = getSoundPlaybackUri(soundFile);

  console.log("[PersonaAudio] Starting web playback", { soundFile, sourceUri });

  await new Promise<void>((resolve, reject) => {
    const audio = createWebAudio(sourceUri);
    let settled = false;

    const finalizeResolve = (reason: string) => {
      if (settled) {
        return;
      }

      settled = true;
      clearWebAudio(audio, reason);
      resolve();
    };

    const finalizeReject = (reason: string, error: unknown) => {
      if (settled) {
        return;
      }

      settled = true;

      console.log("[PersonaAudio] Web playback failed", {
        soundFile,
        sourceUri,
        reason,
        error,
      });

      clearWebAudio(audio, reason);
      reject(error instanceof Error ? error : new Error("Failed to play persona sound"));
    };

    activeWebAudio = audio;
    audio.preload = "auto";
    audio.onended = () => {
      console.log("[PersonaAudio] Web playback finished", { soundFile, sourceUri });
      finalizeResolve("finished");
    };
    audio.onerror = () => {
      finalizeReject("web-audio-error", new Error(`Failed to load persona sound: ${soundFile}`));
    };

    audio.play().catch((error: unknown) => {
      finalizeReject("web-play-failed", error);
    });
  });
}

async function createNativeSound(soundFile: PersonaSoundKey): Promise<{ sound: Audio.Sound; usedRemoteFallback: boolean }> {
  const source = SOUND_SOURCES[soundFile];

  if (!source) {
    throw new Error(`Unknown persona sound: ${soundFile}`);
  }

  try {
    const result = await Audio.Sound.createAsync(
      source,
      {
        shouldPlay: false,
        progressUpdateIntervalMillis: 200,
      },
      undefined,
      true
    );

    return {
      sound: result.sound,
      usedRemoteFallback: false,
    };
  } catch (error) {
    const sourceUri = getSoundPlaybackUri(soundFile);

    console.log("[PersonaAudio] Local sound load failed, retrying with remote URI", {
      soundFile,
      sourceUri,
      error,
    });

    const result = await Audio.Sound.createAsync(
      { uri: sourceUri },
      {
        shouldPlay: false,
        progressUpdateIntervalMillis: 200,
      },
      undefined,
      false
    );

    return {
      sound: result.sound,
      usedRemoteFallback: true,
    };
  }
}

export async function stopActiveSound(): Promise<void> {
  if (activeWebAudio) {
    const audio = activeWebAudio;
    activeWebAudio = null;
    clearWebAudio(audio, "interrupted");
  }

  if (!activeSoundCleanup) {
    return;
  }

  console.log("[PersonaAudio] Stopping active sound");

  const cleanup = activeSoundCleanup;
  activeSound = null;
  activeSoundCleanup = null;
  cleanup();
}

export async function playFeedbackSound(uri: string): Promise<void> {
  console.log("[PersonaAudio] Playing feedback sound", { uri, platform: Platform.OS });

  if (Platform.OS === "web") {
    const AudioConstructor = (globalThis as typeof globalThis & {
      Audio?: new (src?: string) => unknown;
    }).Audio;

    if (!AudioConstructor) {
      console.log("[PersonaAudio] Web Audio API unavailable for feedback sound");
      return;
    }

    try {
      const audio = new AudioConstructor(uri) as {
        play: () => Promise<void>;
        onended: (() => void) | null;
        onerror: (() => void) | null;
      };
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
    } catch (e) {
      console.log("[PersonaAudio] Feedback sound web play failed", { uri, e });
    }
    return;
  }

  try {
    await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: false },
      undefined,
      false
    );
    await new Promise<void>((resolve) => {
      sound.setOnPlaybackStatusUpdate((status) => {
        if (!status.isLoaded) { resolve(); return; }
        if (status.didJustFinish) {
          void sound.unloadAsync().finally(resolve);
        }
      });
      sound.playAsync().catch(() => {
        void sound.unloadAsync().finally(resolve);
      });
    });
  } catch (e) {
    console.log("[PersonaAudio] Feedback sound native play failed", { uri, e });
  }
}

export async function playSound(soundFile: PersonaSoundKey): Promise<void> {
  console.log("[PersonaAudio] Starting playback", { soundFile, platform: Platform.OS });

  await stopActiveSound();

  if (Platform.OS === "web") {
    await playWebSound(soundFile);
    return;
  }

  await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });

  const { sound, usedRemoteFallback } = await createNativeSound(soundFile);

  console.log("[PersonaAudio] Native sound loaded", {
    soundFile,
    usedRemoteFallback,
  });

  await new Promise<void>((resolve, reject) => {
    let settled = false;

    const finalizeResolve = (reason: string) => {
      if (settled) {
        return;
      }

      settled = true;

      void unloadSoundInstance(sound, reason).finally(() => {
        if (activeSound === sound) {
          activeSound = null;
          activeSoundCleanup = null;
        }

        resolve();
      });
    };

    const finalizeReject = (reason: string, error: unknown) => {
      if (settled) {
        return;
      }

      settled = true;

      void unloadSoundInstance(sound, reason).finally(() => {
        if (activeSound === sound) {
          activeSound = null;
          activeSoundCleanup = null;
        }

        reject(error instanceof Error ? error : new Error("Failed to play persona sound"));
      });
    };

    activeSound = sound;
    activeSoundCleanup = () => {
      if (settled) {
        return;
      }

      settled = true;

      void unloadSoundInstance(sound, "interrupted").finally(() => {
        resolve();
      });
    };

    sound.setOnPlaybackStatusUpdate((status) => {
      if (!status.isLoaded) {
        if (status.error) {
          console.log("[PersonaAudio] Playback status error", { soundFile, error: status.error });
          finalizeReject("status-error", new Error(status.error));
        }

        return;
      }

      if (status.didJustFinish) {
        console.log("[PersonaAudio] Playback finished", { soundFile });
        finalizeResolve("finished");
      }
    });

    sound.playAsync().catch((error: unknown) => {
      console.log("[PersonaAudio] playAsync failed", { soundFile, error, usedRemoteFallback });
      finalizeReject("playback-start-failed", error);
    });
  });
}
