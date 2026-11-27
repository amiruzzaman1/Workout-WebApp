import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BarChart } from '../../../src/components/BarChart';
import { ReportEditor, ReportParts, useReportPrefs, useTimeEntries } from '../../../src/components/TimeReport';
import { Button, Card, Chip, H1, P, Row, Screen, Section } from '../../../src/components/ui';
import { todayISO } from '../../../src/lib/progress';
import { A, C, F, R } from '../../../src/lib/theme';
import { addDays, fmtLong, mondayOfDay, summarize } from '../../../src/lib/timeReport';

type Range = 'today' | '7' | '30' | 'all';
const RANGES: [Range, string][] = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['all', 'All days']];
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
      return { label: dayLabel(k), value: Math.round(v), caption: `${range === 'all' ? 'Week of ' : ''}${dayLabel(k)}: ${v ? fmtLong(v) : 'nothing tracked'}` };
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
          <BarChart data={bars} height={110} color={A.water} emptyText="Track time on the Tracker tab to see it here" />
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
  big: { color: C.text, fontFamily: F.display, fontSize: 24, letterSpacing: -0.6 },
  small: { color: C.muted, fontFamily: F.bodyMed, fontSize: 12 },
});
