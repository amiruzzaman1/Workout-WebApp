// Monochrome design tokens.
export const C = {
  bg: '#000000',
  card: '#0b0b0b',
  card2: '#161616',
  border: '#232323',
  borderStrong: '#3a3a3a',
  text: '#f5f5f5',
  muted: '#8c8c8c',
  faint: '#6f6f6f',
  inverse: '#ffffff',
  soft: '#bdbdbd', // a softer white, for small labels that sit above a pure white title
  inverseText: '#000000',
  // kept for older references
  accent: '#ffffff',
  accentText: '#000000',
  good: '#f5f5f5',
  danger: '#ff5a5a', // only for errors
};

export const F = {
  display: 'SpaceGrotesk_700Bold',
  displayMed: 'SpaceGrotesk_500Medium',
  body: 'Inter_400Regular',
  bodyMed: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
};

export const R = { sm: 4, md: 8, lg: 12 };

/**
 * A small set of bright accents for labels that need telling apart.
 * Clear and glossy against black, while the base theme stays monochrome.
 */
export const A = {
  protein: '#3d9bff', // blue
  carbs: '#ffc531',   // amber
  fat: '#b170ff',     // violet
  fibre: '#2ee59d',   // green
  water: '#22d3ee',   // cyan
  energy: '#f5f5f5',  // calories stay white
  up: '#2ee59d',      // go heavier / on track
  down: '#ffc531',    // ease off
  over: '#ff6b5e',    // past the limit
  core: '#ff6fae',    // rose
  cardio: '#ff8a4c',  // warm orange
};

/** One colour per muscle group, used on exercise rows, plans and workouts. */
export const GROUP_COLORS: Record<string, string> = {
  Chest: A.protein,
  Back: A.fibre,
  Legs: A.carbs,
  Shoulders: A.fat,
  Arms: A.water,
  Core: A.core,
  Cardio: A.cardio,
  Mobility: '#8a8a8a',
};

/**
 * The type scale, biggest first. The app name is always the biggest thing on a screen, then the page title, then a
 * section heading, then a sub heading, then body text and small labels. Big number readouts (timers, calories) are
 * capped at `readout` so they never beat the app name.
 */
export const TYPE = { app: 28, page: 22, heading: 18, sub: 16, body: 14, small: 12, label: 10, readout: 24 };

/** The app's name, shown in the dashboard header. */
export const APP_NAME = 'Forge';
