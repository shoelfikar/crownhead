# Crownhead

Checkers on a wooden 3D board, in the browser. Play the computer at three levels, a friend through a link, or a
stranger who is looking for a game too. No account needed.

**Play it: [crownhead.shoel-dev.workers.dev](https://crownhead.shoel-dev.workers.dev)**

The crownhead is the last row of the board, where a man becomes a king.

![A game against the computer](.github/preview.jpg)

## Run it

You need [Node.js](https://nodejs.org). It is developed and tested with version 26.

```bash
npm install
npm start      # the whole game, online play included: http://localhost:8787
npm run dev    # the page alone, reloading as you edit; online play does not work here
```

`npm start` also answers on your computer's own address, so a phone on the same Wi-Fi can join. Two tabs of one
browser count as one player: use a second device or a private window to play against yourself.

## Rules

The rules are a mix of their own, not an official variant.

- White starts. Men move and capture forward only.
- Kings fly: they move and capture along a whole diagonal.
- Capturing is mandatory, but you choose which capture. A chain has to be finished.
- Captured pieces leave the board after the chain. Until then they block the way.
- A man that reaches the last row becomes a king, and its turn ends.
- You lose when you cannot move. The same position three times, or 40 moves each without a capture or a man moving,
  is a draw. With only one or two kings each on the board, 15 such moves are enough.
- With the timer on, a turn lasts 30 seconds. When time runs out, a random legal move is played for that player. Games
  against a random opponent always have the timer.

## How it works

| Folder | What it does |
|---|---|
| `src/rules/` | The rules, without any dependency. The page, the computer player and the server share them. |
| `src/ai/` | The computer player: alpha-beta search with a transposition table, in a Web Worker. |
| `src/ui/` | The page. [three.js](https://threejs.org) draws the board, and only when something changes. |
| `src/online/` | The messages between page and server, and a connection that restores itself. |
| `server/` | The referee of online games, on [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/). |
| `tools/` | Matches between computer players, an endgame solver, and the Blender script that makes the board and pieces. |

The server alone decides what is on an online board; the page only sends moves. When a player is gone for 15 seconds,
the medium computer plays for them until they return. The server also keeps the time. An empty room is deleted after a day.

## Tests

```bash
npm test                # rules, search, room logic
npm run test:strength   # shows that each level beats the one below, and that Hard solves small endgames
npm run test:e2e        # whole games in real browsers, two at a time for online play
```

The browser tests need a Chromium: run `npx playwright install chromium` once, or set `BROWSER_PATH` to the program
file of an installed Chrome, Brave or Edge.

## Publish it

The site and its server run together on Cloudflare's free plan.

```bash
npx wrangler login
npm run build && npx wrangler deploy
```

By our own estimate, the free daily limits allow about 950 online games. Beyond that, online play pauses until the
next day, and the computer still plays.

## Licenses of others

[three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) is under the MIT license. The typeface
[Besley](https://github.com/indestructible-type/Besley) is under the [SIL Open Font License](src/ui/fonts/LICENSE).
The board and pieces were made for this project.
