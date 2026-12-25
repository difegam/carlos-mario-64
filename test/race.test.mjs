import test from "node:test";
import assert from "node:assert/strict";
import { game, race, seeded, power, GAS } from "./load-game.mjs";

const { POWERS, WORLDS, MAX_SPEED, RaceSim } = game;
const DT = 1 / 60;
const use = { ...GAS, use: true };
const kinds = (sim) => sim.takeEvents().map((e) => e.k);
// Coloca a un corredor en la pista.
const put = (sim, r, u, lateral = 0) => { r.u = u; r.lastU = u; r.lateral = lateral; sim.place(r); };

test("una carrera entera es repetible y todos los mundos se pueden terminar", () => {
  WORLDS.forEach((w, world) => {
    const run = () => {
      const sim = race({ world, seed: 5, racing: false });
      const P = sim.players[0];
      for (let i = 0; i < 60 * 300 && !sim.over; i++) {
        sim.step(DT, [{ ...GAS, left: P.lateral > 4, right: P.lateral < -4, use: i % 50 < 5 }]);
        assert.ok(sim.racers.every((r) => Number.isFinite(r.progress)), w.id);
      }
      return sim;
    };
    const a = run(), b = run();
    assert.equal(a.phase, "finished", w.id);
    assert.deepEqual(a.standings().map((r) => r.character.id), b.standings().map((r) => r.character.id));
    assert.equal(new Set(a.standings()).size, 8);
  });
});

test("la intro enciende el semáforo en orden y suelta la carrera", () => {
  const sim = race({ racing: false });
  const seen = new Set();
  for (let i = 0; i < 60 * 7 && !sim.racing; i++) { sim.step(DT, [GAS]); seen.add(sim.lights); }
  assert.deepEqual([...seen], [0, 1, 2, 3]);
  assert.equal(sim.players[0].laps, 0);
});

test("la parrilla respeta el orden y pone detrás a quien no venía", () => {
  const sim = race({ grid: ["gallo", "diomedes"], players: ["betty", "gallo"] });
  assert.equal(sim.standings().slice(0, 2).map((r) => r.character.id).sort().join(), "diomedes,gallo");
  assert.equal(new Set(sim.racers.map((r) => r.u + ":" + r.lateral)).size, 8);
});

test("cada poder funciona para quien le puede tocar", () => {
  for (const p of POWERS) {
    for (const human of [true, false]) {
      if (!human && !p.rivalOdds) continue;
      const sim = race();
      const r = human ? sim.players[0] : sim.rivals[0];
      r.heldPower = p;
      sim._usePower(r);
      assert.equal(r.heldPower, null);
      if (p.boost || p.star) assert.ok(r.boost > 0, p.id);
      if (p.trap) assert.equal(sim.bananas.length, 1);
      if (p.shot) assert.equal(sim.projectiles.length, human && p.shot.spread ? 3 : 1);
      if (p.lightning) assert.ok(sim.rivals.every((x) => x.shrink > 0));
    }
  }
});

test("el poder se usa al pulsar, no mientras se mantiene", () => {
  const sim = race();
  const P = sim.players[0];
  P.heldPower = power("turbo");
  sim.step(DT, [use]);
  P.heldPower = power("turbo");
  sim.step(DT, [use]);
  assert.ok(P.heldPower);
  sim.step(DT, [GAS]); sim.step(DT, [use]);
  assert.equal(P.heldPower, null);
});

test("la estrella protege de un proyectil; sin ella hay trompo", () => {
  for (const star of [0, 5]) {
    const sim = race();
    const P = sim.players[0], owner = sim.rivals[0];
    put(sim, P, 0.5); put(sim, owner, 0.49);
    P.speed = 50; P.star = star;
    sim._shoot(power("verde"), owner, 0, null);
    sim._stepProjectiles(0.05);
    assert.equal(P.spin > 0, !star);
    assert.equal(kinds(sim).includes("hit"), !star);
  }
});

test("el retén congela, no te vuelve a pillar enseguida y no retiene a rivales", () => {
  const sim = race();
  const P = sim.players[0];
  put(sim, P, 0.22); put(sim, sim.rivals[0], 0.22);
  P.speed = 60;
  sim._stepRetenes();
  assert.ok(P.reten); assert.equal(sim.rivals[0].reten, null);
  let held = 0;
  while (P.reten) { sim._drive(P, GAS, DT); held += DT; }
  assert.ok(Math.abs(held - 3.2) < 0.05);
  sim._stepRetenes();
  assert.equal(P.reten, null);
});

test("solo el primer retén de cada jugador es largo", () => {
  const sim = race({ players: ["betty", "gallo"] });
  const [a, b] = sim.players;
  const caer = (P) => {
    put(sim, P, 0.22); P.retenCd = 0;
    sim._stepRetenes();
    const { dur } = P.reten;
    P.reten = null;
    return dur;
  };
  put(sim, b, 0.5);
  assert.deepEqual([caer(a), caer(a), caer(a)], [3.2, 1, 1]);
  assert.equal(caer(b), 3.2);
});

test("avisa del retén solo a quien va derecho hacia él", () => {
  const sim = race();
  const P = sim.players[0];
  const antes = (spot, metros) => spot.u - metros / sim.track.length;
  const [centro, izquierda] = sim.retenes;
  put(sim, P, antes(centro, 100));
  assert.equal(sim.retenAhead(P), true);
  put(sim, P, antes(centro, 100), 9);            // ya va por otro carril
  assert.equal(sim.retenAhead(P), false);
  put(sim, P, antes(izquierda, 100), izquierda.lateral);
  assert.equal(sim.retenAhead(P), true);
  put(sim, P, antes(centro, 300));               // todavía lejos
  assert.equal(sim.retenAhead(P), false);
  put(sim, P, antes(centro, -20));               // ya lo pasó
  assert.equal(sim.retenAhead(P), false);
  put(sim, P, antes(centro, 100));
  P.retenCd = 4;                                 // recién soltado: ese no lo pilla
  assert.equal(sim.retenAhead(P), false);
  P.retenCd = 0;
  P.finished = true;
  assert.equal(sim.retenAhead(P), false);
});

test("las cajas ayudan más a quien va atrás", () => {
  const sorteo = (place) => {
    const sim = race();
    const P = sim.players[0];
    // el resto de la parrilla, por delante o por detrás del jugador
    sim.rivals.forEach((r, i) => put(sim, r, i < place - 1 ? 0.6 : 0.4));
    put(sim, P, 0.5);
    assert.equal(sim.standings().indexOf(P), place - 1);
    const veces = Object.fromEntries(POWERS.map((p) => [p.id, 0]));
    for (let i = 0; i < 4000; i++) { sim._givePower(P); veces[P.heldPower.id]++; }
    return veces;
  };
  const primero = sorteo(1), medio = sorteo(4), ultimo = sorteo(8);
  for (const id of ["estrella", "rayo", "azul", "blooper"]) {
    assert.equal(primero[id], 0, id);
    assert.ok(medio[id] > 0 && medio[id] < ultimo[id], id);
  }
  for (const id of ["platano", "verde"]) assert.ok(primero[id] > ultimo[id], id);
});

test("los carritos del cruce hacen trompear una vez por contacto y dejan pasar por el centro", () => {
  const sim = race({ players: ["betty", "gallo"] });
  const [bonice, vive] = sim.vendedoresCruce;
  const [jugador, porElCentro] = sim.players;
  const [rival] = sim.rivals;
  put(sim, jugador, bonice.u, bonice.lateral);
  put(sim, porElCentro, bonice.u, 0);
  put(sim, rival, vive.u, vive.lateral);
  jugador.speed = rival.speed = porElCentro.speed = 55;
  sim.step(DT, [GAS, GAS]);

  assert.ok(jugador.spin > 0 && jugador.speed < 25);
  assert.ok(rival.spin > 0 && rival.speed < 25);
  assert.equal(porElCentro.spin, 0);
  assert.ok(porElCentro.speed >= 55);
  const golpes = sim.takeEvents().filter((e) => e.k === "hit" || e.k === "rivalHit");
  assert.deepEqual(golpes.map((e) => e.k), ["hit", "rivalHit"]);
  assert.equal(golpes[0].who, jugador.index);

  sim.step(DT, [GAS, GAS]);
  assert.ok(!kinds(sim).some((k) => k === "hit" || k === "rivalHit"));
  put(sim, jugador, bonice.u - 0.02, bonice.lateral);
  sim.step(DT, [GAS, GAS]);
  put(sim, jugador, bonice.u, bonice.lateral);
  sim.step(DT, [GAS, GAS]);
  assert.ok(kinds(sim).includes("hit"));
  assert.equal(race({ world: 1 }).vendedoresCruce.length, 0);
});

test("cada carrito llega a ambos extremos de la cebra y gira antes de regresar", () => {
  const sim = race();
  const { margen, giro } = sim.track.world.features.cruceVendedores;
  const borde = sim.track.half - margen;
  for (const v of sim.vendedoresCruce) {
    sim.updateVendedoresCruce(0);
    const anguloIda = v.angulo;
    assert.equal(v.lateral, v.lado * borde);
    sim.updateVendedoresCruce(v.duracion / 2);
    assert.ok(Math.abs(v.lateral) < 0.001);
    sim.updateVendedoresCruce(v.duracion + giro / 2);
    assert.equal(v.lateral, -v.lado * borde);
    assert.ok(Math.abs(Math.cos(v.angulo - anguloIda)) < 0.001);
    sim.updateVendedoresCruce(v.duracion + giro + 0.1);
    assert.ok(Math.abs(v.lateral) < borde);
    assert.ok(Math.cos(v.angulo - anguloIda) < -0.999);
    sim.updateVendedoresCruce(2 * (v.duracion + giro));
    assert.equal(v.lateral, v.lado * borde);
  }
  const [bonice, vive] = sim.vendedoresCruce;
  assert.notEqual(bonice.duracion, vive.duracion);
  assert.ok(Math.abs(bonice.u - vive.u) * sim.track.length > 7);
});

test("el choque sigue al carrito cuando cambia de lugar sobre la cebra", () => {
  const sim = race();
  const [bonice] = sim.vendedoresCruce;
  const [jugador] = sim.players;
  const anterior = bonice.lateral;
  sim.raceTime = bonice.duracion;
  sim.updateVendedoresCruce();
  assert.ok(bonice.lateral - anterior > 25);

  put(sim, jugador, bonice.u, anterior);
  sim.step(DT, [GAS]);
  assert.equal(jugador.spin, 0);
  put(sim, jugador, bonice.u, bonice.lateral);
  sim.step(DT, [GAS]);
  assert.ok(jugador.spin > 0);
});

test("nadie atraviesa la valla", () => {
  const sim = race();
  const P = sim.players[0];
  for (let i = 0; i < 600; i++) sim.step(DT, [{ ...GAS, right: true }]);
  assert.ok(Math.abs(P.lateral) <= sim.track.half + 1.5);
});

test("rozar la valla frena lo mismo a cualquier velocidad de refresco", () => {
  const speeds = [30, 60, 144].map((fps) => {
    const sim = race();
    const P = sim.players[0];
    put(sim, P, 0, 15);
    P.speed = MAX_SPEED;
    for (let i = 0; i < fps * 6; i++) { sim._drive(P, { ...GAS, right: true }, 1 / fps); sim.place(P); }
    return P.speed;
  });
  assert.ok(speeds.every((v) => v < MAX_SPEED * 0.8), speeds.join());
  assert.ok(Math.max(...speeds) - Math.min(...speeds) < 2, speeds.join());
});

test("el orden de llegada manda aunque el que ganó siga rodando menos", () => {
  const sim = race({ players: ["betty", "gallo"] });
  const [a, b] = sim.players;
  for (const [P, progress] of [[a, 0.999], [b, 0.99]]) { P.laps = 2; put(sim, P, progress); P.speed = 80; }
  while (!a.finished) sim.step(DT, [GAS, GAS]);
  assert.equal(sim.phase, "racing");
  while (!b.finished) sim.step(DT, [GAS, GAS]);
  assert.equal(sim.phase, "finished");
  assert.deepEqual([a.finishOrder, b.finishOrder], [1, 2]);
  assert.equal(sim.standings()[0], a);
});

test("la carrera no se entera si cambia el mundo activo", () => {
  const sim = race({ world: 2 });
  assert.equal(sim.track.world.id, WORLDS[2].id);
  assert.ok(MAX_SPEED > 0 && new RaceSim({ track: sim.track, players: [game.CHARACTERS[0]], random: seeded() }));
});

// Corre la intro; `accel(sim)` dice si el acelerador va pisado en ese paso.
const salida = (accel) => {
  const sim = race({ racing: false });
  for (let i = 0; i < 60 * 9 && sim.raceTime < 0.7; i++) sim.step(DT, [{ ...GAS, accel: accel(sim) }]);
  return sim;
};
const turbo = (sim) => sim.takeEvents().some((e) => e.k === "salida");

test("turbo de salida: solo al pisar justo en verde", () => {
  const perfecta = salida((sim) => sim.racing);
  assert.ok(turbo(perfecta));
  assert.ok(perfecta.players[0].speed > 40);
  assert.ok(turbo(salida((sim) => sim.racing && sim.raceTime >= 0.35)));
  assert.ok(!turbo(salida((sim) => sim.racing && sim.raceTime >= 0.55)));
  assert.ok(!turbo(salida(() => true)), "pisado desde antes no cuenta");
});

test("turbo de salida: la segunda ventana da menos, y soltar y volver a pisar vale", () => {
  const boost = (desde) => salida((sim) => sim.racing && sim.raceTime >= desde).players[0].boost;
  assert.ok(boost(0) > boost(0.35) && boost(0.35) > 0);
  assert.ok(turbo(salida((sim) => !sim.racing || sim.raceTime >= 0.1)));
});

test("la retención quita el poder al de adelante, o lo frena si no lleva nada", () => {
  const sim = race({ players: ["betty", "gallo"] });
  const [a, b] = sim.players;
  sim.racers.forEach((r, i) => put(sim, r, 0.1 + i * 0.001));
  put(sim, a, 0.5); put(sim, b, 0.52);
  const retener = () => { a.heldPower = power("retencion"); sim._usePower(a); };
  b.heldPower = power("turbo");
  retener();
  assert.equal(b.heldPower, null);
  assert.equal(b.slow, 0);
  retener();
  assert.equal(b.slow, 1);
  b.slow = 0; b.star = 3; b.heldPower = power("turbo");
  retener();
  assert.ok(b.heldPower);
  assert.equal(b.slow, 0);
  put(sim, a, 0.9);   // nadie delante: no hace nada
  retener();
  assert.equal(a.heldPower, null);
});

test("el bonice va por el que va delante", () => {
  const sim = race({ players: ["betty", "gallo"] });
  const [a, b] = sim.players;
  sim.racers.forEach((r, i) => put(sim, r, 0.1 + i * 0.001));
  put(sim, a, 0.5); put(sim, b, 0.52);
  a.heldPower = power("bonice");
  sim._usePower(a);
  assert.equal(sim.projectiles[0].target, b);
});

// Deja a P pegado detrás de un rival durante s segundos, a fondo.
const rebufo = (s, { atras = 12, lado = 0 } = {}) => {
  const sim = race();
  const P = sim.players[0], lider = sim.rivals[0];
  P.speed = 70;
  for (let t = 0; t < s; t += DT) {
    put(sim, P, 0.5, 0);
    put(sim, lider, 0.5 + atras / sim.track.length, lado);
    sim._stepRebufo(DT);
  }
  return sim;
};

test("rebufo: 1,5 s detrás de otro kart dan un turbo corto", () => {
  assert.equal(rebufo(1.3).players[0].boost, 0);
  const sim = rebufo(1.6);
  assert.ok(sim.players[0].boost > 0);
  assert.ok(kinds(sim).includes("rebufo"));
});

test("rebufo: no cuenta de lado, de lejos ni por delante", () => {
  for (const hueco of [{ lado: 8 }, { atras: 60 }, { atras: -12 }]) {
    assert.equal(rebufo(2, hueco).players[0].boost, 0, JSON.stringify(hueco));
  }
});

test("rebufo: el invitado recibe la carga y el turbo en la foto", () => {
  const host = rebufo(1);
  const guest = race();
  const replica = new game.RaceReplica(guest, 0);
  replica.receive(game.snapshotOf(host), 0);
  replica.step(DT, 0, GAS);
  assert.ok(guest.players[0].draft > 0.9);
});

const DERRAPE = { ...GAS, right: true, use: true };
// Corre s segundos con la misma entrada, centrando el kart para no tocar la valla.
const rueda = (sim, input, s) => {
  const P = sim.players[0];
  for (let i = 0; i < Math.round(s / DT); i++) { P.lateral = 0; sim.step(DT, [input]); }
  return sim;
};
const lanzado = () => {
  const sim = race();
  sim.players[0].speed = 70;
  sim.players[0].salidaHecha = true;
  sim._stepRetenes = () => {};
  sim._stepAggression = () => {};
  sim._stepCollisions = () => {};
  return sim;
};
const derrapes = (sim) => sim.takeEvents().filter((e) => e.k === "derrape").map((e) => e.nivel);

test("derrape: B girando derrapa y da un turbo al segundo y otro a los tres", () => {
  const sim = lanzado();
  assert.deepEqual(derrapes(rueda(sim, DERRAPE, 0.9)), []);
  assert.equal(sim.players[0].drift.dir, 1);
  assert.deepEqual(derrapes(rueda(sim, DERRAPE, 0.3)), [1]);
  assert.deepEqual(derrapes(rueda(sim, DERRAPE, 2)), [2]);
  assert.deepEqual(derrapes(rueda(sim, DERRAPE, 2)), []);
});

test("derrape: girando no gasta el poder; derecho sí lo usa y no derrapa", () => {
  const sim = lanzado();
  const P = sim.players[0];
  P.heldPower = power("turbo");
  rueda(sim, DERRAPE, 0.2);
  assert.ok(P.heldPower && P.drift);
  rueda(sim, GAS, 0.1);
  assert.equal(P.drift, null);
  rueda(sim, use, 0.1);
  assert.equal(P.heldPower, null);
  rueda(sim, DERRAPE, 0.2);   // mismo pulso: sigue hundido tras usar el poder
  assert.equal(P.drift, null);
});

test("derrape: sin gas no frena; frenar, ir lento o la valla lo cortan", () => {
  const sim = rueda(lanzado(), { ...DERRAPE, accel: false }, 0.5);
  assert.equal(sim.players[0].speed, 70);
  assert.equal(rueda(sim, { ...DERRAPE, brake: true, accel: false }, 0.1).players[0].drift, null);
  const lento = lanzado();
  lento.players[0].speed = 10;
  assert.equal(rueda(lento, { ...DERRAPE, accel: false }, 0.1).players[0].drift, null);
  const valla = lanzado();
  rueda(valla, DERRAPE, 0.5);
  valla.players[0].lateral = 999;
  valla.step(DT, [DERRAPE]);
  assert.equal(valla.players[0].drift, null);
});

test("derrape: la predicción del invitado mueve el kart igual que el anfitrión", () => {
  const host = lanzado(), guest = lanzado();
  const a = host.players[0], b = guest.players[0];
  for (let i = 0; i < 90; i++) {
    const input = i < 45 ? DERRAPE : { ...DERRAPE, right: false, left: true };
    host.step(DT, [input]);
    guest.predict(b, input, DT);
  }
  for (const k of ["u", "lateral", "speed", "steerYaw"]) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, k);
  assert.deepEqual(b.drift, a.drift);
});

test("derrape: los demás invitados ven las chispas", () => {
  const host = race({ players: ["betty", "gallo"] });
  host.players[0].speed = 70;
  rueda(host, DERRAPE, 0.5);
  const guest = race({ players: ["betty", "gallo"] });
  const replica = new game.RaceReplica(guest, 1);
  replica.receive(game.snapshotOf(host), 0);
  replica.step(DT, 0, GAS);
  assert.equal(guest.players[0].drift.dir, 1);
});
