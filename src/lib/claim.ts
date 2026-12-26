import { dsr, expectedMaxSharpe, luckyTrialsNeeded, minTrackLength, moments, normInv, probLuckBeats, psr } from './stats'

export type Mode = 'returns' | 'trades' | 'paste'
export type Period = 'day' | 'week' | 'month'
export const PERIODS_PER_YEAR: Record<Period, number> = { day: 252, week: 52, month: 12 }

export interface ClaimInput {
  mode: Mode
  trials: number
  // returns mode
  months: number
  monthlyReturnPct: number
  bumpiness: 'losing' | 'vol'
  losingMonths: number
  monthlyVolPct: number
  // trades mode
  trades: number
  winRatePct: number
  rewardRisk: number
  // paste mode
  pasted: string
  pastedKind: 'returns' | 'equity'
  period: Period
}

export const DEFAULT_INPUT: ClaimInput = {
  mode: 'trades',
  trials: 100,
  months: 12,
  monthlyReturnPct: 8,
  bumpiness: 'losing',
  losingMonths: 1,
  monthlyVolPct: 6,
  trades: 60,
  winRatePct: 87,
  rewardRisk: 0.3,
  pasted: '',
  pastedKind: 'returns',
  period: 'month',
}

/** The claim reduced to what the statistics need. */
export interface Normalised {
  sr: number // per period
  T: number
  skew: number
  kurt: number
  unit: string // 'month' | 'trade' | 'day' | 'week'
  periodsPerYear: number | null
  mean: number // per-period mean (fraction, or risk units for trades)
  sd: number
  notes: string[]
}

export type ParseResult = { ok: true; value: Normalised } | { ok: false; error: string }

export function parseSeries(text: string): number[] {
  return text
    .split(/[\s,;]+/)
    .map((s) => s.replace(/[%$£€]/g, '').trim())
    .filter((s) => s.length > 0)
    .map(Number)
    .filter((x) => Number.isFinite(x))
}

export function normalise(input: ClaimInput): ParseResult {
  const notes: string[] = []
  if (!(input.trials >= 1)) return { ok: false, error: 'The number of attempts must be at least 1.' }

  if (input.mode === 'returns') {
    const T = Math.round(input.months)
    const mean = input.monthlyReturnPct / 100
    if (!(T >= 3)) return { ok: false, error: 'Enter a track record of at least 3 months.' }
    if (T > 1200) return { ok: false, error: 'Track records longer than 100 years are not supported.' }
    if (!Number.isFinite(mean)) return { ok: false, error: 'Enter the average monthly return.' }
    let sd: number
    if (input.bumpiness === 'vol') {
      sd = input.monthlyVolPct / 100
      if (!(sd > 0)) return { ok: false, error: 'Volatility must be above zero.' }
    } else {
      let losing = input.losingMonths
      if (!(losing >= 0) || losing > T) return { ok: false, error: 'Losing months must be between 0 and the track length.' }
      if (mean <= 0) return { ok: false, error: 'With a zero or negative average return there is no edge to test.' }
      if (losing >= T / 2) return { ok: false, error: 'Losing at least half the months with a positive average needs the volatility option instead.' }
      if (losing === 0) {
        losing = 0.5
        notes.push('Zero losing months was treated as half a losing month, since no real strategy has a zero chance of loss.')
      }
      // If monthly returns are roughly normal, P(losing month) = Phi(-Sharpe).
      const sr = -normInv(losing / T)
      sd = mean / sr
    }
    return { ok: true, value: { sr: mean / sd, T, skew: 0, kurt: 3, unit: 'month', periodsPerYear: 12, mean, sd, notes } }
  }

  if (input.mode === 'trades') {
    const T = Math.round(input.trades)
    const p = input.winRatePct / 100
    const R = input.rewardRisk
    if (!(T >= 5)) return { ok: false, error: 'Enter at least 5 trades.' }
    if (T > 100000) return { ok: false, error: 'More than 100,000 trades is not supported.' }
    if (!(p > 0 && p < 1)) return { ok: false, error: 'Win rate must be between 0% and 100% (exclusive).' }
    if (!(R > 0)) return { ok: false, error: 'Average win divided by average loss must be above zero.' }
    const q = 1 - p
    const mean = p * R - q
    const sd = Math.sqrt(p * q) * (R + 1)
    const skew = (q - p) / Math.sqrt(p * q)
    const kurt = (1 - 6 * p * q) / (p * q) + 3
    return { ok: true, value: { sr: mean / sd, T, skew, kurt, unit: 'trade', periodsPerYear: null, mean, sd, notes } }
  }

  let xs = parseSeries(input.pasted)
  if (input.pastedKind === 'equity') {
    if (xs.some((x) => x <= 0)) return { ok: false, error: 'Account values must all be above zero.' }
    xs = xs.slice(1).map((x, i) => x / xs[i] - 1)
  } else {
    xs = xs.map((x) => x / 100)
  }
  if (xs.length < 5) return { ok: false, error: 'Paste at least 5 numbers (6 for account values).' }
  if (xs.length > 20000) return { ok: false, error: 'More than 20,000 data points is not supported.' }
  const m = moments(xs)
  if (!(m.sd > 0)) return { ok: false, error: 'The returns never change, so there is nothing to test.' }
  return {
    ok: true,
    value: { sr: m.mean / m.sd, T: m.n, skew: m.skew, kurt: m.kurt, unit: input.period, periodsPerYear: PERIODS_PER_YEAR[input.period], mean: m.mean, sd: m.sd, notes },
  }
}

export type Tier = 'solid' | 'promising' | 'coinflip' | 'fluke' | 'none'

/** Annualised Sharpe above this is rarely sustained by any real fund. */
export const TOO_SMOOTH_SHARPE = 3

export interface Analysis {
  n: Normalised
  trials: number
  annualSharpe: number | null
  luckBenchmark: number // per-period Sharpe the best lucky trader is expected to show
  skillConfidence: number // deflated Sharpe ratio
  naiveConfidence: number // PSR vs zero, ignoring selection
  probLuck: number
  neededLength: number
  luckyTrials: number
  tier: Tier
  tooSmooth: boolean
}

export function tierFor(skill: number, sr: number): Tier {
  if (sr <= 0) return 'none'
  if (skill >= 0.95) return 'solid'
  if (skill >= 0.8) return 'promising'
  if (skill >= 0.5) return 'coinflip'
  return 'fluke'
}

export function analyse(n: Normalised, trials: number): Analysis {
  const N = Math.max(1, Math.round(trials))
  const skillConfidence = dsr(n.sr, n.T, N, n.skew, n.kurt)
  return {
    n,
    trials: N,
    annualSharpe: n.periodsPerYear ? n.sr * Math.sqrt(n.periodsPerYear) : null,
    luckBenchmark: expectedMaxSharpe(N, n.T),
    skillConfidence,
    naiveConfidence: psr(n.sr, n.T, n.skew, n.kurt, 0),
    probLuck: n.sr > 0 ? probLuckBeats(n.sr, n.T, N) : 1,
    neededLength: minTrackLength(n.sr, N, n.skew, n.kurt, 0.95),
    luckyTrials: n.sr > 0 ? luckyTrialsNeeded(n.sr, n.T) : 1,
    tier: tierFor(skillConfidence, n.sr),
    tooSmooth: n.periodsPerYear !== null && n.sr * Math.sqrt(n.periodsPerYear) > TOO_SMOOTH_SHARPE,
  }
}

/** Largest number of attempts for which the record still clears the confidence bar. 0 if it fails even alone. */
export function maxBelievableTrials(n: Normalised, confidence = 0.95, cap = 1e9): number {
  if (!(n.sr > 0) || dsr(n.sr, n.T, 1, n.skew, n.kurt) < confidence) return 0
  if (dsr(n.sr, n.T, cap, n.skew, n.kurt) >= confidence) return Infinity
  let lo = 1
  let hi = cap
  while (hi - lo > 1) {
    const mid = Math.floor(Math.sqrt(lo * hi)) === lo ? lo + 1 : Math.floor(Math.sqrt(lo * hi))
    if (dsr(n.sr, n.T, mid, n.skew, n.kurt) >= confidence) lo = mid
    else hi = mid
  }
  return lo
}

export const SENSITIVITY_MAX = 100000

/** Skill confidence across 1 to 100,000 attempts, evenly spaced on a log scale. */
export function sensitivity(n: Normalised, points = 41): { trials: number; skill: number }[] {
  return Array.from({ length: points }, (_, i) => {
    const trials = Math.pow(SENSITIVITY_MAX, i / (points - 1))
    return { trials, skill: n.sr > 0 ? dsr(n.sr, n.T, trials, n.skew, n.kurt) : 0 }
  })
}

export const TIER_COPY: Record<Tier, { label: string; line: string }> = {
  solid: { label: 'Hard to explain by luck', line: 'Luck alone rarely produces a record like this. That is not proof it will continue, but the numbers hold up.' },
  promising: { label: 'Promising, not proven', line: 'Better than luck would usually manage, but not by enough to be sure. A longer record would settle it.' },
  coinflip: { label: 'Could easily be luck', line: 'A lucky no-skill trader could plausibly show the same record. Treat it as unproven.' },
  fluke: { label: 'Probably a fluke', line: 'This is about what you would expect from the luckiest of the no-skill attempts. Nothing here shows skill.' },
  none: { label: 'No edge to test', line: 'This record does not make money on average, so there is no skill claim to check.' },
}

const KEYS: (keyof ClaimInput)[] = ['mode', 'trials', 'months', 'monthlyReturnPct', 'bumpiness', 'losingMonths', 'monthlyVolPct', 'trades', 'winRatePct', 'rewardRisk', 'period']

/** Encode the inputs (never pasted data) for a shareable link. */
export function encodeInput(input: ClaimInput): string {
  const p = new URLSearchParams()
  for (const k of KEYS) p.set(k, String(input[k]))
  return p.toString()
}

export function decodeInput(query: string): ClaimInput | null {
  const p = new URLSearchParams(query)
  const mode = p.get('mode')
  if (mode !== 'returns' && mode !== 'trades') return null
  const num = (k: keyof ClaimInput) => {
    const v = Number(p.get(k))
    return Number.isFinite(v) ? v : (DEFAULT_INPUT[k] as number)
  }
  return {
    ...DEFAULT_INPUT,
    mode,
    trials: Math.min(1e6, Math.max(1, num('trials'))),
    months: num('months'),
    monthlyReturnPct: num('monthlyReturnPct'),
    bumpiness: p.get('bumpiness') === 'vol' ? 'vol' : 'losing',
    losingMonths: num('losingMonths'),
    monthlyVolPct: num('monthlyVolPct'),
    trades: num('trades'),
    winRatePct: num('winRatePct'),
    rewardRisk: num('rewardRisk'),
  }
}

export interface Preset {
  id: string
  title: string
  pitch: string
  input: ClaimInput
}

export const PRESETS: Preset[] = [
  {
    id: 'signals',
    title: 'Telegram signal group',
    pitch: '"87% win rate on our last 60 calls!"',
    input: { ...DEFAULT_INPUT, mode: 'trades', trades: 60, winRatePct: 87, rewardRisk: 0.3, trials: 100 },
  },
  {
    id: 'bot',
    title: 'Trading bot for sale',
    pitch: '"8% a month for a year, one losing month."',
    input: { ...DEFAULT_INPUT, mode: 'returns', months: 12, monthlyReturnPct: 8, bumpiness: 'losing', losingMonths: 1, trials: 1000 },
  },
  {
    id: 'backtest',
    title: "Finfluencer's backtest",
    pitch: '"My strategy made 3% a month over 3 years."',
    input: { ...DEFAULT_INPUT, mode: 'returns', months: 36, monthlyReturnPct: 3, bumpiness: 'vol', monthlyVolPct: 7, trials: 500 },
  },
  {
    id: 'fund',
    title: 'Long-running fund',
    pitch: '"1.1% a month for 15 years, audited."',
    input: { ...DEFAULT_INPUT, mode: 'returns', months: 180, monthlyReturnPct: 1.1, bumpiness: 'vol', monthlyVolPct: 3, trials: 20 },
  },
]
