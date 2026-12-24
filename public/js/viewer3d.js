// Visor 3D de personajes: se abre desde la selección (botón o tecla V).
// Arrastra para girar; flechas para cambiar de personaje; ESC para cerrar.
(() => {
  const openBtn = document.getElementById("view3d-btn");
  const overlay = document.getElementById("viewer3d");
  if (!openBtn || !overlay) return;
  const canvas = document.getElementById("viewer3d-canvas");
  const nameEl = document.getElementById("viewer3d-name");

  // ángulo de cámara, altura que mira y distancia
  const VIEWS = {
    front: [0, 1.7, 9],
    back: [Math.PI, 1.7, 9],
    face: [0, 2.55, 4.6],
    side: [Math.PI / 2, 1.7, 9],
  };

  let renderer, scene, camera, kart, index = 0, raf = 0, dragX = null, auto = true;
  let angle = 0.5, lookY = 1.7, dist = 9;
  let lastW = 0, lastH = 0;
  const cache = new Map();

  function setup() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5a48, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 0.45);
    sun.position.set(3, 6, 5);
    scene.add(sun);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.9, 48),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  }

  function show(i) {
    index = (i + CHARACTERS.length) % CHARACTERS.length;
    const c = CHARACTERS[index];
    if (kart) scene.remove(kart);
    if (!cache.has(c.id)) cache.set(c.id, Characters3D.buildKart(c).group);
    kart = cache.get(c.id);
    scene.add(kart);
    nameEl.textContent = c.name;
  }

  function setView(key) {
    [angle, lookY, dist] = VIEWS[key];
    auto = false;
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== lastW || h !== lastH) {
      lastW = w; lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (auto) angle += 0.008;
    const d = dist * Math.max(1, 0.95 / camera.aspect); // pantallas verticales
    camera.position.set(Math.sin(angle) * d, lookY + d * 0.13, Math.cos(angle) * d);
    camera.lookAt(0, lookY, 0);
    renderer.render(scene, camera);
  }

  function open() {
    if (!renderer) setup();
    const sel = document.querySelector("#char-grid .char-box.selected");
    show(sel ? Number(sel.dataset.index) : 0);
    angle = 0.5; lookY = 1.7; dist = 9; auto = true;
    overlay.hidden = false;
    cancelAnimationFrame(raf);
    frame();
  }

  function close() {
    overlay.hidden = true;
    cancelAnimationFrame(raf);
  }

  openBtn.addEventListener("click", () => { openBtn.blur(); open(); });
  document.getElementById("viewer3d-close").addEventListener("click", close);
  document.getElementById("viewer3d-prev").addEventListener("click", () => show(index - 1));
  document.getElementById("viewer3d-next").addEventListener("click", () => show(index + 1));
  overlay.querySelectorAll("[data-view]").forEach((b) => {
    b.addEventListener("click", () => setView(b.dataset.view));
  });

  canvas.addEventListener("pointerdown", (e) => {
    dragX = e.clientX; auto = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (dragX === null) return;
    angle -= (e.clientX - dragX) * 0.01;
    dragX = e.clientX;
  });
  canvas.addEventListener("pointerup", () => { dragX = null; });
  canvas.addEventListener("pointercancel", () => { dragX = null; });

  // En captura: mientras el visor está abierto, las teclas no llegan al menú.
  window.addEventListener("keydown", (e) => {
    if (overlay.hidden) {
      const onSelect = document.getElementById("screen-select").classList.contains("active");
      if (onSelect && e.code === "KeyV") { e.stopImmediatePropagation(); open(); }
      return;
    }
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.code === "Escape" || e.code === "Enter" || e.code === "Backspace" || e.code === "KeyV") close();
    else if (e.code === "ArrowLeft") show(index - 1);
    else if (e.code === "ArrowRight") show(index + 1);
  }, true);
})();
