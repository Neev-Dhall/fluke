import { describe, expect, it } from 'vitest'
import { analyse, normalise, DEFAULT_INPUT, PRESETS } from './claim'
import { costOf } from './cost'
import { extractClaim } from './extract'

const read = (text: string) => extractClaim(text)!

describe('extractClaim: win-rate adverts', () => {
  it('reads a win rate and trade count', () => {
    expect(read('VIP signals: 87% win rate on our last 60 calls! Join now').patch).toMatchObject({ mode: 'trades', winRatePct: 87, trades: 60 })
  })
  it('reads "won X of our last Y" and a stated risk:reward', () => {
    expect(read('We won 45 of our last 50 trades. Risk reward 1:2').patch).toMatchObject({ winRatePct: 90, trades: 50, rewardRisk: 2 })
  })
  it('reads "9 out of 10"', () => {
    expect(read('9 out of 10 signals hit TP').patch).toMatchObject({ winRatePct: 90, trades: 10 })
  })
  it('handles thousands separators and RR', () => {
    expect(read('Win rate: 78%. 1,240 trades since 2021. RR 1:1.5').patch).toMatchObject({ winRatePct: 78, trades: 1240, rewardRisk: 1.5 })
  })
  it('turns a profit factor into a win/loss size', () => {
    expect(read('Profit factor 2.4, 68% winners, 512 trades').patch.rewardRisk).toBeCloseTo((2.4 * 32) / 68, 2)
  })
  it('turns tipster odds into a win/loss size', () => {
    expect(read('Hit rate 71% across 420 picks, average odds 2.1').patch.rewardRisk).toBe(1.1)
  })
  it('assumes small wins when a high win rate states no payoff, and says so', () => {
    const r = read('92% accuracy, 300+ signals')
    expect(r.patch.rewardRisk).toBe(0.3)
    expect(r.assumed.join(' ')).toMatch(/not stated/)
  })
})

describe('extractClaim: return adverts', () => {
  it('reads a monthly return, length and no losing months', () => {
    expect(read('Our bot made 8% per month for 12 months with no losing months').patch).toMatchObject({ mode: 'returns', monthlyReturnPct: 8, months: 12, bumpiness: 'losing', losingMonths: 0 })
  })
  it('converts money growth over calendar days', () => {
    const p = read('Turn $500 into $5,000 in 90 days!').patch
    expect(p.months).toBe(3)
    expect(p.monthlyReturnPct).toBeGreaterThan(100)
  })
  it('converts a multiple', () => {
    expect(read('10x your account in 6 months').patch).toMatchObject({ months: 6, monthlyReturnPct: 46.8 })
  })
  it('converts doubling', () => {
    expect(read('Doubled my account in 3 months').patch).toMatchObject({ months: 3, monthlyReturnPct: 26 })
  })
  it('converts a calendar-year total and reads the pool it was picked from', () => {
    expect(read('Forex EA: +312% in 2023, tested over 200 settings').patch).toMatchObject({ months: 12, trials: 200, monthlyReturnPct: 12.5 })
  })
  it('converts annual returns', () => {
    expect(read('Annual return of 35% over 5 years').patch).toMatchObject({ months: 60, monthlyReturnPct: 2.53 })
    expect(read('Returned 24% p.a. over 10 years').patch).toMatchObject({ months: 120, monthlyReturnPct: 1.81 })
  })
  it('converts weekly and daily returns', () => {
    expect(read('5% weekly profit guaranteed, 2 years track record').patch).toMatchObject({ months: 24, monthlyReturnPct: 23.5 })
    expect(read('1% a day, every day, for the last 18 months').patch).toMatchObject({ months: 18, monthlyReturnPct: 23.2 })
  })
  it('reads losing months over years', () => {
    expect(read('Average monthly return 6.4%, 3 losing months in 4 years').patch).toMatchObject({ monthlyReturnPct: 6.4, months: 48, losingMonths: 3 })
  })
  it('flags an assumed length when none is stated', () => {
    const r = read('30% ROI per month. Join 12,000 members')
    expect(r.patch.months).toBe(12)
    expect(r.assumed.join(' ')).toMatch(/no length stated/)
  })
})

describe('extractClaim: price and misses', () => {
  it('reads the subscription price', () => {
    expect(read('92% accuracy, 300+ signals, only $49/month').fee).toBe(49)
    expect(read('£25/week for 95% accurate tips').fee).toBeCloseTo(108.33, 2)
    expect(read('8% a month for 12 months. 600 usd per year').fee).toBe(50)
  })
  it('returns null when there is no claim', () => {
    expect(extractClaim('Join the best trading community today!')).toBeNull()
    expect(extractClaim('')).toBeNull()
  })
  it('every extracted claim is one the checker accepts', () => {
    for (const ad of ['87% win rate on 60 calls', '10x in 6 months', 'Made 150% last year', 'Up 40% YTD', '5% weekly for 2 years, never a losing month']) {
      const r = read(ad)
      expect(normalise({ ...DEFAULT_INPUT, ...r.patch }).ok, ad).toBe(true)
    }
  })
})

describe('costOf', () => {
  it('needs both a fee and a stake', () => {
    expect(costOf(99, NaN, null)).toBeNull()
    expect(costOf(0, 1000, null)).toBeNull()
  })
  it('works out the hurdle and the share of a claimed return', () => {
    const c = costOf(50, 1000, 0.08)!
    expect(c.yearlyFee).toBe(600)
    expect(c.hurdle).toBeCloseTo(0.05)
    expect(c.yearlyShare).toBeCloseTo(0.6)
    expect(c.shareOfClaim).toBeCloseTo(0.625)
  })
})

describe('presets', () => {
  const tier = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!
    const n = normalise(p.input)
    if (!n.ok) throw new Error(n.error)
    return analyse(n.value, p.input.trials)
  }
  it('the Madoff record beats the luck test but is flagged as too smooth, not passed', () => {
    const a = tier('madoff')
    expect(a.skillConfidence).toBeGreaterThan(0.95)
    expect(a.tooSmooth).toBe(true)
    expect(a.tier).toBe('smooth')
  })
  it('the signal group is a fluke and the long-running fund holds up', () => {
    expect(tier('signals').tier).toBe('fluke')
    expect(tier('fund').tier).toBe('solid')
  })
})

describe('advert reader edge cases', () => {
  it('treats a 100% win rate as 99% and says so', () => {
    const e = extractClaim('100% win rate over the last 3 months, 40 signals')!
    expect(e.patch.mode).toBe('trades')
    expect(e.patch.winRatePct).toBe(99)
    expect(e.patch.trades).toBe(40)
    expect(e.assumed[0]).toMatch(/99% win rate/)
  })
  it('ignores a discount when reading total growth', () => {
    const e = extractClaim('20% off today! Our bot made 300% in 6 months')!
    expect(e.patch.monthlyReturnPct).toBeCloseTo(26, 0)
    expect(e.patch.months).toBe(6)
  })
  it('reads more ways of stating a price', () => {
    expect(extractClaim('85% win rate, £30 p/m')!.fee).toBe(30)
    expect(extractClaim('85% win rate, $99 monthly')!.fee).toBe(99)
    expect(extractClaim('85% win rate, $600 yearly')!.fee).toBe(50)
  })
  it('reads a results table', () => {
    const e = extractClaim('GRID BOT PERFORMANCE Annual return: 85% Track record: 3 years Losing months: 2 Backtested on 1,200 parameter combinations')!
    expect(e.patch.months).toBe(36)
    expect(e.patch.losingMonths).toBe(2)
    expect(e.patch.trials).toBe(1200)
    expect(e.assumed).toEqual([])
  })
})

describe('adverts that must not be read as good news', () => {
  const tier = (ad: string) => {
    const e = extractClaim(ad)!
    const n = normalise({ ...DEFAULT_INPUT, ...e.patch })
    if (!n.ok) throw new Error(n.error)
    return analyse(n.value, e.patch.trials ?? 100).tier
  }
  it('reads losses as losses', () => {
    for (const ad of ['Our members lost 40% last year', 'down 20% in 6 months', '-5% per month for 12 months', 'Our fund returned -5% a year over 10 years']) {
      expect(extractClaim(ad)!.patch.monthlyReturnPct, ad).toBeLessThan(0)
      expect(tier(ad), ad).toBe('none')
    }
  })
  it('does not treat customers as attempts, and resets the attempts count', () => {
    expect(extractClaim('5000+ accounts managed. 92% accuracy')!.patch.trials).toBe(100)
    expect(extractClaim('best of 400 settings, 8% a month for 12 months')!.patch.trials).toBe(400)
  })
  it('reads a single recent period and a stated Sharpe ratio', () => {
    expect(extractClaim('Made 20% last month')!.patch.monthlyReturnPct).toBe(20)
    const s = extractClaim('Sharpe ratio 2.1 over 3 years')!
    expect(s.patch.months).toBe(36)
    expect(s.patch.monthlyReturnPct! / s.patch.monthlyVolPct!).toBeCloseTo(2.1 / Math.sqrt(12), 2)
  })
  it('never passes a short spectacular claim or a no-loss record', () => {
    expect(tier('300% profit in 2 months')).toBe('fluke')
    expect(tier('100% win rate over 200 trades. Never lost.')).toBe('smooth')
  })
})
