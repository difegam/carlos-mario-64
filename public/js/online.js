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

const Online = (function () {
  "use strict";

  const WS_BASE = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;

  // Estado de la sesión online
  let ws = null;
  let room = null;         // código de la sala (4 chars)
  let myPid = null;        // 1..4 asignado por el servidor
  let isHost = false;      // lo decide el servidor (relay-room.js)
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

  // Mensajes en TIEMPO REAL (fotos del anfitrión / input del invitado): con el
  // socket congestionado (red celular lenta) NO se encolan más, porque eso solo
  // acumula retraso: el juego se ve "trabado" y luego pega un salto. Mejor saltarse
  // ese y mandar el siguiente, ya más fresco. Umbral BAJO a propósito: 6 KB son ~8
  // fotos (~0,3 s) en cola. Se pregunta ANTES de armar el mensaje, para no gastar
  // los eventos que llevaría.
  function canSendNow() {
    return ws && ws.readyState === 1 && ws.bufferedAmount <= 6144;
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
        if (me) {
          isHost = !!me.host;
          myChar = me.char;      // si otro cogió antes el que pedí, no es mío
        }
        // Si el anfitrión se cae EN PLENA carrera, nadie la está simulando:
        // se corta para todos y se vuelve a la sala de espera.
        if (msg.hostLeft && (netRace || loading)) {
          exitRace();
          showLobbyNote("El anfitrión se desconectó. La carrera se detuvo.");
          renderLobby();
          break;
        }
        renderLobby();
        if (msg.hostLeft) showLobbyNote("El anfitrión se fue. " + (isHost ? "Ahora mandas tú." : ""));
        if (gpScreen) showGp(gpScreen);   // en la clasificación: puede que ahora avance yo
        break;

      case "start":
        // El anfitrión arrancó (1ª o siguiente carrera del campeonato).
        beginNetRace(msg);
        break;

      case "gp":
        // Clasificación / campeón que manda el host entre carreras.
        gp = GranPremio.fromJSON(msg.gp);
        showGp(msg.phase);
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
    if (takenByOther(id)) return;
    myChar = id;
    send({ t: "pick", char: id });
    // suena la voz del personaje al elegirlo (igual que en la selección local)
    Sound.voice(id);
    renderLobby();
  }

  function takenByOther(id) {
    return roster.some((p) => p.char === id && p.pid !== myPid);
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

    // Resalta mi personaje y bloquea los que ya tienen otros
    document.querySelectorAll("#lobby-char-grid .lobby-char").forEach((b) => {
      b.classList.toggle("picked", b.dataset.char === myChar);
      b.disabled = takenByOther(b.dataset.char);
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
    gp = new GranPremio(CUPS[0].maps);     // los mismos mundos que la copa local
    hostStartRace();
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

    // Avanzar el campeonato tocando la pantalla (celular): lo mismo que confirmar.
    for (const id of ["screen-standings", "screen-champion", "race-results"]) {
      $(id).addEventListener("click", () => { if (playing()) confirm(); });
    }

    window.addEventListener("keydown", (e) => {
      const ok = e.code === "Enter" || e.code === "KeyF" || e.code === "Space";
      if (playing()) {
        if (e.code === "Escape") exitRace();
        else if (ok && !e.repeat) confirm();
      } else if (e.code === "Escape") {
        if (state === "lobby") leave();
        else if (state === "online") showScreen("mode");
      }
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
  //  CARRERA EN RED (host / invitado) — une race.js con el WebSocket
  // ===========================================================================
  let netRace = null;       // Race en curso
  let loading = false;      // construyendo la siguiente
  let racing = [];          // roster con el que se corre, en orden de jugador
  let sendTimer = null;
  let gp = null;            // GranPremio: lo lleva el host, los demás tienen copia
  let gpScreen = null;      // "standings" | "champion" | null

  // ¿estamos en carrera o entre carreras? (las teclas son nuestras, no del menú)
  function playing() { return !!netRace || loading || gpScreen !== null; }

  function isOnlineHuman(id) { return racing.some((p) => p.char === id); }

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
    const maps = CUPS[0].maps;
    el.innerHTML = `<div style="font-size:46px">🏁</div><div>CARGANDO CARRERA ${maps.indexOf(world) + 1} DE ${maps.length}…</div>`;
    el.style.display = "flex";
  }
  function hideLoading() {
    const el = document.getElementById("net-loading");
    if (el) el.style.display = "none";
  }

  // HOST: lanza la carrera que toca del Gran Premio.
  function hostStartRace() {
    // A quien no eligió se le asigna un personaje libre, aquí y no en cada equipo.
    const taken = new Set(roster.map((p) => p.char));
    const spare = CHARACTERS.filter((c) => !taken.has(c.id));
    const msg = {
      t: "start", world: gp.world, grid: gp.grid(),
      roster: roster.map((p) => ({ ...p, char: p.char || spare.shift().id })),
      music: Sound.music.pick(),   // toda la sala oye la misma canción
    };
    send(msg);
    beginNetRace(msg);
  }

  // cfg = mensaje "start" del host: { world, grid, roster, music }
  function beginNetRace(cfg) {
    // Por pid: índices de jugador iguales en todos los equipos.
    racing = cfg.roster.slice().sort((a, b) => a.pid - b.pid);
    const localIndex = racing.findIndex((p) => p.pid === myPid);
    if (localIndex < 0) return;          // entré cuando ya arrancaba: espero en la sala
    const role = isHost ? "host" : "guest";
    endNetRace();
    gpScreen = null;                     // ya no estamos en clasificación/campeón

    // Feedback YA: pinta "CARGANDO…" y construye el mundo en el siguiente frame,
    // para que el celular no se vea congelado al tocar A.
    loading = true;
    showLoading(cfg.world);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      hideLoading();
      if (!loading) return;              // mientras tanto se canceló
      loading = false;
      setWorld(cfg.world);               // fija el mundo antes de construir la pista
      showScreen("race");
      netRace = new Race(document.getElementById("race-canvas"), {
        players: racing.map((p) => characterById(p.char)),
        grid: cfg.grid,
        net: { role, localIndex },
      });
      netRace.start();
      Sound.music.start(cfg.world, cfg.music);

      // Host: envía fotos. Invitado: envía su input.
      sendTimer = role === "host"
        ? setInterval(() => { if (canSendNow()) send({ t: "state", s: netRace.netSnapshot() }); }, 40)
        : setInterval(() => { if (canSendNow()) send({ t: "input", keys: netRace.localInput() }); }, 50);
    }));
  }

  // Mensajes de red de la carrera (enrutados desde handle()).
  function onNet(msg) {
    if (!netRace) return;
    if (msg.t === "state") {
      netRace.netApply(msg.s);
    } else {
      const i = racing.findIndex((p) => p.pid === msg.pid);
      if (i >= 0) netRace.setRemoteInput(i, msg.keys || {});
    }
  }

  function endNetRace() {
    loading = false;
    clearInterval(sendTimer);
    if (netRace) netRace.stop();
    netRace = null;
  }

  // Abandonar el campeonato: vuelve a la sala.
  function exitRace() {
    gpScreen = null;
    gp = null;
    endNetRace();
    showLobby();
  }

  // ENTER / A / toque: qué significa según dónde estemos.
  function confirm() {
    if (gpScreen === "champion") { exitRace(); return; }
    if (!isHost) return;                 // avanza el anfitrión
    if (gpScreen === "standings") {
      if (!gp.next()) return;
      gpScreen = null;
      hostStartRace();
    } else if (netRace && racePhase() === "results") {
      hostFinishRace();
    }
  }

  // HOST: termina la carrera, suma los puntos y manda clasificación/campeón.
  function hostFinishRace() {
    gp.score(netRace.standings());
    const phase = gp.isLast ? "champion" : "standings";
    send({ t: "gp", phase, gp });
    showGp(phase);
  }

  // Pinta la clasificación o el campeón (host e invitados).
  function showGp(phase) {
    endNetRace();                        // corta la carrera antes de mostrar
    gpScreen = phase;
    if (phase === "champion") {
      renderChampion(gp.standings(), isOnlineHuman,
        isHost ? "Toca A / ENTER para volver a la sala" : "¡Fin del campeonato!");
    } else {
      renderStandings(gp, isOnlineHuman,
        isHost ? "Toca A / ENTER para la siguiente carrera" : "Esperando al anfitrión…");
    }
  }

  return {
    enter,
    get playing() { return playing(); },
  };
})();
