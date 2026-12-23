# BotArena — replayable sealed-bid duels for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/aangerk/botarena-20261223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/aangerk/botarena-20261223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Watch two autonomous bidding bots fight over 30 delivery orders, replay a
loss move by move, and A/B two versions of your own bot on identical tasks.
Every duel is fully deterministic: the same seed and the same two bots
always produce exactly the same log, fingerprinted by an 8-hex-digit hash
shown next to the seed on the Arena and Replay screens.

Bounty: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

## Open the app

Open `game/index.html` in desktop Chrome (or any modern browser). That is
all: static files, no build step, no network request, no libraries. It runs
from `file://` or any static host.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity
  units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid — or pass.
- A bid is valid only if `cost < bid ≤ ceiling` and the bot has enough
  capacity left. Invalid bids are recorded in the log (with the reason)
  and treated as a pass.
- The **lowest valid bid wins**; ties go to the fixed seat priority
  (seat 0). The winner spends the capacity and earns `bid − cost`.
- The whole order sequence is then **played again with seats swapped**.
  Higher total score wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back order by order with both bids, the winner, capacity bars
   and running score visible. Seed + log hash stay in the header.
2. **Replay** — open any finished duel from its seed and scrub through all
   60 orders; every row explains why the order was won or lost
   ("Taktik undercut 9 < 13", "tie at 10 — seat priority decides",
   "Sprint invalid: not enough capacity…").
3. **Leaderboard** — round-robin of all built-in bots (every ordered
   pair, both seat orders, 30 duels), wins/draws/losses, league points
   (3 per win, 1 per draw), average score and margin, plus a clickable
   head-to-head matrix that opens any duel in Replay.
4. **Version comparison** — run version X and version Y of a bot (bid
   offset −6…+6) against the same three opponents on the same seeds; see
   the score difference per opponent and the list of orders whose result
   changed. Default finding: Taktik +2 beats Taktik +0 by a wide margin —
   capacity, not win count, is the scarce resource.
5. **Developer** — the bot interface, a live "add your own bot" box, and
   JSON export/import of a full duel log (import re-verifies the hash).

## Built-in bots (all deterministic)

| Bot | Behaviour |
|---|---|
| **Sprint** | Bids cost+1 to win volume; burns capacity fast. |
| **Marge** | Bids 85% of the ceiling; few wins, fat margin each. |
| **Taktik** | Adapts margin to scarcity (capacity left vs orders left); spends freely late. |
| **Lotse** | Value-density pilot: only bids when profit per unit ≥ 2. |
| **Endspurt** | Hoards capacity early, undercuts everyone late. |
| **Zufall-fix** | Seeded pseudo-random bids; same seed, same bids. |

On the default league seed Lotse tops the table and Sprint finishes last —
winning every order at cost+1 is a way to go broke slowly.

## Bot interface

A bot is a JavaScript object with a `create(seed, seat)` factory returning
`{ bid(state) }`. The engine calls `bid` once per order with exactly what
a bot may see, and expects one integer bid or `null` to pass:

```js
const MyBot = {
  id: 'mybot', name: 'MyBot', tagline: 'Margin 4, always.',
  create(seed, seat) {
    return {
      bid(state) {
        // state = { orderIndex, ordersLeft, size, ceiling,
        //           cost, capacityLeft, seat }
        if (state.capacityLeft < state.size) return null;
        const bid = state.cost + 4;
        return bid <= state.ceiling ? bid : null;
      },
    };
  },
};
```

For seeded randomness inside a bot, derive it from `seed` and `seat`
(never `Math.random`) — see Zufall-fix in `game/src/arena.js`, which uses
the engine's `rngFrom('bot:' + id + ':' + seed + ':seat' + seat)`.

## Add a bot

Two ways:

- **Live, no files:** Developer screen → name your bot, paste the body of
  `bid(state)` (with `return`), click *Register bot*. It immediately
  appears in every picker and in the leaderboard.
- **Permanently:** add an entry like the one above to the `BOTS` array in
  `game/src/arena.js` (the `bot(id, name, tagline, bidFn)` helper there is
  the one-line form the built-ins use). Reload — Arena, Replay,
  Leaderboard and Version comparison pick it up automatically.

## Determinism

Orders come from a seeded RNG (FNV-1a hash of the seed → mulberry32);
bots receive only the visible state; there is no `Math.random`, no clock,
no network anywhere in `game/`. The duel log hash is computed over the
canonical entry list, so exporting a log to JSON and re-importing it
re-verifies the same hash. The engine (`game/src/arena.js`) is pure and
DOM-free, so the identical code runs headlessly under Node for testing.

## Repository layout

- `game/` — the static app (`index.html`, `style.css`, `src/arena.js`
  engine, `src/main.js` UI). Open `game/index.html` to play.
- `screenshots/` — live duel, replay, leaderboard, version comparison
  (seed + log hash readable in the first two).
- `main.ts` — Node 22 hand-in program: stages `game/` + `screenshots/`
  and writes `dossier.json` to `/output` (`MAKEFUN_OUTPUT_DIR` locally).
- `vendor/makefun-game.ts` — dossier builder from the bounty kit.
- `LICENSE` — MIT.
