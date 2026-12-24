// El check debe pasar con el juego actual y detectar contenido incompleto.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = path.join(repo, ".claude/skills/extend-game/scripts/check.mjs");
const run = (root) => spawnSync(process.execPath, [check, root], { encoding: "utf8" });

test("the current game passes", () => {
  const { status, stderr } = run(repo);
  assert.equal(status, 0, stderr);
});

test("incomplete content is reported", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "check-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(repo, "public"), path.join(root, "public"), { recursive: true });
  const data = path.join(root, "public/js/data.js");
  fs.writeFileSync(data, fs.readFileSync(data, "utf8")
    .replace("const CHARACTERS = [", 'const CHARACTERS = [{ id: "nadie", name: "N", color: "#000" },{ id: "nadie2", name: "N", color: "#000" },')
    .replace("const POWERS = [", 'const POWERS = [{ id: "nada", name: "N" },'));
  const { status, stderr } = run(root);
  assert.equal(status, 1);
  for (const expected of [/nadie: no existe photo/, /falta sonidos\/voces\/nadie/, /nadie: falta LOOKS/, /rejilla 7x2/, /nada: sin efecto/]) {
    assert.match(stderr, expected);
  }
});
