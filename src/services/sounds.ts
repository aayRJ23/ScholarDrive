import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { AlarmSoundId } from '../types/models';

export const ALARM_SOUND_META: { id: AlarmSoundId; label: string; desc: string }[] = [
  { id: 'calm_chime', label: 'Calm Chime', desc: 'Soothing ascending chord' },
  { id: 'bell_zen', label: 'Zen Bell', desc: 'Resonant meditation bell' },
  { id: 'urgent_alarm', label: 'Urgent Alert', desc: 'Crisp double-pulse alarm' },
  { id: 'soft_ping', label: 'Soft Ping', desc: 'Quick subtle reminder' },
];

const SOUND_ASSETS: Record<AlarmSoundId, number> = {
  calm_chime: require('../../assets/sounds/calm_chime.wav'),
  bell_zen: require('../../assets/sounds/bell_zen.wav'),
  urgent_alarm: require('../../assets/sounds/urgent_alarm.wav'),
  soft_ping: require('../../assets/sounds/soft_ping.wav'),
};

let activePlayer: ReturnType<typeof createAudioPlayer> | null = null;

export async function configureAudioPlayback(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      allowsRecording: false,
    });
  } catch {
    // non-fatal
  }
}

export async function playAlarmSound(soundId: AlarmSoundId, withHaptics = true): Promise<void> {
  try {
    if (withHaptics) {
      Haptics.notificationAsync(
        soundId === 'urgent_alarm'
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
    }
    await configureAudioPlayback();
    if (activePlayer) {
      try {
        activePlayer.remove();
      } catch {
        // ignore
      }
      activePlayer = null;
    }
    const player = createAudioPlayer(SOUND_ASSETS[soundId] || SOUND_ASSETS.calm_chime);
    activePlayer = player;
    player.play();
  } catch {
    // gracefully ignore audio failures on simulators/headless tests
  }
}

export function stopAlarmSound(): void {
  if (activePlayer) {
    try {
      activePlayer.pause();
      activePlayer.remove();
    } catch {
      // ignore
    }
    activePlayer = null;
  }
}
