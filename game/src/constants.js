// Rink geometry, house ring radii, physics constants, team palettes, and curling weight zones.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

export const SHEET = {
  leftBoard: 0,
  rightBoard: 1560,
  halfWidth: 210,
  nearBackline: 72,
  hackX: 98,
  nearTeeX: 196,
  nearHogX: 360,
  centerLogoX: 625,
  farHogX: 880,
  teeX: 1320,
  teeY: 0,
  backlineX: 1482,
  ring12: 162,
  ring8: 108,
  ring4: 54,
  button: 18,
  stoneRadius: 17.5,
};

export const PHYSICS = {
  fixedDt: 1 / 120,
  baseFriction: 66,
  slowGrabFriction: 18,
  slowGrabSpeed: 90,
  sweepFrictionCut: 0.34,
  sweepCurlCut: 0.58,
  curlBase: 9.4,
  curlRefSpeed: 220,
  curlMinSpeed: 48,
  curlExponent: 0.68,
  restitution: 0.88,
  spinTransfer: 0.12,
  stopSpeed: 3.5,
  minLaunchSpeed: 268,
  maxLaunchSpeed: 740,
  maxAimAngle: 0.27,
  spinVisualRate: 3.4,
};

export const WEIGHT_ZONES = [
  { id: 'short', label: 'SHORT', min: 0.0, max: 0.17, color: '#7c8ca0' },
  { id: 'guard', label: 'GUARD', min: 0.17, max: 0.34, color: '#38bdf8' },
  { id: 'draw', label: 'DRAW / TEE', min: 0.34, max: 0.58, color: '#22d3aa' },
  { id: 'hit', label: 'HACK / HIT', min: 0.58, max: 0.79, color: '#f59e0b' },
  { id: 'peel', label: 'PEEL / TAKE-OUT', min: 0.79, max: 1.0, color: '#ef4444' },
];

export const TEAMS = {
  player: {
    id: 'player',
    name: 'GLACIER',
    short: 'YOU',
    primary: '#0ed4e6',
    bright: '#67f3ff',
    deep: '#066d82',
    glow: 'rgba(14, 212, 230, 0.45)',
    handleTop: '#24ecfc',
    handleShadow: '#054f5e',
    graniteLight: '#9aa8b8',
    graniteMid: '#64748b',
    graniteDark: '#334155',
  },
  ai: {
    id: 'ai',
    name: 'EMBER',
    short: 'AI',
    primary: '#f9631c',
    bright: '#ffb347',
    deep: '#9a280a',
    glow: 'rgba(249, 99, 28, 0.45)',
    handleTop: '#ff8a2b',
    handleShadow: '#731e08',
    graniteLight: '#b3a394',
    graniteMid: '#78685a',
    graniteDark: '#443931',
  },
};

export const DIFFICULTIES = {
  club: {
    id: 'club',
    label: 'CLUB',
    desc: 'Relaxed skip, forgiving margins',
    aimJitter: 0.017,
    powerJitter: 0.048,
    curlJitter: 0.18,
    sweepSkill: 0.42,
    candidateCount: 9,
  },
  pro: {
    id: 'pro',
    label: 'PRO',
    desc: 'Balanced tactics, sharp draws & hits',
    aimJitter: 0.0085,
    powerJitter: 0.024,
    curlJitter: 0.09,
    sweepSkill: 0.75,
    candidateCount: 15,
  },
  olympic: {
    id: 'olympic',
    label: 'OLYMPIC',
    desc: 'Surgical precision, ruthless strategy',
    aimJitter: 0.0032,
    powerJitter: 0.01,
    curlJitter: 0.04,
    sweepSkill: 0.96,
    candidateCount: 21,
  },
};

export const MATCH_END_OPTIONS = [2, 4, 6];
export const STONES_PER_TEAM = 8;
export const FGZ_PROTECTED_STONES = 5;

export function powerToSpeed(power) {
  const p = Math.max(0, Math.min(1, power));
  if (p <= 0.58) {
    return 290 + (p / 0.58) * 154;
  }
  const t = (p - 0.58) / 0.42;
  return 444 + 276 * (0.65 * t + 0.35 * t * t);
}

export function speedToPower(speed) {
  if (speed <= 290) return 0;
  if (speed <= 444) {
    return ((speed - 290) / 154) * 0.58;
  }
  if (speed >= 720) return 1;
  const u = (speed - 444) / 276;
  const t = (-0.65 + Math.sqrt(0.65 * 0.65 + 4 * 0.35 * u)) / (2 * 0.35);
  return Math.max(0, Math.min(1, 0.58 + t * 0.42));
}

export function getWeightZone(power) {
  for (const zone of WEIGHT_ZONES) {
    if (power <= zone.max) return zone;
  }
  return WEIGHT_ZONES[WEIGHT_ZONES.length - 1];
}
