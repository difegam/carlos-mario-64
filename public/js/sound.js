// =============================================================================
//  SONIDO: efectos, voces, motor y música
//  -----------------------------------------------------------
//    Sound.play("thunder")     suena un efecto (ver CLIPS y SYNTHS)
//    Sound.stop("reten")       lo corta
//    Sound.voice(id) / Sound.stopVoice()
//    Sound.engine(0..1)        motor a ese nivel; null lo apaga
//    Sound.unlock()            llamar desde un gesto REAL del usuario
//    Sound.music               pick(), start(mundo, pista), stop(), toggle()
//
//  Cómo suenan los archivos: por WebAudio, con el <audio> HTML solo de respaldo.
//  Los <audio> fallaban a ratos (no habían cargado, no se solapan, iOS limita los
//  simultáneos); un buffer ya decodificado siempre suena.
//
//  Para un efecto nuevo con archivo basta una línea en CLIPS.
// =============================================================================

const Sound = (function () {
  "use strict";

  // url (o varias: se elige una al azar), volumen y, si hace falta, los ms que
  // deben pasar entre dos seguidos para que no se amontonen.
  const CLIPS = {
    bump:      { urls: ["sonidos/golpe_choque.mp3"], vol: 0.9, gap: 60 },
    crash:     { urls: ["sonidos/choqueA.mp3", "sonidos/choqueB.mp3"], vol: 0.95, gap: 80 },
    thunder:   { urls: ["sonidos/rayo.mp3"], vol: 0.9 },
    rempalago: { urls: ["sonidos/rempalago.mp3"], vol: 1.0 },
    raceStart: { urls: ["sonidos/inicio.mp3"], vol: 0.95 },
    reten:     { urls: ["sonidos/reten.mp3?v=42"], vol: 1.0 },
  };
  const VOICES = {};
  CHARACTERS.forEach((c) => { VOICES[c.id] = { urls: [`sonidos/voces/${c.id}.mp3`], vol: 0.9 }; });

  let ctx = null;

  // El AudioContext, creado la primera vez que hace falta (null si no hay).
  function ensureContext() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { return null; }
      Object.values(CLIPS).forEach(load);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  // ---------------- Archivos ----------------
  for (const clip of [...Object.values(CLIPS), ...Object.values(VOICES)]) {
    clip.buffers = [];
    clip.last = -Infinity;
    clip.node = null;          // nodo WebAudio en curso
    clip.fallback = new Audio(clip.urls[0]);
    clip.fallback.preload = "auto";
    clip.fallback.volume = clip.vol;
  }

  function load(clip) {
    if (!ctx || clip.loading) return;
    clip.loading = true;
    Promise.all(clip.urls.map((url, i) => clip.buffers[i] || fetch(url)
      .then((r) => r.arrayBuffer())
      // (Forma con callbacks: Safari viejo no devuelve promesa.)
      .then((data) => new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(data, resolve, reject);
        if (p) p.catch(() => {});   // el fallo ya llega por reject
      }))
      .then((buffer) => { clip.buffers[i] = buffer; })))
      .catch(() => {})
      .then(() => { clip.loading = false; });
  }

  function playClip(clip) {
    const audio = ensureContext();
    const now = performance.now();
    if (now - clip.last < (clip.gap || 0)) return;
    clip.last = now;
    const buffer = audio && clip.buffers[(Math.random() * clip.urls.length) | 0];
    if (buffer) {
      const node = audio.createBufferSource();
      node.buffer = buffer;
      const gain = audio.createGain();
      gain.gain.value = clip.vol;
      node.connect(gain).connect(audio.destination);
      node.onended = () => { if (clip.node === node) clip.node = null; };
      node.start();
      clip.node = node;
      return;
    }
    load(clip);                // que esté listo para la próxima
    try { clip.fallback.currentTime = 0; clip.fallback.play().catch(() => {}); } catch (e) {}
  }

  function stopClip(clip) {
    if (clip.node) { try { clip.node.stop(); } catch (_) {} clip.node = null; }
    try { clip.fallback.pause(); clip.fallback.currentTime = 0; } catch (_) {}
  }

  // ---------------- Efectos sintetizados (sin archivo) ----------------
  // Un oscilador con su volumen: arranca en t0 y se apaga en dur segundos.
  function tone(t0, type, from, to, sweep, vol, dur) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    osc.frequency.exponentialRampToValueAtTime(to, t0 + sweep);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.01);
  }

  function noise(t0, dur, filterType, freq, shape, sample) {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = sample(i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.value = freq;
    const gain = ctx.createGain();
    shape(gain.gain);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t0); src.stop(t0 + dur);
  }

  let lastFirework = 0;
  const SYNTHS = {
    // Recoger la caja mágica (chirp)
    item(t0) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      gain.connect(ctx.destination);
      [660, 880, 1320].forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, t0 + i * 0.07);
        osc.connect(gain);
        osc.start(t0 + i * 0.07);
        osc.stop(t0 + i * 0.07 + 0.1);
      });
    },
    // Disparo de caparazón (pew descendente)
    shoot(t0) { tone(t0, "square", 880, 180, 0.22, 0.25, 0.25); },
    // Activar poder (zap ascendente)
    power(t0) { tone(t0, "triangle", 300, 1200, 0.18, 0.2, 0.22); },
    // Bola de fuego (whoosh con crepitar)
    fire(t0) {
      noise(t0, 0.35, "bandpass", 1200, (g) => {
        g.setValueAtTime(0.35, t0);
        g.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      }, () => Math.random() * 2 - 1);
      tone(t0, "sawtooth", 320, 90, 0.3, 0.2, 0.32);
    },
    // Estrella: arpegio brillante tipo invencibilidad (Do-Mi-Sol-Do-Mi-Sol)
    star(t0) {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => {
        const osc = ctx.createOscillator(); osc.type = "square";
        const gain = ctx.createGain();
        const t = t0 + i * 0.09;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.22, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t); osc.stop(t + 0.19);
      });
    },
    // Pólvora (Mundo 4): "boom" grave + crepitar. Volumen bajo para no tapar la música.
    firework(t0) {
      const now = performance.now();
      if (now - lastFirework < 120) return;    // evita solapes
      lastFirework = now;
      tone(t0, "sine", 130, 42, 0.35, 0.18, 0.4);
      const t1 = t0 + 0.05;
      noise(t1, 0.5, "highpass", 1200, (g) => {
        g.setValueAtTime(0.0, t1);
        g.linearRampToValueAtTime(0.12, t1 + 0.04);
        g.exponentialRampToValueAtTime(0.001, t1 + 0.45);
      }, (k) => (Math.random() * 2 - 1) * (1 - k));
    },
  };

  function play(name) {
    if (CLIPS[name]) { playClip(CLIPS[name]); return; }
    if (!SYNTHS[name]) { console.warn("Sonido desconocido:", name); return; }
    if (ensureContext() && ctx.state === "running") SYNTHS[name](ctx.currentTime);
  }

  // ---------------- Voces: solo una a la vez ----------------
  let speaking = null;
  function stopVoice() {
    if (speaking) stopClip(speaking);
    speaking = null;
  }
  function voice(id) {
    stopVoice();
    speaking = VOICES[id] || null;
    if (speaking) playClip(speaking);
  }

  // ---------------- Motor: sonido continuo ----------------
  let motor = null;
  function startMotor() {
    if (!ensureContext()) return;
    const osc1 = ctx.createOscillator(); osc1.type = "sawtooth";
    const osc2 = ctx.createOscillator(); osc2.type = "square"; osc2.detune.value = -8;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700;
    const gain = ctx.createGain(); gain.gain.value = 0.0001;
    osc1.connect(lp); osc2.connect(lp); lp.connect(gain); gain.connect(ctx.destination);
    osc1.start(); osc2.start();
    motor = { osc1, osc2, lp, gain };
  }
  function engine(level) {
    if (level === null) {
      if (!motor) return;
      const { osc1, osc2, gain } = motor;
      motor = null;
      gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
      osc1.stop(ctx.currentTime + 0.4); osc2.stop(ctx.currentTime + 0.4);
      return;
    }
    if (!motor) startMotor();
    if (!motor) return;
    const pct = Math.max(0, Math.min(1, level));
    const t = ctx.currentTime;
    const f = 55 + pct * 150;                 // rpm sube con la velocidad
    motor.osc1.frequency.setTargetAtTime(f, t, 0.08);
    motor.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    motor.lp.frequency.setTargetAtTime(500 + pct * 1700, t, 0.1);
    motor.gain.gain.setTargetAtTime(0.02 + pct * 0.03, t, 0.1);
  }

  // ---------------- Música de fondo ----------------
  // Ya NO va una canción fija por mundo: en cada carrera se elige una al azar, sin
  // repetir la que acaba de sonar.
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
  const song = new Audio(MUSIC_POOL[0]);
  song.loop = true;
  song.preload = "auto";
  song.volume = 0.5;
  let lastSong = null;
  let userPaused = false;      // true si el jugador la apagó a propósito
  const button = document.getElementById("music-toggle");

  function paintButton() {
    const off = song.paused || song.muted;
    button.textContent = off ? "🔇" : "🔊";
    button.classList.toggle("muted", off);
  }

  const music = {
    pick() {
      const options = MUSIC_POOL.filter((s) => s !== lastSong);
      return (lastSong = options[(Math.random() * options.length) | 0]);
    },
    // El mundo solo decide el volumen (musicVolume en track.js). Online, el
    // anfitrión elige la pista para que TODA la sala oiga la misma.
    start(worldIndex, src = music.pick()) {
      lastSong = src;
      song.volume = WORLDS[worldIndex]?.musicVolume ?? 0.5;
      song.src = src;
      song.load();
      ensureContext();
      if (userPaused) return;             // si el jugador la apagó, respétalo
      song.play().then(paintButton).catch(() => {});
    },
    stop() { song.pause(); paintButton(); },
    toggle() {
      userPaused = !song.paused;
      if (userPaused) song.pause(); else song.play().catch(() => {});
      paintButton();
    },
  };
  button.addEventListener("click", (e) => { e.stopPropagation(); music.toggle(); });
  paintButton();

  // ---------------- Desbloqueo ----------------
  // Los <audio> quedan bloqueados hasta que haya un gesto REAL en el PC. Al jugar
  // solo desde el celular ese gesto no ocurre, así que en el primero que haya se
  // "ceba" cada clip (play+pause en silencio) para dejarlos listos.
  let unlocked = false;
  function prime(a) {
    if (!a.paused) return;
    try {
      const wasMuted = a.muted;
      a.muted = true;
      const restore = () => { try { a.pause(); a.currentTime = 0; } catch (_) {} a.muted = wasMuted; };
      const p = a.play();
      if (p && p.then) p.then(restore).catch(() => { a.muted = wasMuted; });
      else restore();
    } catch (_) {}
  }
  function unlock() {
    ensureContext();
    if (unlocked) return;
    unlocked = true;
    const clips = [...Object.values(CLIPS), ...Object.values(VOICES)];
    [...clips.map((c) => c.fallback), song].forEach(prime);
    Object.values(VOICES).forEach(load);
  }

  // Solo los gestos de verdad (isTrusted) desbloquean; las teclas sintéticas del
  // mando del celular no cuentan para el navegador.
  for (const type of ["pointerdown", "keydown"]) {
    window.addEventListener(type, (e) => { if (e.isTrusted) unlock(); else ensureContext(); });
  }
  // Al volver a la app el navegador suele dejar el audio "suspendido".
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ctx) ensureContext(); });

  return {
    play, stop: (name) => stopClip(CLIPS[name]), voice, stopVoice, engine, music, unlock,
  };
})();
