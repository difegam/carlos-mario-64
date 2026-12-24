// Máquina de estados: Title -> Anuncio Jovex -> Mode Select -> Character Select -> World Intro -> Race

const screens = {
  title: document.getElementById("screen-title"),
  mode: document.getElementById("screen-mode"),
  select: document.getElementById("screen-select"),
  mapselect: document.getElementById("screen-mapselect"),
  worldintro: document.getElementById("screen-worldintro"),
  race: document.getElementById("screen-race"),
  standings: document.getElementById("screen-standings"),
  champion: document.getElementById("screen-champion"),
  online: document.getElementById("screen-online"),
  lobby: document.getElementById("screen-lobby"),
  promo: document.getElementById("screen-promo"),
};

let state = "title";
let modeIndex = 0; // 0 = 1 jugador, 1 = 2 jugadores (pantalla dividida)
let charIndex = 0;
let cupIndex = 0;  // copa seleccionada en el MAP SELECT
let selectedCharacter = null;        // 1er jugador (compat)
let selectedCharacters = [];         // personajes elegidos (1 o 2)
let numPlayers = 1;                  // 1 o 2 jugadores
let selectingPlayer = 0;            // a quién le toca elegir (0 = J1, 1 = J2)
let playerPicks = [null, null];     // índice de personaje elegido por cada jugador
let currentRace = null;

// ---------- ANALÍTICA (Google Tag Manager / dataLayer) ----------
// Empuja un evento al dataLayer para medir cómo se juega (no solo visitas).
// En GTM se crean triggers de "evento personalizado" con estos nombres.
function track(event, params) {
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(Object.assign({ event: "cm64_" + event }, params || {}));
  } catch (_) {}
}
window.track = track;

// ¿este id de personaje es de un jugador humano? (1 o 2 jugadores)
function isHuman(id) {
  if (numPlayers > 1 && selectedCharacters.length) {
    return selectedCharacters.some((c) => c && c.id === id);
  }
  return selectedCharacter && selectedCharacter.id === id;
}

// ---------- COPAS ----------
// La copa "COLOMBIA CITY" corre todos los mundos seguidos (Gran Premio),
// incluido el Mundo 4 de Navidad. Las demás copas quedan bloqueadas
// ("próximamente") mientras se terminan de hacer.
const CUPS = [
  { name: "COLOMBIA CITY", maps: WORLDS.map((w, i) => i), locked: false },
  { name: "PRÓXIMAMENTE", maps: null, locked: true },
  { name: "PRÓXIMAMENTE", maps: null, locked: true },
  { name: "PRÓXIMAMENTE", maps: null, locked: true },
];

// ---------- GRAN PREMIO: 3 mundos, puntos acumulados ----------
// Puntos por puesto (8 corredores), estilo Mario Kart.
const PLACE_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];
let gp = null;         // { worldIndex, totals: {id: puntos}, lastOrder, recorded }

function startGrandPrix(mapList) {
  const totals = {};
  CHARACTERS.forEach((c) => { totals[c.id] = 0; });
  gp = {
    mapList: mapList && mapList.length ? mapList : [0],
    mapPos: 0,
    worldIndex: (mapList && mapList.length ? mapList : [0])[0],
    totals, lastOrder: null, recorded: false,
  };
}

// Suma los puntos del mundo recién corrido (se llama una sola vez por carrera)
function recordRaceResult(order) {
  if (!gp || gp.recorded) return;
  order.forEach((e, i) => {
    gp.totals[e.id] = (gp.totals[e.id] || 0) + (PLACE_POINTS[i] || 0);
  });
  gp.lastOrder = order;
  gp.recorded = true;

  // Puesto del/los jugador(es) humano(s) en esta carrera
  const human = order
    .map((e, i) => ({ id: e.id, place: i + 1 }))
    .filter((e) => isHuman(e.id));
  const w = WORLDS[gp.worldIndex] || {};
  track("race_finish", {
    race_number: gp.mapPos + 1,
    world: w.name || null,
    players: numPlayers,
    player1_place: human[0] ? human[0].place : null,
    player2_place: human[1] ? human[1].place : null,
  });
}

// Orden de parrilla para la próxima carrera (ids de delante hacia atrás).
// Mundo 1: parrilla aleatoria (no siempre sale de primero).
// Mundos 2 y 3: según el orden de llegada de la carrera anterior.
function gridForCurrentRace() {
  if (gp.lastOrder && gp.lastOrder.length) {
    return gp.lastOrder.map((e) => e.id);
  }
  // aleatoria para la primera carrera
  const ids = CHARACTERS.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

// Ranking acumulado ordenado (de más a menos puntos)
function gpRanking() {
  return CHARACTERS
    .map((c) => ({ character: c, points: gp.totals[c.id] || 0 }))
    .sort((a, b) => b.points - a.points);
}

// ---------- MÚSICA DE FONDO: pool aleatorio ----------
// Ya NO va una canción fija por mundo: en cada carrera se elige una al azar de
// todo el repertorio para que no suene siempre lo mismo. Se evita repetir la
// que acaba de sonar.
const MUSIC_POOL = [
  encodeURI("sonidos/LA PELEA CON EL DIABLO-OCTAVIO MEZA.mp3"),
  "sonidos/mundo2_full.mp3",
  "sonidos/mundo3_full.mp3",
  "sonidos/mundo4_full.mp3",
  "sonidos/extra1.mp3",
  "sonidos/extra2.mp3",
  "sonidos/extra3.mp3",
  "sonidos/extra4.mp3",
];
let lastMusicSrc = null; // última pista elegida (para no repetirla de seguido)
// Devuelve una pista al azar del pool, distinta de la anterior si se puede.
function pickRandomMusic() {
  const opciones = MUSIC_POOL.filter((s) => s !== lastMusicSrc);
  const lista = opciones.length ? opciones : MUSIC_POOL;
  const src = lista[(Math.random() * lista.length) | 0];
  lastMusicSrc = src;
  return src;
}
const bgMusic = new Audio(MUSIC_POOL[0]);
bgMusic.loop = true;
bgMusic.preload = "auto";
bgMusic.volume = 0.5;
let musicStarted = false;
let userPausedMusic = false; // true si el jugador la pausó a propósito
const musicBtn = document.getElementById("music-toggle");

// Volumen de la música de fondo por mundo. Los mundos 2 y 3 (índices 1 y 2)
// van un poco más bajos para que no tapen los efectos y las voces.
const WORLD_MUSIC_VOL = [0.5, 0.3, 0.3, 0.5];

// Elige una canción AL AZAR para la carrera. El worldIndex ya no decide la
// pista, solo el volumen (mundos 2 y 3 van más bajos para no tapar efectos).
// En ONLINE el host pasa `forcedSrc` para que TODA la sala oiga la misma
// canción (el invitado no elige al azar, usa la que manda el host).
function setMusicForWorld(worldIndex, forcedSrc) {
  const src = forcedSrc || pickRandomMusic();
  lastMusicSrc = src;
  bgMusic.volume = WORLD_MUSIC_VOL[worldIndex] ?? 0.5;
  bgMusic.src = src;
  bgMusic.load();
}

function updateMusicBtn() {
  const off = bgMusic.paused || bgMusic.muted;
  musicBtn.textContent = off ? "🔇" : "🔊";
  musicBtn.classList.toggle("muted", off);
}
// La canción SOLO suena en la carrera (no en los menús). Se llama en startRace().
function startMusic() {
  ensureSfx();
  if (userPausedMusic) return;         // si el jugador la apagó, respétalo
  musicStarted = true;
  bgMusic.currentTime = 0;             // arranca desde el inicio al empezar el mundo
  bgMusic.play().then(updateMusicBtn).catch(() => {});
}
function stopMusic() {
  bgMusic.pause();
  updateMusicBtn();
}
function toggleMusic() {
  if (bgMusic.paused) { userPausedMusic = false; bgMusic.play().catch(() => {}); }
  else { userPausedMusic = true; bgMusic.pause(); }
  updateMusicBtn();
}
musicBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleMusic(); });
updateMusicBtn();

// ---------- SONIDO DE CHOQUE (golpe de machete, cargado por Web Audio) ----------
let sfxCtx = null;
let bumpBuffer = null;        // sonido decodificado del choque
let lastBump = 0;             // antirrebote entre golpes muy seguidos

function ensureSfx() {
  if (!sfxCtx) {
    try { sfxCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { return null; }
    // carga y decodifica el mp3 del golpe una sola vez
    fetch("sonidos/golpe_choque.mp3")
      .then((r) => r.arrayBuffer())
      .then((ab) => sfxCtx.decodeAudioData(ab, (b) => { bumpBuffer = b; }))
      .catch(() => {});
    loadCrashBuffers();   // carga los clips de choque A/B una sola vez
    loadOneShots();       // carga rayo / rempálago / inicio / retén como buffers
  }
  if (sfxCtx.state === "suspended") sfxCtx.resume();
  return sfxCtx;
}

// ---------- CLIPS DE EVENTO POR WEBAUDIO (rayo, rempálago, inicio) ----------
// Antes eran <audio> HTML de UNA instancia: a veces no sonaban (no habían
// cargado, no se pueden solapar, o iOS limita los <audio> simultáneos).
// Cargándolos en buffers y reproduciéndolos por el AudioContext ya desbloqueado
// SIEMPRE suenan y pueden solaparse sin cortarse.
const sfxOneShots = {
  rayo:      { url: "sonidos/rayo.mp3",      vol: 0.9,  buffer: null, loading: false },
  rempalago: { url: "sonidos/rempalago.mp3", vol: 1.0,  buffer: null, loading: false },
  inicio:    { url: "sonidos/inicio.mp3",    vol: 0.95, buffer: null, loading: false },
  reten:     { url: "sonidos/reten.mp3",     vol: 1.0,  buffer: null, loading: false },
};
function loadOneShots() {
  if (!sfxCtx) return;
  Object.values(sfxOneShots).forEach((s) => {
    if (s.buffer || s.loading) return;
    s.loading = true;
    fetch(s.url)
      .then((r) => r.arrayBuffer())
      .then((ab) => sfxCtx.decodeAudioData(
        ab,
        (b) => { s.buffer = b; s.loading = false; },
        () => { s.loading = false; }
      ))
      .catch(() => { s.loading = false; });
  });
}
// Reproduce el clip por WebAudio si ya está decodificado. Devuelve true si sonó.
function playOneShot(name) {
  const s = sfxOneShots[name];
  if (!s) return false;
  const ctx = ensureSfx();
  if (!ctx || !s.buffer) return false;
  const src = ctx.createBufferSource();
  src.buffer = s.buffer;
  const g = ctx.createGain();
  g.gain.value = s.vol;
  src.connect(g).connect(ctx.destination);
  src.start();
  return true;
}

function playBump() {
  const ctx = ensureSfx();
  if (!ctx) return;
  const now = performance.now();
  if (now - lastBump < 60) return;   // evita solapes molestos
  lastBump = now;
  if (bumpBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = bumpBuffer;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(ctx.destination);
    src.start();
  }
}
window.playBump = playBump;

// ---------- PÓLVORA: estallido sintetizado (Mundo 4, Navidad) ----------
// No usa mp3: genera el "boom" grave + crepitar con ruido blanco y WebAudio,
// así cada fuego artificial suena distinto. Volumen bajo para no tapar la música.
let lastPolvora = 0;
function playPolvora() {
  const ctx = sfxCtx;                     // solo si el audio ya está activo
  if (!ctx || ctx.state !== "running") return;
  const now = performance.now();
  if (now - lastPolvora < 120) return;    // evita solapes
  lastPolvora = now;
  const t0 = ctx.currentTime;
  // "boom" grave
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(130, t0);
  osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.35);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.18, t0);
  bg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
  osc.connect(bg).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + 0.45);
  // crepitar: ráfaga de ruido blanco
  const dur = 0.5;
  const buf = ctx.createBuffer(1, (ctx.sampleRate * dur) | 0, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const noise = ctx.createBufferSource(); noise.buffer = buf;
  const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1200;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0, t0 + 0.05);
  ng.gain.linearRampToValueAtTime(0.12, t0 + 0.09);
  ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
  noise.connect(hp).connect(ng).connect(ctx.destination);
  noise.start(t0 + 0.05);
}
window.playPolvora = playPolvora;

// ---------- SONIDO DE CHOQUE REAL (clip de YouTube, alterna A/B) ----------
// Suena cuando un kart se estrella. Se oye más fuerte cuanto más cerca está el
// choque del jugador y baja con la distancia (atenuación espacial).
let crashBuffers = [];        // [choqueA, choqueB] decodificados
let lastCrash = 0;            // antirrebote
function loadCrashBuffers() {
  if (!sfxCtx) return;
  ["sonidos/choqueA.mp3", "sonidos/choqueB.mp3"].forEach((url, i) => {
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((ab) => sfxCtx.decodeAudioData(ab, (b) => { crashBuffers[i] = b; }))
      .catch(() => {});
  });
}
// dist = distancia del choque al jugador (unidades de mundo). 0 = encima.
function playCrash(dist = 0) {
  const ctx = ensureSfx();
  if (!ctx) return;
  const now = performance.now();
  if (now - lastCrash < 80) return;     // evita solapes molestos
  lastCrash = now;
  const buf = crashBuffers[Math.random() < 0.5 ? 0 : 1];
  if (!buf) return;
  // Atenuación: full hasta ~6 u., se apaga hacia ~90 u. (nada más lejos)
  const FALLOFF = 90;
  let vol = 1 - Math.max(0, dist - 6) / FALLOFF;
  vol = Math.max(0, Math.min(1, vol));
  if (vol <= 0.02) return;              // demasiado lejos: ni suena
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = vol * 0.95;
  src.connect(g).connect(ctx.destination);
  src.start();
}
window.playCrash = playCrash;

// Sonido de recoger la caja mágica (chirp sintetizado, sin archivo)
function playItem() {
  const ctx = ensureSfx();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
  g.connect(ctx.destination);
  [660, 880, 1320].forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(f, t0 + i * 0.07);
    o.connect(g);
    o.start(t0 + i * 0.07);
    o.stop(t0 + i * 0.07 + 0.1);
  });
}
window.playItem = playItem;

// Ruido blanco reutilizable (para fuego y trueno)
function noiseBurst(ctx, t0, dur, filterType, freq, gainVal) {
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const flt = ctx.createBiquadFilter();
  flt.type = filterType; flt.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainVal, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(flt).connect(g).connect(ctx.destination);
  src.start(t0); src.stop(t0 + dur);
}

// Disparo de caparazón (pew descendente)
function playShoot() {
  const ctx = ensureSfx(); if (!ctx) return;
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = "square";
  o.frequency.setValueAtTime(880, t0);
  o.frequency.exponentialRampToValueAtTime(180, t0 + 0.22);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.25, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
  o.connect(g).connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.26);
}
window.playShoot = playShoot;

// Bola de fuego (whoosh con crepitar)
function playFire() {
  const ctx = ensureSfx(); if (!ctx) return;
  const t0 = ctx.currentTime;
  noiseBurst(ctx, t0, 0.35, "bandpass", 1200, 0.35);
  const o = ctx.createOscillator(); o.type = "sawtooth";
  o.frequency.setValueAtTime(320, t0);
  o.frequency.exponentialRampToValueAtTime(90, t0 + 0.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.32);
  o.connect(g).connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.33);
}
window.playFire = playFire;

// Trueno / rayo: clip real de relámpago (YouTube seg 1-3)
const rayoSound = new Audio("sonidos/rayo.mp3");
rayoSound.preload = "auto";
rayoSound.volume = 0.9;
function playThunder() {
  if (playOneShot("rayo")) return;   // WebAudio (fiable) si ya está cargado
  try { rayoSound.currentTime = 0; rayoSound.play().catch(() => {}); } catch (e) {}
}
window.playThunder = playThunder;

// REMPÁLAGO: audio extra que suena junto al trueno (YouTube short, desde seg 3)
const rempalagoSound = new Audio("sonidos/rempalago.mp3");
rempalagoSound.preload = "auto";
rempalagoSound.volume = 1.0;
function playRempalago() {
  if (playOneShot("rempalago")) return;
  try { rempalagoSound.currentTime = 0; rempalagoSound.play().catch(() => {}); } catch (e) {}
}
window.playRempalago = playRempalago;

// Retén de la patria: el audio del policía que te "retiene" unos segundos.
// Igual que las voces y los demás clips: por WebAudio (fiable en celular/online),
// con el <audio> HTML solo de respaldo. Como el retén se puede CORTAR antes de
// tiempo (terminar la carrera, salir del retén), guardamos el nodo para pararlo.
const retenSound = new Audio("sonidos/reten.mp3?v=42");
retenSound.preload = "auto";
retenSound.volume = 1.0;
let retenSrc = null;   // nodo WebAudio en curso (si sonó por ahí)
function playReten() {
  stopReten();
  const ctx = (typeof ensureSfx === "function") ? ensureSfx() : null;
  const s = sfxOneShots.reten;
  if (ctx && s && s.buffer) {              // camino fiable: WebAudio
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    const g = ctx.createGain();
    g.gain.value = s.vol;
    src.connect(g).connect(ctx.destination);
    src.onended = () => { if (retenSrc === src) retenSrc = null; };
    src.start();
    retenSrc = src;
    return;
  }
  if (typeof loadOneShots === "function") loadOneShots();   // deja el buffer listo
  try { retenSound.currentTime = 0; retenSound.play().catch(() => {}); } catch (e) {}  // respaldo
}
function stopReten() {
  if (retenSrc) { try { retenSrc.stop(); } catch (_) {} retenSrc = null; }
  try { retenSound.pause(); retenSound.currentTime = 0; } catch (e) {}
}
window.playReten = playReten;
window.stopReten = stopReten;

// Sonido de arranque de carrera (YouTube seg 5-8)
const startSound = new Audio("sonidos/inicio.mp3");
startSound.preload = "auto";
startSound.volume = 0.95;
function playRaceStart() {
  if (playOneShot("inicio")) return;
  try { startSound.currentTime = 0; startSound.play().catch(() => {}); } catch (e) {}
}
window.playRaceStart = playRaceStart;

// Estrella: arpegio brillante tipo invencibilidad
function playStar() {
  const ctx = ensureSfx(); if (!ctx) return;
  const t0 = ctx.currentTime;
  const notes = [523, 659, 784, 1047, 1319, 1568]; // Do-Mi-Sol-Do-Mi-Sol ascendente
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = "square";
    const g = ctx.createGain();
    const t = t0 + i * 0.09;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.19);
  });
}
window.playStar = playStar;

// ---------- MOTOR: sonido continuo de carro acelerando ----------
let engine = null;
function startEngine() {
  const ctx = ensureSfx(); if (!ctx || engine) return;
  const osc1 = ctx.createOscillator(); osc1.type = "sawtooth";
  const osc2 = ctx.createOscillator(); osc2.type = "square"; osc2.detune.value = -8;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700;
  const g = ctx.createGain(); g.gain.value = 0.0001;
  osc1.connect(lp); osc2.connect(lp); lp.connect(g); g.connect(ctx.destination);
  osc1.start(); osc2.start();
  g.gain.setTargetAtTime(0.025, ctx.currentTime, 0.3); // fade in (volumen más bajo)
  engine = { ctx, osc1, osc2, lp, g };
}
function setEngineLevel(pct) {
  if (!engine) return;
  pct = Math.max(0, Math.min(1, pct));
  const t = engine.ctx.currentTime;
  const f = 55 + pct * 150;                 // rpm sube con la velocidad
  engine.osc1.frequency.setTargetAtTime(f, t, 0.08);
  engine.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
  engine.lp.frequency.setTargetAtTime(500 + pct * 1700, t, 0.1);
  engine.g.gain.setTargetAtTime(0.02 + pct * 0.03, t, 0.1); // volumen más bajo
}
function stopEngine() {
  if (!engine) return;
  const e = engine; engine = null;
  e.g.gain.setTargetAtTime(0.0001, e.ctx.currentTime, 0.15);
  setTimeout(() => { try { e.osc1.stop(); e.osc2.stop(); } catch (_) {} }, 400);
}
window.startEngine = startEngine;
window.setEngineLevel = setEngineLevel;
window.stopEngine = stopEngine;

// Activar poder (zap ascendente)
function playPowerUse() {
  const ctx = ensureSfx(); if (!ctx) return;
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = "triangle";
  o.frequency.setValueAtTime(300, t0);
  o.frequency.exponentialRampToValueAtTime(1200, t0 + 0.18);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
  o.connect(g).connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.23);
}
window.playPowerUse = playPowerUse;

// Desbloqueo de audio: los <audio> HTML (música, trueno, rempálago, inicio)
// quedan bloqueados por el navegador hasta que haya un gesto REAL en el PC.
// Al jugar solo desde el celular ese gesto no ocurre y, por ejemplo, el trueno
// se queda mudo. Esta función "ceba" cada clip (play+pause en silencio) para
// dejarlos listos. Debe llamarse desde un gesto real (click/tecla en el PC) o
// desde el botón "activar sonido" del panel del control.
let audioUnlocked = false;
function primeAudioEl(a) {
  if (!a || !a.paused) return;
  try {
    const wasMuted = a.muted;
    a.muted = true;
    const p = a.play();
    const restore = () => { try { a.pause(); a.currentTime = 0; a.muted = wasMuted; } catch (_) {} };
    if (p && p.then) p.then(restore).catch(() => { a.muted = wasMuted; });
    else restore();
  } catch (_) {}
}
function unlockAllAudio() {
  if (audioUnlocked) return;
  const ctx = ensureSfx();
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  [rayoSound, rempalagoSound, retenSound, startSound, bgMusic].forEach(primeAudioEl);
  // Voces de los personajes (se crean más abajo; ya existen cuando esto corre).
  if (typeof charVoices !== "undefined") Object.values(charVoices).forEach(primeAudioEl);
  // Y decodifica las voces como buffers de WebAudio para que siempre suenen.
  if (typeof loadAllVoices === "function") loadAllVoices();
  audioUnlocked = true;
}
window.unlockAllAudio = unlockAllAudio;

// precalienta el AudioContext (para el golpe) con la primera interacción.
// Solo los gestos REALES (isTrusted) sirven para desbloquear audio; las teclas
// sintéticas del control del celular no cuentan para el navegador.
window.addEventListener("pointerdown", (e) => { ensureSfx(); if (e.isTrusted) unlockAllAudio(); });
window.addEventListener("keydown", (e) => { ensureSfx(); if (e.isTrusted) unlockAllAudio(); });

// Al volver a la app (celular desbloqueado, cambio de pestaña), el navegador
// suele dejar el AudioContext "suspendido": reanúdalo para que los sonidos
// vuelvan a oírse sin tener que recargar.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && sfxCtx && sfxCtx.state === "suspended") {
    sfxCtx.resume().catch(() => {});
  }
});

// ---------- VOCES DE PERSONAJE (al seleccionar en la pantalla de personajes) ----------
const charVoices = {};
CHARACTERS.forEach((c) => {
  const a = new Audio(`sonidos/voces/${c.id}.mp3`);
  a.preload = "auto";
  a.volume = 0.9;
  charVoices[c.id] = a;
});

// Voces también por WebAudio: los <audio> HTML a veces no sonaban (no habían
// cargado o iOS limita los simultáneos). Con buffers decodificados y el
// AudioContext ya desbloqueado, SIEMPRE se oyen. El <audio> queda de respaldo.
const voiceBuffers = {};     // id -> AudioBuffer ya decodificado
const voiceLoading = {};     // id -> true mientras descarga
function loadVoice(id) {
  if (!sfxCtx || voiceBuffers[id] || voiceLoading[id]) return;
  voiceLoading[id] = true;
  fetch(`sonidos/voces/${id}.mp3`)
    .then((r) => r.arrayBuffer())
    .then((ab) => sfxCtx.decodeAudioData(
      ab,
      (b) => { voiceBuffers[id] = b; voiceLoading[id] = false; },
      () => { voiceLoading[id] = false; }
    ))
    .catch(() => { voiceLoading[id] = false; });
}
function loadAllVoices() {
  if (!sfxCtx || typeof CHARACTERS === "undefined") return;
  CHARACTERS.forEach((c) => loadVoice(c.id));
}

let currentVoice = null;      // <audio> HTML en curso (respaldo)
let currentVoiceSrc = null;   // nodo WebAudio en curso
function stopCharVoice() {
  if (currentVoiceSrc) { try { currentVoiceSrc.stop(); } catch (_) {} currentVoiceSrc = null; }
  if (currentVoice) { currentVoice.pause(); currentVoice.currentTime = 0; currentVoice = null; }
}
function playCharVoice(id) {
  stopCharVoice();
  const ctx = ensureSfx();
  const buf = voiceBuffers[id];
  if (ctx && buf) {                         // camino fiable: WebAudio
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(ctx.destination);
    src.onended = () => { if (currentVoiceSrc === src) currentVoiceSrc = null; };
    src.start();
    currentVoiceSrc = src;
    return;
  }
  loadVoice(id);                            // deja el buffer listo para la próxima
  const a = charVoices[id];                 // respaldo: <audio> HTML
  if (!a) return;
  a.currentTime = 0;
  a.play().catch(() => {});
  currentVoice = a;
}
window.playCharVoice = playCharVoice;
window.stopCharVoice = stopCharVoice;

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.remove("active"));
  screens[name].classList.add("active");
  state = name;
  // al salir de la selección, corta la voz del personaje
  if (name !== "select") stopCharVoice();
  // la canción de fondo solo suena en la carrera
  if (name !== "race") stopMusic();
  // el motor solo suena en la carrera
  if (name !== "race") stopEngine();
}

// ---------- ANUNCIO JOVEX ----------
// Se muestra al iniciar, antes de elegir modo y personaje. `next` es lo que
// sigue al cerrarlo (por defecto el MODE SELECT).
let promoNext = null;
let promoShownAt = 0;
function showPromo(next) {
  promoNext = next || null;
  promoShownAt = performance.now();
  showScreen("promo");
  screens.promo.scrollTop = 0;
  track("promo_view");
}
function closePromo() {
  // pausa corta: un doble ENTER en la portada no debe saltarse el anuncio
  if (state !== "promo" || performance.now() - promoShownAt < 800) return;
  if (promoNext) { promoNext(); return; }
  modeIndex = 0;
  renderModeSelect();
  showScreen("mode");
}
window.showPromo = showPromo;
document.getElementById("promo-continue").addEventListener("click", closePromo);
document.querySelectorAll("#screen-promo a").forEach((a) => {
  a.addEventListener("click", () => track("promo_click", { url: a.href }));
});

// ---------- MODE SELECT ----------
function renderModeSelect() {
  document.querySelectorAll(".mode-box").forEach((box, i) => {
    box.classList.toggle("selected", i === modeIndex);
  });
}

// Elige un modo: 0 = 1 jugador, 1 = 2 jugadores (pantalla dividida), 2 = ONLINE.
function chooseMode(i) {
  modeIndex = i;
  renderModeSelect();
  if (i === 2) {
    track("mode_select", { players: "online" });
    if (window.Online) window.Online.enter();
    return;
  }
  numPlayers = i === 1 ? 2 : 1;
  track("mode_select", { players: numPlayers });
  startCharSelect();
}

// Clic/tap directo en una caja de modo (más cómodo en celular que el d-pad).
document.querySelectorAll("#screen-mode .mode-box").forEach((box, i) => {
  box.addEventListener("click", () => chooseMode(i));
});

// ---------- CHARACTER SELECT ----------
const charGrid = document.getElementById("char-grid");
CHARACTERS.forEach((c, i) => {
  const box = document.createElement("div");
  box.className = "char-box";
  box.dataset.index = i;
  box.innerHTML = `
    <div class="player-badge">1</div>
    <img class="char-photo" src="${c.photo}" alt="${c.name}" />
    <div class="char-name">${c.name}</div>
  `;
  box.addEventListener("click", () => {
    charIndex = i;
    renderCharSelect();
  });
  box.addEventListener("dblclick", () => confirmCharacter());
  charGrid.appendChild(box);
});

// Prepara la pantalla de selección al entrar (reinicia las elecciones)
function startCharSelect() {
  selectingPlayer = 0;
  playerPicks = [null, null];
  selectedCharacters = [];
  charIndex = 0;
  showScreen("select");   // activa la pantalla…
  renderCharSelect();     // …para que suene la voz del 1er personaje
}

function renderCharSelect() {
  const boxes = charGrid.querySelectorAll(".char-box");
  boxes.forEach((box, i) => {
    box.classList.toggle("selected", i === charIndex);
    // marca el personaje ya tomado por el otro jugador (J1) y los badges
    const takenByP1 = playerPicks[0] === i;
    const takenByP2 = playerPicks[1] === i;
    box.classList.toggle("taken", (takenByP1 && selectingPlayer !== 0) || (takenByP2 && selectingPlayer !== 1));
    const badge = box.querySelector(".player-badge");
    if (takenByP1 || takenByP2) {
      badge.style.display = "block";
      badge.textContent = takenByP1 ? "1" : "2";
      badge.classList.toggle("p2", takenByP2);
    } else {
      badge.style.display = "none";
    }
  });
  const c = CHARACTERS[charIndex];
  document.getElementById("selected-face").style.backgroundImage = `url(${c.photo})`;
  const tag = numPlayers > 1 ? `J${selectingPlayer + 1}: ` : "";
  document.getElementById("selected-name").textContent = tag + c.name;
  // título indica quién elige en 2 jugadores
  const title = document.querySelector(".player-select-title .title-text");
  if (title) title.textContent = numPlayers > 1 ? `ELIGE JUGADOR ${selectingPlayer + 1}` : "PLAYER SELECT";
  // suena la voz del personaje resaltado (solo dentro de la pantalla de selección)
  if (state === "select") playCharVoice(c.id);
}

function confirmCharacter() {
  // J2 no puede repetir el personaje de J1
  if (numPlayers === 2 && selectingPlayer === 1 && charIndex === playerPicks[0]) return;

  playerPicks[selectingPlayer] = charIndex;
  selectedCharacters[selectingPlayer] = CHARACTERS[charIndex];

  // En 2 jugadores, tras J1 le toca a J2 (no salimos de la pantalla)
  if (numPlayers === 2 && selectingPlayer === 0) {
    selectingPlayer = 1;
    charIndex = playerPicks[0] === 0 ? 1 : 0;  // cursor en un personaje libre
    renderCharSelect();
    return;
  }

  // Listo: finaliza la selección
  selectedCharacter = selectedCharacters[0];
  const chosen = selectedCharacters.slice(0, numPlayers).filter(Boolean);
  track("character_select", {
    players: numPlayers,
    character_1: chosen[0] ? chosen[0].name : null,
    character_2: chosen[1] ? chosen[1].name : null,
    characters: chosen.map((c) => c.name).join(", "),
  });
  document.getElementById("worldintro-face").style.backgroundImage = `url(${selectedCharacter.photo})`;
  cupIndex = 0;
  showScreen("mapselect");
  renderMapSelect();
}

// ---------- MAP SELECT ----------
// Clic en las copas (solo las desbloqueadas)
document.querySelectorAll("#screen-mapselect .cup-box").forEach((box, i) => {
  box.addEventListener("click", () => {
    if (CUPS[i].locked) return;
    cupIndex = i; renderMapSelect();
  });
  box.addEventListener("dblclick", () => { if (!CUPS[i].locked) confirmCup(); });
});

function renderMapSelect() {
  const boxes = document.querySelectorAll("#screen-mapselect .cup-box");
  boxes.forEach((box, i) => {
    box.classList.toggle("selected", i === cupIndex && !CUPS[i].locked);
  });
  renderPreviews(CUPS[cupIndex].maps);
}

// Muestra la vista previa: si la copa tiene varios mapas, dibuja los tres
// trazados (con su nombre) para ver cómo son las pistas. Si está bloqueada, "?".
function renderPreviews(maps) {
  const cont = document.getElementById("map-previews");
  if (!cont) return;
  cont.innerHTML = "";
  const list = maps && maps.length ? maps : [-1];
  list.forEach((wi) => {
    const wrap = document.createElement("div");
    wrap.className = "map-thumb";
    const cv = document.createElement("canvas");
    cv.width = 260; cv.height = wi >= 0 && maps.length > 1 ? 110 : 150;
    wrap.appendChild(cv);
    if (wi >= 0) {
      const lb = document.createElement("div");
      lb.className = "thumb-label";
      lb.textContent = `${maps.length > 1 ? (maps.indexOf(wi) + 1) + ". " : ""}${WORLDS[wi].subtitle}`;
      wrap.appendChild(lb);
    }
    cont.appendChild(wrap);
    drawMapPreview(cv, wi);
  });
}

// Dibuja el trazado de un mapa en el canvas dado
function drawMapPreview(cv, worldIndex) {
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  if (worldIndex < 0) {
    ctx.fillStyle = "#1a1030"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#6a5a9a"; ctx.font = "bold 40px 'Courier New'";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("?", W / 2, H / 2);
    return;
  }
  setWorld(worldIndex);                 // fija la curva del mapa a previsualizar
  const pts = minimapPoints(180);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 16;
  const sc = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
  const ox = (W - (maxX - minX) * sc) / 2 - minX * sc;
  const oy = (H - (maxZ - minZ) * sc) / 2 - minZ * sc;
  const toXY = (x, z) => [x * sc + ox, z * sc + oy];

  // fondo: césped
  ctx.fillStyle = "#4bb04b"; ctx.fillRect(0, 0, W, H);
  // cinta de asfalto con grosor proporcional al ancho real de la pista
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const roadPx = Math.max(7, ROAD_WIDTH * sc);
  const path = () => {
    ctx.beginPath();
    pts.forEach((p, i) => { const [X, Y] = toXY(p.x, p.z); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.closePath();
  };
  ctx.strokeStyle = "#2f2f33"; ctx.lineWidth = roadPx + 3; path(); ctx.stroke();
  ctx.strokeStyle = "#6a6a70"; ctx.lineWidth = roadPx; path(); ctx.stroke();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1.2, roadPx * 0.12);
  ctx.setLineDash([5, 7]); path(); ctx.stroke();
  ctx.setLineDash([]);
  // punto de salida (rojo)
  const [sX, sY] = toXY(pts[0].x, pts[0].z);
  const m = Math.max(4, roadPx * 0.6);
  ctx.fillStyle = "#e23b3b"; ctx.fillRect(sX - m / 2, sY - m / 2, m, m);
}

function confirmCup() {
  const cup = CUPS[cupIndex];
  if (!cup || cup.locked || !cup.maps) return;
  track("grand_prix_start", {
    cup: cup.name,
    races: cup.maps.length,
    players: numPlayers,
    character: selectedCharacter ? selectedCharacter.name : null,
  });
  startGrandPrix(cup.maps);   // corre la copa (sus mapas en orden)
  showWorldIntro();
}

// ---------- WORLD INTRO (dinámica según el mundo del GP) ----------
function showWorldIntro() {
  const w = WORLDS[gp.worldIndex];
  document.getElementById("worldintro-progress").textContent =
    gp.mapList.length > 1 ? `CARRERA ${gp.mapPos + 1} DE ${gp.mapList.length}` : "CARRERA";
  document.getElementById("worldintro-title").textContent = w.name;
  document.getElementById("worldintro-name").textContent = w.subtitle;
  document.getElementById("worldintro-face").style.backgroundImage = `url(${selectedCharacter.photo})`;
  showScreen("worldintro");
}

// ---------- RACE ----------
function startRace() {
  setWorld(gp.worldIndex);    // fija el mundo activo antes de construir la pista
  gp.recorded = false;
  const w = WORLDS[gp.worldIndex] || {};
  track("race_start", {
    race_number: gp.mapPos + 1,
    total_races: gp.mapList.length,
    world: w.name || null,
    world_subtitle: w.subtitle || null,
    players: numPlayers,
  });
  showScreen("race");
  const canvas = document.getElementById("race-canvas");
  if (currentRace) currentRace.stop();
  const grid = gridForCurrentRace();
  // 1 jugador: pasa el personaje; 2 jugadores: pasa el array de personajes
  const chars = numPlayers > 1 && selectedCharacters.length > 1
    ? selectedCharacters.slice(0, numPlayers)
    : selectedCharacter;
  currentRace = new Race(canvas, chars, (order) => recordRaceResult(order), grid);
  currentRace.start();
  setMusicForWorld(gp.worldIndex); // cada mundo con su propia canción
  startMusic(); // la canción arranca aquí, al iniciar la carrera
}

// ---------- STANDINGS (acumulado entre mundos) ----------
function showStandings() {
  const ranking = gpRanking();
  const isLast = gp.mapPos >= gp.mapList.length - 1;
  document.getElementById("standings-head").textContent =
    gp.mapList.length > 1
      ? `CLASIFICACIÓN · CARRERA ${gp.mapPos + 1} DE ${gp.mapList.length}`
      : "CLASIFICACIÓN";
  const listEl = document.getElementById("standings-list");
  listEl.innerHTML = "";
  ranking.forEach((e, i) => {
    const me = isHuman(e.character.id);
    const row = document.createElement("div");
    row.className = "standings-row" + (me ? " me" : "");
    row.innerHTML =
      `<span class="st-pos">${i + 1}º</span>` +
      `<img src="${e.character.photo}" />` +
      `<span class="st-name">${e.character.name}</span>` +
      `<span class="st-pts">${e.points} pts</span>`;
    listEl.appendChild(row);
  });
  document.getElementById("standings-hint").textContent =
    isLast ? "ENTER para ver al CAMPEÓN" : "ENTER para el siguiente mundo";
  showScreen("standings");
}

// ---------- CHAMPION (fin del Gran Premio) ----------
function showChampion() {
  const ranking = gpRanking();
  const champ = ranking[0];
  const humanRank = ranking.findIndex((e) => isHuman(e.character.id));
  track("grand_prix_finish", {
    champion: champ.character.name,
    champion_points: champ.points,
    players: numPlayers,
    player_won: humanRank === 0,
    player_rank: humanRank >= 0 ? humanRank + 1 : null,
  });
  document.getElementById("champ-name").textContent = champ.character.name;
  document.getElementById("champ-points").textContent = `${champ.points} puntos`;

  // Podio top 3 (slots 1, 2 y 3)
  for (let pos = 1; pos <= 3; pos++) {
    const slot = document.querySelector(`.podium-slot.slot-${pos}`);
    if (!slot) continue;
    const e = ranking[pos - 1];
    if (!e) { slot.style.visibility = "hidden"; continue; }
    slot.style.visibility = "visible";
    slot.querySelector(".podium-face").style.backgroundImage = `url(${e.character.photo})`;
    slot.querySelector(".podium-name").textContent = e.character.name;
    slot.classList.toggle("me", isHuman(e.character.id));
  }

  // La lista de abajo muestra del 4º en adelante (el top 3 ya está en el podio)
  const listEl = document.getElementById("champ-list");
  listEl.innerHTML = "";
  ranking.slice(3).forEach((e, idx) => {
    const i = idx + 3;
    const me = isHuman(e.character.id);
    const row = document.createElement("div");
    row.className = "standings-row" + (me ? " me" : "");
    row.innerHTML =
      `<span class="st-pos">${i + 1}º</span>` +
      `<img src="${e.character.photo}" />` +
      `<span class="st-name">${e.character.name}</span>` +
      `<span class="st-pts">${e.points} pts</span>`;
    listEl.appendChild(row);
  });
  listEl.style.display = ranking.length > 3 ? "flex" : "none";
  showScreen("champion");
}

// Avanza tras ver la clasificación: siguiente mundo o campeón final
function advanceAfterStandings() {
  if (gp.mapPos >= gp.mapList.length - 1) {
    showChampion();
  } else {
    gp.mapPos += 1;
    gp.worldIndex = gp.mapList[gp.mapPos];
    showWorldIntro();
  }
}

// ---------- INPUT GLOBAL ----------
// En los menús aceptamos flechas + WASD y Enter/Space/F (confirmar) y Esc/G
// (volver), para que cualquiera de los dos mandos (teclado o celular J1/J2)
// pueda navegar.
function navAction(code) {
  if (code === "ArrowLeft" || code === "KeyA") return "left";
  if (code === "ArrowRight" || code === "KeyD") return "right";
  if (code === "ArrowUp" || code === "KeyW") return "up";
  if (code === "ArrowDown" || code === "KeyS") return "down";
  if (code === "Enter" || code === "Space" || code === "KeyF") return "ok";
  if (code === "Escape" || code === "KeyG") return "back";
  return null;
}

window.addEventListener("keydown", (e) => {
  // Si se está escribiendo en un campo (p.ej. el código de sala online), el
  // teclado es para el texto, no para navegar el juego.
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  if (e.code === "KeyM") { toggleMusic(); return; } // tecla M: pausar/activar música
  const act = navAction(e.code);
  switch (state) {
    case "title":
      if (act === "ok") showPromo();
      break;

    case "promo":
      if (act === "ok") {
        e.preventDefault(); // que ENTER no active además un enlace enfocado
        if (!e.repeat) closePromo();
      }
      if (act === "back") showScreen("title");
      break;

    case "mode":
      if (act === "left") { modeIndex = Math.max(0, modeIndex - 1); renderModeSelect(); }
      if (act === "right") { modeIndex = Math.min(2, modeIndex + 1); renderModeSelect(); }
      if (act === "ok") chooseMode(modeIndex);
      if (act === "back") showScreen("title");
      break;

    case "select": {
      // columnas reales según el tamaño de pantalla: tarjetas de la primera fila
      const boxes = [...charGrid.children];
      const cols = boxes.filter((b) => b.offsetTop === boxes[0].offsetTop).length;
      const prev = charIndex;
      if (act === "right") charIndex = Math.min(CHARACTERS.length - 1, charIndex + 1);
      if (act === "left") charIndex = Math.max(0, charIndex - 1);
      if (act === "down") charIndex = Math.min(CHARACTERS.length - 1, charIndex + cols);
      if (act === "up") charIndex = Math.max(0, charIndex - cols);
      if (charIndex !== prev) renderCharSelect();   // solo re-suena si cambió
      if (act === "ok") confirmCharacter();
      if (act === "back") {
        // en 2 jugadores, si J2 está eligiendo, Esc vuelve a la elección de J1
        if (numPlayers === 2 && selectingPlayer === 1) {
          selectingPlayer = 0;
          charIndex = playerPicks[0] ?? 0;
          renderCharSelect();
        } else {
          showScreen("mode");
        }
      }
      break;
    }

    case "mapselect": {
      const unlocked = CUPS.map((c, i) => i).filter((i) => !CUPS[i].locked);
      const cur = Math.max(0, unlocked.indexOf(cupIndex));
      if (act === "right") { cupIndex = unlocked[Math.min(unlocked.length - 1, cur + 1)]; renderMapSelect(); }
      if (act === "left") { cupIndex = unlocked[Math.max(0, cur - 1)]; renderMapSelect(); }
      if (act === "ok") confirmCup();
      if (act === "back") showScreen("select");
      break;
    }

    case "worldintro":
      if (act === "ok") startRace();
      if (act === "back") { showScreen("mapselect"); renderMapSelect(); }
      break;

    case "race":
      // Carrera online: la maneja OnlineRace (su propio teclado y vuelta a sala).
      if (window.OnlineRace && window.OnlineRace.active) break;
      // tras la meta: ENTER/ESC/F pasan a la clasificación del Gran Premio
      if (currentRace && currentRace.finished && (act === "ok" || act === "back")) {
        currentRace.stop();
        showStandings();
      } else if (e.code === "Escape") {
        // abandonar la carrera en curso: vuelve a la intro de este mundo
        if (currentRace) currentRace.stop();
        showWorldIntro();
      }
      break;

    case "standings":
      if (window.OnlineRace && window.OnlineRace.inGp) break;  // online: lo maneja OnlineRace
      if (act === "ok") advanceAfterStandings();
      break;

    case "champion":
      if (window.OnlineRace && window.OnlineRace.inGp) break;  // online: lo maneja OnlineRace
      if (act === "ok" || act === "back") showScreen("title");
      break;
  }
});

// Inicializa
renderModeSelect();
renderCharSelect();
showScreen("title");

// Analítica: el juego cargó. Distingue si se abre en celular/tablet o PC.
const isTouchDevice =
  "ontouchstart" in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);
track("game_loaded", { device: isTouchDevice ? "touch" : "desktop" });
