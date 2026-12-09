// The duel page's line to the duel server (server/server.js): opens it, keeps
// it open, and comes back by itself when it drops (a locked phone, a tunnel).

// On your own computer, or a phone on the same Wi-Fi, the server you started
// yourself (server/README.md); on the web, the one on Render.
const LOCAL = /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|.+\.local)$/.test(location.hostname);
const SERVER = LOCAL ? `ws://${location.hostname}:8787` : "wss://clubhopper-duel.onrender.com";

const WAITS = [300, 1000, 2000, 4000]; // between tries, then every 4 s

// hello(): the message that takes our seat, sent every time the line opens.
// onMessage(m), onStatus("connecting" | "open").
export function connect({ hello, onMessage, onStatus }) {
  let ws = null, tries = 0, retry = null, stopped = false, seated = false;
  let queue = []; // said while the line was down; sent once we are seated again

  const open = () => {
    clearTimeout(retry);
    if (stopped) return;
    onStatus("connecting");
    const line = new WebSocket(SERVER);
    ws = line;
    line.onopen = () => line.send(JSON.stringify(hello()));
    line.onmessage = (e) => {
      if (line !== ws) return;
      const m = JSON.parse(e.data);
      if (m.t === "pong") return;
      if (m.t === "joined") {
        seated = true;
        tries = 0;
        onStatus("open");
        onMessage(m);
        queue.forEach((x) => line.send(x));
        queue = [];
        return;
      }
      onMessage(m);
    };
    line.onclose = () => {
      if (line !== ws || stopped) return;
      seated = false;
      onStatus("connecting");
      retry = setTimeout(open, WAITS[Math.min(tries++, WAITS.length - 1)]);
    };
  };

  // Phones freeze pages in the background; on the way back don't wait for the next try.
  const wake = () => {
    if (document.visibilityState === "visible" && !stopped && ws?.readyState > 1) { tries = 0; open(); }
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", wake);
  const beat = setInterval(() => { if (seated) ws.send('{"t":"ping"}'); }, 20e3);

  open();
  return {
    send(m) {
      const s = JSON.stringify(m);
      if (seated && ws.readyState === 1) ws.send(s);
      else if (queue.length < 30) queue.push(s);
    },
    close() {
      stopped = true;
      clearTimeout(retry);
      clearInterval(beat);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      ws?.close();
    },
  };
}

// A knock on the door: a free Render server sleeps when nobody plays and takes
// up to a minute to wake, so it is woken while the player is still choosing.
export const wakeServer = () => fetch(SERVER.replace(/^ws/, "http") + "/health", { mode: "no-cors" }).catch(() => {});
