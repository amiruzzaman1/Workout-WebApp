import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { refreshAlarms } from '../lib/alarms';
import { cancelOrphans, initNotifications } from '../lib/notify';
import { applyBreak } from '../lib/onBreak';
import { refreshReminders } from '../lib/reminders';
import { useStore } from '../lib/store';

/** Keeps alarms and reminders scheduled whichever page is open: at start, after any change, and whenever you come
 *  back to the app. It does not wait for notification permission, since the ringing screen works without it. */
export function AlarmScheduler() {
  const { ready, session, profile, alarms, reminders, schedulesLoaded } = useStore();
  const [back, setBack] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setBack((n) => n + 1); });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready || !session || !profile) return;
    initNotifications();
    applyBreak(profile.break_until);
    refreshReminders(reminders);
    refreshAlarms(alarms);
    if (schedulesLoaded) cancelOrphans(alarms.map((a) => a.id), reminders.map((r) => r.id));
  }, [ready, session?.user.id, profile?.break_until, alarms, reminders, schedulesLoaded, back]);

  return null;
}
