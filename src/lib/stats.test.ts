import { describe, expect, it } from 'vitest'
import { binomialTail, dsr, expectedMaxZ, gaussian, luckyTrialsNeeded, minTrackLength, moments, mulberry32, normCdf, normInv, probLuckBeats, psr } from './stats'
import { analyse, decodeInput, DEFAULT_INPUT, encodeInput, normalise, parseSeries, PRESETS, readSeries } from './claim'
import { makeRound, simulateNoSkill } from './sim'

describe('normal distribution', () => {
  it('matches known values', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6)
    expect(normCdf(1.96)).toBeCloseTo(0.975, 4)
    expect(normInv(0.975)).toBeCloseTo(1.95996, 4)
    expect(normInv(0.001)).toBeCloseTo(-3.0902, 3)
  })
  it('inverse round-trips', () => {
    for (const p of [0.01, 0.2, 0.5, 0.9, 0.999]) expect(normCdf(normInv(p))).toBeCloseTo(p, 5)
  })
})

describe('sharpe statistics', () => {
  it('PSR matches hand-computed values and is penalised by negative skew and fat tails', () => {
    // Annual SR 2.5 on 24 monthly observations against a benchmark annual SR of 1
    const sr = 2.5 / Math.sqrt(12)
    expect(psr(sr, 24, 0, 3, 1 / Math.sqrt(12))).toBeCloseTo(0.968, 3)
    expect(psr(sr, 24, -2.448, 10.164, 1 / Math.sqrt(12))).toBeCloseTo(0.852, 3)
  })
  it('expected maximum of N normals is close to simulation', () => {
    const rand = mulberry32(7)
    for (const N of [10, 100, 1000]) {
      let sum = 0
      const reps = 2000
      for (let r = 0; r < reps; r++) {
        let m = -Infinity
        for (let i = 0; i < N; i++) m = Math.max(m, gaussian(rand))
        sum += m
      }
      expect(Math.abs(expectedMaxZ(N) - sum / reps)).toBeLessThan(0.06)
    }
  })
  it('more trials and shorter records lower skill confidence', () => {
    expect(dsr(0.3, 36, 1)).toBeGreaterThan(dsr(0.3, 36, 100))
    expect(dsr(0.3, 120, 100)).toBeGreaterThan(dsr(0.3, 36, 100))
    expect(dsr(0.3, 36, 1)).toBeCloseTo(psr(0.3, 36), 10)
  })
  it('probLuckBeats matches simulation of zero-skill traders', () => {
    const rand = mulberry32(11)
    const T = 60
    const N = 20
    const target = 0.28
    let hits = 0
    const reps = 3000
    for (let r = 0; r < reps; r++) {
      let best = -Infinity
      for (let i = 0; i < N; i++) {
        const xs = Array.from({ length: T }, () => gaussian(rand))
        const m = moments(xs)
        best = Math.max(best, m.mean / m.sd)
      }
      if (best >= target) hits++
    }
    expect(Math.abs(hits / reps - probLuckBeats(target, T, N))).toBeLessThan(0.04)
  })
  it('minTrackLength is the first length reaching 95%', () => {
    const T = minTrackLength(0.3, 100)
    expect(dsr(0.3, T, 100)).toBeGreaterThanOrEqual(0.95)
    expect(dsr(0.3, T - 1, 100)).toBeLessThan(0.95)
    expect(minTrackLength(-0.1, 10)).toBe(Infinity)
  })
  it('luckyTrialsNeeded inverts the luck benchmark', () => {
    const N = luckyTrialsNeeded(0.5, 25)
    expect(expectedMaxZ(N) / Math.sqrt(24)).toBeCloseTo(0.5, 4)
  })
  it('moments of a known sample', () => {
    const m = moments([1, 2, 3, 4, 5])
    expect(m.mean).toBe(3)
    expect(m.sd).toBeCloseTo(1.5811, 3)
    expect(m.skew).toBeCloseTo(0, 10)
  })
})

describe('claims', () => {
  it('every preset parses and gets a verdict', () => {
    for (const p of PRESETS) {
      const n = normalise(p.input)
      expect(n.ok).toBe(true)
      if (n.ok) {
        const a = analyse(n.value, p.input.trials)
        expect(a.skillConfidence).toBeGreaterThanOrEqual(0)
        expect(a.skillConfidence).toBeLessThanOrEqual(1)
      }
    }
  })
  it('trade moments match a simulated two-point distribution', () => {
    const n = normalise({ ...DEFAULT_INPUT, mode: 'trades', trades: 100, winRatePct: 70, rewardRisk: 0.8 })
    if (!n.ok) throw new Error(n.error)
    const rand = mulberry32(3)
    const xs = Array.from({ length: 200000 }, () => (rand() < 0.7 ? 0.8 : -1))
    const m = moments(xs)
    expect(n.value.mean).toBeCloseTo(m.mean, 2)
    expect(n.value.sd).toBeCloseTo(m.sd, 2)
    expect(n.value.skew).toBeCloseTo(m.skew, 1)
    expect(n.value.kurt).toBeCloseTo(m.kurt, 1)
  })
  it('rejects bad input', () => {
    expect(normalise({ ...DEFAULT_INPUT, mode: 'trades', winRatePct: 100 }).ok).toBe(false)
    expect(normalise({ ...DEFAULT_INPUT, mode: 'returns', months: 1 }).ok).toBe(false)
    expect(normalise({ ...DEFAULT_INPUT, mode: 'paste', pasted: '1 2' }).ok).toBe(false)
  })
  it('parses pasted series and equity curves', () => {
    expect(parseSeries('1.5%, -2\n3;4')).toEqual([1.5, -2, 3, 4])
    const n = normalise({ ...DEFAULT_INPUT, mode: 'paste', pastedKind: 'equity', pasted: '100 110 99 108.9 120 118' })
    expect(n.ok && n.value.T).toBe(5)
  })
  it('share links round-trip', () => {
    const input = PRESETS[1].input
    expect(decodeInput(encodeInput(input))).toEqual(input)
    expect(decodeInput('mode=evil')).toBeNull()
  })
})

describe('simulation', () => {
  it('zero-skill traders average out to nothing and are reproducible', () => {
    const n = normalise(PRESETS[0].input)
    if (!n.ok) throw new Error(n.error)
    const a = simulateNoSkill(n.value, 2000, 5)
    const b = simulateNoSkill(n.value, 2000, 5)
    expect(a.beatCount).toBe(b.beatCount)
    const avg = a.finals.reduce((s, x) => s + x, 0) / a.finals.length
    expect(Math.abs(avg)).toBeLessThan(0.5)
    expect(a.paths[a.bestIndex][a.steps]).toBe(Math.max(...a.finals))
  })
  it('game rounds hide exactly one skilled trader', () => {
    const r = makeRound(42)
    expect(r.curves).toHaveLength(4)
    expect(r.curves.filter((c) => c.skilled)).toHaveLength(1)
  })
})

import { extractClaim } from './extract'
import { maxBelievableTrials, sensitivity } from './claim'

describe('reading an advert', () => {
  it('reads win-rate claims', () => {
    const a = extractClaim('🚀 87% win rate on our last 60 calls! Join VIP')!
    expect(a.patch).toMatchObject({ mode: 'trades', winRatePct: 87, trades: 60, rewardRisk: 0.3 })
    expect(a.assumed).toHaveLength(1)
    const b = extractClaim('52 wins out of our last 60 calls! Risk reward 1:0.5')!
    expect(b.patch).toMatchObject({ mode: 'trades', winRatePct: 86.7, trades: 60, rewardRisk: 0.5 })
    expect(b.assumed).toHaveLength(0)
    expect(extractClaim('Win rate: 72%, 1,240 trades, R:R 1:2')!.patch).toMatchObject({ winRatePct: 72, trades: 1240, rewardRisk: 2 })
  })
  it('reads return claims and converts them to monthly', () => {
    expect(extractClaim('Our bot made 8% a month for a year with only one losing month')!.patch).toMatchObject({ mode: 'returns', monthlyReturnPct: 8, months: 12, bumpiness: 'losing', losingMonths: 1 })
    expect(extractClaim('3% monthly over 3 years, never had a losing month')!.patch).toMatchObject({ monthlyReturnPct: 3, months: 36, losingMonths: 0 })
    const yearly = extractClaim('40% per year for the last 5 years')!
    expect(yearly.patch.monthlyReturnPct).toBeCloseTo(2.84, 2)
    expect(yearly.patch).toMatchObject({ months: 60, bumpiness: 'vol', monthlyVolPct: 5 })
    const grew = extractClaim('I turned $1,000 into $10k in 6 months')!
    expect(grew.patch.months).toBe(6)
    expect(grew.patch.monthlyReturnPct).toBeCloseTo(46.8, 1)
    expect(extractClaim('5x in 12 months')!.patch.monthlyReturnPct).toBeCloseTo(14.4, 1)
    expect(extractClaim('Up 120% in the last 2 years, tested 300 strategies')!.patch).toMatchObject({ months: 24, trials: 300 })
  })
  it('returns null when there is no claim', () => {
    expect(extractClaim('Join our premium group today, link in bio')).toBeNull()
    expect(extractClaim('')).toBeNull()
  })
})

describe('sensitivity to the number of attempts', () => {
  it('finds the last number of attempts that still passes', () => {
    const fund = normalise(PRESETS[3].input)
    const signals = normalise(PRESETS[0].input)
    if (!fund.ok || !signals.ok) throw new Error('presets must parse')
    const limit = maxBelievableTrials(signals.value)
    expect(limit).toBeGreaterThanOrEqual(1)
    expect(limit).toBeLessThan(100)
    expect(dsr(signals.value.sr, 60, limit, signals.value.skew, signals.value.kurt)).toBeGreaterThanOrEqual(0.95)
    expect(dsr(signals.value.sr, 60, limit + 1, signals.value.skew, signals.value.kurt)).toBeLessThan(0.95)
    expect(maxBelievableTrials(fund.value)).toBeGreaterThan(20)
    expect(maxBelievableTrials({ ...signals.value, sr: 0.01 })).toBe(0)
    expect(maxBelievableTrials({ ...signals.value, sr: 5 })).toBe(Infinity)
  })
  it('never rises as attempts increase', () => {
    const n = normalise(PRESETS[2].input)
    if (!n.ok) throw new Error('preset must parse')
    const s = sensitivity(n.value)
    expect(s[0].trials).toBe(1)
    expect(s[s.length - 1].trials).toBeCloseTo(100000, 3)
    for (let i = 1; i < s.length; i++) expect(s[i].skill).toBeLessThanOrEqual(s[i - 1].skill + 1e-9)
  })
})

describe('exact win-rate odds and pasted data', () => {
  it('binomial tail matches hand values', () => {
    expect(binomialTail(10, 8, 0.5)).toBeCloseTo(56 / 1024, 10)
    expect(binomialTail(60, 0, 0.3)).toBe(1)
    expect(binomialTail(5, 6, 0.3)).toBe(0)
  })
  it('the luck tile agrees with the exact odds for a win-rate claim', () => {
    const n = normalise({ ...DEFAULT_INPUT, mode: 'trades', winRatePct: 87, trades: 60, rewardRisk: 0.3 })
    if (!n.ok) throw new Error(n.error)
    const a = analyse(n.value, 100)
    const one = binomialTail(60, 53, 1 / 1.3)
    expect(a.probLuck).toBeCloseTo(1 - Math.pow(1 - one, 100), 8)
    expect(a.probLuck).toBeGreaterThan(0.85)
  })
  it('flags impossible consistency in win-rate claims', () => {
    const n = normalise({ ...DEFAULT_INPUT, mode: 'trades', winRatePct: 95, trades: 1000, rewardRisk: 1 })
    if (!n.ok) throw new Error(n.error)
    expect(analyse(n.value, 1000).tier).toBe('smooth')
  })
  it('reads bracketed and unicode losses, skips dates, and counts what it could not read', () => {
    expect(readSeries('4.2, (6.1), 3.8, \u22127.4').values).toEqual([4.2, -6.1, 3.8, -7.4])
    expect(readSeries('Jan 2024 1.5%, Feb 2024 2.1%\n2024-03-31: -0.4').values).toEqual([1.5, 2.1, -0.4])
    expect(readSeries('1,000 1,100 n/a', 'equity')).toEqual({ values: [1000, 1100], dropped: 1 })
  })
})
