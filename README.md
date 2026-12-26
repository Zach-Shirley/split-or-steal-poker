# Split or Steal Poker

Texas Hold'em with one twist: when two players are left on the river, both secretly choose **SPLIT** or **STEAL**, and the choices are revealed together.

**Play:** https://split-or-steal-poker.vercel.app

**Status:** Playable (December 2026). Desktop browser is the target; phones work but aren't polished. Bots or friends passing one screen; no online multiplayer yet.

![Heads up on the river: both choices flip at once. Here, a betrayal.](docs/reveal.jpg)

## How to play in 30 seconds

1. Play No-Limit Hold'em against up to five bots, or pass the device with friends.
2. When two players are left after the river betting, you both secretly pick **SPLIT** or **STEAL** (keys 1 and 2, 20 seconds).
3. Split + split is a normal showdown. One steals: they take the whole pot. Both steal: each pays the pot again and it all rolls into the next hand.

Tip: stealing is rarely worse on paper, which is exactly why the bots don't trust you.

![The table on desktop](docs/table.jpg)

![Phone layout with the controls pinned to the bottom](docs/phone.jpg)

## The rules in full

It is normal No-Limit Hold'em (2 to 6 seats) until the river betting finishes with **exactly two players** left. Then:

| You | Opponent | What happens |
|---|---|---|
| Split | Split | Normal showdown: the better hand wins the pot. Ties chop. |
| Steal | Split | The stealer takes the whole pot, even holding nothing. No cards are shown. |
| Split | Steal | Same, the other way round. |
| Steal | Steal | Each player pays the size of the pot again and everything rolls into the next hand. |

Example: a 100 pot and both steal means -100 each and the next hand starts with a 300 pot.

Rules I had to decide (the source video doesn't show them):

- If one stack is smaller than the pot, both pay only what the shorter stack has, so it stays fair.
- Both players all-in (nothing left to pay) and both steal: it goes to showdown, since there is nothing to roll over.
- If paying would leave nobody at the table with chips (equal stacks, both lose everything), both still pay, then it goes to showdown for the lot.
- A player left with 0 chips after a double steal is out; the carried pot goes to the next hand.
- The carried pot is dead money in the next hand; blinds go on top. Repeated double steals keep growing it.
- All-in before the river still gets the choice on the river. Three or more on the river is plain Hold'em.
- 20 seconds to choose; running out of time means SPLIT.

## The bots

Stealing is rarely worse on paper, so the bots play it like people do. Each bot weighs its hand strength (weak hands reach for the pot), the size of the pot against its stack, how scary paying the pot again would be, and its style (honest vs backstabbing). They remember you: a bot that was betrayed wants revenge, one that just got caught on a double steal flinches, a known stealer gets stolen from, and a proven-honest player is trusted by a strong hand. Harder bots lean on that history more, read your river betting (a big bet shades their hand down), go after a habitual stealer, and stay unpredictable: they are never 100% anything, so "strong hand means split" can't be learned.

## The reveal

Both choices lock behind two face-down cards, then a 3-2-1 beat, a flip, a flash and a verdict: *Trust holds*, *Betrayal* or *Double cross*. Click to skip. With two humans the device is passed so each picks in secret.

## Extras

- **Trust record:** the Stats tab shows how often each player stole at the sealed choice, and each history line says whether you split or stole.
- **Stats tab:** your win rate, net chips and a hand-by-hand history, kept across reloads.

## Verification

- `npm test`: 124 tests, 35 of them for this variant: every outcome in both seat orders, short stacks, both all-in, carry over several hands, three on the river, a fold to a river bet, bot logic and memory, and 500 bot hands with every chip counted.
- `npm run build` and a browser play-through (see Status).

## Run it

```
npm ci
npm run dev    # http://127.0.0.1:5461
npm test
```

## Story and credits

Built from the rules of a short poker reel ("Split or Steal"), as a variant of the Foundry poker starter (engine, bots, table UI). The variant itself is `src/variant/split-or-steal.ts` (the rules), `src/variant/steal-bot.ts` (the bots) and `src/ui/RevealStage.tsx` (the reveal).

Zach Shirley directed the project and decided the rules and feel; the code was written with AI assistance (Claude). Fonts: Inter and Unbounded via Fontsource (OFL).

All rights reserved; source is public to read.
