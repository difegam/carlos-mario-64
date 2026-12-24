// =============================================================================
//  Carlos Mario 64 — Servidor del control remoto por celular
//  -----------------------------------------------------------
//  Un único servidor Node SIN dependencias (solo módulos nativos) que:
//    1. Sirve el juego completo (index.html, js, css, imágenes, sonidos…).
//    2. Sirve la página del control en  /control
//    3. Hace de "relay" WebSocket: reenvía las pulsaciones del celular (pad)
//       al navegador del PC donde corre el juego (game).
//    4. Expone /whoami con la URL de red local para pintar el QR.
//
//  Arráncalo con:  node control-server.js
// =============================================================================

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const { pipeline } = require("stream");

// Los archivos del juego viven en public/ (misma carpeta que sube Cloudflare).
const ROOT = path.join(__dirname, "public");
// Puerto por argumento (node control-server.js 8001) o variable PORT; si no, 8000.
const DEFAULT_PORT = parseInt(process.argv[2] || process.env.PORT || "8000", 10);

// ---------- Tipos MIME básicos ----------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

// ---------- IP de red local (para el QR) ----------
function getLocalIP() {
  // Primera IPv4 externa que reporte el sistema.
  const net = Object.values(os.networkInterfaces()).flat()
    .find((n) => n.family === "IPv4" && !n.internal);
  return net ? net.address : "127.0.0.1";
}

// =============================================================================
//  SERVIDOR HTTP (archivos estáticos + rutas especiales)
// =============================================================================
const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (_) { /* URL mal formada, p.ej. "/%" */ }
  if (!pathname || pathname.includes("\0")) {   // fs lanza si la ruta lleva un byte nulo
    res.writeHead(400).end("Bad Request");
    return;
  }

  // Ruta especial: la página del control.
  if (pathname === "/control" || pathname === "/control/") {
    pathname = "/control.html";
  }

  // Ruta especial: ¿cuál es mi URL de red? (para el QR del juego)
  if (pathname === "/whoami") {
    const ip = getLocalIP();
    const port = server.address().port;
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({ ip, port, control: `http://${ip}:${port}/control` }));
    return;
  }

  if (pathname === "/") pathname = "/index.html";

  // Resolución segura dentro de ROOT (evita salir de la carpeta del juego)
  const filePath = path.normalize(path.join(ROOT, pathname));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 — no encontrado: " + pathname);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    // pipeline cierra el archivo si el navegador cancela la descarga.
    pipeline(fs.createReadStream(filePath), res, () => {});
  });
});

// =============================================================================
//  RELAY WEBSOCKET (implementación mínima, sin librerías)
// =============================================================================
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
// { socket, role: null | 'game' | 'pad' | 'player', room, slot (pad), pid/name/char (player) }
const clients = new Set();

// Límites del protocolo: mantener iguales en worker.js.
const MAX_PLAYERS = 4;
const MAX_NAME = 24;
const MAX_ROOM = 32;

function wsAccept(key) {
  return crypto
    .createHash("sha1")
    .update(key + WS_GUID)
    .digest("base64");
}

// Codifica un texto como frame WebSocket del servidor (sin máscara).
function encodeFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendTo(client, obj) {
  try {
    client.socket.write(encodeFrame(JSON.stringify(obj)));
  } catch (_) {}
}

// Clientes con ese rol DENTRO de una sala (room). Así dos PCs distintos que
// abran el juego a la vez (p.ej. en Render) no se pisan: cada uno tiene su
// propia sala y sus celulares solo controlan SU juego.
function members(role, room) {
  return [...clients].filter((c) => c.role === role && c.room === room);
}

// El frame es igual para todos: se codifica una sola vez (y solo si hay a quién).
function broadcast(role, room, obj, except) {
  let frame = null;
  for (const c of members(role, room)) {
    if (c === except) continue;
    try {
      frame = frame || encodeFrame(JSON.stringify(obj));
      c.socket.write(frame);
    } catch (_) {}
  }
}

function countRole(role, room) {
  return members(role, room).length;
}

// Aviso de cuántos clientes de un rol hay en la sala (se le manda al otro lado).
const OTHER_SIDE = { pad: "game", game: "pad" };
function presence(role, room) {
  return { t: "presence", role, count: countRole(role, room) };
}

// Asigna un "slot" de jugador (1 o 2) al celular que se conecta DENTRO de su
// sala: el primer celular libre es J1, el segundo J2. Un 3er celular comparte J1.
function assignSlot(room) {
  const used = new Set(members("pad", room).map((c) => c.slot));
  return used.has(1) && !used.has(2) ? 2 : 1;
}

// ---------- Multijugador ONLINE (rol "player"), igual que en worker.js ----------
// Cada "player" es un jugador con su propia pantalla. El host (menor pid) simula
// la carrera y manda el estado; los invitados mandan input y dibujan.
function players(room) {
  return members("player", room).sort((a, b) => a.pid - b.pid);
}

function assignPid(room) {
  const used = new Set(players(room).map((c) => c.pid));
  for (let p = 1; p <= MAX_PLAYERS; p++) if (!used.has(p)) return p;
  return null;
}

function hostSocket(room) {
  let host = null;
  for (const c of clients) {
    if (c.role === "player" && c.room === room && (!host || c.pid < host.pid)) host = c;
  }
  return host;
}

function isHost(client) {
  return hostSocket(client.room) === client;
}

function rosterData(room) {
  return players(room).map((c, i) => ({
    pid: c.pid, name: c.name || null, char: c.char || null, host: i === 0,
  }));
}

function broadcastToPlayers(room, obj, except) {
  broadcast("player", room, obj, except);
}

function broadcastRoster(room, extra) {
  broadcastToPlayers(room, { t: "roster", players: rosterData(room), ...extra });
}

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      "Sec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n"
  );

  const client = { socket, role: null };
  clients.add(client);

  let buffer = Buffer.alloc(0);

  socket.on("data", (data) => {
    buffer = Buffer.concat([buffer, data]);
    // Procesa todos los frames completos que haya en el buffer.
    while (buffer.length >= 2) {
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let len = buffer[1] & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (buffer.length < 4) return;
        len = buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buffer.length < 10) return;
        len = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const start = offset + (masked ? 4 : 0);
      if (buffer.length < start + len) return; // frame incompleto

      // Se desenmascara en el sitio: buffer es una copia propia (Buffer.concat).
      const payload = buffer.subarray(start, start + len);
      if (masked) {
        const mask = buffer.subarray(offset, start);
        for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      }
      buffer = buffer.subarray(start + len);

      if (opcode === 0x8) {
        // close
        socket.end();
        return;
      } else if (opcode === 0x9) {
        // ping -> pong
        socket.write(Buffer.from([0x8a, 0x00]));
        continue;
      } else if (opcode === 0x1 && fin) {
        handleMessage(client, payload.toString("utf8"));
      }
    }
  });

  const cleanup = () => {
    if (!clients.has(client)) return;
    const wasHost = isHost(client);
    clients.delete(client);
    // Avisa a la otra parte (de la MISMA sala) que alguien se fue.
    if (client.role === "player") {
      // El socket ya salió de clients, así que el roster refleja el nuevo host.
      broadcastRoster(client.room, { hostLeft: wasHost });
    } else if (client.role) {
      broadcast(OTHER_SIDE[client.role], client.room, presence(client.role, client.room));
    }
  };
  socket.on("close", cleanup);
  socket.on("error", cleanup);
  socket.on("end", cleanup);
});

function handleMessage(client, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch (_) {
    return;
  }
  if (!msg || typeof msg !== "object") return;   // JSON válido pero no es un mensaje (null, 5…)

  if (msg.t === "hello") {
    // Sala: la manda el juego (QR) y el celular (desde el parámetro ?room=).
    // Sin sala válida van todos a "default" (compatibilidad hacia atrás).
    client.room =
      typeof msg.room === "string" && msg.room.trim()
        ? msg.room.trim().slice(0, MAX_ROOM)
        : "default";

    // ---- Jugador ONLINE ----
    if (msg.role === "player") {
      const pid = assignPid(client.room);
      if (pid === null) { sendTo(client, { t: "full" }); return; }
      client.role = "player";
      client.pid = pid;
      client.name = typeof msg.name === "string" ? msg.name.slice(0, MAX_NAME) : "";
      client.char = msg.char || null;
      sendTo(client, { t: "welcome", pid, host: isHost(client) });
      broadcastRoster(client.room);
      return;
    }

    client.role = msg.role === "game" ? "game" : "pad";
    if (client.role === "pad") {
      client.slot = assignSlot(client.room);   // 1 = J1, 2 = J2 (por sala)
      sendTo(client, { t: "slot", slot: client.slot }); // el celular sabe qué jugador es
    }
    // Confirma al recién llegado cuántos del otro lado hay en SU sala.
    const other = OTHER_SIDE[client.role];
    sendTo(client, presence(other, client.room));
    // Y avisa al otro lado (misma sala) que apareció.
    broadcast(other, client.room, presence(client.role, client.room));
    return;
  }

  // ---- Online: elegir/actualizar personaje y nombre ----
  if (msg.t === "pick") {
    if (client.role !== "player") return;
    if (typeof msg.char === "string") client.char = msg.char;
    if (typeof msg.name === "string") client.name = msg.name.slice(0, MAX_NAME);
    broadcastRoster(client.room);
    return;
  }

  // ---- Online: el host arranca (misma semilla/roster para todos) ----
  if (msg.t === "start") {
    if (!isHost(client)) return;
    broadcastToPlayers(client.room,
      { t: "start", seed: msg.seed, world: msg.world, cup: msg.cup, roster: msg.roster, music: msg.music }, client);
    return;
  }

  // ---- Online: clasificación / campeón del campeonato (host -> todos) ----
  if (msg.t === "gp") {
    if (!isHost(client)) return;
    broadcastToPlayers(client.room,
      { t: "gp", phase: msg.phase, points: msg.points, raceNum: msg.raceNum, totalRaces: msg.totalRaces }, client);
    return;
  }

  // ---- Online: input del invitado -> solo al host ----
  if (msg.t === "input") {
    if (client.role !== "player") return;
    const host = hostSocket(client.room);
    if (host && host !== client) sendTo(host, { t: "input", pid: client.pid, keys: msg.keys });
    return;
  }

  // ---- Online: estado del host -> a todos los invitados ----
  if (msg.t === "state") {
    if (!isHost(client)) return;
    broadcastToPlayers(client.room, { t: "state", s: msg.s }, client);
    return;
  }

  if (msg.t === "btn") {
    // El celular manda pulsaciones -> se reenvían solo a los juegos de SU sala,
    // con el slot del celular para que el juego sepa a qué jugador controla.
    if (client.role !== "game") {
      broadcast("game", client.room, { t: "btn", b: msg.b, p: msg.p, slot: client.slot || 1 });
    }
    return;
  }

  if (msg.t === "ping") {
    sendTo(client, { t: "pong" });
  }
}

// =============================================================================
//  ARRANQUE (busca un puerto libre a partir del 8000)
// =============================================================================
function listen(port) {
  const onError = (err) => {
    server.off("listening", onListening);   // si no, el aviso saldría también por este puerto
    if (err.code === "EADDRINUSE" && port < DEFAULT_PORT + 50) {
      listen(port + 1);
    } else {
      console.error("No pude arrancar el servidor:", err.message);
      process.exit(1);
    }
  };
  const onListening = () => {
    server.off("error", onError);
    const ip = getLocalIP();
    console.log("");
    console.log("  🏁  CARLOS MARIO 64  —  con control por celular");
    console.log("  ---------------------------------------------------");
    console.log("  En este PC (el juego):   http://localhost:" + port);
    console.log("  Control (celular, QR):   http://" + ip + ":" + port + "/control");
    console.log("  ---------------------------------------------------");
    console.log("  El PC y el celular deben estar en la MISMA red WiFi.");
    console.log("  Deja esta ventana abierta mientras juegas.");
    console.log("");
  };
  server.once("error", onError);
  server.once("listening", onListening);
  server.listen(port);
}

listen(DEFAULT_PORT);
