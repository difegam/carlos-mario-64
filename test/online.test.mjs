import test from "node:test";
import assert from "node:assert/strict";
import { game, race, power, GAS } from "./load-game.mjs";

const { snapshotOf, RaceReplica, RaceEffects, RACE_EFFECTS } = game;
const DT = 1 / 60;
const wire = (x) => JSON.parse(JSON.stringify(x));

// Efectos que en vez de sonar se apuntan.
function recorder(viewers, role) {
  const log = [];
  const out = {};
  for (const k of ["sound", "banner", "flash", "ink", "message"]) out[k] = (...a) => log.push([k, ...a]);
  return { fx: new RaceEffects(out, viewers, role), log, has: (k, v) => log.some((e) => e[0] === k && (v === undefined || e[1] === v)) };
}

// Anfitrión (jugador 0) e invitado (jugador 1) unidos por fotos.
function match(delay = 0) {
  const players = ["betty", "gallo"];
  const host = race({ players }), sim = race({ players });
  const replica = new RaceReplica(sim, 1);
  const hostFx = recorder([0], "host"), guestFx = recorder([1], "guest");
  let now = 0;
  const queue = [];
  const tick = (keys = [GAS, GAS], online = true) => {
    now += DT * 1000;
    host.step(DT, keys);
    hostFx.fx.emit(host.takeEvents());
    if (online) queue.push([now + delay, wire({ ...snapshotOf(host), ev: hostFx.fx.takeOutbox() })]);
    while (queue.length && queue[0][0] <= now) {
      const s = queue.shift()[1];
      replica.receive(s, now);
      for (const e of s.ev) if (e.k === "hit") replica.hit(e.who, e.spin);
      guestFx.fx.receive(s.ev);
    }
    replica.step(DT, now, keys[1]);
    guestFx.fx.emit(sim.takeEvents());
  };
  return { host, sim, replica, hostFx, guestFx, tick };
}

test("la bandeja paisa mancha al invitado golpeado, no al anfitrión", () => {
  const m = match();
  const rival = m.host.rivals[0];
  m.host.players[1].u = 0.3; m.host.players[0].u = 0.1; rival.u = 0.2;
  m.host._place();
  rival.heldPower = power("blooper"); rival.useTimer = 0;
  m.tick();
  assert.ok(m.guestFx.has("ink", 1600));
  assert.ok(!m.hostFx.has("ink"));
});

test("cada quien oye lo suyo y todos oyen el rayo", () => {
  const m = match();
  m.host.players[1].heldPower = power("estrella");
  m.tick([GAS, { ...GAS, use: true }]);
  assert.ok(m.guestFx.has("sound", "star") && !m.hostFx.has("sound", "star"));
  m.host.players[0].heldPower = power("rayo");
  m.tick([{ ...GAS, use: true }, GAS]);
  for (const s of [m.hostFx, m.guestFx]) assert.ok(s.has("sound", "thunder") && s.has("flash"));
});

test("sin red no se pierde ningún evento: salen en la siguiente foto", () => {
  const m = match();
  m.tick();
  m.host.players[0].heldPower = power("rayo");
  m.tick([{ ...GAS, use: true }, GAS], false);
  for (let i = 0; i < 20; i++) m.tick([GAS, GAS], false);
  assert.ok(!m.guestFx.has("sound", "thunder"));
  m.tick();
  assert.equal(m.guestFx.log.filter((e) => e[1] === "thunder").length, 1);
});

test("el salto en rampa predicho no suena dos veces", () => {
  const { fx, log } = recorder([1], "guest");
  fx.emit([{ k: "jump", who: 1 }]);
  fx.receive([{ k: "jump", who: 1 }, { k: "jump", who: 0 }]);
  assert.equal(log.length, 1);
});

test("en pantalla dividida se perciben los de ambos", () => {
  const { fx, log } = recorder([0, 1], null);
  fx.emit([{ k: "bump", who: [1] }, { k: "pickup", who: 0, power: "rojo" }]);
  assert.deepEqual(log.map((e) => e[0]), ["sound", "sound", "sound", "banner"]);
});

test("con 120 ms de retraso el invitado sigue al anfitrión sin despegarse", () => {
  const m = match(120);
  for (let i = 0; i < 60 * 25; i++) m.tick();
  const [h, g] = [m.host.players[1], m.sim.players[1]];
  assert.equal(g.laps, h.laps);
  let gap = Math.abs(h.u - g.u); gap = Math.min(gap, 1 - gap);
  assert.ok(gap < 0.06, `distancia ${gap}`);
});

test("el invitado interpola el movimiento de los carritos con el reloj de las fotos", () => {
  const host = race();
  const sim = race();
  const replica = new RaceReplica(sim, 0);
  host.raceTime = 1;
  replica.receive(wire(snapshotOf(host)), 1000);
  host.raceTime = 1.2;
  replica.receive(wire(snapshotOf(host)), 1200);
  replica.step(DT, 1200, GAS);

  host.updateVendedoresCruce(1.1);
  assert.deepEqual(sim.vendedoresCruce, host.vendedoresCruce);
  host.updateVendedoresCruce(1.2);
  assert.notDeepEqual(sim.vendedoresCruce, host.vendedoresCruce);
});

test("el invitado ve cajas recogidas, poderes, meta y clasificación del anfitrión", () => {
  const m = match();
  m.host.items[4].active = false; m.host.items[4].respawn = 9;
  m.host.players[1].heldPower = power("azul");
  m.tick();
  assert.deepEqual(m.sim.items.map((i) => i.active), m.host.items.map((i) => i.active));
  assert.equal(m.sim.players[1].heldPower.id, "azul");
  Object.assign(m.host.players[1], { laps: 2, u: 0.9999, speed: 80 });
  for (let i = 0; i < 10; i++) m.tick();
  assert.ok(m.sim.players[1].finished);
  assert.deepEqual(m.sim.standings().map((r) => r.index), m.host.standings().map((r) => r.index));
});

test("todo lo que emite la simulación tiene entrada en la tabla de efectos", () => {
  const seen = new Set();
  for (let seed = 1; seed < 6; seed++) {
    const sim = race({ world: 2, seed, players: ["betty", "gallo"] });
    for (let i = 0; i < 60 * 90; i++) {
      sim.step(DT, [{ ...GAS, use: i % 50 < 5 }, GAS]);
      for (const e of sim.takeEvents()) seen.add(e.k);
    }
  }
  assert.deepEqual([...seen].filter((k) => !RACE_EFFECTS[k]), []);
  assert.ok(seen.size >= 8, [...seen].join());
});
