# Duel server

Rooms for two over WebSocket, for the site's [duel page](../site/duel.html). It keeps the time and the score and passes on the chat; the puzzles themselves are drawn in the host's browser from the game data. Nothing is stored: a restart ends the duels that were on.

```bash
cd server
npm install
npm run dev    # the site on http://localhost:8000 and this server on 8787
npm test       # the rules of a duel
```

To try a duel on your own, open a room in one tab and its link in a second tab.

It is published on Render by [render.yaml](../render.yaml) as `clubhopper-duel`. If Render gives it another address, change `SERVER` in [site/duel-net.js](../site/duel-net.js); if the site moves, change `ALLOWED_ORIGINS` in `render.yaml`.
