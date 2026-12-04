import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { loopSound, soundLabel } from '../lib/alarmSounds';
import { snoozeRing } from '../lib/alarms';
import { ALARM_VIBRATION, stopRing } from '../lib/notify';
import { currentRing, Ring, subscribeRing } from '../lib/ringing';
import { useStore } from '../lib/store';
import { A, C, F, R } from '../lib/theme';
import { clockOf } from '../lib/tracker';
import { hovered, smooth } from './ui';

// An alarm nobody answers gives up after this long.
const GIVE_UP_MS = 10 * 60_000;

/** Phones can buzz from a website only in some browsers (not on iPhone), and computers have nothing to buzz with. */
function canVibrate(): boolean {
  if (Platform.OS !== 'web') return true;
  if (typeof window === 'undefined') return false;
  return !!(navigator as any).vibrate && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/** Loops the vibration until the returned function is called. Browsers: only some (Chrome on Android) can. */
function startVibration(pattern: number[]): () => void {
  const withPause = [...pattern, 700];
  if (Platform.OS !== 'web') {
    Vibration.vibrate(withPause, true);
    return () => Vibration.cancel();
  }
  const nav: any = typeof navigator === 'undefined' ? null : navigator;
  if (!nav?.vibrate) return () => {};
  const buzz = () => { try { nav.vibrate(pattern.slice(1)); } catch { /* refused until the page is tapped */ } };
  buzz();
  const t = setInterval(buzz, withPause.reduce((a, b) => a + b, 0));
  return () => { clearInterval(t); try { nav.vibrate(0); } catch { /* nothing buzzing */ } };
}

/** The full screen that appears while an alarm is going off: big Snooze and Stop. */
export function AlarmRinging() {
  const ring = useSyncExternalStore(subscribeRing, currentRing, currentRing);
  return ring ? <Ringing key={ring.key} ring={ring} /> : null;
}

function Ringing({ ring }: { ring: Ring }) {
  const { alarms } = useStore();
  const alarm = ring.alarmId ? alarms.find((a) => a.id === ring.alarmId) : undefined;
  const [retry, setRetry] = useState(0);
  const [rebuzz, setRebuzz] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let stop = () => {};
    const t = setTimeout(() => { if (ring.sound) stop = loopSound(ring.soundId); }, retry ? 0 : ring.delayMs);
    return () => { clearTimeout(t); stop(); };
  }, [retry]);

  useEffect(() => {
    const pattern = ALARM_VIBRATION[ring.vibration];
    return pattern ? startVibration(pattern) : undefined;
  }, [rebuzz]);

  useEffect(() => {
    const t = setTimeout(() => stopRing(ring), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let gone = false;
    const run = (still: boolean) => {
      if (still || gone) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      ]));
      loop.start();
    };
    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.()).then((v) => run(!!v)).catch(() => run(false));
    return () => { gone = true; loop?.stop(); };
  }, []);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  return (
    <Modal visible animationType="fade" onRequestClose={() => stopRing(ring)} statusBarTranslucent>
      <View style={s.page}>
        <View style={s.middle}>
          <Animated.View style={[s.bell, { transform: [{ scale }] }]}>
            <Ionicons name="alarm" size={64} color={A.core} />
          </Animated.View>
          <Text style={s.time}>{clockOf(new Date(ring.at).toISOString())}</Text>
          <Text style={s.title} numberOfLines={3}>{ring.title}</Text>
          {ring.sound && (
            <Pressable onPress={() => setRetry((n) => n + 1)} accessibilityRole="button" style={(st) => [s.soundBtn, smooth, hovered(st) && { backgroundColor: C.card2 }]}>
              <Ionicons name="volume-high-outline" size={16} color={C.muted} />
              <Text style={s.small}>{soundLabel(ring.soundId)} · No sound? Tap here</Text>
            </Pressable>
          )}
          {Platform.OS === 'web' && ring.vibration !== 'none' && canVibrate() && (
            <>
              <Pressable onPress={() => setRebuzz((n) => n + 1)} accessibilityRole="button" style={(st) => [s.soundBtn, smooth, hovered(st) && { backgroundColor: C.card2 }]}>
                <Ionicons name="phone-portrait-outline" size={16} color={C.muted} />
                <Text style={s.small}>No buzz? Tap here</Text>
              </Pressable>
              {rebuzz > 0 && (
                <Text style={[s.small, { textAlign: 'center', maxWidth: 320 }]}>Still nothing? Chrome stays still when the phone is on silent or Do Not Disturb, or when touch or media vibration is off in your phone's vibration settings.</Text>
              )}
            </>
          )}
          {ring.vibration !== 'none' && !canVibrate() && (
            <Text style={[s.small, { textAlign: 'center', maxWidth: 320 }]}>This browser cannot vibrate. Vibration works in the Forge Android app, and in Chrome on an Android phone.</Text>
          )}
        </View>
        <View style={{ gap: 12, width: '100%', maxWidth: 420 }}>
          <Pressable onPress={() => snoozeRing(ring, alarm)} accessibilityRole="button" accessibilityLabel={`Snooze ${ring.snooze} minutes`} style={(st) => [s.btn, s.snooze, smooth, hovered(st) && { backgroundColor: C.card2 }]}>
            <Ionicons name="moon-outline" size={22} color={C.text} />
            <Text style={s.btnText}>Snooze {ring.snooze} min</Text>
          </Pressable>
          <Pressable onPress={() => stopRing(ring)} accessibilityRole="button" accessibilityLabel="Stop alarm" style={(st) => [s.btn, s.stop, smooth, hovered(st) && { opacity: 0.85 }]}>
            <Ionicons name="stop" size={24} color="#000" />
            <Text style={[s.btnText, { color: '#000' }]}>Stop</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg, alignItems: 'center', padding: 24, paddingTop: 48, paddingBottom: 48 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  bell: { width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: A.core, backgroundColor: A.core + '1f' },
  time: { color: C.text, fontFamily: F.display, fontSize: 24 },
  title: { color: C.text, fontFamily: F.display, fontSize: 18, textAlign: 'center' },
  soundBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: R.sm },
  small: { color: C.muted, fontFamily: F.body, fontSize: 12 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: R.md, minHeight: 68 },
  snooze: { borderWidth: 1, borderColor: C.border, backgroundColor: C.card },
  stop: { backgroundColor: A.over, minHeight: 84 },
  btnText: { color: C.text, fontFamily: F.display, fontSize: 18 },
});
