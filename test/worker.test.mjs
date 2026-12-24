// worker.js corre en Cloudflare; aquí se prueba con un Durable Object de mentira.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const url = (f) => new URL("../" + f, import.meta.url);
const source = fs.readFileSync(url("worker.js"), "utf8")
  .replace(/import \{ DurableObject \} from "cloudflare:workers";/,
    "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
  .replace('"./relay-room.js"', JSON.stringify(url("relay-room.js").href));
const { RelayRoom } = await import("data:text/javascript," + encodeURIComponent(source));

function socket() {
  let state = null;
  return {
    inbox: [],
    send(text) { this.inbox.push(JSON.parse(text)); },
    serializeAttachment(s) { state = structuredClone(s); },
    deserializeAttachment() { return state; },
    close() {},
  };
}

test("el Durable Object aplica las mismas reglas de sala y aguanta basura", async () => {
  const sockets = [];
  const room = new RelayRoom({ getWebSockets: () => sockets }, {});
  const join = async (char) => {
    const ws = socket();
    sockets.push(ws);
    await room.webSocketMessage(ws, JSON.stringify({ t: "hello", role: "player", name: 5, char }));
    return ws;
  };
  const a = await join("betty"), b = await join("betty");
  for (const junk of ["null", "{", "7"]) await room.webSocketMessage(a, junk);
  const roster = () => b.inbox.filter((m) => m.t === "roster").pop();
  assert.deepEqual(roster().players.map((p) => [p.pid, p.char, p.host]), [[1, "betty", true], [2, null, false]]);

  // Al irse, Cloudflare puede avisar dos veces y seguir listando el socket.
  await room.webSocketClose(a, 1000, "", true);
  await room.webSocketError(a);
  assert.equal(b.inbox.filter((m) => m.hostLeft).length, 1);
  assert.deepEqual(roster().players.map((p) => [p.pid, p.host]), [[2, true]]);
});
