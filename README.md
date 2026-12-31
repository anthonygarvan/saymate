# Chessbot

Audio-first chess PWA. Speak moves on a physical board; Stockfish answers through the speakers.

Live site: [https://chessbot.tonygarvan.dev](https://chessbot.tonygarvan.dev)

## Play

1. Set a rating from 500 to 2000 and choose a side.
2. Start the game and allow the microphone.
3. Say moves such as `pawn e2 to e4`, `e2 to e4`, or `knight to f3`.
4. Commands: `repeat`, `pause game`, `start a new game`, `forfeit`.

Speech recognition needs Chrome, Edge, or Firefox with microphone permission.

## Develop

```bash
npm install
npm run dev
npm test
npm run test:e2e
npm run build
```

The production build is static (`dist/`). DigitalOcean App Platform uses [`.do/app.yaml`](.do/app.yaml).

## License

Application code is GPL-3.0-or-later because it ships Stockfish (GPL-3.0). See `public/stockfish/COPYING.txt` after install.
