import { useEffect, useRef } from 'react'
import type { Normalised } from '../lib/claim'
import type { SimResult } from '../lib/sim'

const INK = '#15171c'
const RED = '#d9412b'

function niceStep(range: number, target = 5): number {
  const raw = range / target
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / pow
  return (f >= 5 ? 10 : f >= 2 ? 5 : f >= 1 ? 2 : 1) * pow
}

export function SimChart({ sim, n }: { sim: SimResult; n: Normalised }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      const ctx = canvas.getContext('2d')!
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, w, h)
      const pad = { l: 52, r: 14, t: 12, b: 30 }
      const isTrades = n.unit === 'trade'
      const claimAt = (i: number) => {
        const t = (i / sim.steps) * n.T
        return isTrades ? n.mean * t : Math.expm1(t * Math.log1p(n.mean)) * 100
      }
      let lo = 0
      let hi = Math.max(0, sim.claimFinal)
      for (const p of sim.paths) for (const v of p) { if (v < lo) lo = v; if (v > hi) hi = v }
      const span = hi - lo || 1
      lo -= span * 0.04
      hi += span * 0.06
      const x = (i: number) => pad.l + (i / sim.steps) * (w - pad.l - pad.r)
      const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b)

      ctx.font = '11px "JetBrains Mono Variable", ui-monospace, monospace'
      ctx.textBaseline = 'middle'
      const step = niceStep(hi - lo)
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
        ctx.strokeStyle = Math.abs(v) < step / 1e6 ? 'rgba(21,23,28,0.45)' : 'rgba(21,23,28,0.08)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(pad.l, Math.round(y(v)) + 0.5)
        ctx.lineTo(w - pad.r, Math.round(y(v)) + 0.5)
        ctx.stroke()
        ctx.fillStyle = 'rgba(21,23,28,0.55)'
        ctx.textAlign = 'right'
        const label = Math.abs(v) < step / 1e6 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 100) / 100}${isTrades ? '' : '%'}`
        ctx.fillText(label, pad.l - 8, y(v))
      }
      ctx.textAlign = 'left'
      ctx.fillText('start', pad.l, h - 12)
      ctx.textAlign = 'right'
      ctx.fillText(`${n.T} ${n.unit}s`, w - pad.r, h - 12)

      const line = (get: (i: number) => number) => {
        ctx.beginPath()
        for (let i = 0; i <= sim.steps; i++) {
          if (i === 0) ctx.moveTo(x(i), y(get(i)))
          else ctx.lineTo(x(i), y(get(i)))
        }
        ctx.stroke()
      }
      ctx.lineJoin = 'round'
      ctx.lineWidth = 1
      ctx.strokeStyle = `rgba(21,23,28,${sim.paths.length > 120 ? 0.1 : sim.paths.length > 20 ? 0.18 : 0.35})`
      sim.paths.forEach((p, k) => { if (k !== sim.bestIndex) line((i) => p[i]) })
      ctx.strokeStyle = RED
      ctx.lineWidth = 2.25
      line((i) => sim.paths[sim.bestIndex][i])
      ctx.strokeStyle = INK
      ctx.lineWidth = 2
      ctx.setLineDash([6, 5])
      line(claimAt)
      ctx.setLineDash([])
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    document.fonts?.ready.then(draw)
    return () => ro.disconnect()
  }, [sim, n])

  return (
    <canvas
      ref={ref}
      className="simchart"
      role="img"
      aria-label={`Simulation of ${sim.simulated} traders with no skill. ${sim.beatCount} of them finished ahead of the claim.`}
    />
  )
}
