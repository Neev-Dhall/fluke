import { useState } from 'react'

const QUESTIONS = [
  { q: 'How many strategies, accounts or signals have you run in total, including the ones you closed?', why: 'The count of attempts is the single biggest input to the verdict. Refusing to answer is an answer.' },
  { q: 'Can I see broker-verified statements or a third-party tracked record, not screenshots?', why: 'Screenshots can be edited or taken from a demo account in seconds.' },
  { q: 'Is this a backtest or real money? If it is a backtest, how many versions did you test?', why: 'A backtest tuned on past data fits the past. Every setting tried is another attempt.' },
  { q: 'What was the worst losing streak, and what is the average loss compared with the average win?', why: 'A 90% win rate with rare, huge losses can lose money overall.' },
  { q: 'Why did the track record start on that date?', why: 'Picking the start date after the fact is another way of picking the best result.' },
  { q: 'Do the results include fees, spreads and slippage?', why: 'Small costs per trade erase most short-term edges.' },
  { q: 'What happens to my money if the strategy loses 50%?', why: 'Guaranteed returns do not exist. Anyone who promises them is either wrong or lying.' },
  { q: 'How do you make money: from trading, or from selling this to me?', why: 'If the product is the subscription, the track record is the advert.' },
]

export function RedFlags() {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(QUESTIONS.map((x, i) => `${i + 1}. ${x.q}`).join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* clipboard unavailable */
    }
  }
  return (
    <section id="ask" className="section">
      <div className="sectionhead">
        <span className="eyebrow">Before you pay</span>
        <h2>Eight questions to send the seller</h2>
        <p>The answers give you the inputs for the checker above. A seller with a real edge can answer all of them.</p>
      </div>
      <ol className="questions">
        {QUESTIONS.map((x) => (
          <li key={x.q}>
            <strong>{x.q}</strong>
            <span>{x.why}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy all eight questions'}</button>
    </section>
  )
}

export function Method() {
  return (
    <section id="method" className="section method">
      <div className="sectionhead">
        <span className="eyebrow">How it works</span>
        <h2>The statistics, in plain terms</h2>
      </div>
      <div className="methodgrid">
        <div>
          <h3>1. Measure the record</h3>
          <p>
            Every claim is reduced to a Sharpe ratio: average profit divided by how much results bounce around. For a win-rate claim this comes from the win rate and the size of wins against losses, which also tells us how lopsided the payoffs are.
          </p>
          <h3>2. Ask what luck would do</h3>
          <p>
            A trader with no skill still gets a positive Sharpe ratio half the time. Out of N such traders, the luckiest is expected to reach about
          </p>
          <p className="formula" tabIndex={0}>SR₀ = [(1 − γ)·Φ⁻¹(1 − 1/N) + γ·Φ⁻¹(1 − 1/(N·e))] / √(T − 1)</p>
          <p>where T is the length of the record and γ ≈ 0.5772. More attempts or a shorter record both raise this bar.</p>
        </div>
        <div>
          <h3>3. Compare</h3>
          <p>Skill confidence is the deflated Sharpe ratio of Bailey and López de Prado: the confidence that the true Sharpe ratio is above that luck bar, allowing for short records, lopsided payoffs and fat tails.</p>
          <p className="formula" tabIndex={0}>DSR = Φ( (SR − SR₀)·√(T − 1) / √(1 − γ₃·SR + (γ₄ − 1)/4·SR²) )</p>
          <p>The chart is a separate check. It simulates the no-skill traders directly and counts how many beat the claim.</p>
          <h3>Limits you should know</h3>
          <ul>
            <li>It tests luck only. It cannot detect fake numbers or hidden risk that has not blown up yet.</li>
            <li>It assumes attempts are independent. Similar strategies count as fewer attempts.</li>
            <li>Very short records (under about 30 periods) make every estimate rough.</li>
            <li>Passing the test does not mean the edge will last.</li>
            <li>Skill confidence is not the probability that the seller is skilled. It is how firmly the record beats what luck alone would produce.</li>
            <li>The no-skill benchmark is break-even. It does not subtract what a rising market or a savings account would have paid, so a record that only rode the market can pass.</li>
            <li>A claim summarised as a win rate or an average return is filled in with assumptions, which the page lists. Change them and the verdict can change.</li>
          </ul>
        </div>
      </div>
      <p className="refs">
        References: Bailey &amp; López de Prado, “The Sharpe Ratio Efficient Frontier” (2012) and “The Deflated Sharpe Ratio” (2014); Mertens, “Variance of the IID estimator in Lo (2002)”.
      </p>
    </section>
  )
}
