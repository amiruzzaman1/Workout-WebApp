import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ReportEditor, ReportParts, useReportPrefs, useTimeEntries } from '../../../src/components/TimeReport';
import { Button, Card, Chip, H1, HoverTip, P, Row, Screen, Section } from '../../../src/components/ui';
import { todayISO } from '../../../src/lib/progress';
import { A, C, F, R } from '../../../src/lib/theme';
import { addDays, fmtLong, mondayOfDay, summarize } from '../../../src/lib/timeReport';

type Range = 'today' | '7' | '30' | 'all';
const RANGES: [Range, string][] = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['all', 'All days']];
type Cell = { key: string; label: string; value: number; caption: string };

/** A calendar of tiles: the more time, the brighter the tile. Days line up under Monday to Sunday; all days shows weeks. */
function HeatGrid({ cells, weekly, compact }: { cells: Cell[]; weekly: boolean; compact: boolean }) {
  const cols = weekly ? 4 : 7;
  const max = Math.max(1, ...cells.map((c) => c.value));
  const lead = weekly || compact || cells.length === 0 ? 0 : (new Date(`${cells[0].key}T12:00:00`).getDay() + 6) % 7;
  const slots: (Cell | null)[] = [...Array(lead).fill(null), ...cells];
  const total = cells.reduce((a, c) => a + c.value, 0);
  return (
    <Card style={{ gap: 10 }}>
      {!weekly && (
        <View style={st.gridRow}>
          {(compact ? cells.map((c) => 'SMTWTFS'[new Date(`${c.key}T12:00:00`).getDay()]) : ['M', 'T', 'W', 'T', 'F', 'S', 'S']).map((d, i) => <Text key={i} style={[st.dow, { width: `${100 / 7}%` }]}>{d}</Text>)}
        </View>
      )}
      <View style={st.gridRow}>
        {slots.map((c, i) => {
          const col = i % cols;
          const w = `${100 / cols}%` as const;
          if (!c) return <View key={`b${i}`} style={{ width: w, padding: 3 }}><View style={{ aspectRatio: compact ? 0.8 : 1 }} /></View>;
          const f = c.value / max;
          return (
            <HoverTip
              key={c.key} style={{ width: w, padding: 3 }} align={col === 0 ? 'start' : col === cols - 1 ? 'end' : 'center'}
              lines={[c.caption, total > 0 ? `${Math.round((c.value / total) * 100)}% of ${fmtLong(total)}` : '']}
            >
              <View style={[st.cell, { aspectRatio: compact ? 0.8 : 1 }]}>
                {c.value > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: A.water, opacity: 0.18 + 0.82 * f }]} />}
                <Text style={[st.cellTop, f > 0.55 && { color: '#000' }]}>{weekly ? c.label : c.label.split('/')[0]}</Text>
                {c.value > 0 && <Text style={[st.cellV, f > 0.55 && { color: '#000' }]} numberOfLines={1}>{c.value >= 60 ? `${Math.floor(c.value / 60)}h${c.value % 60 ? String(c.value % 60).padStart(2, '0') : ''}` : `${c.value}m`}</Text>}
              </View>
            </HoverTip>
          );
        })}
      </View>
      <Row style={{ justifyContent: 'flex-end', gap: 6 }}>
        <Text style={st.small}>Less</Text>
        {[0.18, 0.4, 0.65, 1].map((o) => <View key={o} style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: A.water, opacity: o }} />)}
        <Text style={st.small}>More</Text>
      </Row>
    </Card>
  );
}

const dayLabel = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

export default function ReportScreen() {
  const entries = useTimeEntries();
  const [prefs, setPrefs] = useReportPrefs();
  const [range, setRange] = useState<Range>('7');
  const [editing, setEditing] = useState(false);
  const today = todayISO();
  const from = range === 'today' ? today : range === '7' ? addDays(today, -6) : range === '30' ? addDays(today, -29) : undefined;

  const s = useMemo(() => summarize(entries, prefs, today, from), [entries, prefs, today, from]);
  const rangeTotal = s.byCat.reduce((a, c) => a + c.min, 0);

  // One bar per day for 7 and 30 days, one per week for all days.
  const bars = useMemo(() => {
    if (range === 'today') return [];
    const wanted = prefs.cats ? new Set(prefs.cats.map((c) => c.toLowerCase())) : null;
    const by = new Map<string, number>();
    for (const e of entries) {
      if (e.min <= 0 || e.day > today || (wanted && !wanted.has(e.category.toLowerCase()))) continue;
      const k = range === 'all' ? mondayOfDay(e.day) : e.day;
      by.set(k, (by.get(k) ?? 0) + e.min);
    }
    const keys: string[] = [];
    if (range === 'all') {
      const first = [...by.keys()].sort()[0];
      const start = first ? mondayOfDay(first) : mondayOfDay(today);
      let k = mondayOfDay(today);
      for (let i = 0; i < 12 && k >= start; i++) { keys.unshift(k); k = addDays(k, -7); }
    } else {
      const n = range === '7' ? 7 : 30;
      for (let i = n - 1; i >= 0; i--) keys.push(addDays(today, -i));
    }
    return keys.map((k) => {
      const v = by.get(k) ?? 0;
      return { key: k, label: dayLabel(k), value: Math.round(v), caption: `${range === 'all' ? 'Week of ' : ''}${dayLabel(k)}: ${v ? fmtLong(v) : 'nothing tracked'}` };
    });
  }, [entries, prefs.cats, range, today]);

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <H1>Time report</H1>
      <P muted>Where your time went. Study and work against gaming and everything else.</P>

      <Row wrap style={{ gap: 8 }}>
        {RANGES.map(([k, label]) => <Chip key={k} label={label} active={range === k} onPress={() => setRange(k)} />)}
      </Row>

      <Card style={{ gap: 2 }}>
        <Text style={st.big}>{fmtLong(rangeTotal)}</Text>
        <Text style={st.small}>
          {range === 'today' ? 'tracked today' : range === 'all' ? `tracked in total${s.since ? `, since ${dayLabel(s.since)}` : ''}` : `tracked in the last ${range} days`}
        </Text>
        {prefs.cats && <Text style={st.small}>Only counting {prefs.cats.join(', ') || 'no categories'}.</Text>}
      </Card>

      {bars.length > 0 && (
        <Section title={range === 'all' ? 'Per week' : 'Per day'} icon="bar-chart-outline" color={A.water}>
          <HeatGrid cells={bars} weekly={range === 'all'} compact={range === '7'} />
        </Section>
      )}

      <ReportParts s={s} prefs={prefs} items={['focus', 'categories', 'tasks']} taskLimit={15} />

      <View style={{ gap: 8, marginTop: 8 }}>
        <Button kind="secondary" icon="create-outline" tint={A.water} title="Choose what shows on the Dashboard" onPress={() => setEditing(true)} />
      </View>
      <ReportEditor visible={editing} prefs={prefs} onChange={setPrefs} onClose={() => setEditing(false)} />
    </Screen>
  );
}

const st = StyleSheet.create({
  gridRow: { flexDirection: 'row', flexWrap: 'wrap' },
  dow: { color: C.muted, fontFamily: F.bodySemi, fontSize: 10, textAlign: 'center', letterSpacing: 1 },
  cell: { width: '100%', backgroundColor: '#1c1c1c', borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 1 },
  cellTop: { color: C.muted, fontFamily: F.bodySemi, fontSize: 10 },
  cellV: { color: C.text, fontFamily: F.display, fontSize: 11, letterSpacing: -0.2 },
  big: { color: C.text, fontFamily: F.display, fontSize: 24, letterSpacing: -0.6 },
  small: { color: C.muted, fontFamily: F.bodyMed, fontSize: 12 },
});
