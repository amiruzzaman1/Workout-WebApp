import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Exercise, imageUrls } from '../lib/exercises';
import { C, F, R } from '../lib/theme';
import { mono } from './ui';

/**
 * Plays the exercise's start and end photos as a smooth, looping animation on a light card: it eases from the start
 * position to the finish and back, with a Start or Finish label, a round pause button and a full screen button.
 * Tap the card or the round button to pause. Stops moving when the phone's reduce motion setting is on.
 */
function Player({ exercise, height, onExpand, big }: { exercise: Exercise; height: number; onExpand?: () => void; big?: boolean }) {
  const urls = imageUrls(exercise);
  const fade = useRef(new Animated.Value(0)).current;
  const [paused, setPaused] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [phase, setPhase] = useState<'Start' | 'Finish'>('Start');

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
  }, []);

  useEffect(() => {
    const id = fade.addListener(({ value }) => setPhase((p) => (value > 0.5 ? (p === 'Finish' ? p : 'Finish') : p === 'Start' ? p : 'Start')));
    return () => fade.removeListener(id);
  }, [fade]);

  useEffect(() => {
    if (urls.length < 2 || paused || reduce) return;
    const ease = Easing.inOut(Easing.cubic);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(600),
        Animated.timing(fade, { toValue: 1, duration: 900, easing: ease, useNativeDriver: false }),
        Animated.delay(600),
        Animated.timing(fade, { toValue: 0, duration: 900, easing: ease, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [urls.length, paused, reduce, fade]);

  if (urls.length === 0) {
    return (
      <View style={[st.box, { height, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }]}>
        <Text style={{ color: C.muted, fontFamily: F.body }}>No animation for this exercise</Text>
      </View>
    );
  }

  const stopped = paused || reduce;
  return (
    <Pressable onPress={() => setPaused((p) => !p)} accessibilityRole="button" accessibilityLabel={stopped ? 'Play the exercise animation' : 'Pause the exercise animation'} style={[st.box, { height }]}>
      <Image source={{ uri: urls[0] }} style={[st.img, mono]} resizeMode="contain" />
      {urls[1] && <Animated.Image source={{ uri: urls[1] }} style={[st.img, mono, { opacity: fade }]} resizeMode="contain" />}
      {urls.length > 1 && (
        <View style={st.phase}>
          <Text style={st.phaseText}>{phase.toUpperCase()}</Text>
        </View>
      )}
      <View style={st.round} pointerEvents="none">
        <Ionicons name={stopped ? 'play' : 'pause'} size={14} color="#222" />
      </View>
      {onExpand && !big && (
        <Pressable onPress={onExpand} hitSlop={8} accessibilityRole="button" accessibilityLabel="Open the animation full screen" style={st.expand}>
          <Ionicons name="expand-outline" size={16} color="#222" />
        </Pressable>
      )}
    </Pressable>
  );
}

export function ExerciseAnimation({ exercise, height = 280 }: { exercise: Exercise; height?: number }) {
  const [full, setFull] = useState(false);
  const { height: winH } = useWindowDimensions();
  return (
    <>
      <Player exercise={exercise} height={height} onExpand={() => setFull(true)} />
      <Modal visible={full} transparent animationType="fade" onRequestClose={() => setFull(false)}>
        <View style={st.overlay}>
          <Pressable onPress={() => setFull(false)} style={st.close} accessibilityRole="button" accessibilityLabel="Close full screen">
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
          <View style={{ width: '100%', maxWidth: 720, paddingHorizontal: 16 }}>
            <Player exercise={exercise} height={Math.min(560, winH * 0.7)} big />
            <Text style={st.fullName}>{exercise.name}</Text>
          </View>
        </View>
      </Modal>
    </>
  );
}

export function ExerciseThumb({ exercise, size = 52 }: { exercise: Exercise; size?: number }) {
  const url = imageUrls(exercise)[0];
  if (!url) {
    return (
      <View style={{ width: size, height: size, borderRadius: R.sm, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.muted, fontFamily: F.display, fontSize: size / 3 }}>{exercise.name.slice(0, 1)}</Text>
      </View>
    );
  }
  return <Image source={{ uri: url }} style={[{ width: size, height: size, borderRadius: R.sm, backgroundColor: '#fff' }, mono]} />;
}

const st = StyleSheet.create({
  box: { width: '100%', backgroundColor: '#f3f1f3', borderRadius: R.lg, overflow: 'hidden' },
  img: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  phase: { position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(0,0,0,0.78)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  phaseText: { color: '#fff', fontSize: 10, fontFamily: F.bodySemi, letterSpacing: 1 },
  round: { position: 'absolute', top: 12, right: 12, width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: '#222', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.7)' },
  expand: { position: 'absolute', right: 12, bottom: 12, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', top: 40, right: 20, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  fullName: { color: '#fff', fontFamily: F.display, fontSize: 18, textAlign: 'center', marginTop: 14 },
});
