# Fluke

**Is it skill, or just luck?** A lie detector for trading track records.

Trading bots, signal groups and finfluencers all sell on a winning track record. Run enough strategies and one of them always wins. Fluke tells you how likely it is that the record in front of you is that one.

**Try it: [fluke-pi.vercel.app](https://fluke-pi.vercel.app)**

Built for the Global FinTech Innovation Challenge 2026.

![Fluke checking a signal group's claim](docs/checker.png)

## What it does

- **Check a claim.** Enter what the seller says (win rate and number of trades, or monthly returns, or paste the raw numbers) and how many strategies they could have picked it from. Fluke returns a plain-English verdict, a skill-confidence score, how long a record would be needed to be sure, and how many random attempts it takes to produce the same record by luck.
- **Paste the advert.** Drop in the seller's own words ("87% win rate on our last 60 calls") and Fluke fills in the claim, listing what it found and what it had to assume. It is pattern matching on your device, not an AI service.
- **Or drop in a screenshot.** Most of these adverts are images on Telegram and Instagram. Upload or paste the screenshot and the text is read on your device (Tesseract compiled to WebAssembly, served from this site); the image is never uploaded.
- **Save the verdict as an image.** One click makes a 1200×630 card with the verdict, the confidence and the key numbers, ready for a group chat; on a phone it opens the share sheet. It never includes pasted data.
- **No guessing needed.** Nobody knows how many strategies a seller really tried, so Fluke turns the question round: it shows the largest number of attempts for which the record would still be believable, and how the verdict moves from 1 to 100,000.
- **See the luck.** Every verdict comes with a live simulation: that many traders with zero skill and the same risk, drawn against the claim, with a count of how many beat it.
- **Too-good-to-be-true verdict.** Records smoother than the best funds manage are flagged for hidden risk or fabrication instead of being passed as skill. The built-in example is the record Bernard Madoff's largest feeder fund reported: it beats every luck test because the numbers were invented.
- **What the fee costs.** Add the subscription price and the money you would put in, and Fluke shows the return needed just to break even. The advert reader picks up the price as well.
- **Spot the fluke.** A game: four equity curves, one skilled trader and three who are each the luckiest of 50 coin-flippers. Pick one, then watch the next two years.
- **Questions to ask.** Eight questions to send a seller before paying, which also produce the inputs the checker needs.

Everything runs in the browser. There is no backend, no account, no tracking, and pasted data never leaves the device.

![The Madoff feeder fund's record: beats every luck test, flagged as too good to be true](docs/madoff.png)

![Spot the fluke](docs/game.png)

## The statistics

Each claim is reduced to a per-period Sharpe ratio `SR`, a record length `T`, skewness `γ₃` and kurtosis `γ₄`.

The Sharpe ratio the luckiest of `N` zero-skill traders is expected to show (Bailey & López de Prado, 2014):

```
SR₀ = [(1 − γ)·Φ⁻¹(1 − 1/N) + γ·Φ⁻¹(1 − 1/(N·e))] / √(T − 1)        γ ≈ 0.5772
```

Skill confidence is the deflated Sharpe ratio, the probabilistic Sharpe ratio measured against that benchmark:

```
DSR = Φ( (SR − SR₀)·√(T − 1) / √(1 − γ₃·SR + (γ₄ − 1)/4·SR²) )
```

Also reported:

- the chance that at least one of `N` zero-skill traders matches the record: `1 − Φ(SR·√(T − 1))^N` for returns, and the exact binomial odds of a break-even trader winning that often for win-rate claims;
- the shortest record at which DSR reaches 95%, found by search;
- the `N` at which `SR₀` equals the claimed `SR`.

A win-rate claim (win rate `p`, average win ÷ average loss `R`) is treated as a two-point payoff, which gives the mean, variance, skewness and kurtosis exactly. A "losing months" claim uses `P(losing month) = Φ(−SR)`.

### Limits

- It tests luck only. It cannot detect invented numbers or hidden risk that has not blown up yet.
- Attempts are assumed independent; similar strategies count as fewer attempts.
- Estimates are rough for records under about 30 periods.
- Skill confidence is not the probability that the seller is skilled. It is how firmly the record beats what luck alone would produce.
- The no-skill benchmark is break-even. It does not subtract what a rising market or cash would have paid.
- Claims summarised as a win rate or an average return are filled in with stated assumptions (for example the size of wins against losses), and the verdict can change with them. The page shows the verdict across a range.
- Win-rate records too consistent for real trading (per-trade Sharpe above 0.6, or no losses at all) get "Too good to be true?", never a pass.
- Passing the test does not mean an edge will last. This is an educational tool, not financial advice.

## Run it

```
npm install
npm run dev      # local dev server
npm test         # unit tests for the statistics, claim parsing and simulation
npm run build    # static site in dist/
```

Stack: React, TypeScript and Vite. Runtime dependencies: React, Tesseract.js (for reading screenshots) and self-hosted fonts. Charts are hand-written canvas and SVG.

## Layout

- `src/lib/stats.ts` – normal distribution, PSR, DSR, expected maximum Sharpe, seeded random numbers
- `src/lib/extract.ts` – reading a claim out of pasted advert text
- `src/lib/ocr.ts` – reading the text of a screenshot in a web worker
- `src/lib/card.ts` – drawing the verdict card on a canvas
- `src/lib/cost.ts` – what a subscription fee costs against the money it is used on
- `src/lib/claim.ts` – turning a claim into statistics, verdict tiers, share links, example claims
- `src/lib/sim.ts` – zero-skill trader simulation and game rounds
- `src/components/` – checker, simulation chart, game, guide

## Disclosures

- **AI assistance:** the code was written with substantial help from Devin, an AI software engineer, directed and reviewed by the author.
- **Prior work:** the idea draws on the author's earlier Python research repository on backtest overfitting (PSR, DSR). No code was reused; this project is a new TypeScript codebase written for the challenge.
- **Third-party resources:** React, Vite, Vitest, Tesseract.js with its English language data (Apache 2.0), and the Fraunces, Inter and JetBrains Mono typefaces (SIL Open Font License). No external data or APIs. All data is simulated or entered by the user, except the Madoff example, which uses the summary figures for the Fairfield Sentry fund from Harry Markopolos's 2005 submission to the US SEC (public record).

## References

- Bailey, D. H. and López de Prado, M. (2012). The Sharpe Ratio Efficient Frontier. *Journal of Risk*.
- Bailey, D. H. and López de Prado, M. (2014). The Deflated Sharpe Ratio. *Journal of Portfolio Management*.
- Mertens, E. (2002). Comments on variance of the IID estimator in Lo (2002).

MIT licence.
