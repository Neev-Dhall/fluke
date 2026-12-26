import { describe, expect, it } from 'vitest'
import { dsr, expectedMaxZ, gaussian, luckyTrialsNeeded, minTrackLength, moments, mulberry32, normCdf, normInv, probLuckBeats, psr } from './stats'
import { analyse, decodeInput, DEFAULT_INPUT, encodeInput, normalise, parseSeries, PRESETS } from './claim'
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
