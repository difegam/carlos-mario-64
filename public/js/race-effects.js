// =============================================================================
//  EFECTOS DE LA CARRERA: quién oye y ve cada cosa
//  -----------------------------------------------------------
//  La simulación solo cuenta qué pasó. Esta tabla dice a quién va dirigido y qué
//  suena o se pinta, igual para local, pantalla dividida, anfitrión e invitado.
//
//  Evento: { k, who?, … }. `who` (índice o lista de índices de jugador) es el
//  público: solo lo perciben las pantallas que muestran a uno de ellos. Sin `who`
//  lo percibe todo el mundo.
//
//  Para un efecto nuevo: añade una entrada aquí y emítelo en race-sim.js. Los
//  invitados online lo reciben sin hacer nada más.
// =============================================================================

const RACE_EFFECTS = {
  pickup:    (out, ev) => { out.sound("item"); out.banner(...powerBanner("", ev.power)); },
  use:       (out, ev) => { out.sound(POWERS.find((p) => p.id === ev.power).sound); },
  shot:      (out, ev) => { out.sound(ev.sound); },
  jump:      (out) => { out.sound("power"); },
  derrape:   (out) => { out.sound("power"); },
  hit:       (out) => { out.sound("bump"); },
  rivalHit:  (out) => { out.sound("bump"); },
  bump:      (out) => { out.sound("bump"); out.sound("crash"); },
  ink:       (out, ev) => { out.ink(ev.ms); },
  lightning: (out) => {
    out.flash(); out.sound("thunder"); out.sound("rempalago");
    out.banner("⚡ ¡REMPÁLAGO!", "#f1c40f");
  },
  salida:    (out) => { out.sound("power"); out.banner("🚦 ¡SALIDA PERFECTA!", "#27e23a"); },
  rebufo:    (out) => { out.sound("power"); out.banner("💨 ¡REBUFO!", "#74d7ff"); },
  retencion: (out) => { out.sound("bump"); out.banner("🧾 ¡RETENCIÓN EN LA FUENTE!", "#d63031"); },
  finish:    (out, ev) => { out.message("¡META!", ev.who, 1200); },
};

function powerBanner(prefix, id) {
  const p = POWERS.find((x) => x.id === id);
  return [`${prefix || p.emoji} ${p.name}`, p.color];
}

class RaceEffects {
  // out: { sound(nombre), banner(texto, color), flash(), ink(ms), message(texto, who, ms) }
  // viewers: índices de los jugadores que se ven en ESTA pantalla.
  // role: null en local; "host" o "guest" en red.
  constructor(out, viewers, role = null) {
    this.out = out;
    this.viewers = viewers;
    this.role = role;
    this._outbox = [];
  }

  // Lo que contó la simulación de esta máquina.
  emit(events) {
    for (const ev of events) {
      this._perform(ev);
      if (this.role === "host") this._outbox.push(ev);
    }
  }

  // Anfitrión: lo pendiente de mandar. Llamar SOLO cuando el envío va a salir: lo
  // que se entrega aquí no se repite.
  takeOutbox() {
    const events = this._outbox;
    this._outbox = [];
    return events;
  }

  // Invitado: lo que mandó el anfitrión, menos lo que su predicción ya contó.
  receive(events) {
    for (const ev of events) {
      if ((ev.k === "jump" || ev.k === "derrape") && this._sees(ev)) continue;
      this._perform(ev);
    }
  }

  _sees(ev) {
    return ev.who === undefined || [].concat(ev.who).some((i) => this.viewers.includes(i));
  }

  _perform(ev) {
    // En red, el cartel de quién lanzó qué lo ven todos (en local estorba).
    if (ev.k === "use" && this.role && ev.power !== "rayo") this.out.banner(...powerBanner("💥", ev.power));
    if (this._sees(ev)) RACE_EFFECTS[ev.k](this.out, ev);
  }
}
