import React, { useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import createContextHook from "@nkzw/create-context-hook";

export interface SoundSettings {
  navigationSounds: boolean;
  buttonSounds: boolean;
  personaSounds: boolean;
  toggleSounds: boolean;
  successSounds: boolean;
  haptics: boolean;
}

const DEFAULT_SETTINGS: SoundSettings = {
  navigationSounds: true,
  buttonSounds: true,
  personaSounds: true,
  toggleSounds: true,
  successSounds: true,
  haptics: true,
};

const STORAGE_KEY = "study_bully_sound_settings";

export const [SoundSettingsContext, useSoundSettings] = createContextHook(() => {
  const [settings, setSettings] = useState<SoundSettings>(DEFAULT_SETTINGS);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as Partial<SoundSettings>;
            setSettings({ ...DEFAULT_SETTINGS, ...parsed });
            console.log("[SoundSettings] Loaded settings from storage:", parsed);
          } catch {
            console.log("[SoundSettings] Failed to parse stored settings");
          }
        }
      })
      .catch((e) => console.log("[SoundSettings] Load error:", e))
      .finally(() => setIsLoaded(true));
  }, []);

  const updateSetting = useCallback(
    <K extends keyof SoundSettings>(key: K, value: SoundSettings[K]) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value };
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch((e) =>
          console.log("[SoundSettings] Save error:", e),
        );
        console.log("[SoundSettings] Updated", key, "to", value);
        return next;
      });
    },
    [],
  );

  const resetToDefaults = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS)).catch((e) =>
      console.log("[SoundSettings] Reset save error:", e),
    );
    console.log("[SoundSettings] Reset to defaults");
  }, []);

  const toggleAll = useCallback((enabled: boolean) => {
    const next: SoundSettings = {
      navigationSounds: enabled,
      buttonSounds: enabled,
      personaSounds: enabled,
      toggleSounds: enabled,
      successSounds: enabled,
      haptics: enabled,
    };
    setSettings(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch((e) =>
      console.log("[SoundSettings] Toggle all save error:", e),
    );
    console.log("[SoundSettings] Toggled all to", enabled);
  }, []);

  const allEnabled = Object.values(settings).every(Boolean);
  const allDisabled = Object.values(settings).every((v) => !v);

  return {
    settings,
    isLoaded,
    updateSetting,
    resetToDefaults,
    toggleAll,
    allEnabled,
    allDisabled,
  };
});
