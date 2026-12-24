// =============================================================================
//  Carlos Mario 64 — Reglas de una sala del relay (sin sockets)
//  -----------------------------------------------------------
//  Lo usan control-server.js (Node) y worker.js (Cloudflare): cada uno aporta sus
//  sockets y aquí viven TODAS las reglas: quién es J1/J2, quién es anfitrión, qué
//  personaje está libre, qué campos se reenvían y a quién.
//
//  Un "miembro" es { state, save(state), send(obj) }. `state` son datos planos
//  ({} hasta que saluda): en Cloudflare se guardan con el socket, porque la sala
//  puede dormirse entre mensajes. No se conserva nada más entre llamadas.
// =============================================================================

const MAX_PLAYERS = 4;
const MAX_NAME = 24;
const MAX_ROOM = 32;

const OTHER_SIDE = { pad: "game", game: "pad" };

// Mensajes que solo el anfitrión puede mandar, con los campos que se reenvían.
const HOST_MESSAGES = {
  start: ["seed", "world", "cup", "roster", "music"],
  gp: ["phase", "points", "raceNum", "totalRaces"],
  state: ["s"],
};

// Sin sala válida van todos a "default" (compatibilidad hacia atrás).
function roomName(raw) {
  return (typeof raw === "string" && raw.trim().slice(0, MAX_ROOM)) || "default";
}

// Texto recibido -> mensaje, o null si no es un objeto JSON.
function parseMessage(raw) {
  try {
    const msg = JSON.parse(raw);
    return msg && typeof msg === "object" ? msg : null;
  } catch (_) {
    return null;
  }
}

const withRole = (members, role) => members.filter((m) => m.state.role === role);
const players = (members) =>
  withRole(members, "player").sort((a, b) => a.state.pid - b.state.pid);

// Anfitrión = quien lleva más tiempo en la sala. No vale el menor pid: los pid se
// reutilizan, y quien entrara en el hueco del 1 le quitaría la carrera al que la
// está simulando.
function hostOf(members) {
  return withRole(members, "player")
    .reduce((host, m) => (!host || m.state.turn < host.state.turn ? m : host), null);
}

function sendAll(targets, msg, except) {
  for (const m of targets) if (m !== except) m.send(msg);
}

function presence(members, role) {
  return { t: "presence", role, count: withRole(members, role).length };
}

function sendRoster(members, extra) {
  const host = hostOf(members);
  const list = players(members);
  sendAll(list, {
    t: "roster",
    players: list.map((m) => ({
      pid: m.state.pid, name: m.state.name || null, char: m.state.char || null, host: m === host,
    })),
    ...extra,
  });
}

// El personaje pedido, o null si no es válido o ya lo tiene otro jugador.
function freeChar(others, id) {
  if (typeof id !== "string" || !id) return null;
  return others.some((m) => m.state.char === id) ? null : id;
}

function hello(members, me, msg) {
  const others = members.filter((m) => m !== me);

  if (msg.role === "player") {
    const mates = players(others);
    const used = new Set(mates.map((m) => m.state.pid));
    let pid = 1;
    while (used.has(pid)) pid++;
    if (pid > MAX_PLAYERS) { me.send({ t: "full" }); return; }
    me.save({
      role: "player", pid,
      turn: Math.max(0, ...mates.map((m) => m.state.turn)) + 1,
      name: typeof msg.name === "string" ? msg.name.slice(0, MAX_NAME) : "",
      char: freeChar(mates, msg.char),
    });
    me.send({ t: "welcome", pid, host: hostOf(members) === me });
    sendRoster(members);
    return;
  }

  const role = msg.role === "game" ? "game" : "pad";
  if (role === "pad") {
    // El primer celular libre es J1, el segundo J2; un 3º comparte J1.
    const used = new Set(withRole(others, "pad").map((m) => m.state.slot));
    const slot = used.has(1) && !used.has(2) ? 2 : 1;
    me.save({ role, slot });
    me.send({ t: "slot", slot });
  } else {
    me.save({ role });
  }
  // Cada lado se entera de cuántos hay en el otro.
  me.send(presence(members, OTHER_SIDE[role]));
  sendAll(withRole(members, OTHER_SIDE[role]), presence(members, role));
}

// `me` (que está en members) mandó `msg`.
function receive(members, me, msg) {
  const isPlayer = me.state.role === "player";

  if (Object.hasOwn(HOST_MESSAGES, msg.t)) {
    if (!isPlayer || hostOf(members) !== me) return;
    const out = { t: msg.t };
    for (const field of HOST_MESSAGES[msg.t]) out[field] = msg[field];
    sendAll(players(members), out, me);
    return;
  }

  switch (msg.t) {
    case "hello":
      hello(members, me, msg);
      break;

    case "pick": {
      if (!isPlayer) return;
      const next = { ...me.state };
      if (typeof msg.name === "string") next.name = msg.name.slice(0, MAX_NAME);
      // Si otro lo cogió antes se queda como estaba; el roster se lo confirma.
      next.char = freeChar(players(members).filter((m) => m !== me), msg.char) || next.char;
      me.save(next);
      sendRoster(members);
      break;
    }

    case "input": {       // del invitado, solo al anfitrión
      if (!isPlayer) return;
      const host = hostOf(members);
      if (host !== me) host.send({ t: "input", pid: me.state.pid, keys: msg.keys });
      break;
    }

    case "btn":           // del celular a los juegos de su sala, con su número de jugador
      if (me.state.role === "game") return;
      sendAll(withRole(members, "game"), { t: "btn", b: msg.b, p: msg.p, slot: me.state.slot || 1 });
      break;

    case "ping":
      me.send({ t: "pong" });
      break;
  }
}

// `me` se fue (esté todavía en members o no).
function leave(members, me) {
  const { role } = me.state;
  const rest = members.filter((m) => m !== me);
  if (role === "player") {
    sendRoster(rest, { hostLeft: hostOf([...rest, me]) === me });
  } else if (role) {
    sendAll(withRole(rest, OTHER_SIDE[role]), presence(rest, role));
  }
}

module.exports = { roomName, parseMessage, receive, leave };
