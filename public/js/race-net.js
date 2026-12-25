// =============================================================================
//  LA CARRERA EN RED (sin sockets ni pantalla)
//  -----------------------------------------------------------
//  El anfitrión corre la RaceSim de verdad y manda fotos: snapshotOf(sim).
//  El invitado tiene su propia RaceSim, pero en vez de avanzarla con step() la
//  mueve RaceReplica: los demás corredores se reproducen desde las fotos y su
//  propio kart se predice al instante. El resto del juego (race.js) dibuja la
//  RaceSim igual en los dos casos.
// =============================================================================

const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

// Foto compacta del estado. Los valores por defecto se OMITEN: menos bytes =
// menos cola en la red del celular.
//   r  por corredor: [x, y, z, yaw, roll, escala, progreso, orden de llegada?]
//   p  por jugador: vuelta, posición y modificadores (para su predicción)
//   fx cosas en pista: [x, y, z, icono]
//   it cajas recogidas, un bit por caja
function snapshotOf(sim) {
  const r = sim.racers.map(({ pose, progress, finished, finishOrder }) => {
    const row = [r2(pose.x), r2(pose.y), r2(pose.z), r3(pose.yaw), r3(pose.roll), r2(pose.scale), r3(progress)];
    // Con el ORDEN de llegada el invitado congela el puesto, en vez de seguir
    // ordenándolo por un progreso que crece mientras el carro sigue rodando.
    if (finished) row.push(finishOrder);
    return row;
  });
  const p = sim.players.map((P) => {
    const o = { u: r3(P.u), lat: r2(P.lateral), l: P.laps };
    if (P.heldPower) o.h = P.heldPower.id;
    if (P.boost > 0) o.bo = r2(P.boost);
    if (P.star > 0) o.st = r2(P.star);
    if (P.slow > 0) o.sl = r2(P.slow);
    if (P.shrink > 0) o.sh = r2(P.shrink);
    if (P.spin > 0) o.sp = r2(P.spin);
    if (P.draft > 0) o.dr = r2(P.draft);
    if (P.drift) o.dv = [P.drift.dir, r2(P.drift.t)];
    if (P.reten) o.rt = Math.max(0.01, r2(P.reten.dur - P.reten.t));
    return o;
  });
  const fx = sim.things().map((t) => [r2(t.x), r2(t.y), r2(t.z), t.icon]);
  const it = sim.items.reduce((bits, item, i) => (item.active ? bits : bits | (1 << i)), 0);
  return { t: r2(sim.raceTime), ph: sim.phase, lt: sim.lights, r, p, fx, it };
}

class RaceReplica {
  // sim: la RaceSim del invitado. localIndex: cuál de sus jugadores es el suyo.
  constructor(sim, localIndex) {
    this.sim = sim;
    this.own = sim.players[localIndex];
    this.buffer = [];          // [{ at: hora de llegada (ms), s: foto }]
    this.ghosts = [];          // proyectiles y trampas del anfitrión
    sim.things = () => this.ghosts;
  }

  receive(s, now) {
    const buf = this.buffer;
    buf.push({ at: now, s });
    // ~0,6 s de historia (sobra para reproducir), pero siempre al menos 2 fotos
    // para poder interpolar.
    while (buf.length > 2 && now - buf[0].at > 600) buf.shift();
    if (buf.length > 24) buf.shift();     // tope duro de seguridad
  }

  // El anfitrión avisa de un golpe: si es a MI kart, aplico el frenazo ya, sin
  // esperar a la foto, para no seguir de largo y saltar atrás al reconciliar.
  hit(who, spin) {
    if (who === this.own.index) this.sim.applyHit(this.own, spin);
  }

  step(dt, now, input) {
    if (!this.buffer.length) return;
    const { sim, own } = this;
    const latest = this.buffer[this.buffer.length - 1].s;   // último estado autoritativo
    const mine = latest.p[own.index];
    sim.phase = latest.ph;
    sim.lights = latest.lt;
    sim.raceTime = latest.t;
    sim.items.forEach((item, i) => { item.active = !(latest.it & (1 << i)); });

    // En la intro y tras la meta manda el anfitrión; en carrera predigo mi kart.
    const predicting = sim.racing && latest.r[own.index].length <= 7;
    this._playBack(latest, now, predicting);
    latest.p.forEach((pm, i) => {
      const P = sim.players[i];
      P.laps = pm.l;
      P.heldPower = POWERS.find((p) => p.id === pm.h) || null;
      if (P === own && predicting) return;   // su derrape lo predice él
      P.draft = pm.dr || 0;
      P.drift = pm.dv ? { dir: pm.dv[0], t: pm.dv[1] } : null;
    });

    this._applyMods(mine);
    if (predicting) {
      sim.predict(own, input, dt);
      this._reconcile(mine, dt);           // corrige deriva (choques, ítems)
      sim.place(own);
    } else {
      own.u = mine.u; own.lateral = mine.lat;
      own.pos = sim.track.frame(own.u);    // la cámara sigue mirando hacia la pista
      own.speed = sim.racing ? MAX_SPEED * 0.72 : 0;   // crucero tras la meta (motor y ruedas)
    }
  }

  // Los demás corredores se pintan como estaban hace DELAY ms, interpolando SIEMPRE
  // entre dos fotos reales. Así van a velocidad constante aunque la red llegue
  // irregular: una foto perdida baja el detalle, no frena la escena.
  _playBack(latest, now, predicting) {
    const DELAY = 100;                  // ms (≈2-3 fotos); invisible en rivales
    const buf = this.buffer, newest = buf[buf.length - 1];
    // sin datos nuevos se queda en la última (no extrapola)
    const at = Math.min(newest.at, Math.max(buf[0].at, now - DELAY));
    let lo = buf[0], hi = newest;
    for (let k = 0; k < buf.length - 1; k++) {
      if (buf[k].at <= at && buf[k + 1].at >= at) { lo = buf[k]; hi = buf[k + 1]; break; }
    }
    const alpha = Math.max(0, Math.min(1, (at - lo.at) / Math.max(1, hi.at - lo.at)));
    const lerp = (x, y) => x + (y - x) * alpha;

    this.sim.updateVendedoresCruce(lerp(lo.s.t, hi.s.t));
    this.sim.racers.forEach((r, i) => {
      // El puesto va con el dato MÁS NUEVO, aunque el carro se dibuje con retardo.
      const row = latest.r[i];
      r.finished = row.length > 7;
      r.finishOrder = row[7] || 0;
      if (r === this.own && predicting) return;
      r.speed = this.sim.racing ? MAX_SPEED : 0;   // solo para que giren las ruedas
      r.progress = row[6];
      const a = lo.s.r[i], b = hi.s.r[i];
      r.pose = {
        x: lerp(a[0], b[0]), y: lerp(a[1], b[1]), z: lerp(a[2], b[2]),
        yaw: lerpAngle(a[3], b[3], alpha), roll: lerp(a[4], b[4]), scale: lerp(a[5], b[5]),
      };
      r.xz = { x: r.pose.x, z: r.pose.z };
    });

    // Los proyectiles acompañan a los corredores: mismo par de fotos.
    const from = lo.s.fx, to = hi.s.fx;
    const same = from.length === to.length;
    this.ghosts = to.map((d, i) => {
      const e = same ? from[i] : d;
      return { x: lerp(e[0], d[0]), y: lerp(e[1], d[1]), z: lerp(e[2], d[2]), icon: d[3], rot: 0 };
    });
  }

  // Los modificadores los decide el anfitrión; la predicción los respeta.
  _applyMods(pm) {
    const P = this.own;
    P.boost = pm.bo || 0; P.star = pm.st || 0; P.slow = pm.sl || 0; P.shrink = pm.sh || 0;
    P.spin = pm.sp || 0;
    P.draft = pm.dr || 0;   // la carga del rebufo solo la calcula el anfitrión
    P.reten = pm.rt ? { t: 0, dur: pm.rt + 1 } : null;   // lo suelta la foto, no el reloj local
  }

  // Acerca el kart predicho a la posición del anfitrión. Tras un choque o un ítem
  // converge en unos frames, sin saltos bruscos.
  _reconcile(pm, dt) {
    const P = this.own;
    const k = Math.min(1, dt * 5);                        // ~0.2 s de acercamiento suave
    let du = pm.u - P.u;
    if (du > 0.5) du -= 1; else if (du < -0.5) du += 1;   // vuelta (camino corto)
    // ZONA MUERTA: bajo este umbral la diferencia es solo el retraso normal de la
    // red. Corregirla produce TIRONES, así que manda la predicción local.
    // (No re-normalizamos u a [0,1): la parrilla está en u negativa, tras la meta.)
    const adu = Math.abs(du);
    if (adu > 0.25) P.u += du;                 // desync enorme: iguala ya
    else if (adu > 0.05) P.u += du * k;        // desfase real (golpe/ítem)
    const dlat = pm.lat - P.lateral;
    const adl = Math.abs(dlat);
    if (adl > 8) P.lateral += dlat;            // empujón lateral enorme: iguala
    else if (adl > 3) P.lateral += dlat * k;   // empujón lateral fuerte: suave
  }
}

// Interpolación angular por el camino más corto.
function lerpAngle(a, b, k) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
}
