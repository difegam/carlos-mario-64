// =============================================================================
//  Controles táctiles — jugar DIRECTAMENTE en el celular
//  -----------------------------------------------------------
//  Pinta un JOYSTICK analógico (base + perilla) + botones A y B solo en
//  dispositivos táctiles y, al moverlos, emite las MISMAS teclas sintéticas
//  que el juego ya entiende (igual que remote.js, pero sin servidor: todo en
//  el celular).
//
//  - En menús:  joystick = moverse, A = ENTER (confirmar), B = ESC (volver).
//  - En carrera (Jugador 1): joystick ←/→ = girar, ↑ = acelerar, ↓ = frenar,
//                            A = acelerar, B = derrape / usar poder.
//
//  El joystick convierte su inclinación en las teclas de flecha de siempre:
//  mientras está inclinado a la derecha mantiene "ArrowRight" pulsada, etc.
// =============================================================================

(function () {
  "use strict";

  // Solo en pantallas táctiles (celular / tablet). En PC no estorba.
  const isTouch =
    "ontouchstart" in window ||
    (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);
  if (!isTouch) return;

  // ---- Bloquear el ZOOM del celular (Safari iOS ignora user-scalable=no) ----
  // Pellizco con dos dedos:
  document.addEventListener("touchmove", (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  // Gestos de zoom de Safari:
  ["gesturestart", "gesturechange", "gestureend"].forEach((ev) =>
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })
  );
  // Doble toque rápido (al machacar los botones) para hacer zoom:
  let lastTouchEnd = 0;
  document.addEventListener("touchend", (e) => {
    const now = Date.now();
    if (now - lastTouchEnd < 350) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });

  // ---- ¿Estamos corriendo una carrera (no en menú ni en resultados)? ----
  function isRacing() {
    // Online: la carrera vive en __netRace, no en currentRace.
    if (window.OnlineRace && window.OnlineRace.active &&
        window.__netRace && !window.__netRace.finished) {
      return true;
    }
    return (
      typeof state !== "undefined" && state === "race" &&
      typeof currentRace !== "undefined" && currentRace && !currentRace.finished
    );
  }

  const { press: pressButton, release: releaseButton } = createPadKeys(isRacing);

  // =========================================================================
  //  Botones en pantalla
  // =========================================================================
  const style = document.createElement("style");
  style.textContent = `
    #touch-pad {
      position: fixed; inset: 0; z-index: 9000;
      pointer-events: none;              /* solo los botones capturan */
      touch-action: none; user-select: none; -webkit-user-select: none;
      -webkit-tap-highlight-color: transparent;
    }
    #touch-pad .tbtn {
      position: absolute; pointer-events: auto;
      display: flex; align-items: center; justify-content: center;
      font-family: system-ui, sans-serif; font-weight: 800; color: #fff;
      background: rgba(20, 20, 30, 0.42);
      border: 2px solid rgba(255, 255, 255, 0.55);
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
      border-radius: 14px; backdrop-filter: blur(2px);
      transition: transform .06s, background .06s;
    }
    #touch-pad .tbtn.pressed { background: rgba(255, 215, 0, 0.55); transform: scale(0.92); }
    #touch-pad .act { width: 17vmin; height: 17vmin; font-size: 5.2vmin; border-radius: 50%; }
    /* A / B abajo-derecha */
    #t-a { right: 4vmin;  bottom: 8vmin;  background: rgba(40, 170, 90, 0.5); }
    #t-b { right: 22vmin; bottom: 22vmin; background: rgba(200, 60, 60, 0.5); }

    /* ---- Joystick abajo-izquierda ---- */
    #t-stick {
      position: absolute; pointer-events: auto;
      left: 3vmin; bottom: 4vmin;
      width: 34vmin; height: 34vmin;
      border-radius: 50%;
      background: rgba(20, 20, 30, 0.34);
      border: 2px solid rgba(255, 255, 255, 0.45);
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
      backdrop-filter: blur(2px);
      touch-action: none;
    }
    #t-stick .knob {
      position: absolute; left: 50%; top: 50%;
      width: 15vmin; height: 15vmin; margin: -7.5vmin 0 0 -7.5vmin;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.28);
      border: 2px solid rgba(255, 255, 255, 0.7);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
      transition: background .06s;
      will-change: transform;
      /* Que TODO el táctil caiga en la base (que sí tiene touch-action:none),
         si no, el navegador toma el arrastre sobre la perilla como scroll y
         cancela el puntero: el joystick no se movería. */
      pointer-events: none;
      touch-action: none;
    }
    #t-stick.active .knob { background: rgba(255, 215, 0, 0.5); }
  `;
  document.head.appendChild(style);

  const pad = document.createElement("div");
  pad.id = "touch-pad";
  pad.innerHTML = `
    <div id="t-stick"><div class="knob"></div></div>
    <div class="tbtn act" id="t-a" data-btn="A">A</div>
    <div class="tbtn act" id="t-b" data-btn="B">B</div>
  `;

  // Controladores registrados (stick + botones), para que las redes de
  // seguridad globales (abajo) puedan soltar TODO ante blur/oculto/watchdog.
  const stickCtls = [];           // [{ release, isActive }]
  const btnPointers = new Map();  // pointerId -> { el, btn }  (botones A/B)

  // Suelta absolutamente todo: evita teclas pegadas pase lo que pase.
  function releaseEverything() {
    for (const s of stickCtls) s.release();
    btnPointers.forEach(({ el, btn }) => {
      el.classList.remove("pressed");
      releaseButton(btn);
    });
    btnPointers.clear();
  }

  // =========================================================================
  //  Joystick: traduce la inclinación a teclas de flecha (LEFT/RIGHT/UP/DOWN)
  //  -----------------------------------------------------------------------
  //  Clave para que NO se quede pegado online: una vez que el dedo toca la
  //  base, seguimos el movimiento y el "soltar" por WINDOW (no por el propio
  //  elemento). Así, aunque el navegador pierda la captura o el pointerup caiga
  //  sobre otro elemento (el canvas, el botón A…) por el lag del celular,
  //  SIEMPRE nos enteramos de que el dedo se levantó y soltamos las flechas.
  // =========================================================================
  function setupStick(stickEl) {
    const knob = stickEl.querySelector(".knob");
    let pointerId = null;
    let cx = 0, cy = 0, radius = 0;
    // Direcciones de flecha actualmente "pulsadas" por el joystick.
    const held = { LEFT: false, RIGHT: false, UP: false, DOWN: false };

    // Umbral (fracción del radio) para activar cada eje. Zona muerta central.
    const DEAD = 0.34;

    function apply(dx, dy) {
      const want = {
        RIGHT: dx > DEAD,
        LEFT: dx < -DEAD,
        UP: dy < -DEAD,     // y hacia arriba es negativo
        DOWN: dy > DEAD,
      };
      for (const dir of ["LEFT", "RIGHT", "UP", "DOWN"]) {
        if (want[dir] && !held[dir]) { held[dir] = true; pressButton(dir); }
        else if (!want[dir] && held[dir]) { held[dir] = false; releaseButton(dir); }
      }
    }

    // Suelta el stick por completo (idempotente). Lo llama el propio soltar,
    // las redes de seguridad globales y el watchdog.
    function release() {
      if (pointerId !== null) {
        detachWindow();
        pointerId = null;
      }
      stickEl.classList.remove("active");
      knob.style.transform = "translate(0px, 0px)";
      for (const dir of ["LEFT", "RIGHT", "UP", "DOWN"]) {
        if (held[dir]) { held[dir] = false; releaseButton(dir); }
      }
    }

    function moveKnob(nx, ny) {
      // nx, ny normalizados [-1, 1]
      const kx = nx * (radius * 0.6);
      const ky = ny * (radius * 0.6);
      knob.style.transform = `translate(${kx}px, ${ky}px)`;
    }

    function onMove(e) {
      if (e.pointerId !== pointerId) return;
      let dx = (e.clientX - cx) / radius;
      let dy = (e.clientY - cy) / radius;
      // Limitar la perilla al borde del joystick.
      const mag = Math.hypot(dx, dy);
      if (mag > 1) { dx /= mag; dy /= mag; }
      moveKnob(dx, dy);
      apply(dx, dy);
      if (e.cancelable) e.preventDefault();
    }

    function onUp(e) {
      if (e.pointerId !== pointerId) return;
      release();
      if (e.cancelable) e.preventDefault();
    }

    // Mientras un dedo controla el stick, escuchamos el movimiento y el soltar
    // en WINDOW: así no dependemos de la captura de puntero (poco fiable en
    // iOS/Android bajo carga) ni de que el evento caiga sobre #t-stick.
    function attachWindow() {
      window.addEventListener("pointermove", onMove, { passive: false });
      window.addEventListener("pointerup", onUp, { passive: false });
      window.addEventListener("pointercancel", onUp, { passive: false });
    }
    function detachWindow() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    }

    function onDown(e) {
      // Si llega un dedo nuevo a la base, reinicia (el anterior pudo "morir"
      // por un pointercancel perdido). Así el stick nunca queda inservible.
      if (pointerId !== null) release();
      pointerId = e.pointerId;
      stickEl.classList.add("active");
      const r = stickEl.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      radius = r.width / 2;
      attachWindow();
      onMove(e);
      if (e.cancelable) e.preventDefault();
    }

    stickEl.addEventListener("pointerdown", onDown);
    stickEl.addEventListener("contextmenu", (e) => e.preventDefault());

    stickCtls.push({ release, isActive: () => pointerId !== null });
  }

  function attach() {
    if (!document.body) return;
    document.body.appendChild(pad);
    setupStick(pad.querySelector("#t-stick"));

    pad.querySelectorAll(".tbtn").forEach((el) => {
      const btn = el.dataset.btn;
      el.addEventListener("pointerdown", (e) => {
        if (e.cancelable) e.preventDefault();
        // Captura el puntero para que el deslizar leve del dedo no dispare un
        // pointerleave y corte el acelerador a cada rato.
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        btnPointers.set(e.pointerId, { el, btn });
        el.classList.add("pressed");
        pressButton(btn);
      });
      // Evita el menú contextual al mantener pulsado.
      el.addEventListener("contextmenu", (e) => e.preventDefault());
    });

    // Soltar de A/B por WINDOW (igual que el stick): aunque el pointerup caiga
    // fuera del botón o se pierda la captura, el botón NO se queda pegado.
    const onBtnUp = (e) => {
      const rec = btnPointers.get(e.pointerId);
      if (!rec) return;
      btnPointers.delete(e.pointerId);
      rec.el.classList.remove("pressed");
      releaseButton(rec.btn);
    };
    window.addEventListener("pointerup", onBtnUp);
    window.addEventListener("pointercancel", onBtnUp);

    // ---- Redes de seguridad globales: nada puede quedar pegado ----
    // Si la app pierde el foco / se oculta / se cierra con una tecla activa,
    // sueltala (p. ej. llega una llamada o cambias de pestaña a mitad de giro).
    window.addEventListener("blur", releaseEverything);
    window.addEventListener("pagehide", releaseEverything);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) releaseEverything();
    });

    // Watchdog: si NINGÚN stick tiene un dedo activo pero quedó alguna flecha
    // "pulsada" (un evento se perdió por completo), suéltalas. Barato y seguro.
    setInterval(() => {
      const anyActive = stickCtls.some((s) => s.isActive());
      if (!anyActive) for (const s of stickCtls) s.release();
    }, 500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attach);
  } else {
    attach();
  }
})();
