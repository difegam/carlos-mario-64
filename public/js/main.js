// Máquina de estados: Title -> Anuncio Jovex -> Mode Select -> Character Select -> World Intro -> Race

const screens = {
  title: document.getElementById("screen-title"),
  mode: document.getElementById("screen-mode"),
  select: document.getElementById("screen-select"),
  mapselect: document.getElementById("screen-mapselect"),
  worldintro: document.getElementById("screen-worldintro"),
  race: document.getElementById("screen-race"),
  trackselect: document.getElementById("screen-trackselect"),
  standings: document.getElementById("screen-standings"),
  champion: document.getElementById("screen-champion"),
  online: document.getElementById("screen-online"),
  lobby: document.getElementById("screen-lobby"),
  promo: document.getElementById("screen-promo"),
};

let state = "title";
let modeIndex = 0; // 0 = 1 jugador, 1 = 2 jugadores (pantalla dividida), 2 = online, 3 = contrarreloj
let charIndex = 0;
let cupIndex = 0;  // copa seleccionada en el MAP SELECT
let selectedCharacter = null;        // 1er jugador (compat)
let selectedCharacters = [];         // personajes elegidos (1 o 2)
let numPlayers = 1;                  // 1 o 2 jugadores
let timeTrial = false;               // modo contrarreloj (un jugador)
let trialWorld = 0;                  // pista elegida en contrarreloj
let trialEndedAt = 0;
let selectingPlayer = 0;            // a quién le toca elegir (0 = J1, 1 = J2)
let playerPicks = [null, null];     // índice de personaje elegido por cada jugador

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

let gp = null;         // GranPremio en curso (gran-premio.js)

// Puntúa la carrera recién corrida (ids en orden de llegada)
function recordRaceResult(order) {
  if (!gp.score(order)) return;
  // Puesto del/los jugador(es) humano(s) en esta carrera
  const places = order.map((id, i) => (isHuman(id) ? i + 1 : 0)).filter(Boolean);
  track("race_finish", {
    race_number: gp.raceNumber,
    world: WORLDS[gp.world].name,
    players: numPlayers,
    player1_place: places[0] || null,
    player2_place: places[1] || null,
  });
}

// La primera carrera sale con parrilla aleatoria (no siempre se sale de primero)
function randomGrid() {
  const ids = CHARACTERS.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.remove("active"));
  screens[name].classList.add("active");
  state = name;
  // al salir de la selección, corta la voz del personaje
  if (name !== "select") Sound.stopVoice();
  // la canción de fondo y el motor solo suenan en la carrera
  if (name !== "race") { Sound.music.stop(); Sound.engine(null); }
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

// Elige un modo: 0 = 1 jugador, 1 = 2 jugadores (pantalla dividida), 2 = ONLINE,
// 3 = CONTRARRELOJ.
function chooseMode(i) {
  modeIndex = i;
  renderModeSelect();
  if (i === 2) {
    track("mode_select", { players: "online" });
    Online.enter();
    return;
  }
  numPlayers = i === 1 ? 2 : 1;
  timeTrial = i === 3;
  track("mode_select", { players: timeTrial ? "contrarreloj" : numPlayers });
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
  if (state === "select") Sound.voice(c.id);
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
  if (timeTrial) { showTrackSelect(); return; }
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
  gp = new GranPremio(cup.maps);   // corre la copa (sus mapas en orden)
  showWorldIntro();
}

// ---------- WORLD INTRO (dinámica según el mundo del GP) ----------
function showWorldIntro() {
  const w = WORLDS[gp.world];
  document.getElementById("worldintro-progress").textContent =
    gp.totalRaces > 1 ? `CARRERA ${gp.raceNumber} DE ${gp.totalRaces}` : "CARRERA";
  document.getElementById("worldintro-title").textContent = w.name;
  document.getElementById("worldintro-name").textContent = w.subtitle;
  document.getElementById("worldintro-face").style.backgroundImage = `url(${selectedCharacter.photo})`;
  showScreen("worldintro");
}

// ---------- RACE ----------
function startRace() {
  setWorld(gp.world);    // fija el mundo activo antes de construir la pista
  const w = WORLDS[gp.world];
  track("race_start", {
    race_number: gp.raceNumber,
    total_races: gp.totalRaces,
    world: w.name,
    world_subtitle: w.subtitle,
    players: numPlayers,
  });
  showScreen("race");
  const canvas = document.getElementById("race-canvas");
  if (Race.current) Race.current.stop();
  new Race(canvas, {
    players: selectedCharacters.slice(0, numPlayers),
    grid: gp.grid() || randomGrid(),
    onFinish: recordRaceResult,
  }).start();
  Sound.music.start(gp.world);
}

// ---------- CONTRARRELOJ ----------
// Un récord por mundo, con su recorrido para el fantasma. La copia en memoria
// mantiene el de esta sesión si el navegador no deja guardar.
const TRIAL_KEY = "cm64.contrarreloj.v1";
const trialRecords = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(TRIAL_KEY));
    if (saved && typeof saved === "object") return saved;
  } catch (_) {}
  return {};
})();

function trialRecord(world) {
  const run = trialRecords[world];
  return validRun(run, createTrack(world).length) ? run : null;
}

function saveTrialRun(world, run) {
  trialEndedAt = performance.now();
  const best = bestRun(trialRecord(world), run);
  if (best !== run) return;
  trialRecords[world] = run;
  try { localStorage.setItem(TRIAL_KEY, JSON.stringify(trialRecords)); } catch (_) {}
}

const trackGrid = document.getElementById("track-grid");
WORLDS.forEach((w, i) => {
  const box = document.createElement("div");
  box.className = "track-box";
  box.innerHTML = `<canvas width="260" height="150"></canvas>
    <div class="track-name">${w.subtitle}</div><div class="track-record"></div>`;
  box.addEventListener("click", () => { trialWorld = i; startTrial(); });
  trackGrid.appendChild(box);
});

function renderTrackSelect() {
  [...trackGrid.children].forEach((box, i) => {
    box.classList.toggle("selected", i === trialWorld);
  });
}

function showTrackSelect() {
  [...trackGrid.children].forEach((box, i) => {
    const record = trialRecord(i);
    box.querySelector(".track-record").textContent = record
      ? `RÉCORD ${formatTime(record.time)} · ${characterById(record.character).name}`
      : "SIN RÉCORD";
    drawMapPreview(box.querySelector("canvas"), i);
  });
  renderTrackSelect();
  showScreen("trackselect");
}

function startTrial() {
  const world = trialWorld;
  setWorld(world);
  track("race_start", { world: WORLDS[world].name, mode: "contrarreloj", players: 1 });
  showScreen("race");
  if (Race.current) Race.current.stop();
  new Race(document.getElementById("race-canvas"), {
    players: [selectedCharacter],
    timeTrial: { record: trialRecord(world), onRun: (run) => saveTrialRun(world, run) },
  }).start();
  Sound.music.start(world);
}

function exitTrial() {
  if (Race.current) Race.current.stop();
  showTrackSelect();
}

document.getElementById("trial-repeat").addEventListener("click", startTrial);
document.getElementById("trial-exit").addEventListener("click", exitTrial);

// ---------- Tabla y podio (también los usa online.js) ----------
// e = { id, points } (de GranPremio.standings); i = posición (0 = 1º);
// isMe(id) = ¿es un humano?
const characterById = (id) => CHARACTERS.find((c) => c.id === id);

function standingsRow(e, i, isMe) {
  const c = characterById(e.id);
  const row = document.createElement("div");
  row.className = "standings-row" + (isMe(e.id) ? " me" : "");
  row.innerHTML =
    `<span class="st-pos">${i + 1}º</span>` +
    `<img src="${c.photo}" />` +
    `<span class="st-name">${c.name}</span>` +
    `<span class="st-pts">${e.points} pts</span>`;
  return row;
}

function renderPodium(ranking, isMe) {
  const champ = ranking[0];
  if (champ) {
    document.getElementById("champ-name").textContent = characterById(champ.id).name;
    document.getElementById("champ-points").textContent = `${champ.points} puntos`;
  }
  // Podio top 3 (slots 1, 2 y 3)
  for (let pos = 1; pos <= 3; pos++) {
    const slot = document.querySelector(`.podium-slot.slot-${pos}`);
    if (!slot) continue;
    const e = ranking[pos - 1];
    if (!e) { slot.style.visibility = "hidden"; continue; }
    slot.style.visibility = "visible";
    const c = characterById(e.id);
    slot.querySelector(".podium-face").style.backgroundImage = `url(${c.photo})`;
    slot.querySelector(".podium-name").textContent = c.name;
    slot.classList.toggle("me", isMe(e.id));
  }
  // La lista de abajo muestra del 4º en adelante (el top 3 ya está en el podio)
  const listEl = document.getElementById("champ-list");
  listEl.innerHTML = "";
  ranking.slice(3).forEach((e, idx) => listEl.appendChild(standingsRow(e, idx + 3, isMe)));
  listEl.style.display = ranking.length > 3 ? "flex" : "none";
}

// ---------- STANDINGS (acumulado entre mundos) ----------
function showStandings() {
  renderStandings(gp, isHuman,
    gp.isLast ? "ENTER para ver al CAMPEÓN" : "ENTER para el siguiente mundo");
}

// También la usa online.js
function renderStandings(gp, isMe, hint) {
  document.getElementById("standings-head").textContent = gp.totalRaces > 1
    ? `CLASIFICACIÓN · CARRERA ${gp.raceNumber} DE ${gp.totalRaces}`
    : "CLASIFICACIÓN";
  const listEl = document.getElementById("standings-list");
  listEl.innerHTML = "";
  gp.standings().forEach((e, i) => listEl.appendChild(standingsRow(e, i, isMe)));
  document.getElementById("standings-hint").textContent = hint;
  showScreen("standings");
}

// ---------- CHAMPION (fin del Gran Premio) ----------
function showChampion() {
  const ranking = gp.standings();
  const champ = ranking[0];
  const humanRank = ranking.findIndex((e) => isHuman(e.id));
  track("grand_prix_finish", {
    champion: characterById(champ.id).name,
    champion_points: champ.points,
    players: numPlayers,
    player_won: humanRank === 0,
    player_rank: humanRank >= 0 ? humanRank + 1 : null,
  });
  renderChampion(ranking, isHuman, "ENTER / ESC para volver al inicio");
}

// También la usa online.js
function renderChampion(ranking, isMe, hint) {
  renderPodium(ranking, isMe);
  document.querySelector("#screen-champion .hint").textContent = hint;
  showScreen("champion");
}

// Avanza tras ver la clasificación: siguiente mundo o campeón final
function advanceAfterStandings() {
  if (gp.next()) showWorldIntro();
  else showChampion();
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
  if (e.code === "KeyM") { Sound.music.toggle(); return; } // tecla M: pausar/activar música
  // En sala, carrera y resultados tienen sus propias teclas (online.js).
  if (Online.playing) return;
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
      if (act === "right") { modeIndex = Math.min(3, modeIndex + 1); renderModeSelect(); }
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

    case "trackselect": {
      const last = WORLDS.length - 1;
      if (act === "right" || act === "down") { trialWorld = Math.min(last, trialWorld + 1); renderTrackSelect(); }
      if (act === "left" || act === "up") { trialWorld = Math.max(0, trialWorld - 1); renderTrackSelect(); }
      if (act === "ok" && !e.repeat) { e.preventDefault(); startTrial(); }
      if (act === "back") showScreen("select");
      break;
    }

    case "worldintro":
      if (act === "ok") startRace();
      if (act === "back") { showScreen("mapselect"); renderMapSelect(); }
      break;

    case "race":
      if (timeTrial) {
        if (e.code === "Escape" || (racePhase() === "results" && act === "back")) exitTrial();
        else if (racePhase() === "results" && act === "ok" && !e.repeat
          && performance.now() - trialEndedAt > 800) {
          e.preventDefault();   // que no active además un botón enfocado
          startTrial();
        }
        break;
      }
      // tras la meta: ENTER/ESC/F pasan a la clasificación del Gran Premio
      if (racePhase() === "results" && (act === "ok" || act === "back")) {
        Race.current.stop();
        showStandings();
      } else if (e.code === "Escape") {
        // abandonar la carrera en curso: vuelve a la intro de este mundo
        if (Race.current) Race.current.stop();
        showWorldIntro();
      }
      break;

    case "standings":
      if (act === "ok") advanceAfterStandings();
      break;

    case "champion":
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
