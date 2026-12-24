// =============================================================================
//  Botones de mando -> teclas sintéticas del juego
//  -----------------------------------------------------------
//  Lo usan remote.js (celular por QR) y touch.js (táctil directo). Cada uno crea
//  SU instancia: el conteo de teclas pulsadas no se comparte entre los dos.
//
//  J1 (slot 1) usa flechas + Espacio; J2 (slot 2) usa WASD + F. A y B cambian
//  según racePhase(): en carrera A = acelerar y B = derrape / poder; en menús
//  A = confirmar y B = volver. Tras la meta los dos confirman: quien viene
//  machacando B no debe salirse del campeonato por accidente.
// =============================================================================

const PAD_KEYS = {
  1: {
    dirs: {
      UP: { code: "ArrowUp", key: "ArrowUp" },
      DOWN: { code: "ArrowDown", key: "ArrowDown" },
      LEFT: { code: "ArrowLeft", key: "ArrowLeft" },
      RIGHT: { code: "ArrowRight", key: "ArrowRight" },
    },
    racing: { A: { code: "ArrowUp", key: "ArrowUp" }, B: { code: "Space", key: " " } },
    results: { A: { code: "Enter", key: "Enter" }, B: { code: "Enter", key: "Enter" } },
    menu: { A: { code: "Enter", key: "Enter" }, B: { code: "Escape", key: "Escape" } },
  },
  2: {
    dirs: {
      UP: { code: "KeyW", key: "w" },
      DOWN: { code: "KeyS", key: "s" },
      LEFT: { code: "KeyA", key: "a" },
      RIGHT: { code: "KeyD", key: "d" },
    },
    racing: { A: { code: "KeyW", key: "w" }, B: { code: "KeyF", key: "f" } },
    results: { A: { code: "KeyF", key: "f" }, B: { code: "KeyF", key: "f" } },
    menu: { A: { code: "KeyF", key: "f" }, B: { code: "KeyG", key: "g" } },
  },
};

function createPadKeys() {
  // Varios botones pueden mapear a la misma tecla (p.ej. UP y A -> ArrowUp).
  // Solo emitimos keydown al pasar de 0->1 y keyup al pasar de 1->0, para que
  // soltar un botón no "suelte" una tecla que otro botón sigue manteniendo.
  const codeCount = new Map();         // code -> nº de botones que la mantienen
  const activeByButton = new Map();    // "slot:button" -> tecla con la que bajó

  function emit(type, k) {
    window.dispatchEvent(new KeyboardEvent(type, {
      code: k.code, key: k.key, bubbles: true, cancelable: true,
    }));
  }

  function press(button, slot) {
    const id = (slot || 1) + ":" + button;
    if (activeByButton.has(id)) return;   // ya estaba abajo
    const keys = PAD_KEYS[slot === 2 ? 2 : 1];
    const k = keys.dirs[button] || keys[racePhase()][button];
    if (!k || !k.code) return;            // botón desconocido
    activeByButton.set(id, k);
    const n = (codeCount.get(k.code) || 0) + 1;
    codeCount.set(k.code, n);
    if (n === 1) emit("keydown", k);
  }

  function releaseId(id) {
    const k = activeByButton.get(id);
    if (!k) return;
    activeByButton.delete(id);
    const n = codeCount.get(k.code) - 1;
    if (n > 0) { codeCount.set(k.code, n); return; }
    codeCount.delete(k.code);
    emit("keyup", k);
  }

  return {
    press,
    release: (button, slot) => releaseId((slot || 1) + ":" + button),
    releaseAll: () => [...activeByButton.keys()].forEach(releaseId),
  };
}
