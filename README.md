# Saymate

Audio-first chessbot for distraction free play on IRL boards.

Saymate is an audio-first chess app for playing on a physical board. You speak your moves, Stockfish answers out loud, and the phone or computer can sit beside the board instead of replacing it.

Live site: [https://chessbot.tonygarvan.dev](https://chessbot.tonygarvan.dev)

This repository is public and open source under the GNU GPL v3 or later.

## What it does

- Play a full game by voice against Stockfish running in the browser
- Choose a side and a rating from 500 to 2000
- Hear spoken replies, captures, check, and the game result
- Pause, review the board, and open a command list from the pause screen
- After the game, review accuracy and move labels for you and the bot
- Explore alternate lines from any reviewed move

The play screen is built for a phone: one column, large tap targets, and a dark layout with a green listening wave.

## Play

1. Open the site in Chrome, Edge, or Firefox and allow the microphone.
2. Set a rating and choose Play as random side (the default), Play as White, or Play as Black.
3. Start the game. On the first visit, wait while the local speech model downloads, then keep a physical board in sync with the spoken moves.
4. Say the move you just played. You do not need to say “white moves” or “black moves.” Prefer NATO file names: Alpha, Bravo, Charlie, Delta, Echo, Foxtrot, Golf, Hotel. Saymate reads moves back with those names.

Examples:

- `echo two to echo four`
- `pawn echo two to echo four`
- `knight to foxtrot three`
- `echo four takes delta five`
- `castles kingside`

Letter names such as `e2 to e4` still work.

If two pieces can reach the same square, Saymate asks for the starting square. If a hearing is illegal but only one legal move sounds like it, Saymate plays that move. If more than one legal move fits, it asks you to say the move again.

While a game is open, Saymate asks the browser to keep the screen awake. Chrome allows this without an extra permission prompt, as long as the page stays in the foreground on a secure connection. The phone can still lock if you switch away or turn the screen off, and speech recognition stops in that case.

Pause the game to open **View Board**, **Commands**, or **Quit to Main Menu**. Resume with the on-screen button. Voice listening stops while the game is paused.

Other spoken commands include `repeat`, `pause game`, `undo last move`, `undo my last move`, `start a new game`, and `forfeit`. Undo takes back your last move and the bot reply. Unrecognized speech is ignored. Illegal moves are rejected out loud, unless a unique legal homophone is available.

To QA post-game analysis, open `/?randomTestGame=true`, choose a rating, and start. Both sides play engine moves at that rating, then the review screen opens.

Speech recognition runs locally with a small Vosk English model, about 40 MB on the first visit, then cached by the browser. After Start Game, Saymate waits until that model is ready before the game begins. The recognizer is limited to chess commands and the legal moves in the current position. Prefer NATO file names such as `echo` and `delta`; letter names still work. Say castling as `castles king side` or `castles queen side`. Microphone permission is required. The chess engine itself runs locally as WebAssembly.

## How a game works

Saymate listens while it is your turn, applies a legal spoken move, then asks Stockfish for a reply. Ratings at or above 1320 use Stockfish’s UCI Elo limit. Lower ratings miss more of the board the way people do: they shove pawns, delay development and castling, stare at the last move, and overlook hanging pieces, forks, pins, and revealed attacks. Those skills come back as the rating rises.

While you are on turn, recognition is biased toward chess phrases and the legal moves.

After the game, review searches each position once and labels every move Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, or Blunder, using Chess.com's published expected-points cutoffs, with separate accuracy for you and the bot. Explore mode is on demand: tapping a reviewed move loads the five next-best lines from that position, and tapping any move in a line shows the board after it.

The 20 most recent games are kept in the browser's local storage. Previous Games in the menu reviews finished games and resumes unfinished ones. Your Elo starts at 1000 and is recalculated from those saved games with a high K-factor, so a short run of results can move the rating a long way.

## Develop

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
npm test
npm run test:e2e
npm run build
```

`npm install` and `npm run build` copy the Stockfish WASM files into `public/stockfish`. Those binaries are generated from the `stockfish` package and are not stored in git.

Useful scripts:

- `npm run dev` — local Vite server
- `npm test` — unit tests with 100% coverage gates on the domain modules
- `npm run test:e2e` — Playwright smoke tests
- `npm run build` — static production build in `dist/`
- `npm run preview` — serve the production build locally

The production app is static files only. No application server is required.

## Deploy

DigitalOcean App Platform can host the static build. The spec is in [`.do/app.yaml`](.do/app.yaml) and deploys from [anthonygarvan/saymate](https://github.com/anthonygarvan/saymate):

```bash
doctl apps create --spec .do/app.yaml
```

Point `chessbot.tonygarvan.dev` at the App Platform hostname with a CNAME.

## Project layout

- `src/chess` — board state, move finding, spoken move text
- `src/voice` — local Vosk speech recognition, transcript cleanup, command parsing, microphone levels
- `src/engine` — Stockfish worker client and rating-to-strength mapping
- `src/game` — play session state machine and screen wake lock
- `src/review` — accuracy, classification, and explore lines
- `src/ui` — menu, play HUD, review, and explore screens

## License

Saymate is free software under the [GNU General Public License v3.0 or later](LICENSE).

That license is required because the app distributes Stockfish, which is GPL-3.0. Third-party components and their licenses are listed in [NOTICE](NOTICE).

In memory of Andrew Watts.
