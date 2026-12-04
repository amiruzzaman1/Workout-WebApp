// The alarm that is ringing right now, if any. notify.ts starts a ring (a web timer going off, or on Android a
// notification arriving or being opened while the app is up), src/components/AlarmRinging.tsx draws the full
// screen with Stop and Snooze, and loops the sound and vibration until one of them is pressed.
import type { AlarmVibration } from './notify';

/** What Snooze waits when an alarm has no time of its own (and for reminders). */
export const DEFAULT_SNOOZE = 5;

export type Ring = {
  /** One ringing: the schedule id plus the moment it was due, shared by every repeated copy of it. */
  key: string;
  /** The schedule id, such as alarm-ID, alarm-test-ID, alarm-snooze-ID or reminder-ID. */
  ring: string;
  at: number;
  title: string;
  alarmId?: string;
  sound: boolean;
  soundId?: string | null;
  vibration: AlarmVibration;
  snooze: number;
  /** Wait this long before the app's own loop starts, while the notification's sound is still playing. */
  delayMs: number;
};

/** Builds a ring from the data saved on an alarm notification; null for any other notification. */
export function ringFromData(title: string, data: any, delayMs = 0): Ring | null {
  if (!data?.ring || !data?.at) return null;
  return {
    key: `${data.ring}-${Math.floor(data.at / 1000)}`, ring: data.ring, at: data.at, title, alarmId: data.alarmId,
    sound: data.sound !== false, soundId: data.soundId ?? null, vibration: data.vibration ?? 'short', snooze: data.snooze || DEFAULT_SNOOZE, delayMs,
  };
}

let current: Ring | null = null;
const finished = new Set<string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const currentRing = () => current;
/** True once this ringing is on screen or has been stopped, so its later copies stay quiet. */
export const isHandled = (key: string) => current?.key === key || finished.has(key);

export function startRing(r: Ring) {
  if (isHandled(r.key)) return;
  if (current) finished.add(current.key); // a newer alarm takes over
  current = r;
  changed();
}

export function endRing(key: string) {
  finished.add(key);
  if (current?.key === key) { current = null; changed(); }
}

export function subscribeRing(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
