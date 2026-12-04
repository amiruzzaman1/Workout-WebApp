// Local notifications, the same small API on both platforms, even though they work quite differently underneath.
//
// Android: expo-notifications hands scheduling to the OS, so a reminder still fires with the app closed, as long
// as the phone has notification permission granted and is not aggressively battery-optimising the app.
//
// Web: there is no background scheduler here, only the browser's Notification API, so a reminder only fires while
// the Forge tab is open somewhere (it can be in the background or minimised, that is fine, just not fully closed).
// Keeping the tab open is the honest limit of a notification with no server behind it; a closer phone-like result
// would need a small backend sending real push notifications, which this app does not have.
import { AppState, Platform } from 'react-native';
import { soundFileName, soundSeconds } from './alarmSounds';
import { endRing, isHandled, Ring, ringFromData, startRing } from './ringing';

const isNative = Platform.OS === 'android' || Platform.OS === 'ios';
// expo-notifications only on native: it has no real scheduler on web, so it is never imported there.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Notifications = isNative ? require('expo-notifications') : null;

let channelReady = false;

// While you are on a break (see onBreak.ts) nothing is shown or scheduled before this moment.
let breakEnd: Date | null = null;
export function setBreakEnd(d: Date | null) { breakEnd = d; }
export function getBreakEnd(): Date | null { return breakEnd && breakEnd.getTime() > Date.now() ? breakEnd : null; }
const inBreak = (when: Date) => !!getBreakEnd() && when.getTime() < (breakEnd as Date).getTime();
let handlerSet = false;

/** Call once, early (the root layout does this). Sets up the Android channel notifications need to look right. */
export async function initNotifications() {
  if (!isNative || channelReady) return;
  channelReady = true;
  if (!handlerSet) {
    handlerSet = true;
    Notifications.setNotificationHandler({
      // shouldPlaySound false makes expo-notifications post the notification as silent, no sound and no vibration,
      // so it must stay true. The channel decides what is actually heard (the silent ones have none).
      handleNotification: async (n: any) => {
        const d = n?.request?.content?.data;
        const r = ringFromData(n?.request?.content?.title ?? 'Alarm', d);
        // A repeat of an alarm the app is already ringing stays quiet. The first copy always sounds: Android does
        // not promise whether this runs before or after the listener that brings up the ringing screen.
        const quiet = !!r && d.copy > 0 && isHandled(r.key);
        return { shouldShowAlert: !quiet, shouldPlaySound: !quiet, shouldSetBadge: false, shouldShowBanner: !quiet, shouldShowList: true };
      },
    });
    watchRings();
  }
  // High importance puts it above the fold at the top of the notification panel, with a heads up banner.
  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Reminders',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 200, 100, 200],
  });
  // A reminder set to Silent: shows in the notification shade, no sound, no buzz, no pop up banner.
  await Notifications.setNotificationChannelAsync('reminders-silent', {
    name: 'Silent reminders',
    importance: Notifications.AndroidImportance.LOW,
    sound: null,
    enableVibrate: false,
  });
  await Notifications.setNotificationChannelAsync('timer', {
    name: 'Timer running',
    importance: Notifications.AndroidImportance.LOW,
    sound: null,
  });
  // Alarms get their own channels, one per vibration shape, each duplicated with and without sound: Android
  // only ever takes a notification's sound and vibration from the channel it is posted on (never a per
  // notification override, on Android 8 and up), so every combination the Alarms page can offer needs its
  // own channel created up front. MAX importance plus the phone's ALARM audio stream (not the notification
  // or ringer one) is what lets the sound play even with the ringer turned down or the phone on silent, the
  // same stream the stock Clock app's alarms use; bypassDnd only actually does anything once the user has
  // separately granted this app "Do Not Disturb access" in system settings, which nothing here prompts for
  // since Android has no normal runtime permission dialog for it, only harmless otherwise.
  // A channel can never be changed once made, so the first set of alarm channels is removed and replaced.
  try {
    const old = await Notifications.getNotificationChannelsAsync();
    await Promise.all(old.filter((c: any) => String(c.id).startsWith('alarm-')).map((c: any) => Notifications.deleteNotificationChannelAsync(c.id)));
  } catch { /* nothing to remove */ }
  for (const [key, pattern] of Object.entries(ALARM_VIBRATION)) {
    for (const sound of [true, false]) {
      await Notifications.setNotificationChannelAsync(alarmChannelId(key as AlarmVibration, sound), {
        name: `Alarm (${key === 'none' ? 'no vibration' : key}, ${sound ? 'sound' : 'silent'})`,
        importance: Notifications.AndroidImportance.MAX,
        sound: sound ? 'default' : null,
        vibrationPattern: pattern,
        enableVibrate: !!pattern,
        bypassDnd: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        ...(sound ? { audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM } } : null),
      });
    }
  }
  await setupActionCategories();
}

// ---------------- action buttons on a notification ----------------
//
// A button that only logs something (ACTIONS.addWater) still opens the app to the foreground: Android never
// runs this app's JS to handle a button tap if the app was fully killed (not just backgrounded) and that
// button is marked as not opening the app, so a true "stays closed, just logs it" button cannot be made
// reliable here. Opening the app and then doing the action immediately (see consumeLastNotificationAction()
// below, and where ai.tsx and the root layout call it) is the honest, working version of a one tap button.
export const CATEGORY = {
  logNudge: 'log-nudge', workoutNudge: 'workout-nudge', weighInNudge: 'weighin-nudge',
  photoNudge: 'photo-nudge', coachNudge: 'coach-nudge', alarm: 'alarm-snooze',
} as const;
export const ACTION = {
  addWater: 'add_water', openFood: 'open_food', openWorkout: 'open_workout',
  openWeight: 'open_weight', openPhotos: 'open_photos', openChat: 'open_chat', snooze: 'snooze', stopAlarm: 'stop_alarm',
} as const;

async function setupActionCategories() {
  await Notifications.setNotificationCategoryAsync(CATEGORY.logNudge, [
    { identifier: ACTION.addWater, buttonTitle: '+250ml water' },
    { identifier: ACTION.openFood, buttonTitle: 'Log food' },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.workoutNudge, [
    { identifier: ACTION.openWorkout, buttonTitle: 'Start workout' },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.weighInNudge, [
    { identifier: ACTION.openWeight, buttonTitle: 'Log weight' },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.photoNudge, [
    { identifier: ACTION.openPhotos, buttonTitle: 'Add a photo' },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.coachNudge, [
    { identifier: ACTION.openChat, buttonTitle: 'Ask my coach' },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.alarm, [
    { identifier: ACTION.snooze, buttonTitle: 'Snooze' },
    { identifier: ACTION.stopAlarm, buttonTitle: 'Stop' },
  ]);
}

/** Fires with the action identifier (one of ACTION's values) whenever a button is tapped while the app is
 *  already running, and also once for whatever action launched the app this time (a cold start from tapping
 *  a button), since the listener below only catches responses that happen after it is registered. Call once
 *  near the top of the app, after initNotifications(). A plain tap on the notification body itself (not a
 *  button) reports Notifications.DEFAULT_ACTION_IDENTIFIER, which this passes through too, your handler can
 *  ignore it if it only cares about the buttons. */
export function onNotificationAction(handler: (actionId: string, data?: Record<string, any>) => void): () => void {
  if (!isNative) return () => {};
  const dataOf = (r: any) => r?.notification?.request?.content?.data as Record<string, any> | undefined;
  Notifications.getLastNotificationResponseAsync().then((r: any) => {
    if (!r) return;
    handler(r.actionIdentifier, dataOf(r));
    if (r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) Notifications.clearLastNotificationResponseAsync?.();
  }).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r: any) => handler(r.actionIdentifier, dataOf(r)));
  return () => sub.remove();
}

export type AlarmVibration = 'none' | 'short' | 'double' | 'long';
/** Wait, buzz, wait, buzz, in milliseconds. */
export const ALARM_VIBRATION: Record<AlarmVibration, number[] | null> = {
  none: null, short: [0, 500, 250, 500, 250, 500], double: [0, 200, 150, 200, 600, 200, 150, 200, 600, 200, 150, 200], long: [0, 1500, 500, 1500, 500, 1500],
};
export function alarmChannelId(vibration: AlarmVibration, sound: boolean, soundId?: string | null): string {
  if (sound && soundId && soundId !== 'default') return `alarm2-${vibration}-${soundId}`;
  return `alarm2-${vibration}-${sound ? 'sound' : 'silent'}`;
}

/** A picked alarm sound needs its own channel (Android only takes sound from the channel), made the first time it is
 *  used so the phone's settings do not fill up with channels nobody picked. */
async function ensureAlarmChannel(vibration: AlarmVibration, soundId: string) {
  if (!isNative) return;
  await Notifications.setNotificationChannelAsync(alarmChannelId(vibration, true, soundId), {
    name: `Alarm (${soundId.replace('alarm_', '')}, ${vibration === 'none' ? 'no vibration' : vibration})`,
    importance: Notifications.AndroidImportance.MAX,
    sound: soundFileName(soundId),
    vibrationPattern: ALARM_VIBRATION[vibration],
    enableVibrate: !!ALARM_VIBRATION[vibration],
    bypassDnd: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM },
  });
}

/** Asks once; android 13+ and the browser both need this before anything can show. Returns whether it is allowed. */
export async function requestNotifyPermission(): Promise<boolean> {
  if (isNative) {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    const req = await Notifications.requestPermissionsAsync();
    return !!req.granted;
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const res = await Notification.requestPermission();
  return res === 'granted';
}

export function hasPermission(): boolean {
  if (!isNative) return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
  return true; // checked lazily by requestNotifyPermission before the first schedule; good enough for a personal app
}

// Pending web timers, so a reschedule of the same id replaces the old one instead of piling up.
const webTimers = new Map<string, ReturnType<typeof setTimeout>>();

function showWebNotification(title: string, body: string, tag?: string): Notification | null {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return null;
  try {
    const n = new Notification(title, { body, tag, silent: !!tag });
    n.onclick = () => { window.focus(); n.close(); };
    return n;
  } catch {
    return null; /* some browsers in some contexts refuse this quietly; nothing more to do */
  }
}

// The browser notification of each web alarm that is ringing, so Stop can close it.
const webRings = new Map<string, Notification>();

/** Shows right away, no scheduling. */
export function notifyNow(title: string, body: string) {
  if (getBreakEnd()) return; // on a break
  if (isNative) {
    if (!channelReady) return;
    Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: { channelId: 'reminders' } }).catch(() => {});
  } else {
    showWebNotification(title, body);
  }
}

/** Cancels a previously scheduled reminder by its id, on whichever platform scheduled it. */
export function cancelScheduled(id: string) {
  if (isNative) {
    Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  } else {
    const t = webTimers.get(id);
    if (t) { clearTimeout(t); webTimers.delete(id); }
  }
}

/** Schedules one reminder for a future moment. Scheduling the same id again replaces it, it does not double
 *  up. channelId picks the sound/vibration/importance (an id from initNotifications(), 'reminders' unless
 *  told otherwise); categoryId, separately, is what actually attaches action buttons (one of CATEGORY's
 *  values) — the two are unrelated Android concepts and passing one where the other belongs silently drops
 *  both the buttons and the real channel, which is exactly the bug this comment is here to stop coming back. */
export function scheduleAt(id: string, when: Date, title: string, body: string, channelId = 'reminders', categoryId?: string, data?: Record<string, unknown>, force = false) {
  cancelScheduled(id);
  if (!force && inBreak(when)) return; // on a break
  const ms = when.getTime() - Date.now();
  if (ms <= 0) return;
  if (isNative) {
    if (!channelReady) return;
    Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, ...(categoryId ? { categoryIdentifier: categoryId } : null), ...(data ? { data } : null) },
      // The channel belongs on the trigger: put in the content it is ignored, and everything lands silently on a
      // fallback channel.
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId },
    }).catch(() => {});
  } else {
    // setTimeout tops out at about 24 days; past that, this would fire straight away, so cap it and let the
    // next app open reschedule closer to the real time instead.
    const capped = Math.min(ms, 2000000000);
    webTimers.set(id, setTimeout(() => { webTimers.delete(id); showWebNotification(title, body); }, capped));
  }
}

// How many times a single alarm notification can be posted in a row (see scheduleAlarmAt) and therefore how
// many ids cancelAlarmAt always clears, whether or not that many were actually used for a given alarm. The
// Alarms page's repeat count stepper imports this to clamp to the same number; the schema.sql CHECK
// constraint on alarms.repeat_count is a separate, SQL side copy of the same ceiling, since SQL cannot
// import a JS constant, so a change here needs that CHECK constraint updated by hand too.
export const MAX_ALARM_REPEATS = 6;

/** An alarm "ringing" a few times is not one native concept on Android, there is no "repeat this sound and
 *  vibration N times" option, so this posts the same notification N times, spaced by the length of the sound, each
 *  one playing the channel's sound and vibration once. `whens` can be several upcoming days, so a daily alarm keeps
 *  going for the next week even if the app is never opened. Scheduling the same id again (the alarm changed, or it
 *  is just being refreshed) replaces every earlier copy first. While the app is open (always, on the web) the same
 *  data also brings up the ringing screen, which loops the sound and vibration until Stop or Snooze. */
export function scheduleAlarmAt(
  id: string, whens: Date | Date[], title: string, body: string, channelId: string, repeatCount: number,
  extra: { vibration: AlarmVibration; sound: boolean; soundId?: string | null; snooze?: number | null; alarmId?: string },
  force = false,
) {
  const list = (Array.isArray(whens) ? whens : [whens]).filter((d) => d.getTime() > Date.now() && (force || !inBreak(d)));
  const gap = extra.sound ? soundSeconds(extra.soundId) + 1 : 5;
  inTurn(id, async () => {
    // Everything still to come is replaced, except the rest of a ringing that has already started: opening the app
    // while an alarm rings reschedules everything, and that must not cut it short.
    await cancelByPrefix(id + '-', (rest) => { const m = /^(\d{9,})-\d+$/.exec(rest); return !!m && Number(m[1]) * 1000 <= Date.now(); });
    if (isNative && extra.sound && extra.soundId && extra.soundId !== 'default') await ensureAlarmChannel(extra.vibration, extra.soundId).catch(() => {});
    for (const when of list) {
      const data = { ring: id, at: when.getTime(), vibration: extra.vibration, sound: extra.sound, soundId: extra.soundId ?? null, snooze: extra.snooze ?? null, alarmId: extra.alarmId };
      // Ids carry the moment, not a position in the list: a refresh while one rings must not hand its id to tomorrow's.
      const key = `${id}-${Math.floor(when.getTime() / 1000)}`;
      if (isNative) {
        for (let i = 0; i < repeatCount; i++) scheduleAt(`${key}-${i}`, new Date(when.getTime() + i * gap * 1000), title, body, channelId, CATEGORY.alarm, { ...data, copy: i }, force);
      } else {
        const ms = Math.min(when.getTime() - Date.now(), 2000000000);
        webTimers.set(`${key}-0`, setTimeout(() => {
          webTimers.delete(`${key}-0`);
          const ring = ringFromData(title, data);
          if (!ring) return;
          startRing(ring);
          const n = showWebNotification(title, 'Open Forge to stop the alarm', ring.key);
          if (n) webRings.set(ring.key, n);
        }, ms));
      }
    }
  });
}

// Scheduling is a cancel followed by new posts; two of those for one alarm must not run over each other.
const turns = new Map<string, Promise<unknown>>();
function inTurn(id: string, job: () => Promise<void>) {
  turns.set(id, (turns.get(id) ?? Promise.resolve()).then(job).catch(() => {}));
}

/** Stops one ringing: closes the ringing screen, cancels the copies still to come and clears its notifications
 *  (which also cuts their sound off). Tomorrow's ring of the same alarm is left alone. */
export async function stopRing(r: Ring) {
  endRing(r.key);
  const prefix = `${r.key}-`;
  webRings.get(r.key)?.close();
  webRings.delete(r.key);
  await cancelByPrefix(prefix);
  if (isNative) {
    try {
      const shown = await Notifications.getPresentedNotificationsAsync();
      await Promise.all(shown.filter((n: any) => String(n.request.identifier).startsWith(prefix)).map((n: any) => Notifications.dismissNotificationAsync(n.request.identifier)));
    } catch { /* nothing to clear */ }
  }
}

// How long after it was due an alarm still counts as ringing when you open the app.
const STILL_RINGING_MS = 10 * 60_000;

/** Android: brings up the ringing screen when an alarm arrives with the app open, when its notification is tapped,
 *  or when the app is opened while one is still sitting in the notification shade. */
function watchRings() {
  const from = (n: any, delayMs: number) => {
    const r = ringFromData(n?.request?.content?.title ?? 'Alarm', n?.request?.content?.data, delayMs);
    if (r && Date.now() - r.at < STILL_RINGING_MS) startRing(r);
  };
  Notifications.addNotificationReceivedListener((n: any) => {
    const d = n?.request?.content?.data;
    from(n, d?.sound === false ? 0 : soundSeconds(d?.soundId) * 1000); // let the alarm's own sound play through first
  });
  const tapped = (res: any) => { if (res?.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) from(res.notification, 0); };
  Notifications.addNotificationResponseReceivedListener(tapped);
  Notifications.getLastNotificationResponseAsync().then(tapped).catch(() => {});
  const lookAtShade = () => Notifications.getPresentedNotificationsAsync().then((shown: any[]) => shown.forEach((n) => from(n, 0))).catch(() => {});
  AppState.addEventListener('change', (s) => { if (s === 'active') setTimeout(lookAtShade, 600); });
  setTimeout(lookAtShade, 600);
}

/** Cancels every scheduled notification whose id starts with this text (the several copies of one alarm, say),
 *  except those `keep` says to leave, given the part of the id after the prefix. */
export async function cancelByPrefix(prefix: string, keep?: (rest: string) => boolean) {
  const doomed = (id: string) => id.startsWith(prefix) && !keep?.(id.slice(prefix.length));
  if (isNative) {
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      await Promise.all(all.filter((n: any) => doomed(String(n.identifier))).map((n: any) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    } catch { /* nothing to clear */ }
  } else {
    for (const [k, t] of [...webTimers.entries()]) if (doomed(k)) { clearTimeout(t); webTimers.delete(k); }
  }
}

/** Cancels everything still to come for this schedule id, a ringing under way included. */
export function cancelAlarmAt(id: string) {
  inTurn(id, () => cancelByPrefix(id + '-'));
}

const OWNED = /^(?:snooze-)?(alarm-snooze|alarm-test|alarm|reminder)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

/** Clears whatever is still scheduled for alarms and reminders that no longer exist (deleted here or on another
 *  device). Only call this with lists that really loaded: an empty list means "you have none". */
export async function cancelOrphans(alarmIds: string[], reminderIds: string[]) {
  const alive = new Set([...alarmIds, ...reminderIds]);
  const orphan = (id: string) => { const m = OWNED.exec(id); return !!m && !alive.has(m[2]); };
  if (isNative) {
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      await Promise.all(all.filter((n: any) => orphan(String(n.identifier))).map((n: any) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    } catch { /* try again next time */ }
  } else {
    for (const [k, t] of [...webTimers.entries()]) if (orphan(k)) { clearTimeout(t); webTimers.delete(k); }
  }
}

// ---------------- the running timer's own ongoing notification ----------------

const TIMER_ID = 'running-timer';

/** Starts the "timer running" notification. Safe to call again if one is already showing, it just restarts it. */
export function startTimerNotification(title: string) {
  if (isNative) {
    if (!channelReady) return;
    Notifications.scheduleNotificationAsync({
      identifier: TIMER_ID,
      content: { title: 'Timer running', body: title, sticky: true, autoDismiss: false },
      trigger: { channelId: 'timer' },
    }).catch(() => {});
  } else {
    showWebNotification('Timer running', title, TIMER_ID);
  }
}

/** Refreshes the elapsed time shown. Call this every so often (the Dashboard does it once a minute) while it runs. */
export function updateTimerNotification(title: string, elapsed: string) {
  if (isNative) {
    if (!channelReady) return;
    Notifications.scheduleNotificationAsync({
      identifier: TIMER_ID,
      content: { title: 'Timer running', body: `${title} · ${elapsed}`, sticky: true, autoDismiss: false },
      trigger: { channelId: 'timer' },
    }).catch(() => {});
  } else {
    showWebNotification('Timer running', `${title} · ${elapsed}`, TIMER_ID);
  }
}

export function stopTimerNotification() {
  if (isNative) Notifications.dismissNotificationAsync(TIMER_ID).catch(() => {});
  // The web one clears itself out on its own next time a new one with the same tag replaces it; closing it
  // outright needs the Notification object, which is not kept around, so it is left to fade out from the tray.
}
