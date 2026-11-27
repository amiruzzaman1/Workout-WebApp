import AsyncStorage from '@react-native-async-storage/async-storage';

// The time report: everything tracked on the Tracker tab (plus gym time), added up across all days, with a choice of
// what the Dashboard shows. The choice is saved on this device (AsyncStorage), like the coach and sound settings.

/** One block of tracked time on one day. */
export type Entry = { day: string; category: string; title: string; min: number };

export type ReportItem = 'total' | 'today' | 'week' | 'month' | 'focus' | 'categories' | 'tasks';

export const REPORT_ITEMS: { id: ReportItem; label: string; hint: string }[] = [
  { id: 'total', label: 'Total time, all days', hint: 'Everything you have tracked together' },
  { id: 'today', label: 'Today', hint: 'Time tracked today' },
  { id: 'week', label: 'This week', hint: 'Since Monday' },
  { id: 'month', label: 'Last 30 days', hint: 'The last 30 days including today' },
  { id: 'focus', label: 'Focus and everything else', hint: 'How much of your time went on your focus categories' },
  { id: 'categories', label: 'By category', hint: 'Each category, all days together' },
  { id: 'tasks', label: 'Top tasks', hint: 'What you spent the most time on' },
];

export type ReportPrefs = {
  /** What the Dashboard shows, in the order of REPORT_ITEMS. */
  items: ReportItem[];
  /** Categories counted in every number. null means all of them. */
  cats: string[] | null;
  /** Categories that count as focus time. */
  focus: string[];
};

export const DEFAULT_PREFS: ReportPrefs = { items: ['total', 'week', 'focus', 'categories'], cats: null, focus: ['Study', 'Work', 'Project'] };

const KEY = 'forge.timeReport';

export async function loadPrefs(): Promise<ReportPrefs> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<ReportPrefs>;
    const known = new Set(REPORT_ITEMS.map((i) => i.id));
    return {
      items: Array.isArray(p.items) ? (p.items.filter((i) => known.has(i as ReportItem)) as ReportItem[]) : DEFAULT_PREFS.items,
      cats: Array.isArray(p.cats) ? p.cats.filter((c) => typeof c === 'string') : null,
      focus: Array.isArray(p.focus) ? p.focus.filter((c) => typeof c === 'string') : DEFAULT_PREFS.focus,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: ReportPrefs) {
  AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
}

const lower = (s: string) => s.trim().toLowerCase();

export type Summary = {
  total: number;
  today: number;
  week: number;
  month: number;
  focus: number;
  other: number;
  byCat: { name: string; min: number }[];
  byTask: { title: string; category: string; min: number }[];
  /** The earliest day with any time, for "since 3 Nov". */
  since: string | null;
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Monday of the week that holds `day` (YYYY-MM-DD). */
export function mondayOfDay(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
}

/** Adds the entries up. `onlyFrom` limits the lists (not the headline totals) to one range, for the report page. */
export function summarize(entries: Entry[], prefs: ReportPrefs, today: string, onlyFrom?: string): Summary {
  const wanted = prefs.cats ? new Set(prefs.cats.map(lower)) : null;
  const focus = new Set(prefs.focus.map(lower));
  const monday = mondayOfDay(today);
  const monthStart = addDays(today, -29);
  const out: Summary = { total: 0, today: 0, week: 0, month: 0, focus: 0, other: 0, byCat: [], byTask: [], since: null };
  const cat = new Map<string, number>();
  const task = new Map<string, { title: string; category: string; min: number }>();
  for (const e of entries) {
    if (e.min <= 0) continue;
    if (wanted && !wanted.has(lower(e.category))) continue;
    if (e.day > today) continue;
    if (out.since == null || e.day < out.since) out.since = e.day;
    out.total += e.min;
    if (e.day === today) out.today += e.min;
    if (e.day >= monday) out.week += e.min;
    if (e.day >= monthStart) out.month += e.min;
    if (onlyFrom && e.day < onlyFrom) continue;
    if (focus.has(lower(e.category))) out.focus += e.min;
    else out.other += e.min;
    cat.set(e.category, (cat.get(e.category) ?? 0) + e.min);
    const k = `${lower(e.category)}|${lower(e.title)}`;
    const t = task.get(k) ?? { title: e.title, category: e.category, min: 0 };
    t.min += e.min;
    task.set(k, t);
  }
  out.byCat = [...cat].map(([name, min]) => ({ name, min })).sort((a, b) => b.min - a.min);
  out.byTask = [...task.values()].sort((a, b) => b.min - a.min);
  return out;
}

/** Whole minutes as "12h 05m", or "3d 4h" for very long totals. */
export function fmtLong(min: number): string {
  const m = Math.round(min);
  if (m >= 60 * 48) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}
