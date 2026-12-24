// Tests del recortador: node --test tools/clipper/test.mjs  (necesita ffmpeg)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { createClipper, targetPath, parseClip } from "./server.mjs";

const clip = { start: 1, end: 2.5, kind: "voice", name: "prueba", fadeMs: 30, normalize: true };

test("targetPath maps each kind to a fixed folder", () => {
  assert.equal(targetPath("/r", "voice", "betty"), path.join("/r", "public/sonidos/voces/betty.mp3"));
  assert.equal(targetPath("/r", "sfx", "rayo"), path.join("/r", "public/sonidos/rayo.mp3"));
  assert.equal(targetPath("/r", "music", "extra5"), path.join("/r", "public/sonidos/extra5.mp3"));
});

test("targetPath rejects traversal, odd names and unknown kinds", () => {
  for (const name of ["../x", "a/b", "A", "a.mp3", "", "a b"]) {
    assert.throws(() => targetPath("/r", "sfx", name), /nombre/);
  }
  assert.throws(() => targetPath("/r", "toString", "a"), /tipo/);
});

test("parseClip rejects bad ranges", () => {
  for (const bad of [{ start: -1 }, { end: 1 }, { end: 0.5 }, { start: "a" }, { end: 9999 }]) {
    assert.throws(() => parseClip({ ...clip, ...bad }));
  }
});

async function start(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clipper-test-"));
  fs.mkdirSync(path.join(root, "public/sonidos/voces"), { recursive: true });
  const server = createClipper({ root });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, url: `http://127.0.0.1:${server.address().port}` };
}

const post = (url, body) => fetch(url, { method: "POST", body });

test("exports a normalized mono voice and refuses to overwrite", async (t) => {
  const { root, url } = await start(t);
  const tone = path.join(root, "tone.wav");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=duration=4", "-af", "volume=0.2", "-ac", "2", tone]);
  const { id } = await (await post(`${url}/source`, fs.readFileSync(tone))).json();

  const res = await post(`${url}/export`, JSON.stringify({ ...clip, source: id }));
  assert.equal(res.status, 200, await res.clone().text());
  const out = path.join(root, "public/sonidos/voces/prueba.mp3");
  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=sample_rate,channels", "-of", "json", out]);
  const info = JSON.parse(probe);
  assert.equal(info.streams[0].channels, 1);
  assert.equal(info.streams[0].sample_rate, "44100");
  assert.ok(Math.abs(info.format.duration - 1.5) < 0.1, info.format.duration);

  const again = await post(`${url}/export`, JSON.stringify({ ...clip, source: id }));
  assert.equal(again.status, 409);
  const forced = await post(`${url}/export`, JSON.stringify({ ...clip, source: id, overwrite: true }));
  assert.equal(forced.status, 200);
});

test("rejects foreign Origin and Host", async (t) => {
  const { url } = await start(t);
  const res = await fetch(`${url}/source`, { method: "POST", body: "x", headers: { origin: "http://evil.example" } });
  assert.equal(res.status, 403);
  const status = await new Promise((resolve) => {
    http.get(url, { headers: { host: "evil.example" } }, (r) => { r.resume(); resolve(r.statusCode); });
  });
  assert.equal(status, 403);
});

test("unknown source id is a 404", async (t) => {
  const { url } = await start(t);
  const res = await post(`${url}/export`, JSON.stringify({ ...clip, source: "../etc/passwd" }));
  assert.equal(res.status, 404);
});
