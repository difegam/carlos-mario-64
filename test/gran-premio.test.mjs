import test from "node:test";
import assert from "node:assert/strict";
import { game } from "./load-game.mjs";

const { GranPremio } = game;
const order = ["a", "b", "c", "d", "e", "f", "g", "h"];

test("puntúa cada carrera una sola vez y la parrilla es el orden de llegada", () => {
  const gp = new GranPremio([0, 1]);
  assert.equal(gp.grid(), null);
  assert.equal(gp.score(order), true);
  assert.equal(gp.score(order), false);
  assert.deepEqual(gp.standings().map((e) => e.points), [15, 12, 10, 8, 6, 4, 2, 1]);
  assert.deepEqual(gp.grid(), order);
});

test("recorre los mundos y se acaba en el último", () => {
  const gp = new GranPremio([3, 1]);
  assert.deepEqual([gp.world, gp.raceNumber, gp.totalRaces, gp.isLast], [3, 1, 2, false]);
  assert.equal(gp.next(), true);
  assert.deepEqual([gp.world, gp.raceNumber, gp.isLast], [1, 2, true]);
  assert.equal(gp.next(), false);
});

test("a igualdad de puntos va delante quien llegó antes en la última", () => {
  const gp = new GranPremio([0, 1]);
  gp.score(["a", "b"]); gp.next(); gp.score(["b", "a"]);
  assert.deepEqual(gp.standings(), [{ id: "b", points: 27 }, { id: "a", points: 27 }]);
});

test("otro anfitrión puede continuarlo desde lo que llegó por la red", () => {
  const gp = new GranPremio([0, 1, 2]);
  gp.score(order);
  const copy = GranPremio.fromJSON(JSON.parse(JSON.stringify(gp)));
  assert.deepEqual(copy.standings(), gp.standings());
  copy.next(); copy.score(order);
  assert.equal(copy.standings()[0].points, 30);
  assert.equal(copy.raceNumber, 2);
});
