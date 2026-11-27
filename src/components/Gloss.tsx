import { useId } from 'react';
import { LinearGradient, Stop } from 'react-native-svg';

/** Mixes a #rrggbb colour towards white. */
export function lighten(hex: string, t: number) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.round(v + (255 - v) * t);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/** A prefix for gradient ids that is unique to this chart, so two charts never share a gradient. */
export function useGlossId() {
  return `gloss${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

/** A soft shine for a ring or arc: lighter at one end, fading into its own colour. Put inside <Defs>. */
export function Gloss({ id, color, from, to }: { id: string; color: string; from: [number, number]; to: [number, number] }) {
  return (
    <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>
      <Stop offset="0" stopColor={lighten(color, 0.6)} />
      <Stop offset="0.5" stopColor={lighten(color, 0.12)} />
      <Stop offset="1" stopColor={color} />
    </LinearGradient>
  );
}
