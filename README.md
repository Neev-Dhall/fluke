# Fluke

**Is it skill, or just luck?** A lie detector for trading track records.

Trading bots, signal groups and finfluencers all sell on a winning track record. Run enough strategies and one of them always wins. Fluke tells you how likely it is that the record in front of you is that one.

**Try it: [fluke-pi.vercel.app](https://fluke-pi.vercel.app)**

Built for the Global FinTech Innovation Challenge 2026.

![Fluke checking a signal group's claim](docs/checker.png)

## What it does

- **Check a claim.** Enter what the seller says (win rate and number of trades, or monthly returns, or paste the raw numbers) and how many strategies they could have picked it from. Fluke returns a plain-English verdict, a skill-confidence score, how long a record would be needed to be sure, and how many random attempts it takes to produce the same record by luck.
- **Paste the advert.** Drop in the seller's own words ("87% win rate on our last 60 calls") and Fluke fills in the claim, listing what it found and what it had to assume. It is pattern matching on your device, not an AI service.
- **No guessing needed.** Nobody knows how many strategies a seller really tried, so Fluke turns the question round: it shows the largest number of attempts for which the record would still be believable, and how the verdict moves from 1 to 100,000.
- **See the luck.** Every verdict comes with a live simulation: that many traders with zero skill and the same risk, drawn against the claim, with a count of how many beat it.
- **Too-good-to-be-true check.** Records smoother than any real fund are flagged for hidden risk or fabrication instead of being passed as skill.
- **Spot the fluke.** A game: four equity curves, one skilled trader and three who are each the luckiest of 50 coin-flippers. Pick one, then watch the next two years.
- **Questions to ask.** Eight questions to send a seller before paying, which also produce the inputs the checker needs.

Everything runs in the browser. There is no backend, no account, no tracking, and pasted data never leaves the device.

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

- the chance that at least one of `N` zero-skill traders matches the record, `1 − Φ(SR·√(T − 1))^N`;
- the shortest record at which DSR reaches 95%, found by search;
- the `N` at which `SR₀` equals the claimed `SR`.

A win-rate claim (win rate `p`, average win ÷ average loss `R`) is treated as a two-point payoff, which gives the mean, variance, skewness and kurtosis exactly. A "losing months" claim uses `P(losing month) = Φ(−SR)`.

### Limits

- It tests luck only. It cannot detect invented numbers or hidden risk that has not blown up yet.
- Attempts are assumed independent; similar strategies count as fewer attempts.
- Estimates are rough for records under about 30 periods.
- Passing the test does not mean an edge will last. This is an educational tool, not financial advice.

## Run it

```
npm install
npm run dev      # local dev server
npm test         # unit tests for the statistics, claim parsing and simulation
npm run build    # static site in dist/
```

Stack: React, TypeScript and Vite. No runtime dependencies beyond React and self-hosted fonts. Charts are hand-written canvas and SVG.

## Layout

- `src/lib/stats.ts` – normal distribution, PSR, DSR, expected maximum Sharpe, seeded random numbers
- `src/lib/extract.ts` – reading a claim out of pasted advert text
- `src/lib/claim.ts` – turning a claim into statistics, verdict tiers, share links, example claims
- `src/lib/sim.ts` – zero-skill trader simulation and game rounds
- `src/components/` – checker, simulation chart, game, guide

## Disclosures

- **AI assistance:** the code was written with substantial help from Devin, an AI software engineer, directed and reviewed by the author.
- **Prior work:** the idea draws on the author's earlier Python research repository on backtest overfitting (PSR, DSR). No code was reused; this project is a new TypeScript codebase written for the challenge.
- **Third-party resources:** React, Vite, Vitest, and the Fraunces, Inter and JetBrains Mono typefaces (SIL Open Font License). No external data or APIs; all data is simulated or entered by the user.

## References

- Bailey, D. H. and López de Prado, M. (2012). The Sharpe Ratio Efficient Frontier. *Journal of Risk*.
- Bailey, D. H. and López de Prado, M. (2014). The Deflated Sharpe Ratio. *Journal of Portfolio Management*.
- Mertens, E. (2002). Comments on variance of the IID estimator in Lo (2002).

MIT licence.
