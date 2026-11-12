import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { Exercise } from '../lib/exercises';
import { A, C, F } from '../lib/theme';
import { usePageWidth } from './ui';

/**
 * A front and back body that lights up the muscles an exercise works: main muscles in red, helpers in blue, the rest
 * dim. Drawn from each exercise's own primary and secondary muscle lists, so every exercise in the library has one.
 * Shapes are drawn for the left side only (the half with x under 50) and mirrored for the right.
 */
type Region = { muscle: string; d: string[]; mirror?: boolean };

const FRONT: Region[] = [
  { muscle: 'neck', d: ['M45 22 L55 22 L56 30 L44 30 Z'], mirror: false },
  { muscle: 'traps', d: ['M44 30 L31 37 L36 40 L46 33 Z'] },
  { muscle: 'shoulders', d: ['M30 37 Q21 38 19 48 Q20 54 27 54 Q33 48 34 40 Z'] },
  { muscle: 'chest', d: ['M49 38 L49 60 Q38 64 31 55 Q30 43 38 38 Z'] },
  { muscle: 'abdominals', d: ['M43 62 L49 62 L49 100 Q44 100 43 92 Z'] },
  { muscle: 'biceps', d: ['M19 56 Q14 68 16 80 L24 80 Q26 68 25 56 Z'] },
  { muscle: 'forearms', d: ['M15 83 Q10 98 11 112 L19 112 Q23 98 24 83 Z'] },
  { muscle: 'abductors', d: ['M26 100 L32 100 L32 124 L27 124 Z'] },
  { muscle: 'quadriceps', d: ['M33 102 L49 102 L48 152 Q41 158 35 152 Z'] },
  { muscle: 'adductors', d: ['M44 106 L49 106 L49 140 L45 140 Z'] },
  { muscle: 'calves', d: ['M35 160 L46 160 L44 200 L37 200 Z'] },
];

const BACK: Region[] = [
  { muscle: 'neck', d: ['M45 22 L55 22 L56 30 L44 30 Z'], mirror: false },
  { muscle: 'traps', d: ['M49 28 L33 38 L49 66 L49 28 Z'] },
  { muscle: 'shoulders', d: ['M31 38 Q21 39 19 49 Q20 55 27 55 Q34 49 35 41 Z'] },
  { muscle: 'middle back', d: ['M48 46 L38 46 L38 62 L48 62 Z'] },
  { muscle: 'lats', d: ['M37 52 L31 54 Q30 74 40 90 L49 90 L48 66 Z'] },
  { muscle: 'lower back', d: ['M43 82 L49 82 L49 100 L43 100 Z'] },
  { muscle: 'triceps', d: ['M19 57 Q14 69 16 81 L24 81 Q26 69 25 57 Z'] },
  { muscle: 'forearms', d: ['M15 84 Q10 99 11 113 L19 113 Q23 99 24 84 Z'] },
  { muscle: 'abductors', d: ['M26 98 L32 98 L32 118 L27 118 Z'] },
  { muscle: 'glutes', d: ['M33 100 Q32 114 40 118 Q47 118 49 112 L49 100 Z'] },
  { muscle: 'hamstrings', d: ['M34 120 L49 120 L48 154 Q41 158 35 154 Z'] },
  { muscle: 'calves', d: ['M35 160 Q33 178 37 198 L45 198 Q48 178 46 160 Z'] },
];

const MAIN = A.over;
const HELP = A.protein;
const DIM = '#2b2b2b';
const HEAD = '#3a3a3a';

function Body({ regions, main, help, width }: { regions: Region[]; main: Set<string>; help: Set<string>; width: number }) {
  const fill = (m: string) => (main.has(m) ? MAIN : help.has(m) ? HELP : DIM);
  const height = (width * 210) / 100;
  return (
    <Svg width={width} height={height} viewBox="0 0 100 210">
      <Circle cx={50} cy={13} r={9} fill={HEAD} />
      {regions.map((r) => (
        <G key={r.muscle}>
          {r.d.map((d, i) => (
            <Path key={`l${i}`} d={d} fill={fill(r.muscle)} stroke="#000" strokeWidth={0.8} strokeLinejoin="round" />
          ))}
          {r.mirror !== false && (
            <G transform="translate(100 0) scale(-1 1)">
              {r.d.map((d, i) => (
                <Path key={`r${i}`} d={d} fill={fill(r.muscle)} stroke="#000" strokeWidth={0.8} strokeLinejoin="round" />
              ))}
            </G>
          )}
        </G>
      ))}
    </Svg>
  );
}

export function MuscleMap({ exercise }: { exercise: Exercise }) {
  const page = usePageWidth();
  const w = Math.min(150, Math.floor((page - 24) / 2));
  const main = new Set(exercise.primary);
  const help = new Set(exercise.secondary.filter((m) => !main.has(m)));
  return (
    <View>
      <View style={st.row}>
        <View style={st.col}>
          <Body regions={FRONT} main={main} help={help} width={w} />
          <Text style={st.view}>Front</Text>
        </View>
        <View style={st.col}>
          <Body regions={BACK} main={main} help={help} width={w} />
          <Text style={st.view}>Back</Text>
        </View>
      </View>
      <View style={st.legend}>
        <View style={st.key}><View style={[st.dot, { backgroundColor: MAIN }]} /><Text style={st.keyText}>Main muscles</Text></View>
        {help.size > 0 && <View style={st.key}><View style={[st.dot, { backgroundColor: HELP }]} /><Text style={st.keyText}>Helps</Text></View>}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  col: { alignItems: 'center', gap: 2 },
  view: { color: C.muted, fontFamily: F.bodyMed, fontSize: 11, letterSpacing: 0.6 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 18, marginTop: 8 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  keyText: { color: C.muted, fontFamily: F.body, fontSize: 12 },
});
