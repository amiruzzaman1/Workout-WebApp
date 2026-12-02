// Rule-based weekly plan generator.
// Rules:
//  - A muscle group trained hard needs 2 days (48h) before it is trained hard again.
//  - On a two-session day the second session never repeats muscles from the first.
//    Beginners always get light cardio/mobility as the second session.
//  - Beginners get fewer exercises and at most 3 sets.
import { CardioPlan, cardioKind, estimateCardio, Intensity, whoFrom } from './cardio';
import { getExercise, isAvailable } from './exercises';

export type Goal = 'muscle' | 'fat_loss' | 'strength' | 'general' | 'recomp';

export type Profile = {
  id: string;
  display_name: string | null;
  avatar_url?: string | null;
  experience: 'beginner' | 'intermediate';
  goal: Goal;
  training_days: number[];
  sessions_per_day: number;
  double_days: number[];
  session_minutes: number;
  split: SplitChoice;
  injuries: string | null;
  gym_name: string | null;
  equipment: string[];
  // body & nutrition (see nutrition.ts)
  height_cm?: number | null;
  weight_kg?: number | null;
  sex?: 'male' | 'female' | null;
  birth_year?: number | null;
  birth_date?: string | null; // YYYY-MM-DD
  job_activity?: 'desk' | 'light' | 'active' | 'heavy' | null;
  work_hours_week?: number | null;
  work_hours_by_day?: (number | null)[] | null;
  target_weight_kg?: number | null;
  calorie_override?: number | null;
  water_goal_ml?: number | null;
  time_categories?: string[] | null; // your own time tracker categories
  break_until?: string | null; // last day of an On break period (YYYY-MM-DD), see onBreak.ts
};

export type SplitChoice = 'auto' | 'full_body' | 'upper_lower' | 'ppl' | 'body_part';

export type Metric = 'reps' | 'seconds' | 'minutes';

export type PlanItem = {
  uid: string;
  exerciseId: string;
  slot?: string;
  /** 'warmup' items come first and are quick; 'main' is the working part. */
  phase?: 'warmup' | 'main';
  sets: number;
  /** The target: reps, seconds held, or minutes, depending on `metric`. */
  reps: string;
  metric?: Metric;
  restSec: number;
  note?: string;
  /** Cardio only: speed, incline, level, heart rate and calories. Estimated, and yours to edit. */
  cardio?: CardioPlan;
};

/** Exercises that are a hold, so they're timed rather than counted. */
export const TIMED_HOLDS = new Set([
  'Plank', 'Side_Bridge', 'Side_Bridge_-_Oblique', 'Stomach_Vacuum', 'Superman', 'Isometric_Wipers',
  'Isometric_Neck_Exercise_-_Front_And_Back', 'Isometric_Neck_Exercise_-_Sides', 'Standing_Towel_Triceps_Extension',
  'One_Handed_Hang', 'Butt_Lift_Bridge', 'Pallof_Press_With_Rotation',
]);

/** How an exercise should be measured, unless the plan says otherwise. */
export function metricFor(exerciseId: string): Metric {
  const e = getExercise(exerciseId);
  if (!e) return 'reps';
  if (e.category === 'cardio') return 'minutes';
  if (e.category === 'stretching') return 'seconds';
  if (TIMED_HOLDS.has(exerciseId)) return 'seconds';
  return 'reps';
}

export const METRIC_LABELS: Record<Metric, string> = { reps: 'Reps', seconds: 'Seconds', minutes: 'Minutes' };
export const METRIC_SHORT: Record<Metric, string> = { reps: 'reps', seconds: 's', minutes: 'min' };

export type PlanSession = {
  id: string;
  title: string;
  type: 'strength' | 'cardio' | 'mobility';
  focus: string[];
  warmup?: string;
  items: PlanItem[];
  /** Extra, skippable session (an easy run on a rest day). It never counts as a planned workout or a missed one. */
  optional?: boolean;
};

export type PlanDay = { day: number; sessions: PlanSession[] };

/** True when the day has a real planned workout, so an optional easy run alone still counts as a rest day. */
export function hasPlanned(sessions: unknown[] | undefined): boolean {
  return !!sessions?.some((s) => !(s as PlanSession).optional);
}

/** Bump this whenever the gym's equipment list or the exercise slots change: the owner's account then rebuilds its equipment and plan once. */
export const GYM_VERSION = 'jetts-newtown-2026-12-02-chest-no-fri';

/** A muscle group the plan leans towards, chosen on Profile and schedule. Saved inside the plan, so it needs no database change. */
export type Focus = 'none' | 'chest' | 'back' | 'legs' | 'shoulders' | 'arms';
export const FOCUS_LABELS: Record<Focus, string> = { none: 'No focus', chest: 'Chest', back: 'Back', legs: 'Legs', shoulders: 'Shoulders', arms: 'Arms' };

export type PlanData = {
  version: 1;
  /** The focus group this plan was built with. */
  focus?: Focus;
  generatedAt: string;
  /** Which GYM_VERSION this plan was built for. */
  gym?: string;
  split: Exclude<SplitChoice, 'auto'>;
  notes: string[];
  days: PlanDay[];
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export const SPLIT_LABELS: Record<SplitChoice, string> = {
  auto: 'Pick for me',
  full_body: 'Full body',
  upper_lower: 'Upper / Lower',
  ppl: 'Push / Pull / Legs',
  body_part: 'One body part a day',
};

// ---------- Exercise slots: candidates in order of preference ----------
export const SLOTS: Record<string, string[]> = {
  squat: ['Leg_Press', 'Smith_Machine_Squat', 'Goblet_Squat', 'Barbell_Squat', 'Dumbbell_Squat', 'Bodyweight_Squat'],
  lunge: ['Split_Squat_with_Dumbbells', 'Dumbbell_Lunges', 'Smith_Single-Leg_Split_Squat', 'Dumbbell_Step_Ups', 'Bodyweight_Squat'],
  hinge: ['Stiff-Legged_Dumbbell_Deadlift', 'Hyperextensions_Back_Extensions', 'Romanian_Deadlift', 'Pull_Through', 'Single_Leg_Glute_Bridge'],
  leg_curl: ['Seated_Leg_Curl', 'Stiff-Legged_Dumbbell_Deadlift', 'Seated_Band_Hamstring_Curl'],
  leg_ext: ['Leg_Extensions', 'Split_Squat_with_Dumbbells'],
  glutes: ['Barbell_Hip_Thrust', 'Single_Leg_Glute_Bridge', 'Butt_Lift_Bridge', 'Pull_Through'],
  calves: ['Calf_Press_On_The_Leg_Press_Machine', 'Smith_Machine_Calf_Raise', 'Dumbbell_Seated_One-Leg_Calf_Raise'],
  h_push: ['Machine_Bench_Press', 'Dumbbell_Bench_Press', 'Smith_Machine_Bench_Press', 'Barbell_Bench_Press_-_Medium_Grip', 'Pushups'],
  incline_push: ['Incline_Dumbbell_Press', 'Smith_Machine_Incline_Bench_Press', 'Incline_Push-Up'],
  chest_fly: ['Butterfly', 'Cable_Crossover', 'Dumbbell_Flyes', 'Incline_Dumbbell_Flyes'],
  v_pull: ['Wide-Grip_Lat_Pulldown', 'Close-Grip_Front_Lat_Pulldown', 'Underhand_Cable_Pulldowns', 'Pullups'],
  h_pull: ['Leverage_Iso_Row', 'Seated_Cable_Rows', 'One-Arm_Dumbbell_Row', 'Bent_Over_Two-Dumbbell_Row'],
  back_iso: ['Straight-Arm_Pulldown', 'Hyperextensions_Back_Extensions', 'Dumbbell_Incline_Row'],
  v_push: ['Machine_Shoulder_Military_Press', 'Seated_Dumbbell_Press', 'Smith_Machine_Overhead_Shoulder_Press'],
  lateral: ['Side_Lateral_Raise', 'Cable_Seated_Lateral_Raise'],
  rear_delt: ['Reverse_Machine_Flyes', 'Face_Pull', 'Reverse_Flyes'],
  biceps: ['Dumbbell_Bicep_Curl', 'Machine_Bicep_Curl', 'Standing_Biceps_Cable_Curl', 'EZ-Bar_Curl'],
  biceps2: ['Hammer_Curls', 'Cable_Hammer_Curls_-_Rope_Attachment', 'Incline_Dumbbell_Curl', 'Machine_Preacher_Curls'],
  triceps: ['Triceps_Pushdown_-_Rope_Attachment', 'Triceps_Pushdown', 'Dip_Machine', 'Bench_Dips'],
  triceps2: ['Cable_Rope_Overhead_Triceps_Extension', 'Standing_Dumbbell_Triceps_Extension', 'Tricep_Dumbbell_Kickback'],
  core: ['Plank', 'Cable_Crunch', 'Ab_Crunch_Machine', 'Crunches', 'Dead_Bug'],
  core2: ['Pallof_Press', 'Reverse_Crunch', 'Knee_Hip_Raise_On_Parallel_Bars', 'Side_Bridge', 'Dead_Bug'],
  // More chest work, used by the chest focus plan (see CHEST_FOCUS below). Each list only uses kit the gym has.
  chest_cable: ['Cable_Crossover', 'Low_Cable_Crossover', 'Flat_Bench_Cable_Flyes', 'Single-Arm_Cable_Crossover', 'Cable_Chest_Press'],
  decline_push: ['Smith_Machine_Decline_Press', 'Decline_Dumbbell_Bench_Press', 'Dips_-_Chest_Version'],
  chest_press2: ['Dumbbell_Bench_Press', 'Smith_Machine_Bench_Press', 'Barbell_Bench_Press_-_Medium_Grip', 'Pushups'],
  pullover: ['Bent-Arm_Dumbbell_Pullover', 'Straight-Arm_Dumbbell_Pullover'],
  cardio: ['Walking_Treadmill', 'Bicycling_Stationary', 'Elliptical_Trainer', 'Rowing_Stationary', 'Stairmaster'],
};

const ISOLATION = new Set(['lateral', 'rear_delt', 'biceps', 'biceps2', 'triceps', 'triceps2', 'calves', 'chest_fly', 'chest_cable', 'pullover', 'leg_ext', 'leg_curl', 'glutes', 'back_iso']);
const CORE = new Set(['core', 'core2']);

/** Warm-up drills, picked to match what the session trains. */
const WARMUP_BY_GROUP: Record<string, string[]> = {
  chest: ['Dynamic_Chest_Stretch', 'Arm_Circles', 'Chest_And_Front_Of_Shoulder_Stretch'],
  shoulders: ['Arm_Circles', 'Shoulder_Circles', 'Round_The_World_Shoulder_Stretch'],
  triceps: ['Elbow_Circles', 'Triceps_Stretch', 'Overhead_Stretch'],
  biceps: ['Elbow_Circles', 'Standing_Biceps_Stretch', 'Wrist_Circles'],
  back: ['Dynamic_Back_Stretch', 'Cat_Stretch', 'Middle_Back_Stretch'],
  quads: ['Bodyweight_Squat', 'Standing_Hip_Circles', 'Kneeling_Hip_Flexor'],
  hamstrings: ['Standing_Hip_Circles', 'Leg-Up_Hamstring_Stretch', 'Toe_Touchers'],
  glutes: ['Butt_Lift_Bridge', 'Standing_Hip_Circles', 'Knee_Across_The_Body'],
  calves: ['Ankle_Circles', 'Standing_Gastrocnemius_Calf_Stretch'],
  core: ['Cat_Stretch', 'Dead_Bug'],
};
const WARMUP_GENERAL = ['Arm_Circles', 'Cat_Stretch', 'Standing_Hip_Circles'];

const STRETCHES = ['Childs_Pose', 'Kneeling_Hip_Flexor', 'Hamstring_Stretch', 'Chest_And_Front_Of_Shoulder_Stretch', 'Cat_Stretch', 'Standing_Hip_Circles', 'Upper_Back_Stretch'];

// ---------- Session templates ----------
type Template = { key: string; title: string; groups: string[]; slots: string[] };

const T: Record<string, Template> = {
  fbA: { key: 'fbA', title: 'Full Body A', groups: ['chest', 'back', 'shoulders', 'quads', 'hamstrings'], slots: ['squat', 'h_push', 'v_pull', 'hinge', 'lateral', 'core', 'biceps', 'triceps'] },
  fbB: { key: 'fbB', title: 'Full Body B', groups: ['chest', 'back', 'shoulders', 'quads', 'hamstrings'], slots: ['leg_curl', 'v_push', 'h_pull', 'lunge', 'chest_fly', 'core2', 'calves', 'rear_delt'] },
  upper: { key: 'upper', title: 'Upper Body', groups: ['chest', 'back', 'shoulders', 'biceps', 'triceps'], slots: ['h_push', 'v_pull', 'v_push', 'h_pull', 'lateral', 'biceps', 'triceps', 'rear_delt'] },
  lower: { key: 'lower', title: 'Lower Body', groups: ['quads', 'hamstrings', 'glutes', 'calves'], slots: ['squat', 'hinge', 'leg_ext', 'leg_curl', 'calves', 'core', 'glutes'] },
  push: { key: 'push', title: 'Push (Chest, Shoulders, Triceps)', groups: ['chest', 'shoulders', 'triceps'], slots: ['h_push', 'v_push', 'incline_push', 'lateral', 'triceps', 'chest_fly', 'triceps2'] },
  pull: { key: 'pull', title: 'Pull (Back, Biceps)', groups: ['back', 'biceps'], slots: ['v_pull', 'h_pull', 'rear_delt', 'biceps', 'back_iso', 'biceps2', 'core'] },
  legs: { key: 'legs', title: 'Legs', groups: ['quads', 'hamstrings', 'glutes', 'calves'], slots: ['squat', 'hinge', 'leg_ext', 'leg_curl', 'lunge', 'calves', 'glutes'] },
  chest: { key: 'chest', title: 'Chest', groups: ['chest'], slots: ['h_push', 'incline_push', 'chest_fly', 'core', 'core2'] },
  back: { key: 'back', title: 'Back', groups: ['back'], slots: ['v_pull', 'h_pull', 'back_iso', 'rear_delt', 'core'] },
  shoulders: { key: 'shoulders', title: 'Shoulders', groups: ['shoulders'], slots: ['v_push', 'lateral', 'rear_delt', 'core2', 'core'] },
  arms: { key: 'arms', title: 'Arms', groups: ['biceps', 'triceps'], slots: ['biceps', 'triceps', 'biceps2', 'triceps2', 'core'] },
};

/**
 * Chest focus (used for the owner's account): every session that trains the chest gets two or three more chest
 * exercises, pressing from flat, incline and decline, plus fly and cable work, so the chest is trained twice a week
 * with a lot of volume. Same equipment rules as everything else, so only kit the gym has is used.
 */
const CHEST_FOCUS: Record<string, string[]> = {
  fbA: ['h_push', 'squat', 'v_pull', 'chest_cable', 'hinge', 'lateral', 'core', 'triceps'],
  fbB: ['incline_push', 'leg_curl', 'h_pull', 'chest_fly', 'lunge', 'v_push', 'core2', 'rear_delt'],
  upper: ['h_push', 'incline_push', 'chest_fly', 'v_pull', 'chest_cable', 'h_pull', 'v_push', 'triceps'],
  push: ['h_push', 'incline_push', 'decline_push', 'chest_fly', 'chest_cable', 'v_push', 'lateral', 'triceps'],
  chest: ['h_push', 'incline_push', 'decline_push', 'chest_fly', 'chest_cable', 'pullover', 'core'],
};

/**
 * Any other focus group: the focus slots go first in every session that trains it, then the session's own slots fill
 * what is left (the session length decides how many fit), so the focus group always gets the most work.
 */
const FOCUS_GROUPS: Record<Exclude<Focus, 'none'>, string[]> = {
  chest: ['chest'], back: ['back'], legs: ['quads', 'hamstrings', 'glutes', 'calves'], shoulders: ['shoulders'], arms: ['biceps', 'triceps'],
};
const FOCUS_SLOTS: Record<Exclude<Focus, 'none' | 'chest'>, string[]> = {
  back: ['v_pull', 'h_pull', 'back_iso', 'rear_delt'],
  legs: ['squat', 'hinge', 'leg_ext', 'leg_curl', 'lunge', 'glutes', 'calves'],
  shoulders: ['v_push', 'lateral', 'rear_delt'],
  arms: ['biceps', 'triceps', 'biceps2', 'triceps2'],
};

/** The session templates with the focus group's extra work put first. */
function focusTemplates(focus: Focus): Record<string, Template> {
  if (focus === 'none') return T;
  if (focus === 'chest') return Object.fromEntries(Object.entries(T).map(([k, t]) => [k, CHEST_FOCUS[k] ? { ...t, slots: CHEST_FOCUS[k] } : t]));
  const groups = FOCUS_GROUPS[focus];
  return Object.fromEntries(Object.entries(T).map(([k, t]) => {
    if (!t.groups.some((g) => groups.includes(g))) return [k, t];
    // Arms: a pull day gets the biceps work and a push day the triceps work, not both.
    const extra = FOCUS_SLOTS[focus].filter((s) => (s.startsWith('biceps') ? t.groups.includes('biceps') : s.startsWith('triceps') ? t.groups.includes('triceps') : true));
    return [k, { ...t, slots: [...extra, ...t.slots.filter((s) => !extra.includes(s))] }];
  }));
}

/**
 * Chest focus alternates upper and lower days. Every upper day carries four chest moves (flat, incline, fly and cable),
 * so with six sessions a week the chest is trained about three times, 48 hours apart. It follows the training days and double days the person picked,
 * except Friday, which is always empty (no session and no optional run).
 */
const CHEST_ROTATION = ['upper', 'lower'];
const CHEST_NO_SESSION_DAY = 5;

const ROTATIONS: Record<Exclude<SplitChoice, 'auto'>, string[]> = {
  full_body: ['fbA', 'fbB'],
  upper_lower: ['upper', 'lower'],
  ppl: ['push', 'pull', 'legs'],
  body_part: ['chest', 'back', 'legs', 'shoulders', 'arms'],
};

export function resolveSplit(p: Profile): Exclude<SplitChoice, 'auto'> {
  if (p.split !== 'auto') return p.split;
  const n = p.training_days.length;
  if (n <= 3) return 'full_body';
  if (n === 4 || p.experience === 'beginner') return 'upper_lower';
  return 'ppl';
}

// ---------- Injury filters (simple keyword rules) ----------
function injuryExclusions(injuries: string | null): { slots: Set<string>; ids: Set<string> } {
  const s = (injuries ?? '').toLowerCase();
  const slots = new Set<string>();
  const ids = new Set<string>();
  if (/knee/.test(s)) {
    slots.add('lunge');
    ['Barbell_Squat', 'Hack_Squat', 'Split_Squat_with_Dumbbells', 'Dumbbell_Lunges', 'Stairmaster', 'Running_Treadmill'].forEach((i) => ids.add(i));
  }
  if (/back|spine|disc/.test(s)) {
    ['Romanian_Deadlift', 'Barbell_Squat', 'Bent_Over_Two-Dumbbell_Row', 'Stiff-Legged_Dumbbell_Deadlift', 'Smith_Machine_Squat', 'Rowing_Stationary'].forEach((i) => ids.add(i));
  }
  if (/shoulder/.test(s)) {
    ['Bench_Dips', 'Smith_Machine_Overhead_Shoulder_Press', 'Pullups'].forEach((i) => ids.add(i));
  }
  if (/wrist/.test(s)) ['Pushups', 'Plank'].forEach((i) => ids.add(i));
  return { slots, ids };
}

// ---------- Helpers ----------
let uidCounter = 0;
export function uid() {
  uidCounter += 1;
  return Date.now().toString(36) + '-' + uidCounter.toString(36) + '-' + Math.random().toString(36).slice(2, 6);
}

/** Estimated cardio numbers (speed, incline, level, heart rate) for a cardio exercise, or nothing for anything else. */
function cardioFor(exerciseId: string, intensity: Intensity, p: Profile): CardioPlan | undefined {
  if (!cardioKind(exerciseId)) return undefined;
  return estimateCardio(exerciseId, intensity, whoFrom(p).age);
}

/**
 * The first usable exercise for a slot. `variant` shifts along the usable list, so the second time a session type
 * comes up in the week (Thursday's upper body after Monday's) it uses different exercises for the same muscles.
 */
function pickFromSlot(slot: string, equipment: Set<string>, used: Set<string>, exclude: Set<string>, variant = 0): string | null {
  const ok: string[] = [];
  for (const id of SLOTS[slot] ?? []) {
    const e = getExercise(id);
    if (!e || used.has(id) || exclude.has(id)) continue;
    if (isAvailable(e, equipment)) ok.push(id);
  }
  return ok.length ? ok[variant % ok.length] : null;
}

function prescription(p: Profile, slot: string, exerciseId: string): { sets: number; reps: string; restSec: number; metric: Metric } {
  const beginner = p.experience === 'beginner';
  const metric = metricFor(exerciseId);
  if (metric === 'seconds') return { sets: beginner ? 2 : 3, reps: '30-45', restSec: 45, metric };
  if (metric === 'minutes') return { sets: 1, reps: '20', restSec: 0, metric };
  if (CORE.has(slot)) return { sets: beginner ? 2 : 3, reps: '10-15', restSec: 45, metric };
  const iso = ISOLATION.has(slot);
  switch (p.goal) {
    case 'strength':
      return iso ? { sets: 3, reps: '10-12', restSec: 75, metric } : { sets: beginner ? 3 : 4, reps: beginner ? '6-8' : '5-8', restSec: 150, metric };
    case 'fat_loss':
      return { sets: 3, reps: iso ? '12-15' : '10-15', restSec: 60, metric };
    case 'muscle':
    case 'recomp':
      return iso ? { sets: 3, reps: '12-15', restSec: 60, metric } : { sets: beginner ? 3 : 4, reps: '8-12', restSec: 90, metric };
    default:
      return { sets: beginner ? 2 : 3, reps: iso ? '12-15' : '10-12', restSec: 75, metric };
  }
}

/** 5 minutes of easy cardio, then two or three drills for the muscles this session trains. */
function buildWarmup(p: Profile, groups: string[], equipment: Set<string>, exclude: { slots: Set<string>; ids: Set<string> }): PlanItem[] {
  const items: PlanItem[] = [];
  const used = new Set<string>();
  const cardio = pickFromSlot('cardio', equipment, used, exclude.ids);
  if (cardio) {
    used.add(cardio);
    items.push({
      uid: uid(), exerciseId: cardio, slot: 'warmup', phase: 'warmup', sets: 1, reps: '5', metric: 'minutes', restSec: 0,
      note: 'Easy pace, just enough to warm up and raise your heart rate.',
      cardio: cardioFor(cardio, 'easy', p),
    });
  }
  // Specific first, so an arms day gets arm drills rather than generic ones.
  const specific: string[] = [];
  for (const g of groups) for (const id of WARMUP_BY_GROUP[g] ?? []) if (!specific.includes(id)) specific.push(id);
  const picked: string[] = [];
  for (const id of [...specific, ...WARMUP_GENERAL]) {
    if (picked.length >= 3) break;
    if (used.has(id) || picked.includes(id) || exclude.ids.has(id)) continue;
    const e = getExercise(id);
    if (!e || !isAvailable(e, equipment)) continue;
    picked.push(id);
  }
  for (const id of picked) {
    const e = getExercise(id)!;
    const timed = e.category === 'stretching' || TIMED_HOLDS.has(id);
    items.push({
      uid: uid(), exerciseId: id, slot: 'warmup', phase: 'warmup', sets: 1,
      reps: timed ? '30' : '10-12', metric: timed ? 'seconds' : 'reps', restSec: 0,
      note: timed ? 'Slow and controlled, both sides.' : 'Light and easy, no weight.',
    });
  }
  return items;
}

/** Fat loss and recomp goals get a short steady cardio finish on weights days, like an incline walk. */
function buildFinisher(p: Profile, equipment: Set<string>, exclude: { slots: Set<string>; ids: Set<string> }, used: Set<string>, variant: number): PlanItem[] {
  if (p.goal !== 'fat_loss' && p.goal !== 'recomp') return [];
  if (p.session_minutes < 40) return [];
  const c = pickFromSlot('cardio', equipment, used, exclude.ids, variant);
  if (!c) return [];
  return [{
    uid: uid(), exerciseId: c, slot: 'cardio', phase: 'main', sets: 1, reps: '10', metric: 'minutes', restSec: 0,
    note: 'Finish with steady cardio. You can still talk in short sentences.', cardio: cardioFor(c, 'steady', p),
  }];
}

function buildStrength(t: Template, p: Profile, equipment: Set<string>, exclude: { slots: Set<string>; ids: Set<string> }, variant = 0): PlanSession {
  // Warm-up takes about 8 minutes, so the rest of the session fills with working exercises.
  const maxItems = Math.max(5, Math.min(p.experience === 'beginner' ? 7 : 9, Math.round((p.session_minutes - 8) / 6)));
  const used = new Set<string>();
  const items: PlanItem[] = [];
  for (const slot of t.slots) {
    if (items.length >= maxItems) break;
    if (exclude.slots.has(slot)) continue;
    // Core and calf work keeps its first choice; the big lifts and machines rotate between the two versions.
    const id = pickFromSlot(slot, equipment, used, exclude.ids, CORE.has(slot) ? 0 : variant);
    if (!id) continue;
    used.add(id);
    items.push({ uid: uid(), exerciseId: id, slot, phase: 'main', ...prescription(p, slot, id) });
  }
  return {
    id: uid(),
    title: t.title,
    type: 'strength',
    focus: t.groups,
    warmup: 'Do 1 or 2 light sets of the first exercise before your working sets.',
    items: [...buildWarmup(p, t.groups, equipment, exclude), ...items, ...buildFinisher(p, equipment, exclude, used, variant)],
  };
}

function buildCardio(p: Profile, equipment: Set<string>, exclude: { slots: Set<string>; ids: Set<string> }, light: boolean): PlanSession {
  const used = new Set<string>();
  const items: PlanItem[] = [];
  const minutes = light ? 20 : Math.max(20, Math.min(40, p.session_minutes - 15));
  const c = pickFromSlot('cardio', equipment, used, exclude.ids);
  if (c) {
    used.add(c);
    items.push({ uid: uid(), exerciseId: c, slot: 'cardio', sets: 1, reps: String(minutes), metric: 'minutes', restSec: 0, note: 'Steady pace: you can still talk in short sentences.', cardio: cardioFor(c, light ? 'easy' : 'steady', p) });
  }
  for (const slot of ['core', 'core2']) {
    const id = pickFromSlot(slot, equipment, used, exclude.ids);
    if (id) {
      used.add(id);
      items.push({ uid: uid(), exerciseId: id, slot, ...prescription(p, slot, id), sets: 2 });
    }
  }
  for (const id of STRETCHES.slice(0, 3)) {
    if (getExercise(id)) items.push({ uid: uid(), exerciseId: id, slot: 'stretch', sets: 1, reps: '30', metric: 'seconds', restSec: 0, note: 'Each side.' });
  }
  return {
    id: uid(),
    title: light ? 'Light Cardio & Mobility' : 'Cardio & Core',
    type: 'cardio',
    focus: ['cardio', 'core'],
    items: items.map((i) => ({ ...i, phase: 'main' as const })),
  };
}

/** An easy 20 minute jog on the treadmill (the walking treadmill if jogging is not available), for a rest day. */
function buildOptionalRun(p: Profile, equipment: Set<string>, exclude: { slots: Set<string>; ids: Set<string> }): PlanSession | null {
  const id = ['Jogging_Treadmill', 'Walking_Treadmill'].find((x) => {
    const e = getExercise(x);
    return !!e && !exclude.ids.has(x) && isAvailable(e, equipment);
  });
  if (!id) return null;
  const jog = id === 'Jogging_Treadmill';
  const cardio = { ...cardioFor(id, 'easy', p), ...(jog ? { mode: 'jog' as const, speedKmh: 6.5, incline: 1 } : {}) };
  return {
    id: uid(),
    title: 'Optional Easy Run',
    type: 'cardio',
    focus: ['cardio'],
    optional: true,
    items: [{
      uid: uid(), exerciseId: id, slot: 'cardio', phase: 'main', sets: 1, reps: '20', metric: 'minutes', restSec: 0,
      note: 'Optional. Easy pace where you can still talk. Walk if you prefer, or skip it and rest.', cardio,
    }],
  };
}

// ---------- Main ----------
export function generatePlan(p: Profile, opts: { focus?: Focus; owner?: boolean } = {}): PlanData {
  const split = resolveSplit(p);
  const focus: Focus = opts.focus ?? 'none';
  // The owner's own extras (chest rotation, empty Friday, optional rest day run) only apply while the chest is the focus.
  const chestFocus = !!opts.owner && focus === 'chest';
  const skipDay = (d: number) => chestFocus && d === CHEST_NO_SESSION_DAY;
  const training = new Set(p.training_days.filter((d) => !skipDay(d)));
  const doubles = new Set(p.sessions_per_day > 1 ? p.double_days.filter((d) => !skipDay(d)) : []);
  const rotation = chestFocus ? CHEST_ROTATION : ROTATIONS[split];
  const templates = focusTemplates(focus);
  const equipment = new Set(p.equipment);
  const exclude = injuryExclusions(p.injuries);
  const notes: string[] = [];

  // Simulate two weeks so recovery across Sunday→Monday is respected; keep week 2.
  const lastTrained: Record<string, number> = {};
  const timesUsed: Record<string, number> = {};
  const nextVariant = (key: string) => ((timesUsed[key] = (timesUsed[key] ?? 0) + 1) - 1) % 2;
  let rot = 0;
  let result: PlanDay[] = [];

  for (let week = 0; week < 2; week++) {
    const days: PlanDay[] = [];
    WEEK_ORDER.forEach((dow, i) => {
      const dayIndex = week * 7 + i;
      const sessions: PlanSession[] = [];
      if (training.has(dow)) {
        const ok = (t: Template) => t.groups.every((g) => lastTrained[g] === undefined || dayIndex - lastTrained[g] >= 2);
        let first: Template | null = null;
        for (let k = 0; k < rotation.length; k++) {
          const t = templates[rotation[(rot + k) % rotation.length]];
          if (ok(t)) {
            first = t;
            rot = (rot + k + 1) % rotation.length;
            break;
          }
        }
        if (first) {
          sessions.push(buildStrength(first, p, equipment, exclude, nextVariant(first.key)));
          first.groups.forEach((g) => (lastTrained[g] = dayIndex));
        } else {
          sessions.push(buildCardio(p, equipment, exclude, false));
        }

        if (doubles.has(dow)) {
          let second: Template | null = null;
          if (p.experience !== 'beginner' && first) {
            const used = new Set(first.groups);
            for (let k = 0; k < rotation.length; k++) {
              const t = templates[rotation[(rot + k) % rotation.length]];
              if (ok(t) && t.groups.every((g) => !used.has(g))) {
                second = t;
                rot = (rot + k + 1) % rotation.length;
                break;
              }
            }
          }
          if (second) {
            sessions.push(buildStrength(second, p, equipment, exclude, nextVariant(second.key)));
            second.groups.forEach((g) => (lastTrained[g] = dayIndex));
          } else {
            sessions.push(buildCardio(p, equipment, exclude, true));
          }
        }
      }
      // Chest focus: rest days get an optional easy run, except Sunday, which stays a full rest before Monday.
      if (chestFocus && !training.has(dow) && dow !== 0 && !skipDay(dow)) {
        const run = buildOptionalRun(p, equipment, exclude);
        if (run) sessions.push(run);
      }
      days.push({ day: dow, sessions });
    });
    result = days;
  }

  if (focus !== 'none' && !chestFocus) notes.push(`${FOCUS_LABELS[focus]} focus: every session that trains your ${FOCUS_LABELS[focus].toLowerCase()} starts with extra ${FOCUS_LABELS[focus].toLowerCase()} exercises, so they get the most of your energy and time.`);
  if (chestFocus) notes.push('Chest focus: your own training days and sessions per day, never on Friday, with upper and lower days in turn. Every upper day has four chest moves: flat, incline and fly presses plus cable work. Your chest is trained in two of every three sessions, with flat, incline and decline presses, a fly machine and cable moves. Rest days except Friday and Sunday have an optional easy treadmill run: do it if you feel good, skip it if you are tired. Exercise cannot burn fat from one spot, so the leaner look comes from your calorie deficit and the cardio finishers, while this builds the muscle underneath.');
  if (p.experience === 'beginner') {
    notes.push('Beginner plan: pick a weight you could lift 3 or 4 more times at the end of each set. Add a little weight once you hit the top of the rep range on every set.');
  }
  if (doubles.size > 0) {
    notes.push('Two-session days: leave at least 6 hours between sessions. The second session never repeats the muscles from the first.');
    if (p.experience === 'beginner') notes.push('As a beginner your second session is light cardio and mobility, so your muscles can recover.');
  }
  if (result.some((d) => d.sessions.some((s) => s.type === 'cardio' && !s.optional)) && doubles.size === 0) {
    notes.push('Some days are cardio & core because your muscles need 48 hours between hard sessions.');
  }
  if (p.injuries) notes.push('You mentioned an injury, so exercises that commonly aggravate it were left out. Stop anything that causes pain and check with a physio.');

  return { version: 1, focus, generatedAt: new Date().toISOString(), gym: GYM_VERSION, split: chestFocus ? 'upper_lower' : split, notes, days: result };
}

/** Alternatives for swapping: same slot first, then anything hitting the same primary muscle. */
export function alternativesFor(item: PlanItem, equipment: Set<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>([item.exerciseId]);
  for (const id of item.slot ? SLOTS[item.slot] ?? [] : []) {
    const e = getExercise(id);
    if (e && !seen.has(id) && isAvailable(e, equipment)) {
      out.push(id);
      seen.add(id);
    }
  }
  return out;
}

/**
 * Swaps any exercise in an existing plan that this gym cannot do (not available with the ticked equipment) for the next
 * usable one in its slot, keeping your sets, reps and every other edit. Returns null when nothing needed changing.
 */
export function repairPlan(data: PlanData, equipment: Set<string>): PlanData | null {
  let changed = false;
  const days = data.days.map((d) => ({
    ...d,
    sessions: d.sessions.map((s) => ({
      ...s,
      items: s.items.flatMap((it) => {
        const e = getExercise(it.exerciseId);
        if (!e || isAvailable(e, equipment)) return [it];
        changed = true;
        const alt = alternativesFor(it, equipment)[0];
        if (!alt) return [];
        const next: PlanItem = { ...it, exerciseId: alt, metric: metricFor(alt) };
        if (!cardioKind(alt)) delete next.cardio;
        return [next];
      }),
    })),
  }));
  return changed ? { ...data, days } : null;
}
