import { useEffect, useMemo, useState } from 'react'
import { makeRound } from '../lib/sim'

const W = 300
const H = 150
const NAMES = ['A', 'B', 'C', 'D']

function pathD(values: number[], total: number, lo: number, hi: number, offset = 0): string {
  return values
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${(((i + offset) / total) * W).toFixed(1)},${(H - 8 - ((v - lo) / (hi - lo)) * (H - 16)).toFixed(1)}`)
    .join('')
}

export function Game() {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9))
  const [picked, setPicked] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [score, setScore] = useState({ right: 0, played: 0 })
  const round = useMemo(() => makeRound(seed), [seed])
  const len = round.curves[0].inSample.length

  useEffect(() => {
    if (picked === null) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setProgress(1)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 2200)
      setProgress(p)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [picked])

  const pick = (i: number) => {
    if (picked !== null) return
    setPicked(i)
    setScore((s) => ({ right: s.right + (round.curves[i].skilled ? 1 : 0), played: s.played + 1 }))
  }
  const next = () => {
    setPicked(null)
    setProgress(0)
    setSeed((s) => (s * 16807 + 11) % 2147483647)
  }

  const revealed = picked !== null
  const total = revealed ? (len - 1) * 2 : len - 1
  const shown = Math.round(progress * (len - 1))
  let lo = Infinity
  let hi = -Infinity
  for (const c of round.curves) {
    for (const v of c.inSample) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
    if (revealed) for (let i = 0; i <= shown; i++) { lo = Math.min(lo, c.outSample[i]); hi = Math.max(hi, c.outSample[i]) }
  }
  const skilledName = NAMES[round.curves.findIndex((c) => c.skilled)]
  const done = revealed && progress >= 1

  return (
    <section id="game" className="section">
      <div className="sectionhead">
        <span className="eyebrow">Spot the fluke</span>
        <h2>One of these four traders has real skill. Which one?</h2>
        <p>
          Each chart is two years of daily results. One trader has a genuine, strong edge. The other three have none: each is the luckiest of 50 traders flipping coins. Pick the skilled one, then watch the next two years.
        </p>
      </div>
      <div className="gamegrid">
        {round.curves.map((c, i) => {
          const state = !revealed ? '' : c.skilled ? 'is-skilled' : 'is-fluke'
          return (
            <button key={i} type="button" className={`gamecard ${state} ${picked === i ? 'is-picked' : ''}`} onClick={() => pick(i)} disabled={revealed} aria-label={`Trader ${NAMES[i]}`}>
              <span className="gamename">
                <span>Trader {NAMES[i]}{picked === i ? ' (your pick)' : ''}</span>
                {done && <em>{c.skilled ? 'real edge' : 'lucky'}</em>}
              </span>
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                {revealed && <line x1={W / 2} x2={W / 2} y1="0" y2={H} className="split" />}
                <path d={pathD(Array.from(c.inSample), total, lo, hi)} className="past" />
                {revealed && <path d={pathD(Array.from(c.outSample.slice(0, shown + 1)), total, lo, hi, len - 1)} className="future" />}
              </svg>
              <span className="gameaxis">
                <span>2 years shown to you</span>
                {revealed && <span>next 2 years</span>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="gamefoot">
        <p aria-live="polite">
          {!revealed && 'Click the trader you would trust with your money.'}
          {revealed && !done && 'Playing forward…'}
          {done && (round.curves[picked!].skilled
            ? `Correct. Trader ${skilledName} had the real edge. The other three stopped winning the moment the selection stopped.`
            : `Trader ${skilledName} had the real edge. Your pick was the best of 50 coin-flippers, and its luck did not carry forward.`)}
        </p>
        <div className="scorebox">
          <span>
            You: <strong>{score.right}/{score.played}</strong>
          </span>
          <span>Blind guessing: 25%</span>
          <button type="button" className="solid" onClick={next} disabled={!done}>Next round</button>
        </div>
      </div>
      {score.played >= 3 && (
        <p className="callout">
          After {score.played} rounds you are at {Math.round((score.right / score.played) * 100)}%. Most people land near 25%, the same as guessing. A two-year chart cannot separate a skilled trader from the best of 50 lucky ones, which is why the number of attempts matters more than the chart.
        </p>
      )}
    </section>
  )
}
