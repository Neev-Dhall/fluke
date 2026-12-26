import type { Normalised } from './claim'
import { gaussian, mulberry32 } from './stats'

export interface SimResult {
  /** Cumulative paths, each of length steps+1, in % growth (returns) or risk units (trades). */
  paths: Float32Array[]
  finals: Float32Array // final value for every simulated trader, including those not drawn
  claimFinal: number
  beatCount: number
  simulated: number
  bestIndex: number // index into paths
  steps: number
  yLabel: string
}

const MAX_DRAWN = 250
const MAX_POINTS = 240

/** Simulate `trials` traders with zero skill and the same risk as the claim. */
export function simulateNoSkill(n: Normalised, trials: number, seed: number): SimResult {
  const rand = mulberry32(seed)
  const T = n.T
  const N = Math.max(1, Math.min(Math.round(trials), Math.floor(4e6 / T), 5000))
  const stride = Math.max(1, Math.ceil(T / MAX_POINTS))
  const steps = Math.ceil(T / stride)
  const isTrades = n.unit === 'trade'
  // Trades: win R with break-even probability, lose 1 otherwise. Returns: zero-mean log returns.
  const R = isTrades ? reward(n) : 0
  const p0 = 1 / (1 + R)
  const claimFinal = isTrades ? n.mean * T : (Math.exp(T * Math.log1p(n.mean)) - 1) * 100
  const finals = new Float32Array(N)
  const paths: Float32Array[] = []
  let beatCount = 0
  let best = -Infinity
  let bestPath: Float32Array | null = null
  for (let i = 0; i < N; i++) {
    const path = new Float32Array(steps + 1)
    let acc = 0
    for (let t = 1; t <= T; t++) {
      acc += isTrades ? (rand() < p0 ? R : -1) : gaussian(rand) * n.sd
      if (t % stride === 0 || t === T) path[Math.ceil(t / stride)] = isTrades ? acc : Math.expm1(acc) * 100
    }
    const fin = path[steps]
    finals[i] = fin
    if (fin >= claimFinal) beatCount++
    if (fin > best) {
      best = fin
      bestPath = path
    }
    if (paths.length < MAX_DRAWN) paths.push(path)
  }
  let bestIndex = paths.indexOf(bestPath!)
  if (bestIndex < 0) {
    paths[paths.length - 1] = bestPath!
    bestIndex = paths.length - 1
  }
  return { paths, finals, claimFinal, beatCount, simulated: N, bestIndex, steps, yLabel: isTrades ? 'profit, in units of one average loss' : 'growth of account, %' }
}

function reward(n: Normalised): number {
  // Recover reward:risk from the two-point trade distribution: sd = sqrt(pq)(R+1), mean = pR - q.
  // skew = (q-p)/sqrt(pq)  =>  p = (1 - skew/sqrt(skew^2+4))/2
  const p = (1 - n.skew / Math.sqrt(n.skew * n.skew + 4)) / 2
  return (n.mean + (1 - p)) / p
}

export interface GameRound {
  curves: { inSample: Float32Array; outSample: Float32Array; skilled: boolean }[]
}

const GAME_DAYS = 504
const GAME_STRIDE = 4
const DAILY_VOL = 0.01

function gamePath(rand: () => number, days: number, dailyMean: number, start = 0) {
  const out = new Float32Array(days / GAME_STRIDE + 1)
  let acc = start
  out[0] = acc
  for (let t = 1; t <= days; t++) {
    acc += dailyMean + gaussian(rand) * DAILY_VOL
    if (t % GAME_STRIDE === 0) out[t / GAME_STRIDE] = acc
  }
  return out
}

/** One skilled trader (true annual Sharpe 1.5) hidden among three best-of-50 lucky ones. */
export function makeRound(seed: number, picks = 50): GameRound {
  const rand = mulberry32(seed)
  const skilledMean = (1.5 / Math.sqrt(252)) * DAILY_VOL
  const curves: GameRound['curves'] = []
  const skilledIn = gamePath(rand, GAME_DAYS, skilledMean)
  curves.push({ inSample: skilledIn, outSample: gamePath(rand, GAME_DAYS, skilledMean, skilledIn[skilledIn.length - 1]), skilled: true })
  for (let k = 0; k < 3; k++) {
    let best: Float32Array | null = null
    for (let i = 0; i < picks; i++) {
      const p = gamePath(rand, GAME_DAYS, 0)
      if (!best || p[p.length - 1] > best[best.length - 1]) best = p
    }
    curves.push({ inSample: best!, outSample: gamePath(rand, GAME_DAYS, 0, best![best!.length - 1]), skilled: false })
  }
  // Fisher-Yates shuffle
  for (let i = curves.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[curves[i], curves[j]] = [curves[j], curves[i]]
  }
  return { curves }
}
