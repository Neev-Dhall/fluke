const COLORS = { paper: '#f3efe6', ink: '#15171c', muted: '#5d6068', red: '#d9412b', amber: '#b26a00', green: '#1d7a4f', line: 'rgba(21,23,28,0.14)' }

export interface CardData {
  tone: 'red' | 'amber' | 'green' | 'muted'
  verdict: string
  confidence: string
  claim: string
  stats: { value: string; label: string }[]
  limit: string
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

/** Draw the verdict as a 1200×630 image, the size chat apps and social feeds preview. */
export async function drawCard(d: CardData): Promise<Blob> {
  const serif = '"Fraunces Variable", Georgia, serif'
  const sans = '"Inter Variable", system-ui, sans-serif'
  const mono = '"JetBrains Mono Variable", ui-monospace, monospace'
  await Promise.all([`600 80px ${serif}`, `600 30px ${sans}`, `600 120px ${mono}`].map((f) => document.fonts.load(f).catch(() => [])))

  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  const tone = COLORS[d.tone]
  ctx.fillStyle = COLORS.paper
  ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = tone
  ctx.fillRect(0, 0, 1200, 12)

  // Brand
  ctx.fillStyle = COLORS.ink
  ctx.beginPath()
  ctx.roundRect(60, 52, 44, 44, 9)
  ctx.fill()
  ctx.strokeStyle = COLORS.red
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(69, 84)
  ctx.lineTo(79, 71)
  ctx.lineTo(87, 78)
  ctx.lineTo(96, 63)
  ctx.stroke()
  ctx.fillStyle = COLORS.ink
  ctx.font = `600 34px ${serif}`
  ctx.textBaseline = 'middle'
  ctx.fillText('Fluke', 118, 75)
  ctx.font = `500 22px ${sans}`
  ctx.fillStyle = COLORS.muted
  ctx.textAlign = 'right'
  ctx.fillText('Is it skill, or just luck?', 1140, 75)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // Claim
  ctx.font = `500 26px ${sans}`
  ctx.fillStyle = COLORS.muted
  wrap(ctx, d.claim, 760).slice(0, 2).forEach((l, i) => ctx.fillText(l, 60, 160 + i * 36))

  // Verdict
  ctx.fillStyle = tone
  let size = 84
  ctx.font = `600 ${size}px ${serif}`
  while (ctx.measureText(d.verdict).width > 760 && size > 48) ctx.font = `600 ${(size -= 4)}px ${serif}`
  ctx.fillText(d.verdict, 60, 300)

  // Confidence
  ctx.textAlign = 'right'
  ctx.font = `600 132px ${mono}`
  ctx.fillText(d.confidence, 1140, 290)
  ctx.font = `600 24px ${sans}`
  ctx.fillStyle = COLORS.ink
  ctx.fillText('skill confidence', 1140, 330)
  ctx.textAlign = 'left'

  // Stats
  ctx.strokeStyle = COLORS.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(60, 372)
  ctx.lineTo(1140, 372)
  ctx.stroke()
  d.stats.slice(0, 3).forEach((s, i) => {
    const x = 60 + i * 370
    ctx.fillStyle = COLORS.ink
    ctx.font = `600 40px ${mono}`
    ctx.fillText(s.value, x, 432)
    ctx.fillStyle = COLORS.muted
    ctx.font = `500 20px ${sans}`
    wrap(ctx, s.label, 330).slice(0, 2).forEach((l, j) => ctx.fillText(l, x, 466 + j * 27))
  })

  // Limit and footer
  ctx.fillStyle = COLORS.ink
  ctx.font = `600 26px ${sans}`
  if (d.limit) ctx.fillText(wrap(ctx, d.limit, 1080)[0], 60, 556)
  ctx.fillStyle = COLORS.muted
  ctx.font = `500 18px ${sans}`
  ctx.fillText('fluke-pi.vercel.app', 60, 596)
  ctx.textAlign = 'right'
  ctx.fillText('Educational estimate, not financial advice.', 1140, 596)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'))
}
