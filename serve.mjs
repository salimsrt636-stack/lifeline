import {createServer} from "node:http";
import {readFile} from "node:fs/promises";

const files = new Set([
  "manifest.webmanifest","offline.html","sw.js","assets/response/icon-192.png","assets/response/icon-512.png",
  "assets/response/i18n.js","assets/response/peers.js","assets/response/peer.css","assets/response/install.js","assets/response/voice.js",
  "response.html","assets/response/pulse.svg","assets/response/heart.svg","assets/response/centre.css","assets/response/centre.js","assets/response/assistant.js","assets/response/ui.js",
  "assets/response/leaflet.css","assets/response/leaflet.js","assets/response/qrcode.js","assets/response/leaflet-license.txt",
  "index.html", "requests.html", "dashboard.html", "moderation.html", "nearby.html",
  "smart-match.html", "styles.css", "app.js", "supabase-config.js", "assets/dashboard.css",
  "assets/js/dashboard.js", "assets/js/workflow.js", "assets/js/nearby.js"
]);
const types = {png:"image/png",webmanifest:"application/manifest+json",html:"text/html", css:"text/css", svg:"image/svg+xml", txt:"text/plain", js:"text/javascript"};
const port = Number(process.env.PORT || 5502);
const server = createServer(async (req,res) => {
  const file = req.url.split("?")[0].slice(1) || "index.html";
  if (!files.has(file)) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL(file,import.meta.url));
    res.writeHead(200,{"Content-Type":types[file.split(".").pop()]+"; charset=utf-8","Cache-Control":"no-store"});
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});

const host = "127.0.0.1";
let requestedPort = port;
server.on("error", error => {
  if (error.code === "EADDRINUSE" && requestedPort !== 0) {
    console.log(`Port ${requestedPort} is busy. Choosing a free port.`);
    requestedPort = 0;
    server.listen(requestedPort, host);
    return;
  }
  console.error("Could not start Lifeline:", error.message);
  process.exitCode = 1;
});
server.on("listening", () => {
  console.log(`Lifeline running at http://${host}:${server.address().port}/`);
});
server.listen(requestedPort, host);
