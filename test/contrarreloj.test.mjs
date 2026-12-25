import test from "node:test";
import assert from "node:assert/strict";
import { game, race, GAS, seeded } from "./load-game.mjs";

const { RaceSim, createTrack, CHARACTERS, ghostPose, validRun, bestRun, GHOST_STEP } = game;

function trial(world = 0) {
  const sim = new RaceSim({
    track: createTrack(world), players: [CHARACTERS[0]], random: seeded(1), timeTrial: true,
  });
  sim.phase = "racing";
  return sim;
}

function finish(sim) {
  for (let i = 0; i < 60 * 600 && !sim.over; i++) sim.step(1 / 60, [GAS]);
  assert.ok(sim.over, "la vuelta termina");
  return sim.run();
}

const run = (samples, extra = {}) =>
  ({ time: 60, character: CHARACTERS[0].id, length: 1000, samples, ...extra });

test("en contrarreloj se corre solo, sin cajas y con retenes", () => {
  const sim = trial();
  assert.equal(sim.racers.length, 1);
  assert.equal(sim.items.length, 0);
  assert.equal(sim.retenes.length, 5);
});

test("una carrera normal sigue con rivales y cajas", () => {
  const sim = race();
  assert.equal(sim.racers.length, 8);
  assert.equal(sim.items.length, 18);
  assert.equal(sim.run(), null);
});

test("graba la pose cada 0,1 s y la entrega al cruzar la meta", () => {
  const sim = trial();
  assert.equal(sim.run(), null);
  const done = finish(sim);
  assert.equal(done.time, sim.raceTime);
  assert.equal(done.character, CHARACTERS[0].id);
  assert.ok(Math.abs(done.samples.length - (done.time / GHOST_STEP + 1)) <= 1);
  assert.ok(validRun(done, createTrack(0).length));
});

test("tras la meta no se sigue grabando", () => {
  const sim = trial();
  const count = finish(sim).samples.length;
  for (let i = 0; i < 60; i++) sim.step(1 / 60, [GAS]);
  assert.equal(sim.run().samples.length, count);
});

test("el fantasma se interpola entre muestras y se queda en los extremos", () => {
  const r = run([[0, 0, 0, 0, 0], [10, 2, 4, 1, 0.5]]);
  assert.deepEqual(ghostPose(r, GHOST_STEP / 2), { x: 5, y: 1, z: 2, yaw: 0.5, roll: 0.25 });
  assert.equal(ghostPose(r, -1).x, 0);
  assert.equal(ghostPose(r, 99).x, 10);
});

test("el giro del fantasma toma el camino corto", () => {
  const r = run([[0, 0, 0, 3.1, 0], [0, 0, 0, -3.1, 0]]);
  assert.ok(Math.abs(Math.abs(ghostPose(r, GHOST_STEP / 2).yaw) - Math.PI) < 1e-9);
});

test("solo se acepta un récord bien formado y de esta pista", () => {
  const ok = run([[0, 0, 0, 0, 0]]);
  assert.equal(validRun(ok, 1000), true);
  assert.equal(validRun(ok, 1200), false);
  for (const bad of [null, {}, run([]), run([[0, 0, NaN, 0, 0]]), run([[0, 0]]),
    run([null]), { ...ok, time: -1 }, { ...ok, character: "nadie" }]) {
    assert.equal(validRun(bad, 1000), false, JSON.stringify(bad));
  }
});

test("manda el mejor tiempo; el empate deja el anterior", () => {
  const a = run([], { time: 60 }), b = run([], { time: 59 }), c = run([], { time: 59 });
  assert.equal(bestRun(null, a), a);
  assert.equal(bestRun(a, b), b);
  assert.equal(bestRun(b, a), b);
  assert.equal(bestRun(b, c), b);
});
