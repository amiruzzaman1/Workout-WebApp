import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { todayISO, visitSeconds } from '../lib/progress';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { A, C, F, R } from '../lib/theme';
import {
  addDays, DEFAULT_PREFS, Entry, fmtLong, loadPrefs, ReportItem, ReportPrefs, REPORT_ITEMS, savePrefs, Summary, summarize,
} from '../lib/timeReport';
import { catColor, useRunningTimer, useTimeCategories } from './DayTrackers';
import { Button, Card, Chip, hovered, HoverTip, Row, Section, smooth } from './ui';

const GYM = 'Workout';
const colorOf = (name: string) => (name === GYM ? A.up : catColor(name));

// ---------------- saved choices ----------------

let cache: ReportPrefs | null = null;
const subs = new Set<(p: ReportPrefs) => void>();

/** What the Dashboard shows. Saved on this device, shared by every screen that uses it. */
export function useReportPrefs() {
  const [prefs, setPrefs] = useState<ReportPrefs>(cache ?? DEFAULT_PREFS);
  useEffect(() => {
    subs.add(setPrefs);
    if (cache) setPrefs(cache);
    else loadPrefs().then((p) => { cache = p; subs.forEach((s) => s(p)); });
    return () => { subs.delete(setPrefs); };
  }, []);
  const update = (next: ReportPrefs) => {
    cache = next;
    savePrefs(next);
    subs.forEach((s) => s(next));
  };
  return [prefs, update] as const;
}

// ---------------- the data ----------------

/** Every block of tracked time on every day: the recent ones from the app, older ones fetched once. Gym visits count too. */
export function useTimeEntries(): Entry[] {
  const { activities, visits } = useStore();
  const { running, seconds } = useRunningTimer();
  const [older, setOlder] = useState<Entry[]>([]);
  // The app keeps the last 365 days in memory; anything before that is fetched once for the all time total.
  const cutoff = useMemo(() => addDays(todayISO(), -365), []);

  useEffect(() => {
    let live = true;
    (async () => {
      const rows: Entry[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('activity_logs').select('day,title,category,minutes').lt('day', cutoff).order('day').order('id').range(from, from + 999);
        if (error || !data) break;
        for (const r of data as { day: string; title: string; category: string | null; minutes: number | null }[]) rows.push({ day: r.day, title: r.title, category: r.category ?? 'Other', min: Number(r.minutes) || 0 });
        if (data.length < 1000) break;
      }
      if (live) setOlder(rows);
    })().catch(() => {});
    return () => { live = false; };
  }, [cutoff]);

  const runningMin = Math.floor(seconds / 60);
  return useMemo(() => {
    const out: Entry[] = [...older];
    for (const a of activities) out.push({ day: a.day, title: a.title, category: a.category ?? 'Other', min: a.id === running?.id ? runningMin : a.minutes ?? 0 });
    for (const v of visits) out.push({ day: v.visit_date, title: v.session_title || 'Gym', category: GYM, min: Math.round(visitSeconds(v) / 60) });
    return out;
  }, [older, activities, visits, running?.id, runningMin]);
}

// ---------------- small pieces ----------------

function Tile({ label, min, color }: { label: string; min: number; color: string }) {
  return (
    <View style={[st.tile, { borderTopColor: color }]}>
      <Text style={[st.tileV, { color }]}>{fmtLong(min)}</Text>
      <Text style={st.small}>{label}</Text>
    </View>
  );
}

/** Two bars side by side: the focus categories and everything else. */
function FocusBlock({ s, focus }: { s: Summary; focus: string[] }) {
  const all = s.focus + s.other;
  const pct = all > 0 ? Math.round((s.focus / all) * 100) : 0;
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <Text style={[st.big, { color: A.up }]}>{pct}%</Text>
          <Text style={st.small}>of your time was focus</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={st.legendV}>{fmtLong(s.focus)}</Text>
          <Text style={st.small}>focus</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[st.legendV, { color: C.muted }]}>{fmtLong(s.other)}</Text>
          <Text style={st.small}>everything else</Text>
        </View>
      </Row>
      {all > 0 && (
        <View style={st.stack}>
          <HoverTip style={{ flex: Math.max(s.focus, 0.0001) }} align="start" lines={[`Focus: ${fmtLong(s.focus)}`, `${pct}% of ${fmtLong(all)}`]}>
            <View style={{ flex: 1, backgroundColor: A.up, borderRadius: 3 }} />
          </HoverTip>
          <HoverTip style={{ flex: Math.max(s.other, 0.0001) }} align="end" lines={[`Everything else: ${fmtLong(s.other)}`, `${100 - pct}% of ${fmtLong(all)}`]}>
            <View style={{ flex: 1, backgroundColor: '#3a3a3a', borderRadius: 3 }} />
          </HoverTip>
        </View>
      )}
      <Text style={st.small}>Focus is {focus.length ? focus.join(', ') : 'not set yet. Tap Edit to choose it.'}</Text>
    </Card>
  );
}

function CategoryBars({ s }: { s: Summary }) {
  const max = Math.max(1, ...s.byCat.map((c) => c.min));
  const total = s.byCat.reduce((a, c) => a + c.min, 0) || 1;
  return (
    <Card style={{ gap: 12 }}>
      {s.byCat.map((c) => (
        <View key={c.name} style={{ gap: 5 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row style={{ gap: 7, flexShrink: 1 }}>
              <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: colorOf(c.name) }} />
              <Text style={st.rowName} numberOfLines={1}>{c.name}</Text>
            </Row>
            <Text style={[st.rowV, { color: colorOf(c.name) }]}>{fmtLong(c.min)}</Text>
          </Row>
          <HoverTip align="start" lines={[`${c.name}: ${fmtLong(c.min)}`, `${Math.round((c.min / total) * 100)}% of ${fmtLong(total)}`]}>
            <View style={st.track}><View style={{ width: `${Math.max(2, (c.min / max) * 100)}%`, height: '100%', backgroundColor: colorOf(c.name), borderRadius: 3 }} /></View>
          </HoverTip>
        </View>
      ))}
    </Card>
  );
}

function TaskList({ s, limit }: { s: Summary; limit: number }) {
  return (
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      {s.byTask.slice(0, limit).map((t, i) => (
        <View key={`${t.category}|${t.title}`} style={[st.taskRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.rowName} numberOfLines={1}>{t.title}</Text>
            <Text style={st.small}>{t.category}</Text>
          </View>
          <Text style={[st.rowV, { color: colorOf(t.category) }]}>{fmtLong(t.min)}</Text>
        </View>
      ))}
    </Card>
  );
}

// ---------------- the report, shared by the Dashboard and the Reports page ----------------

/** The chosen parts of the report. `items` decides what shows, in a fixed order. */
export function ReportParts({ s, prefs, items, taskLimit = 5 }: { s: Summary; prefs: ReportPrefs; items: ReportItem[]; taskLimit?: number }) {
  const has = (i: ReportItem) => items.includes(i);
  const tiles: { id: ReportItem; label: string; min: number; color: string }[] = [
    { id: 'total', label: s.since ? 'All days together' : 'All days', min: s.total, color: A.water },
    { id: 'today', label: 'Today', min: s.today, color: A.carbs },
    { id: 'week', label: 'This week', min: s.week, color: A.protein },
    { id: 'month', label: 'Last 30 days', min: s.month, color: A.fat },
  ];
  const shownTiles = tiles.filter((t) => has(t.id));
  return (
    <View style={{ gap: 12 }}>
      {shownTiles.length > 0 && (
        <Row wrap style={{ gap: 10 }}>
          {shownTiles.map((t) => <Tile key={t.id} label={t.label} min={t.min} color={t.color} />)}
        </Row>
      )}
      {has('focus') && <FocusBlock s={s} focus={prefs.focus} />}
      {has('categories') && s.byCat.length > 0 && <CategoryBars s={s} />}
      {has('tasks') && s.byTask.length > 0 && <TaskList s={s} limit={taskLimit} />}
    </View>
  );
}

// ---------------- the Dashboard section ----------------

export function TimeReportCard() {
  const router = useRouter();
  const entries = useTimeEntries();
  const [prefs, setPrefs] = useReportPrefs();
  const [editing, setEditing] = useState(false);
  const s = useMemo(() => summarize(entries, prefs, todayISO()), [entries, prefs]);

  return (
    <Section
      title="Time report" icon="stats-chart" color={A.water} big
      right={<Button small kind="secondary" icon="create-outline" title="Edit" label="Choose what the time report shows" onPress={() => setEditing(true)} />}
    >
      {prefs.items.length === 0 ? (
        <Card><Text style={st.help}>Nothing is chosen yet. Tap Edit to pick what to show here.</Text></Card>
      ) : s.total === 0 ? (
        <Card><Text style={st.help}>{prefs.cats ? 'No time tracked in the chosen categories yet.' : 'Track your study, work or anything else on the Tracker tab and your totals show here.'}</Text></Card>
      ) : (
        <ReportParts s={s} prefs={prefs} items={prefs.items} />
      )}
      {prefs.cats && <Text style={st.small}>Only counting {prefs.cats.join(', ') || 'no categories'}.</Text>}
      <Button small kind="secondary" icon="document-text-outline" tint={A.water} title="Full report" onPress={() => router.push('/tracker/report')} style={{ alignSelf: 'flex-start' }} />
      <ReportEditor visible={editing} prefs={prefs} onChange={setPrefs} onClose={() => setEditing(false)} />
    </Section>
  );
}

// ---------------- the editor ----------------

function CheckRow({ label, hint, on, onPress }: { label: string; hint?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={(p) => [st.check, smooth, hovered(p) && { backgroundColor: C.card2 }]}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? A.water : C.muted} />
      <View style={{ flex: 1 }}>
        <Text style={st.rowName}>{label}</Text>
        {!!hint && <Text style={st.small}>{hint}</Text>}
      </View>
    </Pressable>
  );
}

/** Pick what the Dashboard shows, which categories count, and which count as focus. Every change saves straight away. */
export function ReportEditor({ visible, prefs, onChange, onClose }: { visible: boolean; prefs: ReportPrefs; onChange: (p: ReportPrefs) => void; onClose: () => void }) {
  const { categories } = useTimeCategories();
  const all = useMemo(() => [...categories, ...(categories.includes(GYM) ? [] : [GYM])], [categories]);
  const toggleItem = (id: ReportItem) => {
    const items = prefs.items.includes(id) ? prefs.items.filter((i) => i !== id) : REPORT_ITEMS.map((r) => r.id).filter((i) => i === id || prefs.items.includes(i));
    onChange({ ...prefs, items });
  };
  const included = (c: string) => !prefs.cats || prefs.cats.some((x) => x.toLowerCase() === c.toLowerCase());
  const toggleCat = (c: string) => {
    const cur = prefs.cats ?? all;
    const next = included(c) ? cur.filter((x) => x.toLowerCase() !== c.toLowerCase()) : [...cur, c];
    onChange({ ...prefs, cats: next.length >= all.length ? null : next });
  };
  const toggleFocus = (c: string) => {
    const on = prefs.focus.some((x) => x.toLowerCase() === c.toLowerCase());
    onChange({ ...prefs, focus: on ? prefs.focus.filter((x) => x.toLowerCase() !== c.toLowerCase()) : [...prefs.focus, c] });
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.overlay}>
        <View style={st.sheet}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={st.sheetTitle}>What the time report shows</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close"><Ionicons name="close" size={22} color={C.muted} /></Pressable>
          </Row>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 4 }}>
            <Text style={st.group}>Show on the Dashboard</Text>
            {REPORT_ITEMS.map((r) => <CheckRow key={r.id} label={r.label} hint={r.hint} on={prefs.items.includes(r.id)} onPress={() => toggleItem(r.id)} />)}

            <Text style={[st.group, { marginTop: 12 }]}>Count these categories</Text>
            <Text style={st.small}>Every number above only adds up the categories you tick.</Text>
            <Row wrap style={{ gap: 8 }}>
              <Chip label="All" active={!prefs.cats} onPress={() => onChange({ ...prefs, cats: null })} />
              {all.map((c) => <Chip key={c} label={c} dot={colorOf(c)} active={included(c) && !!prefs.cats} onPress={() => toggleCat(c)} />)}
            </Row>

            <Text style={[st.group, { marginTop: 12 }]}>Count as focus</Text>
            <Text style={st.small}>The focus bar compares these with everything else, so pick the things you want more of.</Text>
            <Row wrap style={{ gap: 8 }}>
              {all.map((c) => <Chip key={c} label={c} dot={colorOf(c)} active={prefs.focus.some((x) => x.toLowerCase() === c.toLowerCase())} onPress={() => toggleFocus(c)} />)}
            </Row>
          </ScrollView>
          <Button icon="checkmark" title="Done" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  tile: { flexGrow: 1, flexBasis: 140, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderTopWidth: 2, borderRadius: R.md, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  tileV: { fontFamily: F.display, fontSize: 24, letterSpacing: -0.6 },
  small: { color: C.muted, fontFamily: F.bodyMed, fontSize: 12 },
  help: { color: C.muted, fontFamily: F.body, fontSize: 13, lineHeight: 19 },
  big: { fontFamily: F.display, fontSize: 24, letterSpacing: -0.6 },
  legendV: { color: C.text, fontFamily: F.display, fontSize: 16, letterSpacing: -0.3 },
  stack: { flexDirection: 'row', gap: 2, height: 12 },
  track: { height: 8, backgroundColor: '#242424', borderRadius: 3, overflow: 'hidden' },
  rowName: { color: C.text, fontFamily: F.bodySemi, fontSize: 14 },
  rowV: { fontFamily: F.display, fontSize: 15, letterSpacing: -0.3 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '92%', backgroundColor: C.card, borderWidth: 1, borderColor: C.borderStrong, borderRadius: R.lg, padding: 16, gap: 12 },
  sheetTitle: { color: C.text, fontFamily: F.display, fontSize: 18, letterSpacing: -0.4 },
  group: { color: C.muted, fontFamily: F.bodySemi, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase' },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 6, borderRadius: R.md },
});
