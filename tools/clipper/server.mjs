// =============================================================================
//  Recortador de audio de Carlos Mario 64 — SOLO DESARROLLO
//  Vive fuera de public/, así que nunca se despliega.
//
//    npm run clipper      ->  http://127.0.0.1:4517   (CLIPPER_PORT para cambiarlo)
//
//  Sin dependencias de npm; necesita ffmpeg en el PATH.
// =============================================================================
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const MAX_UPLOAD = 200 * 1024 * 1024;
const PEAK_DB = -1; // pico objetivo al normalizar

// Carpeta y canales según el tipo de clip.
const KINDS = {
  voice: { dir: "public/sonidos/voces", channels: 1 },
  sfx: { dir: "public/sonidos", channels: 2 },
  music: { dir: "public/sonidos", channels: 2 },
};

const fail = (status, message, extra) => Object.assign(new Error(message), { status, extra });

export function targetPath(root, kind, name) {
  if (!Object.hasOwn(KINDS, kind)) throw fail(400, "tipo de clip desconocido");
  if (!/^[a-z0-9_-]+$/.test(name || "")) throw fail(400, "nombre inválido: usa a-z, 0-9, _ o -");
  return path.join(root, KINDS[kind].dir, `${name}.mp3`);
}

export function parseClip({ start, end, fadeMs = 0, normalize = false }) {
  const ok = Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(fadeMs);
  if (!ok || start < 0 || end - start < 0.05 || end - start > 600) throw fail(400, "rango inválido");
  const duration = end - start;
  const fade = Math.min(Math.max(fadeMs, 0) / 1000, duration / 2);
  return { start, duration, fade, normalize: Boolean(normalize) };
}

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-nostats", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let log = "";
    child.stderr.on("data", (d) => { log = (log + d).slice(-20000); });
    child.on("error", (e) => reject(fail(500, e.code === "ENOENT" ? "no se encontró ffmpeg en el PATH" : e.message)));
    child.on("close", (code) => (code === 0 ? resolve(log) : reject(fail(500, `ffmpeg falló:\n${log.slice(-800)}`))));
  });
}

async function cut(input, output, clip, channels) {
  const range = ["-ss", String(clip.start), "-t", String(clip.duration), "-i", input, "-vn"];
  const filters = [];
  if (clip.normalize) {
    const log = await ffmpeg([...range, "-af", "volumedetect", "-f", "null", "-"]);
    const peak = /max_volume: (-?[\d.]+) dB/.exec(log);
    if (peak) filters.push(`volume=${(PEAK_DB - Number(peak[1])).toFixed(1)}dB`);
  }
  if (clip.fade > 0) {
    filters.push(`afade=t=in:d=${clip.fade}`, `afade=t=out:st=${clip.duration - clip.fade}:d=${clip.fade}`);
  }
  await ffmpeg([
    "-y", ...range,
    ...(filters.length ? ["-af", filters.join(",")] : []),
    "-map_metadata", "-1", "-ac", String(channels), "-ar", "44100",
    "-c:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", output,
  ]);
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10000) throw fail(413, "petición demasiado grande");
  }
  try { return JSON.parse(body); } catch { throw fail(400, "JSON inválido"); }
}

export function createClipper({ root = REPO } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clipper-"));
  const sources = new Map(); // id -> archivo temporal

  const STATIC = {
    "/": [path.join(HERE, "index.html"), "text/html; charset=utf-8"],
    "/app.js": [path.join(HERE, "app.js"), "text/javascript; charset=utf-8"],
    "/wavesurfer.min.js": [path.join(HERE, "vendor/wavesurfer.min.js"), "text/javascript"],
    "/regions.min.js": [path.join(HERE, "vendor/regions.min.js"), "text/javascript"],
    "/data.js": [path.join(REPO, "public/js/data.js"), "text/javascript; charset=utf-8"],
  };

  async function upload(req) {
    const id = randomUUID();
    const file = path.join(tmp, id);
    let size = 0;
    const limit = new Transform({
      transform(chunk, _enc, done) {
        size += chunk.length;
        done(size > MAX_UPLOAD ? fail(413, "archivo demasiado grande") : null, chunk);
      },
    });
    await pipeline(req, limit, fs.createWriteStream(file));
    sources.set(id, file);
    return { id };
  }

  async function exportClip(req) {
    const body = await readJson(req);
    const input = sources.get(body.source);
    if (!input) throw fail(404, "audio no encontrado: vuelve a abrir el archivo");
    const output = targetPath(root, body.kind, body.name);
    const clip = parseClip(body);
    const relative = path.relative(root, output);
    const exists = () => fail(409, `ya existe ${relative}`, { exists: true });
    if (!body.overwrite && fs.existsSync(output)) throw exists();

    const staged = path.join(tmp, `${randomUUID()}.mp3`);
    try {
      await cut(input, staged, clip, KINDS[body.kind].channels);
      fs.copyFileSync(staged, output, body.overwrite ? 0 : fs.constants.COPYFILE_EXCL);
    } catch (e) {
      throw e.code === "EEXIST" ? exists() : e;
    } finally {
      fs.rmSync(staged, { force: true });
    }
    return { path: relative };
  }

  const send = (res, status, type, body) => {
    res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(body);
  };
  const json = (res, status, data) => send(res, status, "application/json", JSON.stringify(data));

  const server = http.createServer(async (req, res) => {
    try {
      // Solo peticiones locales: frena páginas ajenas (CSRF / DNS rebinding).
      const { port } = server.address();
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      const origin = req.headers.origin;
      if (!hosts.includes(req.headers.host) || (origin && !hosts.some((h) => origin === `http://${h}`))) {
        throw fail(403, "origen no permitido");
      }
      const { pathname } = new URL(req.url, "http://localhost");
      if (req.method === "GET" && Object.hasOwn(STATIC, pathname)) {
        const [file, type] = STATIC[pathname];
        return send(res, 200, type, fs.readFileSync(file));
      }
      if (req.method === "POST" && pathname === "/source") return json(res, 200, await upload(req));
      if (req.method === "POST" && pathname === "/export") return json(res, 200, await exportClip(req));
      throw fail(404, "no existe");
    } catch (e) {
      json(res, e.status || 500, { error: e.message, ...e.extra });
    }
  });
  server.on("close", () => fs.rmSync(tmp, { recursive: true, force: true }));
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.CLIPPER_PORT || 4517);
  const server = createClipper();
  server.listen(port, "127.0.0.1", () => console.log(`Recortador: http://127.0.0.1:${port}`));
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
  }
}
