import type { ClaimInput } from './claim'

export interface Extraction {
  patch: Partial<ClaimInput>
  found: string[]
  assumed: string[]
  /** Subscription price per month, when the advert states one. */
  fee?: number
}

const WORDS: Record<string, number> = { no: 0, zero: 0, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 }
const NUM = '(\\d+(?:\\.\\d+)?)'
const QTY = '(\\d+(?:\\.\\d+)?|no|zero|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve)'
const UNIT = '(day|week|month|year|yr)'
const MONTHS_PER: Record<string, number> = { day: 12 / 365, week: 12 / 52, month: 1, year: 12, yr: 12 }

const qty = (s: string) => (s in WORDS ? WORDS[s] : Number(s))
const money = (n: string, suffix?: string) => Number(n) * (suffix === 'k' ? 1e3 : suffix === 'm' ? 1e6 : 1)
const round = (x: number, dp = 1) => Number(x.toFixed(dp))

/**
 * Pull a track-record claim out of marketing text ("87% win rate on our last 60 calls").
 * Plain pattern matching: nothing is sent anywhere. Returns null when no claim is found.
 */
export function extractClaim(text: string): Extraction | null {
  const t = text.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/\s+/g, ' ')
  const m = (re: string) => t.match(new RegExp(re))
  const found: string[] = []
  const assumed: string[] = []
  const patch: Partial<ClaimInput> = {}

  const pool = m(`${NUM} ?\\+? ?(?:different |separate |[a-z]+ )?(?:strategies|bots|accounts|coins|pairs|settings|systems|algos|algorithms|portfolios|parameters|backtests|variations|combinations|versions)(?! (?:managed|under management|funded|opened|served|trust|use|joined|and counting))`)
  if (pool && Number(pool[1]) >= 1) {
    patch.trials = Math.min(1e6, Math.round(Number(pool[1])))
    found.push(`picked from ${patch.trials}`)
  } else {
    // Never carry the count over from an earlier advert.
    patch.trials = 100
  }

  const price = m(`[$£€] ?${NUM} ?(?:usd |gbp |eur )?(?:/|a|per|each|every|p/)? ?(monthly|month|mo\\b|m\\b|weekly|week|wk\\b|yearly|year|yr\\b|annually)`) ?? m(`${NUM} ?(?:usd|gbp|eur|dollars|pounds|euros) ?(?:/|a|per|each|every|p/)? ?(monthly|month|mo\\b|m\\b|weekly|week|wk\\b|yearly|year|yr\\b|annually)`)
  const fee = price ? round(Number(price[1]) * (/^w/.test(price[2]) ? 52 / 12 : /^[ya]/.test(price[2]) ? 1 / 12 : 1), 2) : undefined
  if (fee) found.push(`fee of ${fee} a month`)

  // Win-rate claims
  const ratio = m(`${NUM} ?(?:wins?|winners|winning trades|profitable)? ?(?:out of|from) ?(?:our |the )?(?:last |past )?${NUM}`) ?? m(`won ${NUM} of (?:our |the |my )?(?:last |past )?${NUM}`) ?? m(`${NUM} ?/ ?${NUM} ?(?:wins|winners|trades|calls|signals|picks)`)
  const rate = m(`${NUM} ?% ?(?:win|accura|success|hit|strike|profitable|winning)`) ?? m(`(?:win|hit|success|strike) ?-?rate\\D{0,12}${NUM} ?%`) ?? m(`accuracy\\D{0,12}${NUM} ?%`)
  let winRate: number | null = null
  let trades: number | null = null
  if (rate) winRate = Number(rate[1])
  else if (ratio && Number(ratio[2]) >= Number(ratio[1]) && Number(ratio[2]) > 0) {
    winRate = (Number(ratio[1]) / Number(ratio[2])) * 100
    trades = Number(ratio[2])
  }

  if (winRate !== null && winRate >= 100) {
    winRate = 99
    assumed.push('99% win rate (a record with no losses at all cannot be tested, and should not be believed)')
  }
  if (winRate !== null && winRate > 0 && winRate < 100) {
    patch.mode = 'trades'
    patch.winRatePct = round(winRate)
    if (!assumed.length) found.push(`${patch.winRatePct}% win rate`)
    const n = m(`${NUM} ?\\+? ?(?:trades|calls|signals|picks|tips|bets|alerts|setups|positions)`)
    if (n) trades = Number(n[1])
    if (trades !== null && trades >= 5) {
      patch.trades = Math.round(trades)
      found.push(`${patch.trades} trades`)
    } else {
      patch.trades = 50
      assumed.push('50 trades (none stated)')
    }
    const pf = m(`profit factor\\D{0,12}${NUM}`)
    const odds = m(`(?:average |avg |mean )odds\\D{0,12}${NUM}`)
    const rr = m(`(?:risk[ /:-]*(?:to[ -])?reward|r ?[:/] ?r|\\brr\\b)\\D{0,12}1 ?[:/] ?${NUM}`) ?? m(`1 ?[:/] ?${NUM} ?(?:risk|r ?[:/] ?r|\\brr\\b)`)
    if (rr && Number(rr[1]) > 0) {
      patch.rewardRisk = Number(rr[1])
      found.push(`wins ${patch.rewardRisk}× the size of losses`)
    } else if (pf && Number(pf[1]) > 0) {
      // Profit factor = (wins × average win) ÷ (losses × average loss).
      patch.rewardRisk = round((Number(pf[1]) * (100 - winRate)) / winRate, 2)
      found.push(`profit factor ${pf[1]} (wins ${patch.rewardRisk}× the size of losses)`)
    } else if (odds && Number(odds[1]) > 1) {
      patch.rewardRisk = round(Number(odds[1]) - 1, 2)
      found.push(`odds of ${odds[1]} (wins ${patch.rewardRisk}× the size of losses)`)
    } else {
      patch.rewardRisk = winRate >= 80 ? 0.3 : winRate >= 65 ? 0.7 : 1
      assumed.push(`wins ${patch.rewardRisk}× the size of losses (not stated; high win rates usually hide small wins and large losses)`)
    }
    return { patch, found, assumed, fee }
  }

  // Return claims
  const span = m(`(?:for|over|in|during|after|within) (?:the |just |only |under )?(?:last |past |first )?${QTY} ?-?${UNIT}`) ?? m(`(?:last|past) ${QTY} ?-?${UNIT}`) ?? m(`(\\d+(?:\\.\\d+)?) ?-?${UNIT}s? (?:track|record|history|of)`) ?? m(`(?:track record|history|period|duration|running)\\D{0,10}${QTY} ?-?${UNIT}`)
  const since = m(`since (?:\\w+ )?((?:19|20)\\d\\d)`)
  const sinceYears = since ? new Date().getFullYear() - Number(since[1]) : 0
  const ytd = /\b(?:ytd|year to date|this year|so far)\b/.test(t)
  const months = span ? qty(span[1]) * MONTHS_PER[span[2]] : sinceYears >= 1 ? sinceYears * 12 : /\b(?:last year|past year|in (?:19|20)\d\d)\b/.test(t) ? 12 : ytd ? 6 : null

  let monthly: number | null = null
  let label = ''
  let headline = ''
  const per = m(`${NUM} ?% ?(?:profit |returns? |gains? |roi )?(?:a|per|/|each|every|an)? ?(day|daily|week|weekly|month|monthly|year|yearly|annual|annually|annum|p\\.? ?a\\b|apy|apr)`) ?? m(`(?:average |avg )?(monthly|weekly|daily|annual|yearly) (?:returns?|profit|gains?|roi)\\D{0,12}${NUM} ?%`)
  const recent = per ? null : m(`${NUM} ?% ?(?:profit |returns? |gains? |roi |up )?(?:in the |in |over the |for the )?(?:last|this|past) (week|month)\\b`)
  const sharpe = m(`sharpe(?: ratio)?\\D{0,12}${NUM}`)
  if (per) {
    const first = /^\d/.test(per[1])
    const pctValue = Number(first ? per[1] : per[2])
    const word = first ? per[2] : per[1]
    const r = pctValue / 100
    headline = String(first ? per[1] : per[2])
    if (/^da/.test(word)) monthly = Math.pow(1 + r, 21) - 1
    else if (/^week/.test(word)) monthly = Math.pow(1 + r, 52 / 12) - 1
    else if (/^month/.test(word)) monthly = r
    else monthly = Math.pow(1 + r, 1 / 12) - 1
    label = `${pctValue}% ${/^da/.test(word) ? 'a day' : /^week/.test(word) ? 'a week' : /^month/.test(word) ? 'a month' : 'a year'}`
  } else if (recent) {
    const r = Number(recent[1]) / 100
    headline = recent[1]
    monthly = recent[2] === 'week' ? Math.pow(1 + r, 52 / 12) - 1 : r
    label = `${recent[1]}% in one ${recent[2]}`
  } else if (months) {
    const grew = m(`[$£€]? ?${NUM} ?(k|m)? ?(?:in)?to ?[$£€]? ?${NUM} ?(k|m)?`)
    const mult = m(`${NUM} ?x\\b`) ?? m(`\\bx ?${NUM}`)
    const word = m(`\\b(doubl|tripl|quadrupl)`)
    // The biggest percentage that is not a discount is the headline figure.
    const total = [...t.matchAll(new RegExp(`${NUM} ?%(?! ?(?:off|discount|cheaper|commission|fee))`, 'g'))].sort((a, b) => Number(b[1]) - Number(a[1]))[0]
    let growth: number | null = null
    if (grew && money(grew[1], grew[2]) > 0) {
      growth = money(grew[3], grew[4]) / money(grew[1], grew[2])
      label = `${round(growth)}× growth`
    } else if (mult) {
      growth = Number(mult[1])
      label = `${growth}× growth`
    } else if (word) {
      growth = { doubl: 2, tripl: 3, quadrupl: 4 }[word[1]]!
      label = `${growth}× growth`
    } else if (total) {
      growth = 1 + Number(total[1]) / 100
      headline = total[1]
      label = `${total[1]}% in total`
    }
    if (growth !== null && growth > 0) monthly = Math.pow(growth, 1 / months) - 1
  }
  if (sharpe && monthly === null && Number(sharpe[1]) > 0 && Number(sharpe[1]) < 50) {
    // A Sharpe ratio fixes return ÷ risk, which is all the test needs. Index-like swings are assumed for scale.
    patch.mode = 'returns'
    patch.bumpiness = 'vol'
    patch.monthlyVolPct = 5
    patch.monthlyReturnPct = round((Number(sharpe[1]) / Math.sqrt(12)) * 5, 2)
    found.push(`Sharpe ratio ${sharpe[1]}`)
    if (months && Math.round(months) >= 3) {
      patch.months = Math.min(1200, Math.round(months))
      found.push(`${patch.months} months`)
    } else {
      patch.months = 12
      assumed.push('12 months (no length stated)')
    }
    assumed.push('5% monthly swings, like a stock index (only the ratio matters to the verdict)')
    return { patch, found, assumed, fee }
  }
  if (monthly === null || !Number.isFinite(monthly)) return null
  // "Lost 40%", "down 20%", "-5% a year": a loss, not a gain.
  if (headline && monthly > 0 && new RegExp(`(?:\\blost|\\blos(?:s|es|ing)(?: of)?|\\bdown|\\bdropped|\\bfell|\\bminus|(?:^|[^\\w%.])-) ?(?:by |about |over |around |of )?${headline.replace('.', '\\.')} ?%`).test(t)) {
    if (per || recent) monthly = -monthly
    else if (months) monthly = Number(headline) < 100 ? Math.pow(1 - Number(headline) / 100, 1 / months) - 1 : -1
    label = `a loss of ${label}`
  }

  patch.mode = 'returns'
  patch.monthlyReturnPct = round(monthly * 100, monthly < 0.1 ? 2 : 1)
  found.push(label + (label.endsWith('a month') ? '' : ` (${patch.monthlyReturnPct}% a month)`))
  if (months && Math.round(months) >= 3) {
    patch.months = Math.min(1200, Math.round(months))
    found.push(`${patch.months} months`)
  } else {
    patch.months = months ? 3 : 12
    assumed.push(months ? '3 months (the stated period is too short to test, so the shortest testable record is used)' : '12 months (no length stated)')
  }
  if (ytd && !span && sinceYears < 1 && months === 6) {
    found.pop()
    assumed.push('6 months (year to date, exact length not stated)')
  }
  const never = m(`(?:no|zero|never (?:had )?(?:a |an )?|without (?:a |an )?(?:single )?|not (?:a |one )(?:single )?)(?:losing|down|negative|red|loss-making) (?:month|week|year)`)
  const losing = m(`${QTY} (?:losing|down|negative|red) months?`) ?? m(`(?:losing|down|negative|red) months?\\W{0,4}${NUM}`)
  if (never || losing) {
    patch.bumpiness = 'losing'
    patch.losingMonths = never ? 0 : qty(losing![1])
    found.push(patch.losingMonths === 0 ? 'no losing months' : `${patch.losingMonths} losing month${patch.losingMonths === 1 ? '' : 's'}`)
  } else {
    patch.bumpiness = 'vol'
    patch.monthlyVolPct = Math.max(5, round(Math.abs(monthly) * 100))
    assumed.push(`${patch.monthlyVolPct}% monthly swings (not stated; a stock index is about 5%)`)
  }
  return { patch, found, assumed, fee }
}
