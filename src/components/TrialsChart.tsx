import { SENSITIVITY_MAX, sensitivity, type Normalised } from '../lib/claim'

const W = 600
const H = 160
const x = (trials: number) => (Math.log(Math.max(1, Math.min(SENSITIVITY_MAX, trials))) / Math.log(SENSITIVITY_MAX)) * W
const y = (skill: number) => H - skill * H

/** How the verdict moves with the one number the seller never tells you. */
export function TrialsChart({ n, trials, limit }: { n: Normalised; trials: number; limit: number }) {
  const pts = sensitivity(n)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.trials).toFixed(1)},${y(p.skill).toFixed(1)}`).join('')
  return (
    <div className="trialschart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Skill confidence falls from ${Math.round(pts[0].skill * 100)}% at one attempt to ${Math.round(pts[pts.length - 1].skill * 100)}% at 100,000 attempts.`}>
        <rect className="tc-pass" x="0" y="0" width={W} height={y(0.95)} />
        <line className="tc-bar" x1="0" x2={W} y1={y(0.95)} y2={y(0.95)} />
        {limit >= 1 && limit < SENSITIVITY_MAX && <line className="tc-limit" x1={x(limit)} x2={x(limit)} y1="0" y2={H} />}
        <path className="tc-line" d={line} />
        <line className="tc-now" x1={x(trials)} x2={x(trials)} y1="0" y2={H} />
      </svg>
      <div className="tc-axis" aria-hidden="true">
        {['1', '10', '100', '1k', '10k', '100k'].map((t, i) => <span key={t} className={`tc-t${i}`}>{t}</span>)}
      </div>
      <div className="legend tc-legend">
        <span><i className="lg" /> skill confidence</span> <span><i className="lg claim" /> 95% bar</span> <span><i className="lg best" /> your estimate</span>
        {limit >= 1 && limit < SENSITIVITY_MAX && <span><i className="lg limit" /> last point it passes</span>}
        <span className="tc-x">attempts they picked from →</span>
      </div>
    </div>
  )
}
