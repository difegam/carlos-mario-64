// =============================================================================
//  LA CARRERA, sin pantalla ni sonido
//  -----------------------------------------------------------
//  Todas las reglas: parrilla, manejo, rivales, vueltas, cajas, poderes,
//  proyectiles, retenes y choques. No toca el DOM, WebGL ni el audio, así que
//  corre igual en el navegador que en Node (ver test/).
//
//    const sim = new RaceSim({ track, players: [personaje], grid, random });
//    sim.step(dt, [{ accel, brake, left, right, use }]);   // un input por jugador
//    sim.takeEvents();                                     // qué acaba de pasar
//    sim.run();                        // contrarreloj: la vuelta para el fantasma
//
//  race.js dibuja lo que hay aquí; race-effects.js decide quién oye y ve cada
//  evento; race-net.js lo manda a los invitados.
//
//  Corredor (humano o rival): u = fracción de vuelta, lateral = desvío del centro,
//  laps = vueltas COMPLETADAS, progress = lo recorrido (para ordenar), y los
//  segundos que le quedan de boost, star, slow, shrink y spin.
// =============================================================================

const MAX_SPEED = 85;        // unidades/seg
const ACCEL = 55;
const BRAKE = 95;
const STEER = 16;            // desplazamiento lateral por seg a velocidad máxima
const CENTRIFUGAL = 28;      // deriva muy leve hacia afuera (no "guía" el carro; el volante manda)
const WALL_MARGIN = 1.2;     // cuánto puede salirse el kart del asfalto antes de tocar la valla
const WALL_DRAG = 0.9;       // frenado (por segundo) al rozar la valla
const FIELD_SIZE = 8;        // corredores en pista SIEMPRE (jugadores + rivales), pase lo que pase

// Duración (s) de la intro: toma frontal -> toma trasera -> cada luz del semáforo
const INTRO_FRONT = 2.0;
const INTRO_BACK = 1.6;
const LIGHT_STEP = 1.0;

// Un retén corta la carrera: el primero de cada jugador deja oír al policía; los
// demás son un frenazo. Se avisa RETEN_WARN unidades antes (~1,6 s a tope).
const RETEN_FIRST = 3.2, RETEN_AGAIN = 1.0;   // segundos
const RETEN_WARN = 140;
// Turbo de salida: pisar el acelerador justo en verde. [antes de (s), turbo (s)]
const SALIDA = [[0.3, 1.2], [0.5, 0.6]];
// Rebufo: seguir de cerca a otro kart DRAFT_TIME s da un turbo corto.
const DRAFT_TIME = 1.5, DRAFT_BOOST = 1.2;   // segundos
const DRAFT_GAP = [3, 26];                   // distancia por delante, unidades
const DRAFT_WIDTH = 3.5;                     // desvío lateral máximo
// Derrape: B hundido y girando. No pierde velocidad sin gas y da un turbo corto
// al llegar a cada marca. [segundos derrapando, turbo (s)]
const DERRAPES = [[1, 0.4], [3, 0.8]];
const DRIFT_MIN_SPEED = MAX_SPEED * 0.5;
const RETEN_SPOTS = [
  { u: 0.22, lateral: 0 },
  { u: 0.40, lateral: -9 },
  { u: 0.58, lateral: 9 },
  { u: 0.76, lateral: 0 },
  { u: 0.90, lateral: -7 },
];
// Filas de 3 cajas en varios tramos de la pista (como en Mario Kart)
const ITEM_ROWS = [0.12, 0.28, 0.44, 0.60, 0.76, 0.92];
const ITEM_LANES = [-10, 0, 10];

const GHOST_STEP = 0.1;      // contrarreloj: segundos entre poses grabadas

const NO_INPUT = { accel: false, brake: false, left: false, right: false, use: false };

class RaceSim {
  // track: createTrack(i). players: personajes de los humanos. grid: ids de
  // delante hacia atrás (null = humanos delante). random: como Math.random.
  // timeTrial: el primer jugador corre solo, sin cajas, y se graba su recorrido.
  constructor({ track, players, grid = null, laps = 3, random = Math.random, timeTrial = false }) {
    this.track = track;
    this.random = random;
    this.timeTrial = timeTrial;
    this._samples = [];         // [x, y, z, yaw, roll] cada GHOST_STEP
    this.totalLaps = laps;
    this.raceTime = 0;
    this.phase = "introFront";  // introFront -> introBack -> lights -> racing -> finished
    this.phaseTime = 0;
    this.lights = 0;            // semáforo: 0 nada, 1 rojo, 2 rojo+amarillo, 3 verde
    this.projectiles = [];
    this.bananas = [];
    this._events = [];
    this._contacts = new Set(); // pares de corredores en contacto (anti-rebote)
    this._finishSeq = 0;        // contador de orden de llegada (humanos y rivales)
    this._aggroTimer = 2.0;

    this._buildRacers(players, grid);
    this.retenes = RETEN_SPOTS.map((s) => ({ ...s, ...this._at(s.u, s.lateral) }));
    const cruce = track.world.features?.cruceVendedores;
    this.vendedoresCruce = (cruce?.vendedores ?? []).map((v) => ({
      ...v, u: cruce.u + v.separacion / track.length,
    }));
    this.updateVendedoresCruce();
    this._contactosCruce = new Set();
    this.items = [];
    for (const u of timeTrial ? [] : ITEM_ROWS) {
      for (const lateral of ITEM_LANES) {
        this.items.push({ ...this._at(u, lateral), active: true, respawn: 0 });
      }
    }
    this._place();
  }

  // ---------------- Lo que se puede preguntar ----------------
  get racing() { return this.phase === "racing" || this.phase === "finished"; }

  // ¿cruzaron ya TODOS los humanos?
  get over() { return this.players.every((P) => P.finished); }

  // Corredores del 1º al último.
  standings() {
    return this.racers
      .map((r) => ({ r, rank: this._rankOf(r) }))
      .sort((a, b) => b.rank - a.rank)
      .map((e) => e.r);
  }

  // Lo que vuela o está tirado en la pista: { x, y, z, icon, rot }
  things() {
    return this.projectiles.concat(this.bananas);
  }

  // La vuelta terminada en contrarreloj, lista para guardar; null antes de la meta.
  run() {
    const P = this.players[0];
    if (!this.timeTrial || !P.finished) return null;
    return {
      time: this.raceTime, character: P.character.id, length: this.track.length,
      samples: this._samples,
    };
  }

  // Eventos desde la última llamada (los tipos están en race-effects.js).
  takeEvents() {
    const events = this._events;
    this._events = [];
    return events;
  }

  // ---------------- Avanzar ----------------
  step(dt, inputs) {
    this.phaseTime += dt;
    if (!this.racing) {
      this.players.forEach((P, i) => { P.accelHeld = Boolean(inputs[i]?.accel); });
      this._stepIntro();
      this._place();
      return;
    }

    if (this.phase !== "finished") this.raceTime += dt;

    this.players.forEach((P, i) => {
      const input = inputs[i] || NO_INPUT;
      if (P.finished) {
        this._coast(P, dt);   // tras la meta sigue rodando
      } else {
        this._salida(P, input);
        const dispara = this._botonB(P, input);
        this._drive(P, input, dt);
        this._countLap(P);
        if (dispara) this._usePower(P);
      }
      this._tickPlayer(P, dt);
    });
    this._stepRivals(dt);
    if (this.phase !== "finished") this._stepAggression(dt);

    this._place();
    // Desde aquí se comparan posiciones: van las de este paso.
    this._stepRebufo(dt);
    this._stepRetenes();
    this._stepVendedoresCruce();
    this._stepItems(dt);
    this._stepProjectiles(dt);
    this._stepBananas(dt);
    this._stepCollisions();
    if (this.timeTrial) this._record();
  }

  // El tiempo se detiene en la meta, así que la grabación también.
  _record() {
    const { x, y, z, yaw, roll } = this.players[0].pose;
    const round = (n) => Math.round(n * 1000) / 1000;
    while (this.raceTime >= this._samples.length * GHOST_STEP) {
      this._samples.push([x, y, z, yaw, roll].map(round));
    }
  }

  // Un paso SOLO del propio kart: la predicción del invitado online. No cuenta
  // vueltas ni usa poderes, eso lo decide el anfitrión.
  predict(P, input, dt) {
    this._botonB(P, input);
    this._drive(P, input, dt);
    if (P.u >= 1) { P.u -= 1; P.lastU = P.u; }
    this._tickPlayer(P, dt);
  }

  // El golpe que recibe un jugador. Anfitrión e invitado (en su predicción) deben
  // aplicar EXACTAMENTE lo mismo, o el carro del invitado salta al reconciliar.
  applyHit(P, spin) {
    if (P.star > 0) return false;
    P.speed *= 0.3;
    P.shake = Math.max(P.shake, 0.35);
    P.spin = Math.max(P.spin, spin);
    return true;
  }

  // Fija dónde y cómo se ve un corredor a partir de u/lateral.
  place(r) {
    // TOPE DURO: nadie pasa la valla, pase lo que pase (choques, centrífuga…).
    const WALL = this.track.half + WALL_MARGIN;
    r.lateral = Math.max(-WALL, Math.min(WALL, r.lateral));
    const { f, x, y, z } = this.track.point(r.u, r.lateral);
    r.pos = f;
    r.xz = { x, z };
    r.progress = r.laps + r.u;
    // destello de la superestrella (invencible) o encogido por rempálago
    const flash = r.star > 0 ? 1 + Math.abs(Math.sin(this.raceTime * 20)) * 0.12 : 1;
    r.pose = {
      x, y: y + airHeight(r.air), z,
      // trompo al recibir un impacto + giro del volante para que se sienta carro
      yaw: Math.atan2(f.tangent.x, f.tangent.z) + r.steerYaw + (r.spin > 0 ? r.spinAngle : 0),
      roll: r.heading,        // banqueo hacia el lado del giro
      scale: r.shrink > 0 ? flash * 0.5 : flash,
    };
  }

  _place() { for (const r of this.racers) this.place(r); }

  // ---------------- Montaje ----------------
  _at(u, lateral) {
    const { x, y, z } = this.track.point(u, lateral);
    return { x, y, z };
  }

  _buildRacers(players, grid) {
    const playerIds = players.map((c) => c.id);
    const others = CHARACTERS.filter((c) => !playerIds.includes(c.id));
    // quien no venga en la parrilla (p.ej. acaba de entrar a la sala) sale detrás
    const order = [...new Set([...(grid || []), ...playerIds, ...others.map((c) => c.id)])];

    const racer = (character, i) => {
      // sale de a 2 por fila, escalonados detrás de la meta
      const place = order.indexOf(character.id);
      const u = -(4 + Math.floor(place / 2) * 9) / this.track.length;
      return {
        character, index: i, isPlayer: i < players.length,
        u, lastU: u, lateral: place % 2 === 0 ? -5.5 : 5.5, laps: 0, progress: 0,
        speed: 0, heading: 0, steerYaw: 0, wheelSteer: 0, air: null,
        heldPower: null, boost: 0, star: 0, slow: 0, shrink: 0, spin: 0, spinAngle: 0,
        shake: 0, reten: null, retenCd: 0, retenCount: 0, useHeld: false, draft: 0, drift: null, powerPress: false,
        finished: false, finishOrder: 0, pos: null, xz: null, pose: null,
      };
    };

    this.players = players.map(racer);
    // Los rivales completan la parrilla hasta FIELD_SIZE corredores en total.
    const field = this.timeTrial ? players.length : FIELD_SIZE;
    this.rivals = others.slice(0, Math.max(0, field - players.length)).map((c, i) => ({
      ...racer(c, players.length + i),
      skill: 1.1 + this.random() * 0.22,   // todos más rápidos que el jugador; la carrera es dura
      phase: this.random() * Math.PI * 2,
      wobble: this.random() * Math.PI * 2,
      bumpTimer: 0, useTimer: 0,
    }));
    this.racers = this.players.concat(this.rivals);
  }

  _emit(k, data) { this._events.push({ k, ...data }); }

  // Los que cruzaron la meta van por orden de llegada; los demás, por distancia.
  _rankOf(r) {
    return r.finished ? this.totalLaps + 1 - r.finishOrder * 0.0001 : r.progress;
  }

  // ---------------- Intro ----------------
  _stepIntro() {
    const go = (phase) => { this.phase = phase; this.phaseTime = 0; };
    if (this.phase === "introFront") {
      if (this.phaseTime >= INTRO_FRONT) go("introBack");
    } else if (this.phase === "introBack") {
      if (this.phaseTime >= INTRO_BACK) go("lights");
    } else {
      this.lights = Math.min(3, Math.floor(this.phaseTime / LIGHT_STEP) + 1);
      if (this.lights === 3) this.phase = "racing";
    }
  }

  // ---------------- Jugadores ----------------
  _drive(P, input, dt) {
    // RETÉN DE LA PATRIA: quieto mientras habla el policía.
    if (P.reten) {
      P.reten.t += dt;
      P.speed = 0;
      P.drift = null;
      if (P.reten.t >= P.reten.dur) {
        P.reten = null;
        P.retenCd = 4.0;   // no vuelve a caer en el mismo retén al arrancar
      }
      return;
    }
    if (P.retenCd > 0) P.retenCd -= dt;

    let steer = 0;
    if (input.left) steer -= 1;
    if (input.right) steer += 1;
    this._derrape(P, input, steer, dt);   // antes de la velocidad: derrapando no frena

    const boosting = P.boost > 0 || P.star > 0;
    let maxSpeed = MAX_SPEED;
    if (boosting) maxSpeed = MAX_SPEED * 1.5;
    if (P.slow > 0) maxSpeed *= 0.5;   // rempálago / bandeja paisa de otro jugador

    if (boosting) P.speed += ACCEL * 1.6 * dt;
    else if (input.accel) P.speed += ACCEL * dt;
    else if (input.brake) P.speed -= BRAKE * dt;
    else if (!P.drift) P.speed -= ACCEL * 0.45 * dt;
    P.speed = Math.max(0, Math.min(maxSpeed, P.speed));

    const speedPct = P.speed / MAX_SPEED;
    // derrapando: el sentido queda fijo; girar hacia él cierra la curva y en
    // contra la abre
    const giro = P.drift ? P.drift.dir * 0.8 + steer * 0.5 : steer;
    P.lateral += giro * STEER * speedPct * dt;

    // fuerza centrífuga hacia afuera en las curvas (suave y escalada por dt,
    // para que el volante siempre domine y no te empuje a un lado solo)
    P.lateral += this._curveAt(P.u) * CENTRIFUGAL * speedPct * dt;

    // MURO SÓLIDO: el kart no se pasa de la pista; roza y frena contra la valla
    const LIMIT = this.track.half + WALL_MARGIN;
    if (P.lateral > LIMIT || P.lateral < -LIMIT) {
      P.lateral = Math.max(-LIMIT, Math.min(LIMIT, P.lateral));
      P.drift = null;
      if (P.speed > MAX_SPEED * 0.35) { P.speed *= Math.exp(-WALL_DRAG * dt); P.shake = Math.max(P.shake, 0.06); }
    }
    // inclinación del cuerpo (lean) hacia la curva, más marcada.
    // Nota: signo invertido para que el banqueo y el ángulo coincidan con el
    // sentido real del giro (izquierda = se angula a la izquierda en pantalla).
    P.heading += ((-steer * 0.5 * speedPct) - P.heading) * Math.min(1, dt * 8);
    // GIRO VISUAL (yaw): el kart se angula al volante, como un carro de verdad
    const targetYaw = P.drift ? -giro * 0.3 - P.drift.dir * 0.55
      : -steer * 0.58 * (0.35 + 0.65 * speedPct);
    P.steerYaw += (targetYaw - P.steerYaw) * Math.min(1, dt * 8);
    // ruedas delanteras giran con el volante
    P.wheelSteer += (-steer * 0.55 - P.wheelSteer) * Math.min(1, dt * 12);

    // RAMPAS-PANEL: un saltito, sin turbo ni aceleración extra
    if (P.air) {
      P.air.t += dt;
      if (P.air.t >= P.air.dur) {             // aterriza
        P.air = null;
        P.shake = Math.max(P.shake, 0.08);
      }
    }
    if (!P.air && this._crossesRamp(P, dt)) {
      P.air = jump(12, 42);                    // pequeño y visible (~1.7 de alto)
      this._emit("jump", { who: P.index });
    }
    P.lastU = P.u;
    P.u += (P.speed * dt) / this.track.length;
  }

  _puedeDerrapar(P, input) {
    return input.left !== input.right && !input.brake && !P.reten && P.spin <= 0
      && P.speed > DRIFT_MIN_SPEED;
  }

  // B: pulsado derecho usa el poder; mantenido y girando, derrapa. true = usar el
  // poder. Anfitrión e invitado la llaman igual, antes de _drive.
  _botonB(P, input) {
    const pulsa = input.use && !P.useHeld;
    P.useHeld = input.use;
    if (!input.use) { P.powerPress = false; return false; }
    if (!pulsa || !P.heldPower || this._puedeDerrapar(P, input)) return false;
    P.powerPress = true;   // esta pulsación ya se gastó: no empieza un derrape
    return true;
  }

  _derrape(P, input, steer, dt) {
    if (!input.use || input.brake || P.spin > 0 || P.speed <= DRIFT_MIN_SPEED) {
      P.drift = null;
      return;
    }
    if (!P.drift) {
      if (!P.powerPress && steer) P.drift = { dir: steer, t: 0 };
      return;
    }
    const antes = P.drift.t;
    P.drift.t += dt;
    DERRAPES.forEach(([marca, turbo], i) => {
      if (antes >= marca || P.drift.t < marca) return;
      P.boost = Math.max(P.boost, turbo);
      this._emit("derrape", { who: P.index, nivel: i + 1 });
    });
  }

  // Cuenta solo la primera pisada: quien ya venía acelerando tiene que soltar.
  _salida(P, input) {
    const pisa = input.accel && !P.accelHeld;
    P.accelHeld = input.accel;
    if (!pisa || P.salidaHecha || P.reten) return;
    P.salidaHecha = true;
    const turbo = SALIDA.find(([antes]) => this.raceTime < antes)?.[1];
    if (!turbo) return;
    P.boost = Math.max(P.boost, turbo);
    this._emit("salida", { who: P.index });
  }

  _countLap(P) {
    if (P.u < 1) return;
    P.u -= 1;
    P.laps += 1;
    if (P.laps < this.totalLaps) return;
    P.laps = this.totalLaps - 1;   // sigue rodando en su última vuelta
    P.finished = true;
    P.drift = null;
    P.finishOrder = ++this._finishSeq;
    if (this.over) this.phase = "finished";
    this._emit("finish", { who: P.index, order: this.standings().map((r) => r.character.id) });
  }

  // Tras cruzar la meta: el kart sigue en marcha (crucero) y se centra
  _coast(P, dt) {
    P.speed += (MAX_SPEED * 0.72 - P.speed) * Math.min(1, dt * 0.8);
    P.lateral += (0 - P.lateral) * Math.min(1, dt * 1.5);
    P.heading += (0 - P.heading) * Math.min(1, dt * 6);
    P.u += (P.speed * dt) / this.track.length;
    if (P.u >= 1) P.u -= 1;
  }

  _tickPlayer(P, dt) {
    for (const timer of ["boost", "star", "slow", "shrink"]) if (P[timer] > 0) P[timer] -= dt;
    if (P.spin > 0) { P.spin -= dt; P.spinAngle += dt * 16; }
    else P.spinAngle = 0;
    if (P.shake > 0) P.shake = Math.max(0, P.shake - dt * 3);
  }

  // Cuánto dobla la pista en u (con signo: hacia dónde empuja).
  _curveAt(u) {
    const f0 = this.track.frame(u);
    const f1 = this.track.frame(u + 0.004);
    return f1.tangent.clone().sub(f0.tangent).dot(f0.normal);
  }

  _crossesRamp(r, dt) {
    const ramps = this.track.world.features && this.track.world.features.ramps;
    if (!ramps || !(r.speed > MAX_SPEED * 0.3)) return false;
    const nextU = r.u + (r.speed * dt) / this.track.length;
    return ramps.some((ramp) => crossedU(r.lastU, nextU, ramp));
  }

  // Solo los jugadores cogen rebufo: los rivales ya corren más que ellos.
  _stepRebufo(dt) {
    for (const P of this.players) {
      const pega = !P.finished && !P.reten && P.spin <= 0 && P.boost <= 0
        && P.speed > MAX_SPEED * 0.6 && this.racers.some((r) => {
          if (r === P || Math.abs(r.lateral - P.lateral) > DRAFT_WIDTH) return false;
          const gap = (((r.u - P.u) % 1 + 1) % 1) * this.track.length;
          return gap > DRAFT_GAP[0] && gap < DRAFT_GAP[1];
        });
      // salirse un instante no la borra: se descarga al doble de velocidad
      P.draft = Math.max(0, P.draft + (pega ? dt : -2 * dt));
      if (P.draft < DRAFT_TIME) continue;
      P.draft = 0;
      P.boost = DRAFT_BOOST;
      this._emit("rebufo", { who: P.index });
    }
  }

  // ---------------- Rivales ----------------
  _stepRivals(dt) {
    // referencia de "goma elástica": el humano que va más adelante
    const playerProg = Math.max(...this.players.map((P) => P.laps + P.u));
    for (const r of this.rivals) {
      // velocidad objetivo = más alta que el jugador, pero frenando en curvas
      const curveSlow = Math.max(0.92, 1 - Math.abs(this._curveAt(r.u)) * 4);
      let target = MAX_SPEED * r.skill * curveSlow;

      // "goma elástica": el rival que va detrás del jugador acelera para
      // alcanzarlo; el que va muy adelante se modera. Carrera siempre peleada.
      const behind = playerProg - r.progress;
      target *= 1 + Math.max(-0.10, Math.min(0.40, behind * 0.9));
      if (r.bumpTimer > 0) { r.bumpTimer -= dt; target *= 0.45; }
      // efectos de poderes
      if (r.spin > 0)   { r.spin -= dt;   target *= 0.15; r.spinAngle += dt * 14; }
      if (r.slow > 0)   { r.slow -= dt;   target *= 0.5; }
      if (r.shrink > 0) { r.shrink -= dt; target *= 0.75; }
      if (r.boost > 0)  { r.boost -= dt;  target *= 1.45; }

      // acelera/frena hacia el objetivo (misma dinámica que el jugador)
      if (r.speed < target) r.speed = Math.min(target, r.speed + ACCEL * dt);
      else r.speed = Math.max(target, r.speed - BRAKE * 0.6 * dt);

      // salto pequeño en rampas-panel (cosmético para el rival)
      if (r.air) {
        r.air.t += dt;
        if (r.air.t >= r.air.dur) r.air = null;
      } else if (this._crossesRamp(r, dt)) {
        r.air = jump(10, 44);
      }
      r.lastU = r.u;

      // IA de línea: busca una trazada suave con leve vaivén
      r.wobble += dt * 0.7;
      const line = Math.sin(r.wobble + r.phase) * 4.5;
      r.lateral += (line - r.lateral) * Math.min(1, dt * 1.8);
      r.lateral = Math.max(-this.track.half + 2, Math.min(this.track.half - 2, r.lateral));
      // giro visual del rival hacia su trazada
      const yaw = Math.max(-0.4, Math.min(0.4, (line - r.lateral) * 0.1));
      r.steerYaw += (yaw - r.steerYaw) * Math.min(1, dt * 5);

      r.u += (r.speed * dt) / this.track.length;
      if (r.u >= 1) {
        r.u -= 1; r.laps += 1;
        if (!r.finished && r.laps >= this.totalLaps) {
          r.finished = true; r.finishOrder = ++this._finishSeq;
        }
      }
      r.progress = r.laps + r.u;

      // usa su poder cuando vence su temporizador
      if (r.heldPower) {
        r.useTimer -= dt;
        if (r.useTimer <= 0) this._usePower(r);
      }
    }
  }

  // Al que va de PRIMERO siempre le tiran durísimo: cada pocos segundos un
  // rival que va detrás del líder le lanza un caparazón teledirigido.
  _stepAggression(dt) {
    this._aggroTimer -= dt;
    if (this._aggroTimer > 0) return;
    this._aggroTimer = 1.8 + this.random() * 1.8;   // ataque al líder cada ~2-4s

    const leader = this.standings()[0];
    // Quien ya hizo un trompo no vuelve a atacar (spin queda bajo 0): cada golpe
    // que das a un rival te quita un atacante para el resto de la carrera.
    const shooters = this.rivals.filter(
      (r) => r !== leader && this._rankOf(r) < this._rankOf(leader) && !r.spin
    );
    if (!shooters.length) return;
    const shooter = shooters[(this.random() * shooters.length) | 0];
    const id = this.random() < 0.35 ? "azul" : "rojo";  // azul = castigo seguro al líder
    this._shoot(POWERS.find((p) => p.id === id), shooter, 0, leader);
  }

  // ---------------- Cajas y retenes ----------------
  _stepItems(dt) {
    for (const it of this.items) {
      if (!it.active) {
        it.respawn -= dt;
        if (it.respawn > 0) continue;
        it.active = true;
      }
      const taker = this.racers.find((r) => !r.heldPower && near(it, r.xz, 16));   // radio ~4
      if (!taker) continue;
      it.active = false; it.respawn = 4.5;
      this._givePower(taker);
    }
  }

  _givePower(r) {
    if (r.isPlayer) {
      r.heldPower = this._drawPower(r);
      this._emit("pickup", { who: r.index, power: r.heldPower.id });
      return;
    }
    const draw = POWERS.flatMap((p) => Array(p.rivalOdds).fill(p));
    r.heldPower = draw[(this.random() * draw.length) | 0];
    r.useTimer = 0.4 + this.random() * 1.2;   // lo usan rápido
  }

  // Sorteo de un jugador: entre las papeletas del primero y las del último, según
  // el puesto en que va.
  _drawPower(r) {
    const back = this.standings().indexOf(r) / (this.racers.length - 1);   // 0 = primero, 1 = último
    const weights = POWERS.map(({ odds: [first, last] }) => first + (last - first) * back);
    let ticket = this.random() * weights.reduce((a, b) => a + b);
    return POWERS.find((p, i) => (ticket -= weights[i]) < 0);
  }

  // Los policías solo retienen a humanos: te congelan en vez de darte un poder.
  _stepRetenes() {
    for (const P of this.players) {
      if (P.reten || P.finished || P.retenCd > 0) continue;
      if (!this.retenes.some((g) => near(g, P.xz, 20))) continue;   // radio ~4.5
      P.reten = { t: 0, dur: P.retenCount++ ? RETEN_AGAIN : RETEN_FIRST };
      P.speed = 0;
      P.boost = 0; P.star = 0;
    }
  }

  // ¿Va P derecho hacia un retén cercano? Si cambia de carril, deja de avisar.
  retenAhead(P) {
    if (P.reten || P.finished) return false;
    return this.retenes.some((g) => {
      const ahead = (((g.u - P.u) % 1 + 1) % 1) * this.track.length;
      if (ahead < P.retenCd * MAX_SPEED) return false;   // aún no puede pillarlo
      return ahead < RETEN_WARN && Math.abs(g.lateral - P.lateral) < 5.5;
    });
  }

  // ---------------- Poderes ----------------
  // r usa el poder que lleva. Qué hace cada uno está en POWERS (data.js).
  _usePower(r) {
    const p = r.heldPower;
    if (!p) return;
    r.heldPower = null;
    if (r.isPlayer) this._emit("use", { who: r.index, power: p.id });

    if (p.boost) {
      r.boost = Math.max(r.boost, p.boost);
      if (r.isPlayer) r.speed = Math.max(r.speed, MAX_SPEED * 1.15);
    }
    if (p.star) { r.star = p.star; r.boost = Math.max(r.boost, p.star); }
    if (p.trap) this._dropTrap(p, r);
    if (p.ink) this._castInk(r);
    if (p.lightning) this._castLightning(r);
    if (p.retencion) this._castRetencion(r);
    if (p.shot) {
      const spread = (r.isPlayer && p.shot.spread) || [0];
      for (const offset of spread) this._shoot(p, r, offset, this._aim(p.shot.aim, r));
    }
  }

  // Encoge y ralentiza a todos menos al lanzador
  _castLightning(caster) {
    for (const r of this.racers) {
      if (r === caster) continue;
      if (r.isPlayer) {
        r.speed *= 0.5; r.boost = 0;
        r.slow = Math.max(r.slow, 3.0); r.shrink = Math.max(r.shrink, 6.0);
      } else {
        r.shrink = 6.0; r.slow = Math.max(r.slow, 4.0);
      }
    }
    this._emit("lightning");
  }

  // Tinta a quien va delante del lanzador (y una salpicada a él mismo)
  _castInk(caster) {
    for (const r of this.racers) {
      if (r === caster || r.progress <= caster.progress) continue;
      r.slow = Math.max(r.slow, 3.0);
      if (!r.isPlayer) continue;
      r.speed *= 0.8;
      this._emit("ink", { who: r.index, ms: 1600 });
    }
    if (caster.isPlayer) this._emit("ink", { who: caster.index, ms: 700 });
  }

  // Al de adelante le quitan el poder; si no lleva nada, lo frenan.
  _castRetencion(caster) {
    const r = this._aim("ahead", caster);
    if (!r || r.star > 0) return;
    if (r.heldPower) r.heldPower = null;
    else r.slow = Math.max(r.slow, 1.0);
    if (r.isPlayer) this._emit("retencion", { who: r.index });
  }

  _dropTrap(p, owner) {
    // un poco más lejos si la suelta un jugador; se arma a los 0,5 s para no
    // reventarle al que viene pegado en el mismo instante
    const back = owner.isPlayer ? 6 : 5;
    this.bananas.push({
      icon: p.id, owner, u: owner.u - back / this.track.length, lateral: owner.lateral,
      life: 18, arm: 0.5, rot: 0, x: 0, y: 0, z: 0,
    });
  }

  _aim(aim, owner) {
    const others = this.racers.filter((r) => r !== owner);
    if (aim === "leader") return others.reduce((a, b) => (b.progress > a.progress ? b : a));
    if (aim !== "ahead") return null;
    // el más cercano por delante
    return others.filter((r) => r.progress > owner.progress)
      .reduce((a, b) => (!a || b.progress < a.progress ? b : a), null);
  }

  _shoot(p, owner, offset, target) {
    this.projectiles.push({
      icon: p.shot.icon, shot: p.shot, owner, target,
      u: owner.u + 2 / this.track.length, lateral: owner.lateral + offset,
      speed: MAX_SPEED * p.shot.speed, life: p.shot.life, rot: 0, x: 0, y: 0, z: 0,
    });
    this._emit("shot", { sound: p.shot.sound });
  }

  _stepProjectiles(dt) {
    this.projectiles = this.projectiles.filter((p) => {
      p.life -= dt;
      // teledirigido: ajusta lateral hacia el objetivo
      if (p.target) p.lateral += (p.target.lateral - p.lateral) * Math.min(1, dt * 3);
      p.u += (p.speed * dt) / this.track.length;
      p.rot += dt * (p.shot.turn || 0);
      this._moveThing(p, 1.4);
      const [player, rival] = p.shot.spin;
      return !this._strikes(p, 9, (r) => (r.isPlayer ? player : rival)) && p.life > 0;
    });
  }

  _stepBananas(dt) {
    this.bananas = this.bananas.filter((b) => {
      b.life -= dt;
      b.arm -= dt;
      b.rot += dt * 1.5;
      this._moveThing(b, 1.1);
      return !(b.arm <= 0 && this._strikes(b, 6.25, () => 1.0)) && b.life > 0;
    });
  }

  _moveThing(thing, height) {
    const { x, y, z } = this._at(thing.u, thing.lateral);
    thing.x = x; thing.y = y + height; thing.z = z;
  }

  // ¿golpea a alguien que no sea su dueño? (la estrella lo deja pasar de largo)
  _strikes(thing, radius2, spinOf) {
    return this.racers.some(
      (r) => r !== thing.owner && near(thing, r.xz, radius2) && this._hit(r, spinOf(r))
    );
  }

  // Un corredor recibe un impacto (gira y frena). false si es invencible.
  _hit(r, spin) {
    if (r.isPlayer) {
      if (!this.applyHit(r, spin)) return false;
      this._emit("hit", { who: r.index, spin });
    } else {
      this._spinOut(r, spin);
      this._emit("rivalHit");
    }
    return true;
  }

  _spinOut(r, spin) {
    r.spin = Math.max(r.spin, spin);
    r.speed *= 0.2;
    r.bumpTimer = Math.max(r.bumpTimer, 0.3);
  }

  updateVendedoresCruce(t = this.raceTime) {
    if (!this.vendedoresCruce.length) return;
    const { margen, giro } = this.track.world.features.cruceVendedores;
    const borde = this.track.half - margen;
    for (const v of this.vendedoresCruce) {
      const tramo = v.duracion + giro;
      const ciclo = t % (2 * tramo);
      const sentido = ciclo < tramo ? -v.lado : v.lado;
      const tiempo = ciclo % tramo;
      // Frenan al llegar al borde y giran allí antes de volver a arrancar.
      const avance = Math.min(1, tiempo / v.duracion);
      const vuelta = Math.max(0, (tiempo - v.duracion) / giro);
      v.lateral = -sentido * borde * Math.cos(avance * Math.PI);
      const { f, x, y, z } = this.track.point(v.u, v.lateral);
      v.x = x;
      v.y = y;
      v.z = z;
      v.angulo = Math.atan2(sentido * f.normal.x, sentido * f.normal.z)
        - sentido * Math.PI * vuelta * vuelta * (3 - 2 * vuelta);
    }
  }

  _stepVendedoresCruce() {
    if (!this.vendedoresCruce.length) return;
    this.updateVendedoresCruce();
    const radio2 = 4.7 ** 2;  // carrito y vendedor, con margen para el kart
    for (const r of this.racers) {
      const encima = !r.finished && this.vendedoresCruce.some((v) => near(v, r.xz, radio2));
      if (!encima) {
        this._contactosCruce.delete(r);
      } else if (!this._contactosCruce.has(r)) {
        this._contactosCruce.add(r);  // un golpe por pasada, aunque siga tocando el carrito
        if (r.star <= 0) this._hit(r, 0.75);
      }
    }
  }

  // ---------------- Choques ----------------
  // Arcade: "pum" al golpear (un solo impulso), se separan y frenan.
  // Todos contra todos (jugador↔jugador, jugador↔rival, rival↔rival).
  _stepCollisions() {
    const R = 3.2;            // radio de choque entre carros
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i], b = rs[j];
        const d = Math.hypot(b.xz.x - a.xz.x, b.xz.z - a.xz.z);
        const key = i + "-" + j;
        if (d > 0.001 && d < R) {
          const push = (Math.sign(a.lateral - b.lateral) || (i % 2 ? 1 : -1)) * (R - d) * 0.5;
          a.lateral += push;
          b.lateral -= push;
          if (!this._contacts.has(key)) {          // instante del golpe
            this._contacts.add(key);
            this._bump(a, b);
          }
        } else {
          this._contacts.delete(key);
        }
      }
    }
  }

  // Resuelve un choque recién iniciado entre dos corredores
  _bump(a, b) {
    const aStar = a.star > 0, bStar = b.star > 0;
    for (const [r, wins, loses] of [[a, aStar, bStar], [b, bStar, aStar]]) {
      if (loses && !wins) {                   // golpeado por una estrella: sale girando
        if (r.isPlayer) this._hit(r, 1.2);
        else this._spinOut(r, 1.4);
        continue;
      }
      if (!wins || loses) {                   // choque normal: ambos frenan
        r.speed *= r.isPlayer ? 0.5 : 0.6;
        if (!r.isPlayer) r.bumpTimer = 0.4;
      }
      if (r.isPlayer) r.shake = Math.max(r.shake, 0.12);
    }
    const who = [a, b].filter((r) => r.isPlayer).map((r) => r.index);
    if (who.length) this._emit("bump", { who });
  }
}

// ---------------- Fantasma ----------------
// Dónde iba el fantasma a los t segundos de la salida, entre las dos poses vecinas.
function ghostPose(run, t) {
  const { samples } = run;
  const at = Math.max(0, Math.min(samples.length - 1, t / GHOST_STEP));
  const a = samples[Math.floor(at)], b = samples[Math.ceil(at)], k = at % 1;
  const mix = (i) => a[i] + (b[i] - a[i]) * k;
  const turn = Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3]));
  return { x: mix(0), y: mix(1), z: mix(2), yaw: a[3] + turn * k, roll: mix(4) };
}

// ¿Sirve este récord guardado? El largo descarta los de una pista que ya cambió.
function validRun(run, length) {
  return Boolean(run)
    && Number.isFinite(run.time) && run.time > 0
    && CHARACTERS.some((c) => c.id === run.character)
    && Math.abs(run.length - length) < 1
    && Array.isArray(run.samples) && run.samples.length > 0
    && run.samples.every((s) => Array.isArray(s) && s.length === 5 && s.every(Number.isFinite));
}

// La más rápida de las dos; en empate se queda la anterior.
function bestRun(previous, run) {
  return previous && previous.time <= run.time ? previous : run;
}

// ¿a y b (en el plano) están a menos de √radius2?
function near(a, b, radius2) {
  const dx = a.x - b.x, dz = a.z - b.z;
  return dx * dx + dz * dz < radius2;
}

// Salto parabólico con velocidad inicial vy y gravedad g
function jump(vy, g) { return { t: 0, dur: (2 * vy) / g, vy, g }; }

// Altura de un salto en curso; 0 si está en el suelo
function airHeight(air) {
  return air ? Math.max(0, air.vy * air.t - 0.5 * air.g * air.t * air.t) : 0;
}

// ¿se cruzó 'target' al pasar de prev a cur (con wrap 1→0)?
function crossedU(prev, cur, target) {
  if (cur >= prev) return target > prev && target <= cur;
  return target > prev || target <= cur;   // dio la vuelta
}
