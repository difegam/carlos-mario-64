import test from "node:test";
import assert from "node:assert/strict";
import relay from "../relay-room.js";

// Una sala de mentira: cada miembro apunta lo que recibe.
function room() {
  const members = [];
  const join = (hello) => {
    const m = { state: {}, inbox: [], save(s) { m.state = s; }, send(o) { m.inbox.push(o); } };
    members.push(m);
    if (hello) relay.receive(members, m, { t: "hello", ...hello });
    return m;
  };
  return {
    join, player: (char) => join({ role: "player", char }),
    say: (m, msg) => relay.receive(members, m, msg),
    leave: (m) => { members.splice(members.indexOf(m), 1); relay.leave(members, m); },
  };
}
const last = (m, t) => m.inbox.filter((x) => x.t === t).pop();
const hostIn = (m) => last(m, "roster").players.find((p) => p.host).pid;

test("un recién llegado que reutiliza el pid 1 no le quita la carrera al anfitrión", () => {
  const r = room();
  const a = r.player(), b = r.player(), c = r.player();
  r.leave(a);
  assert.equal(last(b, "roster").hostLeft, true);
  assert.equal(hostIn(c), 2);
  const d = r.player();
  assert.deepEqual([last(d, "welcome").pid, last(d, "welcome").host], [1, false]);
  assert.equal(hostIn(c), 2);
  r.say(b, { t: "state", s: 7 });
  assert.deepEqual(last(c, "state"), { t: "state", s: 7 });
  r.say(d, { t: "state", s: 8 });
  assert.equal(last(c, "state").s, 7);
});

test("dos jugadores no pueden tener el mismo personaje", () => {
  const r = room();
  const a = r.player("betty"), b = r.player("betty");
  assert.equal(b.state.char, null);
  r.say(b, { t: "pick", char: "gallo" });
  r.say(b, { t: "pick", char: "betty" });
  assert.deepEqual(last(a, "roster").players.map((p) => p.char), ["betty", "gallo"]);
  r.say(a, { t: "pick", char: "jmario" });
  r.say(b, { t: "pick", char: "betty" });
  assert.equal(b.state.char, "betty");
});

test("la quinta persona no cabe y no cuenta como jugador", () => {
  const r = room();
  const [a] = [r.player(), r.player(), r.player(), r.player()];
  const e = r.player();
  assert.deepEqual(e.inbox, [{ t: "full" }]);
  r.say(e, { t: "start", world: 1 });
  assert.equal(last(a, "start"), undefined);
});

test("solo el anfitrión manda, y solo pasan los campos conocidos", () => {
  const r = room();
  const a = r.player(), b = r.player();
  r.say(b, { t: "gp", phase: "champion" });
  assert.equal(last(a, "gp"), undefined);
  r.say(a, { t: "start", world: 2, roster: [], music: "m", grid: null, otro: 1 });
  assert.deepEqual(last(b, "start"), { t: "start", world: 2, roster: [], music: "m", grid: null });
  r.say(b, { t: "input", keys: { use: true } });
  assert.deepEqual(last(a, "input"), { t: "input", pid: 2, keys: { use: true } });
});

test("mandos: J1, J2 y el tercero comparte J1", () => {
  const r = room();
  const game = r.join({ role: "game" });
  const pads = [1, 2, 3].map(() => r.join({ role: "pad" }));
  assert.deepEqual(pads.map((p) => p.state.slot), [1, 2, 1]);
  r.say(pads[1], { t: "btn", b: "A", p: 1 });
  assert.deepEqual(last(game, "btn"), { t: "btn", b: "A", p: 1, slot: 2 });
  r.leave(pads[1]);
  assert.equal(last(game, "presence").count, 2);
});

test("la basura se descarta", () => {
  for (const raw of ["null", "5", '"x"', "{", ""]) assert.equal(relay.parseMessage(raw), null);
  const r = room();
  const a = r.join({ role: "player", name: 5, char: {} });
  assert.deepEqual([a.state.name, a.state.char], ["", null]);
  r.say(a, { t: "constructor" });
  assert.equal(relay.roomName("  "), "default");
  assert.equal(relay.roomName("x".repeat(50)).length, 32);
});
