# Variant Guide

How to turn a copy of this repo into a new poker variant (Joker Hold'em, Communist Poker, Split or Steal, ...). One repo per variant. You change one file to plug the variant in, plus branding, and leave the engine alone unless the variant truly needs it.

## 1. Copy the repo (about 5 minutes)

Make a fresh repo with clean history. Don't fork: forks can't be renamed freely, and each variant should stand on its own.

```powershell
# from the folder that should hold the new project
git clone https://github.com/Zach-Shirley/poker-starter.git joker-holdem
cd joker-holdem
Remove-Item -Recurse -Force .git
git init -b main
git config user.name "Zach"
git config user.email "244805547+Zach-Shirley@users.noreply.github.com"
npm ci
npm test
```

Then rename it in these places (search the repo for `poker-starter` and `Texas Hold'em`):

| File | What to change |
|---|---|
| `package.json` | `name`: the new slug, e.g. `joker-holdem`. It also names the offline cache, so it must be unique. |
| `public/manifest.webmanifest` | `name`, `short_name`, `description` (install name and icon label) |
| `index.html` | `<title>` and `<meta name="description">` (the app sets `document.title` from the variant at runtime too) |
| `public/icons/icon.svg` | Optional new icon, then `npm run icons` to re-render the PNGs |
| `README.md` | Rewrite for the variant (Foundry Publication Standard, see the end of this guide) |
| `.claude/launch.json` (local only) | Dev port if you run several variants at once (`package.json` `dev` script too) |

## 2. Plug the variant in: `src/variant/`

`src/variant/index.ts` is **the one place** the app reads the active variant from:

```ts
import { jokerHoldem } from './joker-holdem';
export const VARIANT: Variant = jokerHoldem;
```

Write the variant in its own file next to it, starting from `holdem.ts`:

```ts
// src/variant/joker-holdem.ts
import { STANDARD_RULES } from '../engine/rules';
import type { Variant } from './types';

export const jokerHoldem: Variant = {
  rules: { ...STANDARD_RULES, id: 'joker-holdem', /* plug points below */ },
  name: "Joker Hold'em",
  tagline: 'One wild Joker. Five of a kind beats a royal flush.',
  howToPlay: ['The deck has one Joker. It is wild: any card you need.', 'Five of a kind beats a royal flush.'],
  feltLabel: "JOKER HOLD'EM",
  seats: { min: 2, max: 6 },
};
```

`rules.id` must be unique per variant: it namespaces saved games in `localStorage`, so variants self-hosted on the same origin (the Foundry Arcade) never read each other's saves.

`src/variant/examples.ts` has a small, **tested** example of every plug point (`tests/variant-hooks.test.ts`). They are references, not finished variants: copy the part you need, then handle your spec's edge cases.

## 3. The plug points

All engine hooks live on `rules` (type `Rules` in `src/engine/rules.ts`). They are pure: they get read-only state and return data. The engine checks what comes back. **Chips are always conserved**: a hook that creates or loses a chip throws, and a test will catch it.

### Deck composition: `rules.deck()`

Returns the unshuffled deck. Cards are integers: `0..51` are the standard cards (`rank = (c >> 2) + 2`, `suit = c & 3`), and `52, 53, ...` are jokers (`JOKER`, `isJoker()` in `src/engine/cards.ts`).

```ts
import { deckWithJokers } from '../engine/deck';
deck: () => deckWithJokers(1), // 53 cards
```

Bots' equity, dealing and the deck check all follow the deck automatically. The card UI already draws jokers (gold card, star). For a smaller deck (short-deck, 36 cards) filter `freshDeck()`; the engine needs at least `2 x players + 8` cards.

### Hand ranking: `rules.ranking`

```ts
interface HandRanking {
  evaluate(cards): HandValue;      // best 5 of the given cards; higher score wins, equal scores split
  describe(v): string;             // "Five of a Kind, Aces"
  short(v): string;                // "Five of a Kind"
  ladder: { name; example }[];     // best first, shown in the Rules tab
}
```

`HandValue.score` is one comparable number. Use `encodeScore(category, tiebreakRanks)` from `src/engine/evaluator.ts`; standard categories are 0 (high card) to 8 (straight flush), so a new top hand is 9. `HandValue.best` lists the five cards that make the hand; the table glows exactly those.

For wild cards, `src/engine/wild.ts` already has:
- `evaluateWithWilds(cards)`: tries every substitute for each joker, separately per player, keeps the best, and reports `best` with the joker itself plus `wilds` (what it stood for).
- `evaluateAllowingFives`, `FIVE_OF_A_KIND = 9`, `describeFiveOfAKind`.

`jokerRanking` in `examples.ts` is the full wiring (about 6 lines).

### Pot distribution: `rules.adjustPayouts(ctx)`

Runs once per hand, after winners and shares are worked out and **before** any chip is credited, on every ending (showdown, everyone folded, or a decision phase that settled the hand).

```ts
adjustPayouts({ state, results, showdown }) {
  // results: [{ name: 'Main pot', amount, eligible, winners, shares: { id: chips }, description }]
  // state.startStacks: stacks before the blinds (find the chip leader here)
  return { results /* edited shares */, carry /* chips moved to the next pot */, notes /* log lines */ };
}
```

**Carry-over pots** are built in: whatever `carry` you return (plus decision-phase carries) becomes `state.carryOut`; the table host passes it into the next hand as `carryIn`, dead money in the main pot that anyone can win. The top bar shows "Next pot", the pot shows "incl. X carried", and when the game ends the last player collects any carry left. `exampleTaxRules` is a full chip-leader tax.

### End-of-hand decision phases: `rules.decisionPhases`

Phases run in order after the river betting closes (or the board runs out after an all-in), before the showdown.

```ts
interface DecisionPhase {
  id: string; title: string; prompt: string;
  options: { id; label; hint?; tone?: 'go' | 'stop' | 'neutral' }[];
  secret: boolean;            // hide choices until all are locked, then reveal together
  defaultChoice: string;      // timeouts and bots without logic
  trigger(state): string[] | null;   // who must choose, or null to skip this hand
  resolve(state, choices): { kind: 'showdown' } | {
    kind: 'settle',
    awards: { id: chips },    // paid from the pot
    carry?: number,           // pot chips rolling over; awards + carry must equal the pot
    charges?: { id: chips },  // extra chips taken from stacks into the carry (<= their stack)
    note: string,             // banner + log line
    reveal?: string[],        // turn these players' cards face up
  };
}
```

The UI needs **no code** for a new phase: `DecisionPanel` draws its title, prompt and buttons (keys 1, 2, ...), seats show "Choosing…" then "Locked", and hot-seat play passes the device to each human in turn so secret choices stay secret. The engine API is `applyChoice(state, playerId, optionId)` and `pendingChoices(state)`; views only expose a secret choice to its owner (`view.decision.visible`). `splitOrStealPhase` in `examples.ts` covers all four outcomes and the short-stack case.

A choice timer is not built in (local play waits for the human). Add one in `src/host/table.ts` with `defaultChoice` if the spec needs it.

### Bots: `variant.bots`

```ts
bots: {
  // Betting. `fallback` is the stock Hold'em bot: wrap it and change only what you need.
  decide(ctx, fallback) { return fallback(ctx); },
  // Choices in your decision phases. ctx.decision.phaseId says which; ctx.view is the bot's own view.
  choose(ctx) { return Math.random() < 0.3 ? 'steal' : 'split'; },
}
```

`ctx` has `view` (only what that bot may see), `personality` (tightness, aggression, bluff, stickiness), `difficulty` ('easy' | 'medium' | 'hard') and `rules`. `estimateEquity(hole, board, opponents, iterations, rand, ctx.rules)` in `src/bots/equity.ts` already uses your deck and ranking. If `decide` returns an illegal action the host falls back to the stock bot instead of freezing; if `choose` returns an unknown option it uses `defaultChoice`.

### Small UI hooks: `variant.ui`

- `seatBadge(view, playerId)`: an icon on a seat, e.g. `{ icon: '🎩', title: 'Chip leader' }`.
- `feltLabel`, `howToPlay` (Rules tab lines, above the hand ladder built from `ranking.ladder`).

Anything bigger (animations, a custom banner) goes in `src/ui/`. `Table.tsx` reads `VARIANT` directly, and the winner banner already prints every `note` and the carry.

## 4. Test it

Add `tests/<variant>.test.ts`. The helpers in `tests/helpers.ts` stack the deck so you get exact hands:

```ts
// start(stacks, buttonIdx, holes, board, cfg, rules, carryIn)
let s = start([1000, 1000], 0, ['Ah Jk', 'Ks Qs'], 'Ac Ad As Js Ts', CFG, myRules);
s = play(s, 'call', 'check');           // heads-up: the button acts first preflop
for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
expect(s.results![0].description).toBe('Five of a Kind, Aces');
```

`'Jk'` parses as the joker. `chipsAfter(s)` = stacks + carry, for conservation checks. The random-play test at the end of `variant-hooks.test.ts` is worth copying with your rules: bots play 600 hands and every chip is checked.

Run `npm test`, `npm run build`, then play it: `npm run dev` (port 5390).

## 5. Publish (Foundry Publication Standard `foundry-publication-v1`)

1. Secrets scan of the tree and history before the first push (nothing in this starter needs a secret).
2. `git log --all --format='%ae %ce' | sort -u` shows only `244805547+Zach-Shirley@users.noreply.github.com`.
3. `gh repo create Zach-Shirley/<slug> --public --source . --push`
4. README: what it is, live link, status line, how to play, verification, known limits, story, AI assistance and Zach's role, attribution. No license: say "All rights reserved; source is public to read."
5. Vercel, scope `zach-shirleys-projects`: `vercel link --yes --project <slug> --scope zach-shirleys-projects`, connect the GitHub repo (`vercel git connect`), then push to `main`. `vercel.json` is already set for a Vite build.

## 6. Foundry Arcade

The hub (`game-hub`) builds each game itself with `vite build --base=/play/<slug>/`. The base path can also be set with the `BASE_PATH` environment variable. Everything here is base-path safe:

- Assets and the manifest resolve under the base; the manifest uses relative `start_url` and `scope`.
- `sw.js` is generated at build time next to `index.html` with every built file precached (relative URLs), so the game installs and plays offline at `/` and at `/play/<slug>/`. Its cache name includes the package name and base, so variants never clear each other's caches.
- Saved data is namespaced by `rules.id`.

In `game-hub/public/games.json`, register a variant as `"source": { "kind": "vite", "ref": "<commit>" }` with `"pwa": "own"` (this repo ships its own manifest and worker). On Git Bash, set `MSYS_NO_PATHCONV=1` before passing `--base=/play/...` by hand, or Git Bash rewrites the path.

## What the starter does not do

- No online multiplayer. `src/engine/view.ts` is already the per-player boundary a server would send; Hearts' Render server is the model if a variant needs rooms.
- No choice timer (see above), no antes in the UI (the engine supports `ante`), no rebuys: busted players are out, and the game ends when one player has every chip or every human is out.
