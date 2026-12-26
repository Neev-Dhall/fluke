import { Checker } from './components/Checker'
import { Game } from './components/Game'
import { Method, RedFlags } from './components/Guide'

export default function App() {
  return (
    <>
      <a className="skip" href="#check">Skip to the checker</a>
      <header className="top">
        <a className="brand" href="#top" aria-label="Fluke home">
          <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" /><path d="M5 22l6-7 4 4 5-10 7 9" /></svg>
          Fluke
        </a>
        <nav aria-label="Sections">
          <a href="#check">Check a claim</a>
          <a href="#game">Spot the fluke</a>
          <a href="#ask">Questions to ask</a>
          <a href="#method">How it works</a>
        </nav>
      </header>
      <main id="top">
        <div className="hero">
          <h1>
            Is it skill, <em>or just luck?</em>
          </h1>
          <p>
            Trading bots, signal groups and finfluencers all show a winning track record. Run enough strategies and one of them always wins. Fluke tells you how likely it is that the record in front of you is that one.
          </p>
        </div>
        <Checker />
        <Game />
        <RedFlags />
        <Method />
      </main>
      <footer>
        <p>
          <strong>Educational tool, not financial advice.</strong> Fluke estimates how much of a track record luck can explain. It cannot verify that a record is real and says nothing about future returns.
        </p>
        <p>Everything runs in your browser. No account, no tracking, nothing uploaded.</p>
      </footer>
    </>
  )
}
