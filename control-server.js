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
const relay = require("./relay-room.js");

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
  ".webmanifest": "application/manifest+json",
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
// Clientes conectados: { socket, room, state, save, send } (ver relay-room.js)
const clients = new Set();

function wsAccept(key) {
  return crypto
    .createHash("sha1")
    .update(key + WS_GUID)
    .digest("base64");
}

// Codifica un mensaje como frame WebSocket del servidor (sin máscara). Una difusión
// manda el MISMO objeto a varios: se recuerda el último para codificarlo una vez.
let lastObj = null, lastFrame = null;
function encodeFrame(obj) {
  if (obj !== lastObj) { lastFrame = buildFrame(JSON.stringify(obj)); lastObj = obj; }
  return lastFrame;
}

function buildFrame(text) {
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

// Un cliente es un "miembro" de relay-room.js: su estado vive en memoria.
function createClient(socket) {
  return {
    socket, room: null, state: {},
    save(state) { this.state = state; },
    send(obj) { try { socket.write(encodeFrame(obj)); } catch (_) {} },
  };
}

// Así dos PCs distintos que abran el juego a la vez (p.ej. en Render) no se pisan:
// cada uno tiene su sala y sus celulares solo controlan SU juego.
const roommates = (client) => [...clients].filter((c) => c.room === client.room);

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

  const client = createClient(socket);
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
    if (!clients.delete(client)) return;
    if (client.room) relay.leave(roommates(client), client);
  };
  socket.on("close", cleanup);
  socket.on("error", cleanup);
  socket.on("end", cleanup);
});

function handleMessage(client, raw) {
  const msg = relay.parseMessage(raw);
  if (!msg) return;
  // La sala la mandan el juego (QR) y el celular (desde ?room=) al saludar.
  if (msg.t === "hello" && !client.room) client.room = relay.roomName(msg.room);
  relay.receive(client.room ? roommates(client) : [client], client, msg);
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
