// The alarm sounds to pick from, made for this app (synthesized, no outside audio, so there is nothing to
// license). The wake up tracks are about half a minute of loud music (scripts/build-alarm-sounds.py makes them). The files in assets/sounds are also listed in app.json's expo-notifications plugin, which
// copies them into the Android app so a notification channel can ring with one. 'default' is the phone's own
// notification sound, which every alarm used before sounds could be picked.
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

export type AlarmSoundId = 'default' | 'alarm_classic' | 'alarm_chime' | 'alarm_rising' | 'alarm_bells' | 'alarm_radar' | 'alarm_fast' | 'alarm_piano' | 'alarm_siren' | 'alarm_marimba' | 'alarm_powerup' | 'alarm_wake_drive' | 'alarm_wake_rave' | 'alarm_wake_rock' | 'alarm_wake_battle' | 'alarm_wake_emergency';

/** secs is how long the file is: copies of a ringing notification are spaced by it so one never cuts the last off. */
export const ALARM_SOUNDS: { id: AlarmSoundId; label: string; hint: string; secs: number; file?: number }[] = [
  { id: 'default', label: 'Phone default', hint: 'Your phone\'s own notification sound', secs: 3 },
  { id: 'alarm_wake_drive', label: 'Morning drive', hint: 'Loud: fast dance beat, half a minute', secs: 28, file: require('../../assets/sounds/alarm_wake_drive.wav') },
  { id: 'alarm_wake_rave', label: 'Rave wake up', hint: 'Very loud: pounding club music', secs: 30, file: require('../../assets/sounds/alarm_wake_rave.wav') },
  { id: 'alarm_wake_rock', label: 'Power rock', hint: 'Very loud: heavy guitar and drums', secs: 28, file: require('../../assets/sounds/alarm_wake_rock.wav') },
  { id: 'alarm_wake_battle', label: 'Battle drums', hint: 'Very loud: war drums and horns', secs: 29, file: require('../../assets/sounds/alarm_wake_battle.wav') },
  { id: 'alarm_wake_emergency', label: 'Emergency', hint: 'The loudest: klaxon and fast beeps', secs: 28, file: require('../../assets/sounds/alarm_wake_emergency.wav') },
  { id: 'alarm_classic', label: 'Classic beep', hint: 'Plain digital beeps', secs: 4, file: require('../../assets/sounds/alarm_classic.wav') },
  { id: 'alarm_chime', label: 'Gentle chime', hint: 'Soft bells, a calm start', secs: 5, file: require('../../assets/sounds/alarm_chime.wav') },
  { id: 'alarm_rising', label: 'Rising tone', hint: 'Climbs up until you wake', secs: 6, file: require('../../assets/sounds/alarm_rising.wav') },
  { id: 'alarm_bells', label: 'Morning bells', hint: 'Ding dong, ding dong', secs: 8, file: require('../../assets/sounds/alarm_bells.wav') },
  { id: 'alarm_radar', label: 'Radar ping', hint: 'A sharp ping that fades', secs: 7, file: require('../../assets/sounds/alarm_radar.wav') },
  { id: 'alarm_fast', label: 'Fast alarm', hint: 'Quick two tone alert, hard to ignore', secs: 7, file: require('../../assets/sounds/alarm_fast.wav') },
  { id: 'alarm_piano', label: 'Soft piano', hint: 'A short rising tune', secs: 10, file: require('../../assets/sounds/alarm_piano.wav') },
  { id: 'alarm_siren', label: 'Siren', hint: 'Loud wail, up and down', secs: 6, file: require('../../assets/sounds/alarm_siren.wav') },
  { id: 'alarm_marimba', label: 'Marimba', hint: 'Bouncy wooden notes', secs: 9, file: require('../../assets/sounds/alarm_marimba.wav') },
  { id: 'alarm_powerup', label: 'Power up', hint: 'Climbing notes with a big finish', secs: 8, file: require('../../assets/sounds/alarm_powerup.wav') },
];

export const soundLabel = (id: string | null | undefined) => ALARM_SOUNDS.find((s) => s.id === id)?.label ?? 'Phone default';

export const soundSeconds = (id: string | null | undefined) => ALARM_SOUNDS.find((s) => s.id === id)?.secs ?? 3;

/** The file name Android's notification channel needs, or undefined for the phone's default. */
export const soundFileName = (id: string | null | undefined) => (id && id !== 'default' ? `${id}.wav` : undefined);

let current: ReturnType<typeof createAudioPlayer> | null = null;

/** Stops whatever sound is playing right now (a preview, or a web alarm that is ringing). */
export function stopSound() {
  try { current?.pause(); current?.remove(); } catch { /* already gone */ }
  current = null;
}

/** Plays a sound once, for the preview button and for web alarms. Does nothing for the phone default. */
export function playSound(id: string | null | undefined) {
  stopSound();
  const file = ALARM_SOUNDS.find((s) => s.id === id)?.file;
  if (!file) return;
  try {
    current = createAudioPlayer(file);
    current.play();
  } catch { /* some browsers block sound until you tap the page */ }
}

/** Plays a sound over and over until the returned function is called: what a ringing alarm uses. It has its own
 *  player, so a preview stopping elsewhere never silences an alarm. The phone default has no file, so the classic
 *  beep stands in for it. */
export function loopSound(id: string | null | undefined): () => void {
  stopSound();
  const file = (ALARM_SOUNDS.find((s) => s.id === id)?.file ?? ALARM_SOUNDS.find((s) => s.id === 'alarm_classic')!.file)!;
  try {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    const player = createAudioPlayer(file);
    player.loop = true;
    player.volume = 1;
    player.play();
    return () => { try { player.pause(); player.remove(); } catch { /* already gone */ } };
  } catch {
    return () => {};
  }
}
