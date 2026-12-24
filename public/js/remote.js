// =============================================================================
//  Puente del control remoto (lado del JUEGO, corre en el PC)
//  -----------------------------------------------------------
//  - Se conecta al relay WebSocket como rol "game".
//  - Recibe las pulsaciones del celular y las convierte en teclas sintéticas
//    (KeyboardEvent) que el juego YA entiende, sin tocar su lógica.
//  - El mapeo cambia según el contexto: en los menús A=Enter y B=Escape;
//    dentro de la carrera A=acelerar y B=derrape/poder.
//  - Muestra un QR en pantalla para escanear con el celular.
// =============================================================================

(function () {
  "use strict";

  // ---- ¿Estamos corriendo una carrera (no en menú ni en resultados)? ----
  function isRacing() {
    // Online: la carrera vive en __netRace. En el host "finished" nunca se activa;
    // sus resultados se reconocen por _resultsShown.
    if (window.OnlineRace && window.OnlineRace.active && window.__netRace) {
      return !window.__netRace.finished && !window.__netRace._resultsShown;
    }
    return (
      typeof state !== "undefined" && state === "race" &&
      typeof currentRace !== "undefined" && currentRace && !currentRace.finished
    );
  }

  const { press: pressButton, release: releaseButton, releaseAll } = createPadKeys(isRacing);

  // =========================================================================
  //  WebSocket (rol "game")
  // =========================================================================
  const WS_URL = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;
  let ws = null;
  let padConnected = false;

  // ---- Sala propia de ESTE juego ----
  // Un código corto único por pestaña del PC. El celular entra a la MISMA sala
  // escaneando el QR (que la lleva en ?room=). Así, si otra persona abre el
  // juego en otro PC, su celular NO controla el tuyo ni ves lo que ella juega.
  const ROOM = (function () {
    try {
      let r = sessionStorage.getItem("cm64room");
      if (!r) {
        r = Math.random().toString(36).slice(2, 7).toUpperCase();
        sessionStorage.setItem("cm64room", r);
      }
      return r;
    } catch (_) {
      if (!window.__cm64room) window.__cm64room = Math.random().toString(36).slice(2, 7).toUpperCase();
      return window.__cm64room;
    }
  })();

  function connect() {
    try { ws = new WebSocket(WS_URL + "/ws?room=" + encodeURIComponent(ROOM)); } catch (e) { setTimeout(connect, 1200); return; }

    ws.onopen = () => {
      ws.send(JSON.stringify({ t: "hello", role: "game", room: ROOM }));
    };

    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if (msg.t === "btn") {
        if (msg.p) pressButton(msg.b, msg.slot);
        else releaseButton(msg.b, msg.slot);
      } else if (msg.t === "presence" && msg.role === "pad") {
        padConnected = msg.count > 0;
        updateBadge();
      }
    };

    ws.onclose = () => {
      padConnected = false;
      releaseAll();
      updateBadge();
      setTimeout(connect, 1200);
    };
    ws.onerror = () => { try { ws.close(); } catch (_) {} };
  }

  // Si el navegador del PC pierde el foco, suelta todo.
  window.addEventListener("blur", releaseAll);

  // =========================================================================
  //  Panel con el QR para escanear desde el celular
  // =========================================================================
  let badgeEl = null;

  // Genera el QR como <img> con un data: URL, calculado en el propio navegador
  // (librería vendor/qrcode.js). Antes pedíamos la imagen a api.qrserver.com, un
  // servicio externo: si el PC y el celular están en una WiFi local SIN internet
  // (lo normal para jugar en la misma red), o si ese servicio está caído/filtrado
  // por el firewall o un bloqueador de anuncios, el QR nunca cargaba. Generándolo
  // local no depende de internet ni de terceros, así que siempre se ve.
  function qrImgTag(text) {
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(text);
      qr.make();
      return '<img alt="QR del control" src="' + qr.createDataURL(6, 4) + '"/>';
    } catch (e) {
      // Red de seguridad por si la librería local falla con algún texto raro:
      // intenta el servicio externo (puede no cargar sin internet, pero es mejor
      // que nada) y, si tampoco, muestra la URL para escribirla a mano.
      const qrSrc =
        "https://api.qrserver.com/v1/create-qr-code/?size=190x190&margin=0&data=" +
        encodeURIComponent(text);
      return '<img alt="QR del control" src="' + qrSrc + '" ' +
        'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'"/>';
    }
  }

  function buildPanel(controlUrl) {
    const panel = document.createElement("div");
    panel.id = "remote-panel";
    panel.innerHTML =
      '<div class="rp-title">📱 JUEGA CON EL CELULAR</div>' +
      '<div class="rp-qr">' + qrImgTag(controlUrl) +
        '<div class="rp-qrfail">No cargó el QR.<br>Abre a mano la dirección de abajo 👇</div>' +
      '</div>' +
      '<div class="rp-url">' + controlUrl + '</div>' +
      '<button type="button" id="remote-sound">🔊 Activar sonido</button>' +
      '<div class="rp-status"><span id="remote-led"></span><span id="remote-status-text">Sin control</span></div>' +
      '<button type="button" id="remote-collapse" aria-label="Ocultar">—</button>';
    document.body.appendChild(panel);

    badgeEl = {
      led: panel.querySelector("#remote-led"),
      text: panel.querySelector("#remote-status-text"),
    };

    // Botón para desbloquear el audio del juego (requiere un click real en el PC)
    const soundBtn = panel.querySelector("#remote-sound");
    soundBtn.addEventListener("click", () => {
      if (window.unlockAllAudio) window.unlockAllAudio();
      soundBtn.textContent = "🔊 Sonido activado";
      soundBtn.classList.add("done");
      setTimeout(() => { soundBtn.style.display = "none"; }, 1400);
    });

    // Plegar / desplegar
    const collapse = panel.querySelector("#remote-collapse");
    collapse.addEventListener("click", () => {
      panel.classList.toggle("collapsed");
      collapse.textContent = panel.classList.contains("collapsed") ? "📱" : "—";
    });

    updateBadge();
    watchScreens(panel);
  }

  function updateBadge() {
    if (!badgeEl) return;
    badgeEl.led.classList.toggle("on", padConnected);
    badgeEl.text.textContent = padConnected ? "Control conectado" : "Sin control";
  }

  // Oculta el panel durante la carrera (para no tapar el juego).
  function watchScreens(panel) {
    const raceScreen = document.getElementById("screen-race");
    const sync = () => {
      const racing = raceScreen && raceScreen.classList.contains("active");
      panel.classList.toggle("hidden-during-race", !!racing);
    };
    sync();
    const mo = new MutationObserver(sync);
    document.querySelectorAll(".screen").forEach((s) =>
      mo.observe(s, { attributes: true, attributeFilter: ["class"] })
    );
  }

  function injectStyles() {
    const css = document.createElement("style");
    css.textContent = `
      #remote-panel {
        position: fixed; right: 14px; bottom: 14px; z-index: 9999;
        width: 230px; padding: 14px; border-radius: 16px;
        background: rgba(15,15,18,0.92);
        border: 1px solid rgba(255,255,255,0.1);
        box-shadow: 0 16px 40px rgba(0,0,0,0.6);
        color: #f4f4f5; font-family: system-ui, sans-serif;
        backdrop-filter: blur(6px);
        transition: opacity 0.25s ease, transform 0.25s ease;
      }
      #remote-panel.hidden-during-race { opacity: 0; pointer-events: none; transform: translateY(12px); }
      #remote-panel .rp-title {
        font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
        text-align: center; color: #e4e4e7; margin-bottom: 10px;
      }
      #remote-panel .rp-qr {
        background: #fff; border-radius: 10px; padding: 8px;
        display: flex; align-items: center; justify-content: center;
      }
      #remote-panel .rp-qr img { display: block; width: 100%; height: auto; image-rendering: pixelated; }
      #remote-panel .rp-qrfail { display: none; color: #18181b; font-size: 11px; text-align: center; font-weight:600; }
      #remote-panel .rp-url {
        margin-top: 9px; font-family: ui-monospace, Menlo, monospace;
        font-size: 12px; text-align: center; color: #a1a1aa;
        word-break: break-all; line-height: 1.35;
      }
      #remote-panel .rp-status {
        margin-top: 10px; display: flex; align-items: center; justify-content: center; gap: 7px;
        font-size: 11px; color: #a1a1aa;
      }
      #remote-panel #remote-led {
        width: 8px; height: 8px; border-radius: 50%; background: #52525b; transition: all 0.2s;
      }
      #remote-panel #remote-led.on { background: #34d399; box-shadow: 0 0 8px #34d399; }
      #remote-panel #remote-sound {
        margin-top: 10px; width: 100%; padding: 8px 10px; border-radius: 10px;
        background: #1f2937; border: 1px solid rgba(255,255,255,0.12);
        color: #e4e4e7; font-size: 12px; font-weight: 700; cursor: pointer;
        transition: background 0.15s ease;
      }
      #remote-panel #remote-sound:hover { background: #374151; }
      #remote-panel #remote-sound.done { background: #065f46; color: #d1fae5; }
      #remote-panel.collapsed #remote-sound { display: none; }
      #remote-panel #remote-collapse {
        position: absolute; top: 8px; right: 10px;
        background: transparent; border: none; color: #71717a;
        font-size: 16px; line-height: 1; cursor: pointer; padding: 2px 4px;
      }
      #remote-panel.collapsed { width: auto; padding: 8px 10px; }
      #remote-panel.collapsed .rp-title,
      #remote-panel.collapsed .rp-qr,
      #remote-panel.collapsed .rp-url,
      #remote-panel.collapsed .rp-status { display: none; }
      @media (max-width: 640px) { #remote-panel { display: none; } }
    `;
    document.head.appendChild(css);
  }

  // =========================================================================
  //  Arranque
  // =========================================================================
  // ¿El juego corre en tu PC local (localhost o IP de la WiFi) o en un host
  // público (p.ej. Render)? En local usamos /whoami para sacar la IP de la red
  // y que el celular en la misma WiFi la alcance; en público el celular debe ir
  // a la MISMA URL pública, así que usamos el host actual directamente.
  function isLocalHost() {
    const h = location.hostname;
    return (
      h === "localhost" || h === "127.0.0.1" || h === "" ||
      /^192\.168\./.test(h) || /^10\./.test(h) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(h)
    );
  }

  // ¿Es un celular/tablet (pantalla táctil, sin ratón)? En ese caso NO se juega
  // con un mando externo: se juega directo aquí con los controles táctiles
  // (touch.js), así que no mostramos el QR ni abrimos el relay.
  function isPhoneLike() {
    if (!window.matchMedia) {
      return "ontouchstart" in window && !("onmousemove" in window);
    }
    return (
      window.matchMedia("(pointer: coarse)").matches &&
      !window.matchMedia("(pointer: fine)").matches
    );
  }

  function init() {
    // En celular/tablet se juega directo con los dedos: sin QR ni relay.
    if (isPhoneLike()) return;

    injectStyles();
    const roomQ = "?room=" + encodeURIComponent(ROOM);
    const publicControl = location.origin.replace(/\/$/, "") + "/control" + roomQ;
    if (isLocalHost()) {
      // Pregunta al servidor la IP de red local para pintar el QR.
      fetch("/whoami")
        .then((r) => r.json())
        .then((info) => buildPanel(info.control + roomQ))
        .catch(() => buildPanel(publicControl));
    } else {
      // Host público (Render, etc.): el QR apunta a esta misma URL pública.
      buildPanel(publicControl);
    }
    connect();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
