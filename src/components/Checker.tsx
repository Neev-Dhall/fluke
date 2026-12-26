import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { analyse, decodeInput, DEFAULT_INPUT, encodeInput, maxBelievableTrials, normalise, PRESETS, TIER_COPY, type Analysis, type ClaimInput } from '../lib/claim'
import { drawCard } from '../lib/card'
import { costOf, INDEX_MONTHLY, type Cost } from '../lib/cost'
import { extractClaim, type Extraction } from '../lib/extract'
import { count, duration, pct, plural } from '../lib/format'
import { simulateNoSkill } from '../lib/sim'
import { Num, Segmented } from './Fields'
import { SimChart } from './SimChart'
import { TrialsChart } from './TrialsChart'

function initialInput(): ClaimInput {
  const hash = window.location.hash
  if (hash.startsWith('#check?')) return decodeInput(hash.slice(7)) ?? PRESETS[0].input
  return PRESETS[0].input
}

/** Made-up monthly returns (%) for the sample button. */
const SAMPLE_RETURNS = '4.2, -1.1, 3.8, 6.0, -2.4, 1.9, 5.1, 0.7, -3.2, 4.4, 2.6, 7.3, -0.8, 3.1, 1.2, -4.5, 5.9, 2.2, 0.4, 3.6, -1.7, 4.8, 2.9, 1.5'

const AD_EXAMPLE = 'VIP signals: 87% win rate on our last 60 calls! Join now, limited spots'

function limitLine(limit: number): { head: string; body: string } {
  if (limit === 0) return { head: 'Fails even as a one-off.', body: 'This record would not reach 95% confidence even if it were the only thing they ever tried. You do not need to know how many attempts there were.' }
  if (!Number.isFinite(limit)) return { head: 'Holds up however many they tried.', body: 'Even picked from a billion attempts this record stays above 95%. The number of attempts is not what decides this one. Whether the numbers are real is.' }
  if (limit === 1) return { head: 'Believable only if this is the one thing they ever tried.', body: 'A second strategy, account or time window to choose from is enough to drop it below 95% confidence. Almost no seller has tried only one thing.' }
  return {
    head: `Believable only if they tried ${count(limit)} things or fewer.`,
    body: `You do not need the exact number. Ask yourself whether a seller really had no more than ${count(limit)} to choose from, counting every strategy, account and time window, before showing you this one.`,
  }
}

function claimLine(a: Analysis, input: ClaimInput): string {
  const from = `picked from ${count(a.trials)} attempt${a.trials === 1 ? '' : 's'}`
  if (input.mode === 'trades') return `The claim: ${input.winRatePct}% win rate over ${plural(a.n.T, 'trade')}, ${from}.`
  if (input.mode === 'returns') return `The claim: ${input.monthlyReturnPct}% a month for ${plural(a.n.T, 'month')}, ${from}.`
  return `The record: ${plural(a.n.T, a.n.unit)} of results, ${from}.`
}

function costLines(c: Cost, a: Analysis): { head: string; body: string[] } {
  const body = [`You need ${pct(c.hurdle)} a month just to cover the fee, before you make anything. A stock index has averaged about ${pct(INDEX_MONTHLY)} a month.`]
  if (c.shareOfClaim !== null) {
    body.push(c.shareOfClaim >= 1
      ? 'Even if every word of the advert is true, the fee is bigger than the profit it promises on that much money.'
      : `Even if every word of the advert is true, the fee takes ${pct(c.shareOfClaim)} of the profit it promises.`)
  }
  if (a.tier !== 'solid' && a.tier !== 'smooth') body.push(`If the record is luck, following it earns nothing on average and you are down the ${count(c.yearlyFee)} in fees, plus trading costs.`)
  return { head: `The fee is ${count(c.yearlyFee)} a year, ${pct(c.yearlyShare)} of the money you would put in.`, body }
}

function initialCost(): { fee: number; stake: number } {
  const p = new URLSearchParams(window.location.hash.startsWith('#check?') ? window.location.hash.slice(7) : '')
  const num = (k: string) => (p.get(k) && Number(p.get(k)) > 0 ? Number(p.get(k)) : NaN)
  return { fee: num('fee'), stake: num('stake') }
}

function summary(a: Analysis, c: Cost | null): string {
  const t = TIER_COPY[a.tier]
  return [
    `Fluke verdict: ${t.label}.`,
    `Record: ${plural(a.n.T, a.n.unit)}, picked from about ${count(a.trials)} attempt${a.trials === 1 ? '' : 's'}.`,
    `Chance that luck alone produces a record this good: ${pct(a.probLuck)}.`,
    `Skill confidence after correcting for cherry-picking: ${pct(a.skillConfidence)}.`,
    Number.isFinite(a.neededLength) ? `Record needed to be 95% confident: ${duration(a.neededLength, a.n.unit, a.n.periodsPerYear)}.` : '',
    a.n.sr > 0 ? limitLine(maxBelievableTrials(a.n)).head : '',
    c ? `${costLines(c, a).head} ${costLines(c, a).body[0]}` : '',
    'Educational estimate, not financial advice.',
  ].filter(Boolean).join('\n')
}

export function Checker() {
  const [input, setInput] = useState<ClaimInput>(initialInput)
  const [seed, setSeed] = useState(1)
  const [copied, setCopied] = useState('')
  const [advert, setAdvert] = useState('')
  const [read, setRead] = useState<Extraction | 'none' | null>(null)
  const [ocr, setOcr] = useState<{ state: 'idle' | 'busy' | 'empty' | 'failed'; progress: number }>({ state: 'idle', progress: 0 })
  const [cost, setCost] = useState(initialCost)
  const [dragging, setDragging] = useState(false)
  const reportRef = useRef<HTMLDivElement>(null)
  const [reportSeen, setReportSeen] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<ClaimInput>) => setInput((s) => ({ ...s, ...patch }))

  const parsed = useMemo(() => normalise(input), [input])
  const analysis = useMemo(() => (parsed.ok ? analyse(parsed.value, input.trials) : null), [parsed, input.trials])
  const limit = useMemo(() => (analysis && analysis.n.sr > 0 ? maxBelievableTrials(analysis.n) : 0), [analysis])
  const fees = costOf(cost.fee, cost.stake, input.mode === 'returns' ? input.monthlyReturnPct / 100 : null)
  const sim = useMemo(() => (analysis && analysis.n.sr > 0 ? simulateNoSkill(analysis.n, analysis.trials, seed) : null), [analysis, seed])

  useEffect(() => {
    const el = reportRef.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([entry]) => setReportSeen(entry.isIntersecting || entry.boundingClientRect.top < 0))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(''), 1800)
    return () => clearTimeout(t)
  }, [copied])

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      setCopied('failed')
    }
  }
  const readAdvert = (text = advert) => {
    const found = extractClaim(text)
    setRead(found ?? 'none')
    if (found) set(found.patch)
    if (found?.fee) setCost((c) => ({ ...c, fee: found.fee! }))
  }
  const readScreenshot = async (file: Blob | null | undefined) => {
    if (!file || ocr.state === 'busy') return
    setOcr({ state: 'busy', progress: 0 })
    setRead(null)
    try {
      const { readImage } = await import('../lib/ocr')
      const text = await readImage(file, (progress) => setOcr({ state: 'busy', progress }))
      if (!text) return setOcr({ state: 'empty', progress: 0 })
      setAdvert(text)
      setOcr({ state: 'idle', progress: 0 })
      readAdvert(text)
    } catch {
      setOcr({ state: 'failed', progress: 0 })
    }
  }
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const image = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
    if (!image) return
    e.preventDefault()
    void readScreenshot(image)
  }
  const saveCard = async () => {
    if (!analysis) return
    try {
      const blob = await drawCard({
        tone: analysis.tier === 'solid' ? 'green' : analysis.tier === 'none' ? 'muted' : analysis.tier === 'fluke' ? 'red' : 'amber',
        verdict: TIER_COPY[analysis.tier].label,
        confidence: analysis.n.sr > 0 ? pct(analysis.skillConfidence) : '0%',
        claim: claimLine(analysis, input),
        stats: analysis.n.sr > 0 ? [
          { value: pct(analysis.probLuck), label: `chance that one of ${plural(analysis.trials, 'no-skill trader')} matches it` },
          { value: duration(analysis.neededLength, analysis.n.unit, analysis.n.periodsPerYear), label: `needed for 95% confidence. Shown: ${duration(analysis.n.T, analysis.n.unit, analysis.n.periodsPerYear)}.` },
          { value: analysis.luckyTrials <= 2 ? '2 or fewer' : count(analysis.luckyTrials), label: 'random attempts before the luckiest looks this good' },
        ] : [],
        limit: analysis.tier === 'smooth' ? (analysis.annualSharpe !== null ? `Smoother than the best funds manage (Sharpe ${analysis.annualSharpe.toFixed(1)}). Ask for broker-verified statements.` : 'More consistent than real traders manage. Ask for broker-verified statements.') : analysis.n.sr > 0 ? limitLine(limit).head : '',
      })
      const file = new File([blob], 'fluke-verdict.png', { type: 'image/png' })
      // On phones, hand the card to the share sheet so it can go straight into a chat.
      if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Fluke verdict' })
          return setCopied('card')
        } catch (e) {
          if ((e as Error).name === 'AbortError') return
        }
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'fluke-verdict.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setCopied('card')
    } catch {
      setCopied('failed')
    }
  }
  const activePreset = PRESETS.find((p) => encodeInput(p.input) === encodeInput(input) && input.mode !== 'paste')?.id

  return (
    <section id="check" className="section">
      <div className="presets" role="group" aria-label="Example claims">
        <span className="eyebrow">Try a claim you have seen</span>
        <div className="presetrow">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="preset" aria-pressed={activePreset === p.id} onClick={() => { setInput(p.input); setAdvert(''); setRead(null) }}>
              <strong>{p.title}</strong>
              <span>{p.pitch}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="checker">
        <form className="card form" onSubmit={(e) => e.preventDefault()}>
          <div
            className={`advert${dragging ? ' dragging' : ''}`}
            onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              setDragging(false)
              const image = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'))
              if (!image) return
              e.preventDefault()
              void readScreenshot(image)
            }}
          >
            <label htmlFor="advert">Have their advert? Paste the text, or paste or drop a screenshot, and Fluke fills in the claim</label>
            <textarea id="advert" rows={3} placeholder={AD_EXAMPLE} value={advert} onChange={(e) => { setAdvert(e.target.value); setRead(null) }} onPaste={onPaste} />
            <div className="advertrow">
              <button type="button" className="solid" disabled={!advert.trim() || ocr.state === 'busy'} onClick={() => readAdvert()}>Read the claim</button>
              <button type="button" className="ghost" disabled={ocr.state === 'busy'} onClick={() => fileRef.current?.click()}>Upload screenshot</button>
              <input ref={fileRef} type="file" accept="image/*" className="filehidden" aria-label="Screenshot of the advert" onChange={(e) => { void readScreenshot(e.target.files?.[0]); e.target.value = '' }} />
              <button type="button" className="link" onClick={() => { setAdvert(AD_EXAMPLE); setRead(null) }}>Use an example</button>
            </div>
            <div aria-live="polite">
              {ocr.state === 'busy' && <p className="hint readout">Reading the screenshot on your device… {Math.round(ocr.progress * 100)}%</p>}
              {ocr.state === 'empty' && <p className="hint">No text found in that image. Try a sharper screenshot, or type the claim.</p>}
              {ocr.state === 'failed' && <p className="hint">That image could not be read in this browser. Type the claim instead.</p>}
              {read === 'none' && <p className="hint">No win rate or return found in that text. Enter the claim below.</p>}
              {read && read !== 'none' && (
                <p className="hint readout">
                  <strong>Found:</strong> {read.found.join(', ')}.
                  {read.assumed.length > 0 && <> <strong>Assumed:</strong> {read.assumed.join('; ')}.</>} Check the boxes below.
                </p>
              )}
            </div>
            <p className="hint">Text and screenshots are read on your device. Nothing is sent anywhere.</p>
          </div>

          <h2 className="h2gap">1. What are they claiming?</h2>
          <Segmented
            label="Type of claim"
            value={input.mode}
            onChange={(mode) => set({ mode })}
            options={[
              { value: 'trades', label: 'Win rate' },
              { value: 'returns', label: 'Returns' },
              { value: 'paste', label: 'Paste data' },
            ]}
          />

          {input.mode === 'trades' && (
            <div className="grid2">
              <Num label="Win rate" suffix="%" value={input.winRatePct} onChange={(winRatePct) => set({ winRatePct })} min={1} max={99} />
              <Num label="Number of trades" value={input.trades} onChange={(trades) => set({ trades })} min={5} />
              <div className="span2">
                <Num
                  label="Average win ÷ average loss"
                  value={input.rewardRisk}
                  step={0.1}
                  min={0.01}
                  onChange={(rewardRisk) => set({ rewardRisk })}
                  hint="If they win $30 on a typical winner and lose $100 on a typical loser, enter 0.3. Not stated? High win rates usually mean small wins and big losses, so 0.3 to 0.5 is a fair guess."
                />
              </div>
            </div>
          )}

          {input.mode === 'returns' && (
            <div className="grid2">
              <Num label="Average return per month" suffix="%" step={0.1} value={input.monthlyReturnPct} onChange={(monthlyReturnPct) => set({ monthlyReturnPct })} />
              <Num label="Track record" suffix="months" value={input.months} onChange={(months) => set({ months })} min={3} />
              <div className="span2">
                <span className="label">How bumpy was it? I know the</span>
                <Segmented
                  label="How risk is described"
                  value={input.bumpiness}
                  onChange={(bumpiness) => set({ bumpiness })}
                  options={[
                    { value: 'losing', label: 'Losing months' },
                    { value: 'vol', label: 'Volatility' },
                  ]}
                />
              </div>
              <div className="span2">
                {input.bumpiness === 'losing' ? (
                  <Num label="Number of losing months" value={input.losingMonths} onChange={(losingMonths) => set({ losingMonths })} min={0} />
                ) : (
                  <Num label="Monthly volatility (standard deviation)" suffix="%" step={0.1} value={input.monthlyVolPct} onChange={(monthlyVolPct) => set({ monthlyVolPct })} hint="A stock index is roughly 4 to 5% a month." />
                )}
              </div>
            </div>
          )}

          {input.mode === 'paste' && (
            <div className="grid2">
              <div className="span2 field">
                <label htmlFor="pasted">One number per period, separated by spaces, commas or new lines</label>
                <textarea id="pasted" rows={5} spellCheck={false} placeholder={input.pastedKind === 'returns' ? '2.1, -0.4, 3.3, 1.2, -1.8, 4.0 …' : '10000, 10210, 10169, 10505 …'} value={input.pasted} onChange={(e) => set({ pasted: e.target.value })} />
                <button type="button" className="link" onClick={() => set({ pasted: SAMPLE_RETURNS, pastedKind: 'returns', period: 'month' })}>Use sample data</button>
                <p className="hint">Stays in your browser. Nothing is uploaded, and pasted data is never put in share links.</p>
              </div>
              <div>
                <span className="label">These numbers are</span>
                <Segmented label="Kind of data" value={input.pastedKind} onChange={(pastedKind) => set({ pastedKind })} options={[{ value: 'returns', label: '% returns' }, { value: 'equity', label: 'Account values' }]} />
              </div>
              <div>
                <span className="label">One number per</span>
                <Segmented label="Frequency" value={input.period} onChange={(period) => set({ period })} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
              </div>
            </div>
          )}

          <h2 className="h2gap">2. How many did they pick it from?</h2>
          <p className="hint lead">
            Sellers show you their best result. Count every strategy, account, coin, time window or setting they could have chosen from. If you cannot know, assume at least 100.
          </p>
          <Segmented
            label="Number of attempts"
            value={[1, 10, 100, 1000].includes(input.trials) ? input.trials : -1}
            onChange={(trials) => trials > 0 && set({ trials })}
            options={[
              { value: 1, label: 'Just 1' },
              { value: 10, label: '10' },
              { value: 100, label: '100' },
              { value: 1000, label: '1,000' },
            ]}
          />
          <Num label="Or enter a number" value={input.trials} onChange={(trials) => set({ trials })} min={1} max={1000000} />

          <h2 className="h2gap">3. What do they charge? <span className="optional">optional</span></h2>
          <p className="hint lead">Add the price and Fluke shows what the record has to earn before you see a penny.</p>
          <div className="grid2">
            <Num label="Fee per month" value={cost.fee} onChange={(fee) => setCost((c) => ({ ...c, fee }))} min={0} />
            <Num label="Money you would put in" value={cost.stake} onChange={(stake) => setCost((c) => ({ ...c, stake }))} min={0} />
          </div>
        </form>

        <div className="card report" id="verdict" aria-live="polite" ref={reportRef}>
          {!parsed.ok && (
            <div className="empty">
              <h2>Verdict</h2>
              <p className="error">{parsed.error}</p>
            </div>
          )}
          {read === 'none' && <p className="callout warn" role="status">Nothing to check yet: no win rate or return was found in that text. Enter the claim in the form.</p>}
          {analysis && read !== 'none' && (
            <>
              <div className={`verdict tier-${analysis.tier}`}>
                <div>
                  <span className="eyebrow">Verdict</span>
                  <h2 className="verdictlabel">{TIER_COPY[analysis.tier].label}</h2>
                  <p>{TIER_COPY[analysis.tier].line}</p>
                </div>
                <div className="dial" aria-label={`Skill confidence ${pct(analysis.skillConfidence)}`}>
                  <span className="dialnum">{analysis.n.sr > 0 ? pct(analysis.skillConfidence) : '0%'}</span>
                  <span className="diallabel">skill confidence</span>
                  <div className="bar"><i style={{ width: `${analysis.n.sr > 0 ? analysis.skillConfidence * 100 : 0}%` }} /></div>
                  <span className="dialfoot">95% needed to call it skill</span>
                </div>
              </div>

              {analysis.n.sr > 0 && (
                <>
                  <div className="tiles">
                    <div className="tile">
                      <span className="tilenum">{pct(analysis.probLuck)}</span>
                      <span className="tiletext">
                        chance that at least one of {plural(analysis.trials, 'no-skill trader')} posts a record this good
                      </span>
                    </div>
                    <div className="tile">
                      <span className="tilenum">{duration(analysis.neededLength, analysis.n.unit, analysis.n.periodsPerYear)}</span>
                      <span className="tiletext">
                        of this performance needed for 95% confidence. They have shown {duration(analysis.n.T, analysis.n.unit, analysis.n.periodsPerYear)}.
                      </span>
                    </div>
                    <div className="tile">
                      <span className="tilenum">{analysis.luckyTrials <= 2 ? '2 or fewer' : count(analysis.luckyTrials)}</span>
                      <span className="tiletext">random attempts before the luckiest one is expected to look this good</span>
                    </div>
                  </div>

                  {analysis.tooSmooth && analysis.annualSharpe === null && (
                    <p className="callout warn">
                      <strong>Too consistent to take at face value.</strong> Winning this often with wins this size is beyond what real traders sustain. Records like this usually mean losses left out, hidden blow-up risk (doubling down on losers) or invented numbers. Ask for broker-verified statements showing every trade.
                    </p>
                  )}
                  {input.mode === 'trades' && (
                    <p className="callout">
                      <strong>This verdict depends on how big the wins are next to the losses.</strong> Adverts rarely say. With the same win rate, skill confidence would be {[0.2, 0.5, 1].map((r) => { const alt = normalise({ ...input, rewardRisk: r }); return `${alt.ok ? pct(analyse(alt.value, input.trials).skillConfidence) : 'n/a'} if wins are ${r}× the losses` }).join(', ')}. Ask the seller for the average win and the average loss.
                    </p>
                  )}
                  {input.mode === 'returns' && input.monthlyReturnPct >= 10 && (
                    <p className="callout warn">
                      <strong>{input.monthlyReturnPct}% a month is {count(Math.round((Math.pow(1 + input.monthlyReturnPct / 100, 12) - 1) * 100))}% a year.</strong> No fund on record has kept that up. Returns this size come from large bets, and large bets can lose as fast as they win.
                    </p>
                  )}
                  {analysis.tooSmooth && analysis.annualSharpe !== null && (
                    <p className="callout warn">
                      <strong>Too smooth to take at face value.</strong> This works out to a Sharpe ratio of {analysis.annualSharpe!.toFixed(1)} a year. The best funds in the world rarely hold 2. Records this smooth usually mean hidden blow-up risk (doubling down on losers, selling insurance), hand-picked dates or invented numbers. Ask for broker-verified statements.
                    </p>
                  )}
                  {input.mode === 'trades' && input.winRatePct >= 80 && (
                    <p className="callout warn">
                      <strong>A win rate hides the size of the losses.</strong> Strategies that win {Math.round(input.winRatePct)}% of the time often do it by letting losers run or doubling down, then give it all back in one trade. Ask for the largest single loss and the worst month.
                    </p>
                  )}
                  {analysis.probLuck < 0.05 && analysis.skillConfidence < 0.95 && !(analysis.trials > 1 && analysis.naiveConfidence >= 0.95) && (
                    <p className="callout">Luck alone is an unlikely explanation, yet the skill confidence stays under 95%. With only {duration(analysis.n.T, analysis.n.unit, analysis.n.periodsPerYear)} to go on, a record this strong is measured too loosely to be sure it beats the best of {plural(analysis.trials, 'attempt')}.</p>
                  )}
                  {analysis.trials === 1 && analysis.naiveConfidence - analysis.skillConfidence < 0.001 && (
                    <p className="callout">You said this is the only thing they ever tried. That is rare. Try 100 above and see how much of the verdict survives.</p>
                  )}
                  {analysis.trials > 1 && analysis.naiveConfidence >= 0.95 && analysis.skillConfidence < 0.95 && (
                    <p className="callout">
                      Taken alone this record would pass a standard significance test ({pct(analysis.naiveConfidence)}). It fails only once you account for being the best of {count(analysis.trials)}. That gap is the trick.
                    </p>
                  )}
                  {PRESETS.find((p) => p.id === activePreset)?.note && <p className="callout">{PRESETS.find((p) => p.id === activePreset)!.note}</p>}
                  {analysis.n.notes.map((note) => <p key={note} className="callout">{note}</p>)}

                  <figure className="simfig limitfig">
                    <figcaption>
                      <strong>{limitLine(limit).head}</strong>
                    </figcaption>
                    <p className="limitbody">{limitLine(limit).body}</p>
                    <TrialsChart n={analysis.n} trials={analysis.trials} limit={limit} />
                  </figure>

                  {fees && (
                    <div className="costbox">
                      <span className="eyebrow">The price of believing it</span>
                      <strong>{costLines(fees, analysis).head}</strong>
                      <ul>{costLines(fees, analysis).body.map((line) => <li key={line}>{line}</li>)}</ul>
                    </div>
                  )}

                  {sim && (
                    <figure className="simfig">
                      <figcaption>
                        <strong>
                          We just ran {plural(sim.simulated, 'trader')} with zero skill. {sim.beatCount === 0 ? 'None' : count(sim.beatCount)} beat the claim.
                        </strong>
                        <span className="legend">
                          <span><i className="lg claim" /> the claim</span> <span><i className="lg best" /> luckiest no-skill trader</span> <span><i className="lg rest" /> everyone else</span>
                        </span>
                      </figcaption>
                      <SimChart sim={sim} n={analysis.n} />
                      <div className="simfoot">
                        <span>
                          Each has the same risk as the claim and an edge of exactly zero.
                          {sim.simulated < analysis.trials ? ` Showing ${count(sim.simulated)} of ${count(analysis.trials)}.` : ''}
                        </span>
                        <button type="button" className="ghost" onClick={() => setSeed((s) => s + 1)}>Run again</button>
                      </div>
                    </figure>
                  )}
                </>
              )}

              <div className="actions">
                <button type="button" className="ghost" onClick={() => copy('verdict', summary(analysis, fees))}>{copied === 'verdict' ? 'Copied' : 'Copy verdict'}</button>
                <button type="button" className="ghost" onClick={saveCard}>{copied === 'card' ? 'Saved' : 'Save as image'}</button>
                {input.mode !== 'paste' && (
                  <button type="button" className="ghost" onClick={() => copy('link', `${window.location.origin}${window.location.pathname}#check?${encodeInput(input)}${fees ? `&fee=${cost.fee}&stake=${cost.stake}` : ''}`)}>
                    {copied === 'link' ? 'Copied' : 'Copy share link'}
                  </button>
                )}
                {copied === 'failed' && <span className="hint">That is blocked in this browser.</span>}
                <button type="button" className="ghost reset" onClick={() => { setInput(DEFAULT_INPUT); setCost({ fee: NaN, stake: NaN }); setAdvert(''); setRead(null) }}>Reset</button>
              </div>
            </>
          )}
        </div>
      </div>
      {analysis && read !== 'none' && !reportSeen && (
        <a className={`peek tier-${analysis.tier}`} href="#verdict" onClick={(e) => { e.preventDefault(); reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
          <span><strong>{TIER_COPY[analysis.tier].label}</strong> {analysis.n.sr > 0 ? `${pct(analysis.skillConfidence)} skill confidence` : ''}</span>
          <span aria-hidden="true">↓</span>
        </a>
      )}
    </section>
  )
}
