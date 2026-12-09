// Everything on your own computer: the site on http://localhost:8000 and the
// duel server it talks to on 8787.   npm run dev

import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// PORT moves the site; the duel server stays on 8787, where duel-net.js looks for it.
const PORT = Number(process.env.PORT) || 8000;
delete process.env.PORT;
await import("./server.js");

const SITE = fileURLToPath(new URL("../site", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  const file = join(SITE, path.endsWith("/") ? `${path}index.html` : path);
  if (!file.startsWith(SITE) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`site on http://localhost:${PORT}`));
