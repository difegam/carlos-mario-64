// Carga en Node las partes del juego que no dependen del navegador. Son scripts
// clásicos que comparten variables globales, así que se juntan en un solo contexto.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const js = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/js");
const THREE = createRequire(import.meta.url)(path.join(js, "vendor/three.min.js"));
const files = ["data", "track", "gran-premio", "race-sim", "race-net", "race-effects"];
const source = files.map((f) => fs.readFileSync(path.join(js, f + ".js"), "utf8")).join("\n");

export const game = vm.runInThisContext(`(THREE) => { ${source}
  return { CHARACTERS, POWERS, WORLDS, MAX_SPEED, createTrack, GranPremio, RaceSim,
    snapshotOf, RaceReplica, RaceEffects, RACE_EFFECTS,
    ghostPose, validRun, bestRun, GHOST_STEP };
}`)(THREE);

// Azar repetible
export function seeded(n = 1) {
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

const character = (id) => game.CHARACTERS.find((c) => c.id === id);

// Una carrera lista para probar; con racing: true se salta la intro.
export function race({ world = 0, players = ["betty"], grid, seed = 1, racing = true } = {}) {
  const sim = new game.RaceSim({
    track: game.createTrack(world), players: players.map(character), grid, random: seeded(seed),
  });
  if (racing) sim.phase = "racing";
  return sim;
}

export const GAS = { accel: true, brake: false, left: false, right: false, use: false };
export const power = (id) => game.POWERS.find((p) => p.id === id);
