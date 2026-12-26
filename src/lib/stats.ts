// Core statistics. Sharpe ratios here are per period (not annualised) unless stated.

const EULER_GAMMA = 0.5772156649015329

export function normCdf(x: number): number {
  // Abramowitz-Stegun 7.1.26 via erf, absolute error < 1.5e-7
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2)
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp((-x * x) / 2)
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y)
}

export function normInv(p: number): number {
  // Acklam's rational approximation, relative error < 1.2e-9
  if (p <= 0) return -Infinity
  if (p >= 1) return Infinity
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239]
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1]
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416]
  const lo = 0.02425
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p))
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  }
  if (p > 1 - lo) return -normInv(1 - p)
  const q = p - 0.5
  const r = q * q
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
}

export interface Moments {
  n: number
  mean: number
  sd: number
  skew: number
  kurt: number // non-excess: 3 for a normal distribution
}

export function moments(xs: number[]): Moments {
  const n = xs.length
  const mean = xs.reduce((s, x) => s + x, 0) / n
  let m2 = 0
  let m3 = 0
  let m4 = 0
  for (const x of xs) {
    const d = x - mean
    m2 += d * d
    m3 += d * d * d
    m4 += d * d * d * d
  }
  m2 /= n
  m3 /= n
  m4 /= n
  const sd = Math.sqrt((m2 * n) / Math.max(1, n - 1))
  return { n, mean, sd, skew: m2 > 0 ? m3 / Math.pow(m2, 1.5) : 0, kurt: m2 > 0 ? m4 / (m2 * m2) : 3 }
}

/** Standard error of an estimated Sharpe ratio (Mertens 2002, as used by Bailey & Lopez de Prado). */
export function sharpeStdErr(sr: number, T: number, skew = 0, kurt = 3): number {
  const v = 1 - skew * sr + ((kurt - 1) / 4) * sr * sr
  return Math.sqrt(Math.max(v, 1e-12) / Math.max(1, T - 1))
}

/** Probabilistic Sharpe Ratio: confidence that the true Sharpe exceeds `benchmark`. */
export function psr(sr: number, T: number, skew = 0, kurt = 3, benchmark = 0): number {
  return normCdf((sr - benchmark) / sharpeStdErr(sr, T, skew, kurt))
}

/** Expected maximum of N independent standard normal draws (Bailey & Lopez de Prado 2014). */
export function expectedMaxZ(N: number): number {
  if (N <= 1) return 0
  const z = (1 - EULER_GAMMA) * normInv(1 - 1 / N) + EULER_GAMMA * normInv(1 - 1 / (N * Math.E))
  return Math.max(0, z)
}

/** The Sharpe ratio the luckiest of N zero-skill traders is expected to show over T periods. */
export function expectedMaxSharpe(N: number, T: number): number {
  return expectedMaxZ(N) / Math.sqrt(Math.max(1, T - 1))
}

/** Deflated Sharpe Ratio: PSR measured against the best-of-N luck benchmark. */
export function dsr(sr: number, T: number, N: number, skew = 0, kurt = 3): number {
  return psr(sr, T, skew, kurt, expectedMaxSharpe(N, T))
}

/** Chance that at least one of N zero-skill traders shows a Sharpe this high over T periods. */
export function probLuckBeats(sr: number, T: number, N: number): number {
  const single = normCdf(sr * Math.sqrt(Math.max(1, T - 1)))
  // 1 - single^N, computed stably for tiny tail probabilities
  return -Math.expm1(N * Math.log(Math.max(single, 1e-300)))
}

/** Exact chance of at least k wins in T independent trades that each win with probability p. */
export function binomialTail(T: number, k: number, p: number): number {
  if (k <= 0) return 1
  if (k > T) return 0
  const lp = Math.log(p)
  const lq = Math.log1p(-p)
  // log of C(T, k) p^k q^(T-k), then walk up the tail with the pmf recurrence
  let logPmf = k * lp + (T - k) * lq
  for (let i = 1; i <= k; i++) logPmf += Math.log((T - k + i) / i)
  let term = Math.exp(logPmf)
  let sum = term
  for (let i = k; i < T && term > sum * 1e-17; i++) {
    term *= ((T - i) / (i + 1)) * (p / (1 - p))
    sum += term
  }
  return Math.min(1, sum)
}

/** Smallest track length at which the deflated Sharpe ratio reaches `confidence`. Infinity if never. */
export function minTrackLength(sr: number, N: number, skew = 0, kurt = 3, confidence = 0.95): number {
  if (sr <= 0) return Infinity
  const ok = (T: number) => dsr(sr, T, N, skew, kurt) >= confidence
  let hi = 4
  while (!ok(hi)) {
    hi *= 2
    if (hi > 1e7) return Infinity
  }
  let lo = Math.max(2, hi / 2)
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (ok(mid)) hi = mid
    else lo = mid
  }
  return hi
}

/** How many zero-skill attempts it takes before the best one is expected to match this Sharpe. */
export function luckyTrialsNeeded(sr: number, T: number): number {
  const target = sr * Math.sqrt(Math.max(1, T - 1))
  if (target <= expectedMaxZ(2)) return 2
  let lo = Math.log(2)
  let hi = Math.log(1e12)
  if (expectedMaxZ(Math.exp(hi)) < target) return Infinity
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (expectedMaxZ(Math.exp(mid)) < target) lo = mid
    else hi = mid
  }
  return Math.exp(hi)
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function gaussian(rand: () => number): number {
  let u = 0
  while (u === 0) u = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}
