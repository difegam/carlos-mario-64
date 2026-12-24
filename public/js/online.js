// =============================================================================
//  Carlos Mario 64 — Multijugador ONLINE (lobby + sala), lado del navegador
//  -----------------------------------------------------------
//  Cada persona abre el juego en SU celular y entra a una "sala" con un código
//  corto (o por un enlace compartido ?sala=XXXX). Dentro de la sala:
//    - El primero en entrar es el ANFITRIÓN (host): su navegador simula la
//      carrera de verdad (race.js) y transmite el estado.
//    - Los demás son INVITADOS: mandan su input y dibujan lo que llega del host.
//
//  Este archivo maneja el lobby (crear/unirse, elegir personaje, arrancar), une
//  race.js con el WebSocket durante la carrera y lleva el campeonato.
// =============================================================================

(function () {
  "use strict";

  const WS_BASE = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;

  // Estado de la sesión online
  let ws = null;
  let room = null;         // código de la sala (4 chars)
  let myPid = null;        // 1..4 asignado por el servidor
  let isHost = false;
  let roster = [];         // [{pid, name, char, host}]
  let myChar = null;       // id del personaje elegido

  // ---- Utilidades ----
  const $ = (id) => document.getElementById(id);

  // Código legible de 4 caracteres (sin letras/números ambiguos).
  function makeCode() {
    const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 4; i++) s += ABC[Math.floor(Math.random() * ABC.length)];
    return s;
  }

  function cleanCode(raw) {
    return (raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  }

  function shareLink() {
    return location.origin.replace(/\/$/, "") + "/?sala=" + encodeURIComponent(room);
  }

  // ---------------------------------------------------------------------------
  //  Conexión WebSocket (rol "player")
  // ---------------------------------------------------------------------------
  function connect() {
    try {
      ws = new WebSocket(WS_BASE + "/ws?room=" + encodeURIComponent(room));
    } catch (_) {
      showError("No pude conectar. Revisa tu internet e inténtalo de nuevo.");
      return;
    }

    ws.onopen = () => {
      ws.send(JSON.stringify({ t: "hello", role: "player", room, char: myChar, name: "" }));
    };

    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch (_) { return; }
      handle(msg);
    };

    ws.onclose = () => {
      // Si seguimos en el lobby, avisamos; si ya estamos en carrera lo maneja race.js.
      if (state === "lobby") showLobbyNote("Se perdió la conexión. Vuelve a entrar.");
    };
    ws.onerror = () => { try { ws.close(); } catch (_) {} };
  }

  function send(obj) {
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify(obj)); } catch (_) {}
    }
  }

  // Envío en TIEMPO REAL (snapshots del host / input del invitado): si el socket
  // está congestionado (red celular lenta), NO encolamos más mensajes. Encolar
  // solo acumula retraso: el juego se ve "trabado" y luego pega un salto. Es mejor
  // descartar ese frame y mandar el siguiente estado, ya más fresco, cuando el
  // buffer se vacíe. bufferedAmount = bytes aún sin salir del navegador.
  function sendRealtime(obj) {
    if (!ws || ws.readyState !== 1) return;
    // Umbral BAJO a propósito: cada snapshot pesa ~0,7 KB, así que 6 KB son ~8
    // snapshots (~0,3 s) ya en cola. Pasado eso, seguir encolando solo acumula
    // retraso: el juego se siente "lento" y da saltos. Mejor soltar este frame y
    // mandar el siguiente estado, más fresco, cuando la cola baje. (Antes eran
    // 16 KB ≈ casi 1 s de lag acumulado antes de reaccionar.)
    if (ws.bufferedAmount > 6144) return;
    try { ws.send(JSON.stringify(obj)); } catch (_) {}
  }

  function handle(msg) {
    switch (msg.t) {
      case "welcome":
        myPid = msg.pid;
        isHost = !!msg.host;
        // Al entrar, si ya habíamos elegido personaje lo reafirmamos.
        if (myChar) send({ t: "pick", char: myChar });
        showLobby();
        break;

      case "full":
        showError("La sala está llena (máximo 4 jugadores).");
        disconnect();
        break;

      case "roster":
        roster = msg.players || [];
        // ¿me quedé como host? (p.ej. si el anfitrión se fue)
        const me = roster.find((p) => p.pid === myPid);
        if (me) isHost = !!me.host;
        // Si el anfitrión se cae EN PLENA carrera, nadie la está simulando:
        // se corta para todos y se vuelve a la sala de espera.
        if (msg.hostLeft && raceActive) {
          exitRace();
          showLobbyNote("El anfitrión se desconectó. La carrera se detuvo.");
          renderLobby();
          break;
        }
        if (msg.hostLeft) showLobbyNote("El anfitrión se fue. " + (isHost ? "Ahora mandas tú." : ""));
        renderLobby();
        break;

      case "start":
        // El anfitrión arrancó (1ª o siguiente carrera del campeonato).
        beginNetRace(msg);
        break;

      case "gp":
        // Clasificación / campeón que manda el host entre carreras.
        showGp(msg);
        break;

      // "state" e "input" los consume la carrera en red.
      case "state":
      case "input":
        onNet(msg);
        break;
    }
  }

  function disconnect() {
    try { if (ws) ws.close(); } catch (_) {}
    ws = null;
  }

  // ---------------------------------------------------------------------------
  //  Pantalla: crear / unirse
  // ---------------------------------------------------------------------------
  function enter() {
    // Resetea el estado de sala por si venía de una partida anterior.
    disconnect();
    room = null; myPid = null; isHost = false; roster = []; myChar = null;
    showError("");
    $("online-code").value = "";
    showScreen("online");
    setTimeout(() => $("online-code").focus(), 50);
  }

  function createRoom() {
    room = makeCode();
    openRoom();
  }

  function joinRoom(code) {
    const c = cleanCode(code);
    if (c.length < 4) { showError("El código tiene 4 letras/números."); return; }
    room = c;
    openRoom();
  }

  function openRoom() {
    showError("");
    connect();
  }

  function showError(txt) {
    const el = $("online-error");
    if (el) el.textContent = txt || "";
  }

  // ---------------------------------------------------------------------------
  //  Pantalla: lobby (sala de espera)
  // ---------------------------------------------------------------------------
  let charGridBuilt = false;

  function showLobby() {
    buildCharGrid();
    $("lobby-code").textContent = room;
    renderLobby();
    showLobbyNote("");
    showScreen("lobby");
  }

  function buildCharGrid() {
    if (charGridBuilt) return;
    const grid = $("lobby-char-grid");
    grid.innerHTML = "";
    CHARACTERS.forEach((c) => {
      const box = document.createElement("button");
      box.type = "button";
      box.className = "lobby-char";
      box.dataset.char = c.id;
      box.innerHTML =
        '<img src="' + c.photo + '" alt="' + c.name + '" />' +
        '<span>' + c.name + '</span>';
      box.addEventListener("click", () => pickChar(c.id));
      grid.appendChild(box);
    });
    charGridBuilt = true;
  }

  function pickChar(id) {
    myChar = id;
    send({ t: "pick", char: id });
    // suena la voz del personaje al elegirlo (igual que en la selección local)
    if (window.playCharVoice) window.playCharVoice(id);
    renderLobby();
  }

  function renderLobby() {
    // Lista de jugadores conectados
    const list = $("lobby-players");
    if (list) {
      list.innerHTML = "";
      roster.forEach((p) => {
        const ch = CHARACTERS.find((c) => c.id === p.char);
        const row = document.createElement("div");
        row.className = "lobby-player" + (p.pid === myPid ? " me" : "");
        row.innerHTML =
          '<span class="lp-slot">P' + p.pid + '</span>' +
          (ch ? '<img class="lp-face" src="' + ch.photo + '" />'
              : '<span class="lp-face empty">?</span>') +
          '<span class="lp-name">' + (p.pid === myPid ? "TÚ" : (p.name || ("Jugador " + p.pid))) +
            (p.host ? ' 👑' : '') + '</span>' +
          '<span class="lp-char">' + (ch ? ch.name : "eligiendo…") + '</span>';
        list.appendChild(row);
      });
    }

    // Resalta mi personaje elegido
    document.querySelectorAll("#lobby-char-grid .lobby-char").forEach((b) => {
      b.classList.toggle("picked", b.dataset.char === myChar);
    });

    // Botón de arrancar: solo el host, y solo si ya eligió personaje.
    const startBtn = $("lobby-start");
    const wait = $("lobby-wait");
    if (isHost) {
      const ready = !!myChar;
      startBtn.style.display = "";
      startBtn.disabled = !ready;
      startBtn.textContent = ready ? "¡EMPEZAR!" : "ELIGE TU PERSONAJE";
      wait.style.display = "none";
    } else {
      startBtn.style.display = "none";
      wait.style.display = "";
      wait.textContent = myChar
        ? "Esperando a que el anfitrión arranque…"
        : "Elige tu personaje y espera al anfitrión…";
    }
  }

  function showLobbyNote(txt) {
    // Reutiliza el área de "wait" como avisador puntual cuando hay texto.
    if (!txt) return;
    const wait = $("lobby-wait");
    if (wait) { wait.style.display = ""; wait.textContent = txt; }
  }

  // El host arranca el campeonato: reinicia puntos y lanza la 1ª carrera.
  function hostStart() {
    if (!isHost || !myChar) return;
    champPoints = {};
    champIdx = 0;
    const seed = (Math.random() * 1e9) | 0;
    // El host elige la canción y la manda: así toda la sala oye la misma.
    const music = pickRandomMusic();
    const payload = { t: "start", seed, world: GP_WORLDS[0], cup: 0, roster, music };
    send(payload);
    beginNetRace(payload);     // el host también arranca su propia carrera
  }

  // ---------------------------------------------------------------------------
  //  Compartir enlace
  // ---------------------------------------------------------------------------
  async function doShare() {
    const url = shareLink();
    const data = { title: "Carlos Mario 64", text: "¡Únete a mi carrera! Código " + room, url };
    try {
      if (navigator.share) { await navigator.share(data); return; }
    } catch (_) { /* el usuario canceló */ return; }
    try {
      await navigator.clipboard.writeText(url);
      showLobbyNote("Enlace copiado: " + url);
    } catch (_) {
      showLobbyNote("Comparte este enlace: " + url);
    }
  }

  // ---------------------------------------------------------------------------
  //  Eventos de la UI
  // ---------------------------------------------------------------------------
  function wire() {
    $("online-create").addEventListener("click", createRoom);
    $("online-join").addEventListener("click", () => joinRoom($("online-code").value));
    $("online-code").addEventListener("keydown", (e) => {
      if (e.key === "Enter") joinRoom($("online-code").value);
    });
    $("online-code").addEventListener("input", (e) => {
      e.target.value = cleanCode(e.target.value);
    });
    $("lobby-share").addEventListener("click", doShare);
    $("lobby-start").addEventListener("click", hostStart);

    // Avanzar el campeonato tocando en cualquier parte de la pantalla (celular).
    $("screen-standings").addEventListener("click", () => {
      if (gpScreen === "standings" && isHostFlag) hostNextRace();
    });
    $("screen-champion").addEventListener("click", () => {
      if (gpScreen === "champion") exitRace();
    });
    // Tras la meta: tocar los resultados avanza (host) el campeonato.
    const results = document.getElementById("race-results");
    if (results) results.addEventListener("click", () => {
      if (!raceActive || !netRace) return;
      if ((netRace.finished || netRace._resultsShown) && isHostFlag) hostFinishRace();
    });

    // ESC / "atrás" dentro de online: volver y cerrar la sala.
    window.addEventListener("keydown", (e) => {
      if (e.code !== "Escape") return;
      if (state === "lobby") { leave(); }
      else if (state === "online") { showScreen("mode"); }
    });
  }

  function leave() {
    disconnect();
    room = null; myPid = null; isHost = false; roster = [];
    showScreen("mode");
  }

  // ---------------------------------------------------------------------------
  //  Enlace compartido: ?sala=XXXX entra directo a esa sala al abrir el juego.
  // ---------------------------------------------------------------------------
  function checkInviteLink() {
    const code = cleanCode(new URLSearchParams(location.search).get("sala") || "");
    if (code.length === 4) {
      // Entra directo al lobby de esa sala, saltando el menú.
      room = code;
      // Quien entra por invitación también ve el anuncio antes de la sala.
      showPromo(() => {
        showScreen("online"); // muestra errores de conexión mientras entra
        connect();
      });
    }
  }

  // ---------------------------------------------------------------------------
  //  Arranque
  // ---------------------------------------------------------------------------
  function init() {
    wire();
    checkInviteLink();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // ===========================================================================
  //  CARRERA EN RED (host / invitado) — orquesta race.js con el WebSocket
  // ===========================================================================
  let netRace = null;
  let isHostFlag = false;
  let pidIndex = {};        // pid -> índice de jugador en la carrera
  let raceActive = false;
  let snapTimer = null, inputTimer = null;
  let raceKeysWired = false;

  // ---- Campeonato: 4 carreras seguidas sumando puntos, luego el campeón ----
  const GP_WORLDS = CUPS[0].maps;        // los mismos mundos que la copa local
  let champPoints = null;                // (host) id de personaje -> puntos
  let champIdx = 0;                      // índice de la carrera actual
  let gpScreen = null;                   // "standings" | "champion" | null

  function isOnlineHuman(id) { return roster.some((p) => p.char === id); }

  function stopTimers() {
    if (snapTimer) { clearInterval(snapTimer); snapTimer = null; }
    if (inputTimer) { clearInterval(inputTimer); inputTimer = null; }
  }

  // Overlay "CARGANDO…" para dar feedback inmediato mientras se construye el
  // mundo nuevo (la escena 3D pesa y congela ~1-2s en el celular).
  function showLoading(world) {
    let el = document.getElementById("net-loading");
    if (!el) {
      el = document.createElement("div");
      el.id = "net-loading";
      el.style.cssText = "position:fixed;inset:0;z-index:99998;display:flex;" +
        "flex-direction:column;align-items:center;justify-content:center;gap:14px;" +
        "background:radial-gradient(circle at 50% 40%,#124a2e,#071a16);" +
        "color:#ffe600;font:800 22px system-ui,sans-serif;letter-spacing:1px;";
      document.body.appendChild(el);
    }
    const n = GP_WORLDS.indexOf(world); const idx = n >= 0 ? n + 1 : 1;
    el.innerHTML = `<div style="font-size:46px">🏁</div><div>CARGANDO CARRERA ${idx} DE ${GP_WORLDS.length}…</div>`;
    el.style.display = "flex";
  }
  function hideLoading() {
    const el = document.getElementById("net-loading");
    if (el) el.style.display = "none";
  }

  // cfg = mensaje "start" del host: { world, roster, music }
  function beginNetRace(cfg) {
    // Roster ordenado por pid -> índices de jugador estables en todos los equipos.
    const r = (cfg.roster || roster).slice().sort((a, b) => a.pid - b.pid);
    // Completa los personajes no elegidos con los que queden libres.
    const used = new Set(r.map((p) => p.char).filter(Boolean));
    const spare = CHARACTERS.filter((c) => !used.has(c.id)).map((c) => c.id);
    const chars = r.map((p) => {
      const id = p.char || spare.shift() || CHARACTERS[0].id;
      return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
    });

    const localIndex = Math.max(0, r.findIndex((p) => p.pid === myPid));
    pidIndex = {};
    r.forEach((p, i) => { pidIndex[p.pid] = i; });
    isHostFlag = isHost;
    gpScreen = null;                     // ya no estamos en clasificación/campeón

    // Feedback YA: pinta "CARGANDO…" y construye el mundo en el siguiente frame,
    // para que el celular no se vea congelado al tocar A.
    showLoading(cfg.world || 0);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setWorld(cfg.world || 0);          // fija el mundo antes de construir la pista
      showScreen("race");
      const canvas = document.getElementById("race-canvas");
      netRace = new Race(canvas, chars, null, null);
      netRace.setNet({ role: isHostFlag ? "host" : "guest", localIndex });
      netRace.start();
      raceActive = true;
      window.__netRace = netRace;   // la lee touch.js (y sirve para depurar)
      hideLoading();

      setMusicForWorld(cfg.world || 0, cfg.music);  // misma canción que el host
      startMusic();

      // Host: envía snapshots. Invitado: envía su input.
      stopTimers();
      if (isHostFlag) {
        snapTimer = setInterval(() => {
          if (raceActive && netRace) sendRealtime({ t: "state", s: netRace.netSnapshot() });
        }, 40);
      } else {
        inputTimer = setInterval(() => {
          if (raceActive && netRace) sendRealtime({ t: "input", keys: netRace.netLocalInput() });
        }, 50);
      }
      wireRaceKeys();
    }));
  }

  // Mensajes de red de la carrera (enrutados desde handle()).
  function onNet(msg) {
    if (!raceActive || !netRace) return;
    if (msg.t === "state" && !isHostFlag) {
      netRace.netApply(msg.s);
    } else if (msg.t === "input" && isHostFlag) {
      const idx = pidIndex[msg.pid];
      if (idx != null) netRace.setRemoteInput(idx, msg.keys || {});
    }
  }

  function endNetRace() {
    raceActive = false;
    stopTimers();
    if (netRace) { try { netRace.stop(); } catch (_) {} netRace = null; }
    window.__netRace = null;             // no retener la escena terminada
  }

  // Abandonar el campeonato: vuelve a la sala y limpia los puntos.
  function exitRace() {
    gpScreen = null;
    champPoints = null; champIdx = 0;
    endNetRace();
    showLobby();
  }

  // ---- Campeonato: avanzar entre carreras ----

  // HOST: termina la carrera actual, suma los puntos y manda clasificación/campeón.
  function hostFinishRace() {
    if (!isHostFlag || !netRace) return;
    // Ranking de los 8 corredores (llegados por orden; el resto por progreso).
    const ranking = netRace.racers
      .map((rc) => ({ id: rc.character.id, rank: netRace._rankOf(rc) }))
      .sort((a, b) => b.rank - a.rank);
    champPoints = champPoints || {};
    ranking.forEach((e, i) => {
      champPoints[e.id] = (champPoints[e.id] || 0) + (PLACE_POINTS[i] || 0);
    });
    const isLast = champIdx >= GP_WORLDS.length - 1;
    const payload = { phase: isLast ? "champion" : "standings", points: champPoints,
                      raceNum: champIdx + 1, totalRaces: GP_WORLDS.length };
    send(Object.assign({ t: "gp" }, payload));
    showGp(payload);
  }

  // HOST: desde la clasificación, arranca la siguiente carrera.
  function hostNextRace() {
    if (!isHostFlag) return;
    champIdx++;
    const world = GP_WORLDS[champIdx] || 0;
    const seed = (Math.random() * 1e9) | 0;
    const music = pickRandomMusic();   // misma canción para toda la sala
    send({ t: "start", seed, world, cup: 0, roster, music });
    beginNetRace({ world, roster, music });
  }

  // Pinta la clasificación o el campeón (host e invitados) con los puntos del host.
  function showGp(data) {
    if (raceActive) endNetRace();          // corta la carrera antes de mostrar
    gpScreen = data.phase;
    const ranking = Object.keys(data.points || {})
      .map((id) => ({ character: CHARACTERS.find((c) => c.id === id), points: data.points[id] }))
      .filter((e) => e.character)
      .sort((a, b) => b.points - a.points);
    if (data.phase === "champion") renderChampion(ranking);
    else renderStandings(ranking, data);
  }

  function renderStandings(ranking, data) {
    $("standings-head").textContent = `CLASIFICACIÓN · CARRERA ${data.raceNum} DE ${data.totalRaces}`;
    const listEl = $("standings-list");
    listEl.innerHTML = "";
    ranking.forEach((e, i) => listEl.appendChild(standingsRow(e, i, isOnlineHuman)));
    $("standings-hint").textContent = isHostFlag
      ? "Toca A / ENTER para la siguiente carrera"
      : "Esperando al anfitrión…";
    showScreen("standings");
  }

  function renderChampion(ranking) {
    renderPodium(ranking, isOnlineHuman);
    const hint = document.querySelector("#screen-champion .hint");
    if (hint) hint.textContent = isHostFlag ? "Toca A / ENTER para volver a la sala" : "¡Fin del campeonato!";
    showScreen("champion");
  }

  function wireRaceKeys() {
    if (raceKeysWired) return;
    raceKeysWired = true;
    window.addEventListener("keydown", (e) => {
      const confirm = e.code === "Enter" || e.code === "KeyF" || e.code === "Space";
      // --- Pantalla de clasificación (entre carreras) ---
      if (gpScreen === "standings") {
        if (e.code === "Escape") { exitRace(); return; }
        if (confirm && isHostFlag) hostNextRace();
        return;
      }
      // --- Pantalla de campeón (fin del campeonato) ---
      if (gpScreen === "champion") {
        if (confirm || e.code === "Escape") exitRace();
        return;
      }
      // --- En carrera ---
      if (!raceActive || !netRace) return;
      if (e.code === "Escape") { exitRace(); return; }
      if ((netRace.finished || netRace._resultsShown) && confirm) {
        if (isHostFlag) hostFinishRace();   // el host avanza el campeonato
        // el invitado espera a que el host avance
      }
    });
  }

  // Estado que consultan main.js y touch.js
  window.OnlineRace = {
    get active() { return raceActive; },
    get inGp() { return gpScreen != null; },
  };

  // API pública usada por main.js
  window.Online = { enter };
})();
