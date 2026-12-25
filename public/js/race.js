// La carrera EN PANTALLA (Three.js / WebGL), estilo Mario Kart 64: el mundo, los
// karts, las cámaras y el HUD. Las reglas están en race-sim.js; aquí se lee lo que
// diga la simulación y se dibuja, igual en local, como anfitrión o como invitado.

// Reutiliza entre carreras las imágenes ya descargadas (cada carrera crea sus
// propias texturas a partir de ellas).
THREE.Cache.enabled = true;

// Por segundo, para que se vea igual a 30, 60 o 144 fps.
const CAM_FOLLOW = 9.05;      // rapidez con la que la cámara persigue al kart
const CAM_FOLLOW_NET = 13.4;  // ídem para el invitado online
const WHEEL_SPIN = 1.8;       // giro de las ruedas por unidad de velocidad

const SHELF = 32;   // ancho del terreno plano junto a la pista (mundos con lomas)

// ¿Qué tiene delante quien mira esta pantalla?
//   "racing"   corriendo (o en la intro)
//   "results"  con los resultados delante, aunque otros sigan corriendo
//   "menu"     fuera de carrera
function racePhase() {
  if (!Race.current) return "menu";
  return Race.current.resultsShown ? "results" : "racing";
}

// 75.3 -> 1'15"30
function formatTime(t) {
  const pad = (n) => String(Math.floor(n)).padStart(2, "0");
  return `${Math.floor(t / 60)}'${pad(t % 60)}"${pad((t * 100) % 100)}`;
}

class Race {
  // La carrera en marcha, o null. La ponen y la quitan start() y stop().
  static current = null;

  // players: personajes de los humanos (2 en local = pantalla dividida)
  // grid: orden de parrilla (ids, de delante hacia atrás)
  // onFinish(ids): orden de llegada, al salir los resultados
  // net: { role: "host" | "guest", localIndex } si es online
  // timeTrial: { record, onRun } corre solo contra el fantasma de `record`
  // (null la primera vez); onRun(vuelta) al cruzar la meta.
  constructor(canvas, { players, grid, onFinish = null, net = null, timeTrial = null }) {
    this.canvas = canvas;
    this.onFinish = onFinish;
    this.net = net;
    this.timeTrial = timeTrial;
    this.world = WORLD;                  // mundo activo (ya fijado por setWorld)
    this.running = false;
    this.resultsShown = false;

    this.keys = {};
    this._onKeyDown = (e) => { this.keys[e.code] = true; };
    this._onKeyUp = (e) => { this.keys[e.code] = false; };
    this._loop = this._loop.bind(this);

    this.sim = new RaceSim({ track: TRACK, players, grid, timeTrial: Boolean(timeTrial) });
    this.replica = net && net.role === "guest" ? new RaceReplica(this.sim, net.localIndex) : null;
    this.players = this.sim.players;
    this.racers = this.sim.racers;
    // Jugadores que se ven en ESTA pantalla: online solo el propio.
    this.viewers = net ? [this.players[net.localIndex]] : this.players;
    this.remoteInputs = {};              // host: índice de jugador -> input que llegó
    this.effects = new RaceEffects(this._output(), this.viewers.map((P) => P.index), net && net.role);

    this._initThree();
    this._buildWorld();
    this._buildKarts();
    this._buildGhost();
    this._buildSprites();
    this._buildHUD();
  }

  // ---------------- Teclado ----------------
  _pressed(codes) { return codes.some((c) => this.keys[c]); }

  // Teclas de un jugador de esta pantalla. Si va solo acepta flechas Y WASD.
  _keysFor(P) {
    if (this.viewers.length === 1) {
      return {
        accel: ["ArrowUp", "KeyW"], brake: ["ArrowDown", "KeyS"],
        left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"],
        use: ["Space", "ShiftLeft", "ShiftRight", ...(this.net ? ["KeyF"] : [])],
      };
    }
    if (P.index === 0) {
      return {
        accel: ["ArrowUp"], brake: ["ArrowDown"],
        left: ["ArrowLeft"], right: ["ArrowRight"], use: ["Space"],
      };
    }
    return {
      accel: ["KeyW"], brake: ["KeyS"],
      left: ["KeyA"], right: ["KeyD"], use: ["KeyF"],
    };
  }

  _readKeys(P) {
    const map = this._keysFor(P), input = {};
    for (const action of Object.keys(map)) input[action] = this._pressed(map[action]);
    return input;
  }

  // ---------------- Three.js base ----------------
  _initThree() {
    // En CELULAR el GPU es el cuello de botella (por eso "se traba al andar").
    // Renderizar a 2× con antialias cuesta ~2,5× más píxeles que a 1,5× sin él.
    // Bajamos ambos en móvil: mucho más fluido y casi no se nota en pantalla chica.
    const isMobile = (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isMobile,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer = renderer;

    const th = this.world.theme;
    const scene = new THREE.Scene();
    scene.background = this._skyTexture();
    scene.fog = new THREE.Fog(th.fog[0], th.fog[1], th.fog[2]);
    this.scene = scene;

    this.maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

    const night = !!th.night;
    // De día, cielo + sol suman ~1 sobre el piso: más que eso quema los colores
    // (el asfalto se veía blanco y el césped neón).
    scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], night ? 0.85 : 0.6));
    // De día: sol blanco fuerte. De noche: luz de luna azulada y tenue.
    const sun = new THREE.DirectionalLight(night ? 0x9fb4ff : 0xffffff, night ? 0.3 : 0.48);
    sun.position.set(80, 160, 60);
    scene.add(sun);
    if (night) {
      // relleno cálido bajo, como el resplandor de las luces del pueblo
      scene.add(new THREE.AmbientLight(0x3a2a44, 0.6));
    }
  }

  _skyTexture() {
    const sky = this.world.theme.sky;
    return this._canvasTexture((g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, sky[0]);
      grad.addColorStop(0.55, sky[1]);
      grad.addColorStop(1, sky[2]);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }, 16, 256);
  }

  // ---------------- Mundo (carretera, césped, adornos) ----------------
  _buildWorld() {
    // ¿esta pista tiene lomas? (Mundo 2). Con lomas, el relieve baja bastante,
    // así que ponemos el césped MÁS ABAJO que el punto más hondo de la pista
    // para que nunca cubra la carretera ni el kart (antes "el pasto tapaba").
    const hasHills = !!(this.world.features && this.world.features.bigHills);
    const GROUND_Y = hasHills ? -7 : -0.3;
    this.groundY = GROUND_Y;

    // Césped
    const grassTex = this._grassTexture();
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      new THREE.MeshLambertMaterial({ map: grassTex })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = GROUND_Y;
    this.scene.add(grass);

    // Carretera como cinta a lo largo de la curva
    const segs = 420;
    const roadTex = this._roadTexture();
    roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.wrapS = THREE.ClampToEdgeWrapping;
    roadTex.repeat.set(1, 1 / 6);   // la UV ya cuenta segmentos: 1 textura cada 6
    roadTex.anisotropy = this.maxAniso;

    const positions = [], uvs = [];
    const indices = [];   // comunes a carretera, rumbles y muros (tiras de 2 vértices)
    const rumbleL = { pos: [], uv: [] };
    const rumbleR = { pos: [], uv: [] };
    const wall = { pos: [], uv: [] };    // muro derecho (a rayas)
    const wallL = { pos: [], uv: [] };   // muro izquierdo (a rayas)
    const bank = { pos: [], uv: [], idx: [] };    // terraplén que une la pista con el terreno
    const RUMBLE = 2.2, WALL_H = 3.5;
    // (hasHills y GROUND_Y se definieron arriba, junto al césped)

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const f = trackFrame(u);
      const n = f.normal;
      const ey = f.pos.y;   // altura de la pista en este punto (lomas)
      const lx = f.pos.x - n.x * ROAD_HALF, lz = f.pos.z - n.z * ROAD_HALF;
      const rx = f.pos.x + n.x * ROAD_HALF, rz = f.pos.z + n.z * ROAD_HALF;
      positions.push(lx, ey, lz, rx, ey, rz);
      const v = i;
      uvs.push(0, v, 1, v);

      // rumble izquierda
      rumbleL.pos.push(lx - n.x * RUMBLE, ey + 0.02, lz - n.z * RUMBLE, lx, ey + 0.02, lz);
      rumbleL.uv.push(0, v, 1, v);
      // rumble derecha
      rumbleR.pos.push(rx, ey + 0.02, rz, rx + n.x * RUMBLE, ey + 0.02, rz + n.z * RUMBLE);
      rumbleR.uv.push(0, v, 1, v);
      // muro exterior derecha (a rayas)
      const wx = rx + n.x * (RUMBLE + 0.5), wz = rz + n.z * (RUMBLE + 0.5);
      wall.pos.push(wx, ey, wz, wx, ey + WALL_H, wz);
      wall.uv.push(u, 0, u, 1);
      // muro exterior izquierda (a rayas)
      const wlx = lx - n.x * (RUMBLE + 0.5), wlz = lz - n.z * (RUMBLE + 0.5);
      wallL.pos.push(wlx, ey, wlz, wlx, ey + WALL_H, wlz);
      wallL.uv.push(u, 0, u, 1);

      // terraplén: a cada lado, una franja plana (donde se apoyan árboles, casas
      // y vallas) y luego una ladera que baja hasta el césped
      if (hasHills) {
        const inner = ROAD_HALF + RUMBLE, shelf = ROAD_HALF + SHELF;
        const foot = shelf + this._bankRun(ey);
        for (const side of [-1, 1]) {
          for (const d of [inner, shelf, foot]) {
            const x = f.pos.x + n.x * d * side, z = f.pos.z + n.z * d * side;
            // el borde interior sube hasta la pista para no dejar rendija
            bank.pos.push(x, d === inner ? ey : this._groundAt(ey, d), z);
            bank.uv.push(x / 25, z / 25);
          }
        }
      }

      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        if (hasHills) {
          // 6 vértices por segmento: 3 a la izquierda y 3 a la derecha
          for (const k of [0, 1, 3, 4]) {
            const s = i * 6 + k, t = s + 6;
            // el lado derecho se recorre al revés para que ambas caras miren arriba
            if (k < 3) bank.idx.push(s, t, s + 1, s + 1, t, t + 1);
            else bank.idx.push(s, s + 1, t, s + 1, t + 1, t);
          }
        }
      }
    }

    this.scene.add(this._mesh(positions, uvs, indices,
      new THREE.MeshLambertMaterial({ map: roadTex }), 0.01));

    const rumbleMat = new THREE.MeshLambertMaterial({ map: this._rumbleTexture() });
    rumbleMat.map.wrapS = rumbleMat.map.wrapT = THREE.RepeatWrapping;
    rumbleMat.map.repeat.set(1 / 3, 1);   // la UV ya cuenta segmentos: 1 textura cada 3
    rumbleMat.map.rotation = Math.PI / 2;
    for (const r of [rumbleL, rumbleR]) this.scene.add(this._mesh(r.pos, r.uv, indices, rumbleMat));

    const wallTex = this._wallTexture();
    wallTex.wrapS = THREE.RepeatWrapping;
    wallTex.repeat.set(segs / 8, 1);
    wallTex.anisotropy = this.maxAniso;
    const wallMat = new THREE.MeshLambertMaterial({ map: wallTex, side: THREE.DoubleSide });
    for (const w of [wall, wallL]) this.scene.add(this._mesh(w.pos, w.uv, indices, wallMat));

    // Terraplén de césped junto a la pista (solo mundos con lomas)
    if (hasHills) {
      const bankTex = this._grassTexture();
      bankTex.repeat.set(1, 1);   // la UV ya va en unidades de textura
      this.scene.add(this._mesh(bank.pos, bank.uv, bank.idx,
        new THREE.MeshLambertMaterial({ map: bankTex })));
    }

    // Línea de meta
    this._buildFinishLine();

    // Semáforo de salida flotante
    this._buildStartLights();

    // Árboles, arbustos y flores
    this._buildTrees();

    // Montañas de fondo, nubes y flores
    this._buildScenery();

    // Adornos especiales del mundo activo
    const feat = this.world.features || {};
    if (feat.tunnels) this._buildTunnels(feat.tunnels);
    if (feat.bigHills) this._buildBigHills();
    if (feat.fountain) this._buildFountain(feat.fountain);
    if (feat.statues) this._buildStatues(feat.statues);
    if (feat.grandstand) this._buildStadium(feat.grandstand);
    if (feat.ramps) this._buildRampPads(feat.ramps);
    if (feat.buildings) this._buildBuildings();
    if (feat.christmas) this._buildChristmasTown();
    if (feat.anoViejos) this._buildAnoViejos(feat.anoViejos);
    if (feat.fireworks) this._buildFireworks();
    if (feat.cruceVendedores) this._buildCruceVendedores(feat.cruceVendedores.u);

    // Vallas publicitarias y tiendas con logos (no en el pueblo navideño de noche)
    if (!this.world.theme.night) {
      this._loadAds();
      this._buildBillboards();
      this._buildStores();
    }

    // Retenes de la patria: controles de policía repartidos por la pista
    this._buildRetenes();
  }

  // ---------------- Publicidad: vallas y tiendas (D1, ara, jovex) ----------
  _loadAds() {
    if (this.adTex) return;
    const load = (f) => this._loadTexture(`assets/ui/ads/${f}`);
    this.adTex = { jovex: load("jovex.png"), d1: load("d1.png"), ara: load("ara.png"), kingpapa: load("kingpapa.png") };
  }

  // Vallas publicitarias alrededor de la pista, justo por fuera del muro,
  // mirando hacia la pista. Intercala Jovex y KingPapa (D1 y ara van en tiendas).
  _buildBillboards() {
    const postMat = new THREE.MeshLambertMaterial({ color: 0x4a4a52 });
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x1b1b22 });
    const W = 13, H = 5.2;                 // tamaño del panel
    const dist = ROAD_HALF + 7;            // separación de la pista
    const count = 18;                      // cantidad alrededor del circuito
    // Solo unas pocas vallas son de KingPapa (máx 3); el resto, Jovex.
    const kingSet = new Set([3, 9, 14]);
    for (let i = 0; i < count; i++) {
      const u = i / count;
      const side = i % 2 === 0 ? 1 : -1;
      const { f, x: bx, y: ey, z: bz } = trackPoint(u, dist * side);
      const group = new THREE.Group();
      // postes
      const postGeo = new THREE.BoxGeometry(0.5, H, 0.5);
      const pL = new THREE.Mesh(postGeo, postMat); pL.position.set(-W / 2 + 1, H / 2, 0); group.add(pL);
      const pR = new THREE.Mesh(postGeo, postMat); pR.position.set(W / 2 - 1, H / 2, 0); group.add(pR);
      // marco + panel con el anuncio
      const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, H + 0.6, 0.3), frameMat);
      frame.position.set(0, H + H / 2, 0.0); group.add(frame);
      const adMat = new THREE.MeshBasicMaterial({ map: kingSet.has(i) ? this.adTex.kingpapa : this.adTex.jovex });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(W, H), adMat);
      panel.position.set(0, H + H / 2, 0.2); group.add(panel);

      group.position.set(bx, ey, bz);
      // mira hacia la pista (el +Z del panel apunta hacia el centro de la pista)
      group.rotation.y = Math.atan2(-f.normal.x * side, -f.normal.z * side);
      this.scene.add(group);
    }
  }

  // Tiendas D1 (roja) y ara (naranja) a los laterales de la pista, con su logo.
  _buildStores() {
    const spec = [
      { tex: this.adTex.d1,  wall: 0xffffff, band: 0xe2231a, u: 0.34, side: 1 },
      { tex: this.adTex.ara, wall: 0xffffff, band: 0xf26b21, u: 0.70, side: -1 },
      { tex: this.adTex.d1,  wall: 0xffffff, band: 0xe2231a, u: 0.86, side: -1 },
      { tex: this.adTex.ara, wall: 0xffffff, band: 0xf26b21, u: 0.12, side: 1 },
    ];
    const offset = ROAD_HALF + 20;
    for (const s of spec) {
      const { f, x, y, z } = trackPoint(s.u, offset * s.side);
      const g = this._makeStore(s.tex, s.wall, s.band);
      g.position.set(x, y, z);
      const yaw = Math.atan2(-f.normal.x * s.side, -f.normal.z * s.side);
      g.rotation.y = yaw;   // la fachada mira a la pista
      this.scene.add(g);
    }
  }

  // Construye una tienda: cuerpo blanco, franja (fascia) de color de marca y
  // un gran letrero con el logo sobre la fachada que mira a la pista (+Z local).
  _makeStore(logoTex, wallColor, bandColor) {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshLambertMaterial({ color: wallColor });
    const bandMat = new THREE.MeshLambertMaterial({ color: bandColor });
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x2a3a46 });
    const W = 26, Hh = 14, D = 20;
    // cuerpo
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), wallMat);
    body.position.y = Hh / 2; g.add(body);
    // fascia de color en la parte alta de la fachada (+Z)
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 4, 1.2), bandMat);
    fascia.position.set(0, Hh - 2.5, D / 2); g.add(fascia);
    // zócalo de color abajo
    const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 2, 1.0), bandMat);
    base.position.set(0, 1, D / 2 + 0.1); g.add(base);
    // vitrina (vidrio) en la planta baja
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 6, 0.6), glassMat);
    glass.position.set(0, 5, D / 2 + 0.3); g.add(glass);
    // gran letrero cuadrado con el logo, montado sobre el techo-fachada
    const signSize = 7;
    const signMat = new THREE.MeshBasicMaterial({ map: logoTex });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(signSize, signSize), signMat);
    sign.position.set(0, Hh + signSize / 2 - 1, D / 2 + 0.35); g.add(sign);
    // marco del letrero
    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(signSize + 0.8, signSize + 0.8, 0.4), bandMat);
    signFrame.position.set(0, Hh + signSize / 2 - 1, D / 2 + 0.1); g.add(signFrame);
    return g;
  }

  // Los vendedores ocupan la cebra; los postes quedan detrás de las vallas.
  _buildCruceVendedores(u) {
    const cruce = new THREE.Group();
    cruce.name = "cruce-vendedores";
    this.scene.add(cruce);
    this._buildCebra(cruce, u);

    const caja = new THREE.BoxGeometry(1, 1, 1);
    const esfera = new THREE.SphereGeometry(1, 12, 8);
    const cilindro = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
    const plano = new THREE.PlaneGeometry(1, 1);
    const mate = (color) => new THREE.MeshLambertMaterial({ color });
    const negro = mate(0x222a31);
    const amarillo = mate(0xffcd22);
    const azul = mate(0x2045a8);
    const verde = mate(0x008968);
    const lima = mate(0xc3eb42);
    const blanco = mate(0xfff3d9);
    const piel = mate(0xba754c);
    const pelo = mate(0x251916);
    const fresa = mate(0xe73a58);
    const mango = mate(0xffa629);
    const concreto = mate(0xa6a39a);

    function pieza(grupo, geo, mat, x, y, z, ancho, alto, fondo) {
      const malla = new THREE.Mesh(geo, mat);
      malla.position.set(x, y, z);
      malla.scale.set(ancho, alto, fondo);
      grupo.add(malla);
      return malla;
    }

    function grupoEn(u, lateral, haciaLaPista) {
      const grupo = new THREE.Group();
      const { f, x, y, z } = trackPoint(u, lateral);
      const direccion = haciaLaPista ? f.normal : f.tangent;
      const signo = haciaLaPista ? Math.sign(lateral) : 1;
      grupo.position.set(x, y, z);
      grupo.rotation.y = Math.atan2(-direccion.x * signo, -direccion.z * signo);
      cruce.add(grupo);
      return grupo;
    }

    for (const lado of [-1, 1]) {
      const anden = grupoEn(u, (ROAD_HALF + 8) * lado, true);
      pieza(anden, caja, concreto, 0, 0.73, 0, 34, 1.94, 8.6);
      pieza(anden, caja, blanco, 0, 1.75, 4.1, 34, 0.18, 0.46);

      const señal = grupoEn(u - 7 / TRACK_LENGTH, (ROAD_HALF + 4.5) * lado, false);
      const brazo = -7 * lado;
      pieza(señal, cilindro, negro, 0, 4.7, 0, 0.56, 9.4, 0.56);
      pieza(señal, caja, negro, brazo / 2, 9.25, 0, 7, 0.36, 0.36);
      pieza(señal, caja, negro, brazo, 8.36, 0, 1.46, 3.8, 0.86);
      [0x591e28, 0x7d561c, 0x4eff87].forEach((color, i) => {
        const y = 9.51 - i * 1.14;
        pieza(señal, caja, negro, brazo, y + 0.38, 0.55, 1.13, 0.18, 0.61);
        pieza(señal, esfera, new THREE.MeshBasicMaterial({ color }), brazo, y, 0.47, 0.43, 0.43, 0.18);
      });
    }

    const letrero = (texto, fondo, color) => {
      const mapa = this._canvasTexture((ctx, w, h) => {
        ctx.fillStyle = fondo;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = color;
        ctx.font = "italic bold 75px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(texto, w / 2, h / 2 + 3, w - 24);
      }, 384, 112);
      return new THREE.MeshBasicMaterial({ map: mapa });
    };
    const bonice = letrero("BonIce", "#1944a2", "#fcdb32");
    const vive = letrero("VIVE 100", "#172b28", "#dbff57");
    const grupos = new Map(this.sim.vendedoresCruce.map((v) => {
      const grupo = new THREE.Group();
      grupo.name = "vendedor-" + v.id;
      grupo.position.set(v.x, v.y + 0.07, v.z);
      grupo.rotation.y = v.angulo;
      cruce.add(grupo);
      return [v.id, { grupo, v }];
    }));
    const { grupo: grupoBonice } = grupos.get("bonice");
    const { grupo: grupoVive } = grupos.get("vive100");

    function carrito(grupo, cuerpo, borde, marca) {
      const carro = new THREE.Group();
      grupo.add(carro);
      pieza(carro, caja, cuerpo, 0, 2.21, 0, 5.25, 3.15, 2.8);
      pieza(carro, caja, borde, 0, 3.64, 0, 5.5, 0.34, 3.04);
      pieza(carro, plano, marca, 0, 2.31, 1.42, 4.75, 1.38, 1);
      for (const lado of [-1, 1]) {
        pieza(carro, plano, marca, lado * 2.64, 2.31, 0, 2.67, 1.02, 1).rotation.y = lado * Math.PI / 2;
        for (const z of [-0.95, 0.95]) {
          pieza(carro, cilindro, negro, lado * 2.56, 0.64, z, 1.24, 0.43, 1.24).rotation.z = Math.PI / 2;
          pieza(carro, cilindro, blanco, lado * 2.8, 0.64, z, 0.48, 0.12, 0.48).rotation.z = Math.PI / 2;
        }
      }
      return carro;
    }

    // Nevera de BonIce y carrito de Vive 100 en sus dos líneas de cruce.
    const carro = carrito(grupoBonice, azul, amarillo, bonice);
    pieza(carro, caja, blanco, 0, 3.81, 0, 5.1, 0.12, 2.57);
    pieza(carro, caja, blanco, 0, 4.36, -1.47, 5.45, 1.45, 0.24).rotation.x = -0.72;
    for (const x of [-2, 2]) {
      pieza(carro, caja, fresa, x * 0.64, 3.94, -0.15, 0.47, 0.18, 1.75).rotation.y = 0.19;
      pieza(carro, caja, mango, x * 0.64 + 0.49, 3.94, 0.22, 0.47, 0.18, 1.75).rotation.y = -0.14;
    }

    function botella(grupo, x, y, z) {
      pieza(grupo, cilindro, verde, x, y, z, 0.65, 1.36, 0.65);
      pieza(grupo, cilindro, lima, x, y, z, 0.66, 0.46, 0.66);
      pieza(grupo, cilindro, fresa, x, y + 0.74, z, 0.33, 0.22, 0.33);
    }

    const carroVive = carrito(grupoVive, negro, lima, vive);
    carroVive.scale.y = 0.78;
    for (const x of [-1.6, -0.8, 0, 0.8, 1.6]) botella(carroVive, x, 4.45, 0.53);

    function persona(grupo, x, torso, pantalon, botas) {
      const figura = new THREE.Group();
      figura.position.set(x, 0, -2.15);
      grupo.add(figura);
      for (const x of [-0.46, 0.46]) {
        pieza(figura, esfera, pantalon, x, 1.72, 0, 0.48, 1.55, 0.45);
        pieza(figura, esfera, botas, x, 0.34, 0.18, 0.48, 0.34, 0.65);
      }
      pieza(figura, esfera, torso, 0, 3.83, 0, 1.08, 1.32, 0.66);
      pieza(figura, esfera, piel, 0, 5.52, 0.13, 0.7, 0.87, 0.57);
      pieza(figura, esfera, piel, 0, 5.44, 0.66, 0.14, 0.16, 0.17);
      for (const x of [-0.26, 0.26]) {
        pieza(figura, esfera, pelo, x, 5.67, 0.66, 0.085, 0.11, 0.06);
      }
      return figura;
    }

    const vendedor = persona(grupoBonice, -1.65, amarillo, azul, negro);
    pieza(vendedor, esfera, azul, 0, 6.13, 0.04, 0.76, 0.39, 0.71);
    pieza(vendedor, caja, azul, 0, 6.06, 0.63, 1.32, 0.15, 0.87);
    pieza(vendedor, plano, bonice, 0, 4.08, 0.66, 1.63, 0.47, 1);
    for (const lado of [-1, 1]) {
      pieza(vendedor, esfera, azul, lado * 1.01, 3.65, 0.08, 0.38, 0.96, 0.37).rotation.z = lado * 0.19;
      pieza(vendedor, esfera, piel, lado * 1.2, 2.87, 0.18, 0.27, 0.36, 0.29);
    }

    // Promotora adulta de Vive 100 con chaqueta, botas y la botella levantada.
    const promotora = persona(grupoVive, 0.9, negro, verde, negro);
    promotora.scale.x = 0.92;
    pieza(promotora, esfera, pelo, 0, 5.75, -0.12, 0.77, 0.85, 0.7);
    pieza(promotora, esfera, pelo, -0.54, 4.88, -0.27, 0.33, 1.0, 0.42).rotation.z = -0.2;
    pieza(promotora, esfera, pelo, 0.55, 4.95, -0.18, 0.27, 0.94, 0.4).rotation.z = 0.13;
    pieza(promotora, esfera, amarillo, -0.67, 5.28, 0.19, 0.1, 0.19, 0.1);
    for (const x of [-0.46, 0.46]) {
      pieza(promotora, esfera, negro, x, 0.68, 0.02, 0.44, 0.68, 0.45);
    }
    pieza(promotora, esfera, negro, 0, 2.82, 0, 0.96, 0.63, 0.63);
    pieza(promotora, plano, vive, 0, 4.12, 0.67, 1.74, 0.51, 1);
    pieza(promotora, esfera, verde, -1.02, 3.64, 0.15, 0.38, 0.93, 0.39).rotation.z = -0.2;
    pieza(promotora, esfera, piel, -1.21, 2.93, 0.31, 0.26, 0.36, 0.29);
    pieza(promotora, esfera, lima, 1.02, 4.43, 0.14, 0.48, 0.56, 0.42);
    pieza(promotora, esfera, verde, 1.37, 4.86, 0.26, 0.36, 0.94, 0.34).rotation.z = -0.52;
    pieza(promotora, esfera, piel, 1.72, 5.47, 0.34, 0.32, 0.38, 0.31);
    botella(promotora, 1.72, 6.04, 0.44);
    this.modelosCruce = [
      { ...grupos.get("bonice"), figura: vendedor },
      { ...grupos.get("vive100"), figura: promotora },
    ];
  }

  _poseVendedoresCruce() {
    for (const { grupo, v, figura } of this.modelosCruce || []) {
      grupo.position.set(v.x, v.y + 0.07, v.z);
      grupo.rotation.y = v.angulo;
      figura.position.y = Math.abs(Math.sin(v.lateral * 2.8)) * 0.15;
    }
  }

  _buildCebra(cruce, u) {
    const textura = this._canvasTexture((ctx, w, h) => {
      const asfalto = ctx.createLinearGradient(0, 0, 0, h);
      asfalto.addColorStop(0, "#555d6200");
      asfalto.addColorStop(0.2, "#555d62");
      asfalto.addColorStop(0.8, "#555d62");
      asfalto.addColorStop(1, "#555d6200");
      ctx.fillStyle = asfalto;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fcf6e5";
      for (let x = 14; x < w - 24; x += 38) ctx.fillRect(x, 121, 23, 270);
      ctx.fillRect(11, 91, w - 22, 11);
      ctx.fillRect(11, 410, w - 22, 11);
    }, 512, 512);
    textura.anisotropy = this.maxAniso;

    const pos = [], uv = [], idx = [];
    const tramos = 16;
    for (let i = 0; i <= tramos; i++) {
      const avance = i / tramos;
      const paso = u + (avance - 0.5) * 28 / TRACK_LENGTH;
      const izq = trackPoint(paso, -ROAD_HALF + 0.3);
      const der = trackPoint(paso, ROAD_HALF - 0.3);
      pos.push(izq.x, izq.y, izq.z, der.x, der.y, der.z);
      uv.push(0, avance, 1, avance);
      if (i < tramos) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    cruce.add(this._mesh(pos, uv, idx,
      new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false }), 0.065));
  }

  // ---------------- Retenes de la patria (policías en la carretera) ----------
  // Policías parados en la pista, como obstáculos/personas. Si te chocas con uno
  // te retiene; pero van en distintos carriles, así que se pueden ESQUIVAR.
  _buildRetenes() {
    const tex = this._loadTexture("assets/characters/reten_policia.png");
    const W = 7, H = W * (772 / 960);   // proporción real de la imagen
    for (const { x, y, z } of this.sim.retenes) {
      const sprite = this._sprite(tex, W, H);
      sprite.position.set(x, y + H / 2, z);   // parado sobre el suelo
    }
  }

  // Imagen plana que siempre mira a la cámara
  _sprite(map, w, h) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })
    );
    sprite.scale.set(w, h, 1);
    this.scene.add(sprite);
    return sprite;
  }

  // ---------------- Rampas-panel (Mundo 3) ----------------
  // Cuña baja con galones (como panel de salto de Mario Kart). Da un salto chico.
  _chevronTexture() {
    return this._canvasTexture((g, w, h) => {
      g.fillStyle = "#ff7a1a"; g.fillRect(0, 0, w, h);           // naranja
      g.strokeStyle = "#ffd21a"; g.lineWidth = h * 0.12;         // galones amarillos
      for (let i = -2; i < 10; i++) {
        const x = (i / 6) * w;
        g.beginPath();
        g.moveTo(x, 0); g.lineTo(x + w / 12, h / 2); g.lineTo(x, h); g.stroke();
      }
    }, 128, 64);
  }

  _buildRampPads(ramps) {
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0xe8661a });
    const chevTex = this._chevronTexture();
    chevTex.wrapS = THREE.RepeatWrapping; chevTex.repeat.set(2, 1);
    chevTex.anisotropy = this.maxAniso;
    const topMat = new THREE.MeshLambertMaterial({ map: chevTex });
    const W = ROAD_WIDTH * 0.72, Lr = 12, H = 1.8;             // ancho, largo, alto

    for (const u of ramps) {
      const f = trackFrame(u);
      // cuña: triángulo lateral (sube de 0 en la entrada a H en la salida)
      const geo = new THREE.BufferGeometry();
      const pos = [
        -W / 2, 0, -Lr / 2,  W / 2, 0, -Lr / 2,   // 0,1 entrada (bajo)
        -W / 2, 0,  Lr / 2,  W / 2, 0,  Lr / 2,   // 2,3 salida (bajo)
        -W / 2, H,  Lr / 2,  W / 2, H,  Lr / 2,   // 4,5 salida (alto)
      ];
      const idx = [
        0, 1, 5, 0, 5, 4,   // superficie de la rampa (entra→sube) -> galones
        0, 2, 3, 0, 3, 1,   // base
        2, 4, 5, 2, 5, 3,   // pared trasera (salida)
        0, 4, 2,            // lado izq
        1, 3, 5,            // lado der
      ];
      const uv = [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1];
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      // grupos: tris 0-1 (6 índices) = superficie con galones; el resto = cuerpo
      geo.addGroup(0, 6, 0);
      geo.addGroup(6, idx.length - 6, 1);
      const ramp = new THREE.Mesh(geo, [topMat, bodyMat]);
      ramp.position.set(f.pos.x, f.pos.y + 0.03, f.pos.z);
      ramp.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);
      this.scene.add(ramp);
    }
  }

  // ---------------- Estadio con graderías (Mundo 3) ----------------
  _buildStadium(gs) {
    // gradería principal a un lado de la recta de meta (como un estadio)
    this._buildGrandstand(gs, 1);
    this._buildChaza(0.045);
  }

  // Chaza de mango con sal y tintos, entre la valla y la gradería.
  _buildChaza(u) {
    const chaza = new THREE.Group();
    chaza.name = "chaza";
    const mate = (color) => new THREE.MeshLambertMaterial({ color });
    const madera = mate(0x9a5b2e), negro = mate(0x222a31), mango = mate(0xffa629);
    const verde = mate(0x2f8f36), blanco = mate(0xfff3d9), rojo = mate(0xd63031);
    const caja = new THREE.BoxGeometry(1, 1, 1);
    const esfera = new THREE.SphereGeometry(1, 10, 8);
    const cilindro = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
    const pieza = (geo, mat, x, y, z, ancho, alto, fondo) => {
      const malla = new THREE.Mesh(geo, mat);
      malla.position.set(x, y, z);
      malla.scale.set(ancho, alto, fondo);
      chaza.add(malla);
      return malla;
    };

    // carrito, ruedas y parasol
    pieza(caja, madera, 0, 2.2, 0, 7, 1.6, 3.4);
    for (const x of [-2.4, 2.4]) pieza(cilindro, negro, x, 1, 1.9, 2, 0.5, 2).rotation.x = Math.PI / 2;
    pieza(cilindro, negro, 0, 5, -1.2, 0.3, 6, 0.3);
    pieza(new THREE.ConeGeometry(1, 1, 10), rojo, 0, 8.4, -1.2, 5, 1.8, 5);
    // mangos, sal y termos de tinto
    for (let i = 0; i < 9; i++) {
      pieza(esfera, i % 4 ? mango : verde, -2.8 + (i % 5) * 0.8, 3.4 + (i > 4 ? 0.6 : 0), 0.4, 0.45, 0.55, 0.45);
    }
    pieza(cilindro, blanco, 1.2, 3.5, 0.8, 0.6, 1, 0.6);
    for (const x of [2.2, 3]) {
      pieza(cilindro, rojo, x, 4, -0.2, 0.7, 2, 0.7);
      pieza(cilindro, negro, x, 5.15, -0.2, 0.5, 0.3, 0.5);
    }
    const mapa = this._canvasTexture((g, w, h) => {
      g.fillStyle = "#fff3d9"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#b5231f"; g.font = "900 52px sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("MANGO CON SAL · TINTO", w / 2, h / 2, w - 20);
    }, 512, 96);
    pieza(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: mapa }), 0, 2.2, 1.72, 6.6, 1.2, 1);

    const { f, x, y, z } = trackPoint(u, ROAD_HALF + 12);
    chaza.position.set(x, y, z);
    // el frente (+Z) mira a la pista
    chaza.rotation.y = Math.atan2(-f.normal.x, -f.normal.z);
    this.scene.add(chaza);
  }

  // Pelotas de playa rebotando sobre el público (solo adorno).
  _buildBeachBalls(gradas, L, rows, step, depth, baseH) {
    const mapa = this._canvasTexture((g, w, h) => {
      ["#e23b3b", "#fff3d9", "#f4c20d", "#fff3d9", "#1d6cc0", "#fff3d9"].forEach((color, i) => {
        g.fillStyle = color; g.fillRect((i * w) / 6, 0, w / 6 + 1, h);
      });
    }, 192, 32);
    const geo = new THREE.SphereGeometry(1.3, 14, 10);
    const mat = new THREE.MeshLambertMaterial({ map: mapa });
    this.beachBalls = Array.from({ length: 5 }, (_, i) => {
      const fila = 1 + ((i * 2) % (rows - 1));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(-fila * depth, 0, -L / 2 + ((i + 0.5) * L) / 5);
      gradas.add(mesh);
      return { mesh, piso: baseH + fila * step + 2.5, t: i * 0.7 };
    });
  }

  _updateBeachBalls(dt) {
    for (const b of this.beachBalls || []) {
      b.t += dt;
      b.mesh.position.y = b.piso + Math.abs(Math.sin(b.t * 2.2)) * 4;
      b.mesh.rotation.x = b.t * 1.5;
    }
  }

  // Textura de público: base de asientos azules con filas y gente dispersa
  _crowdTexture() {
    return this._canvasTexture((g, w, h) => {
      g.fillStyle = "#3a5b92"; g.fillRect(0, 0, w, h);       // asientos azules
      g.strokeStyle = "rgba(255,255,255,0.14)"; g.lineWidth = 2;
      for (let y = 8; y < h; y += 13) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      // público: puntos en tonos de piel y ropa (apagados, no arcoíris)
      const cols = ["#e8b48c", "#c98a5e", "#ffffff", "#d14b4b", "#2d3a52", "#f0d35a", "#9aa7b5", "#e0e0e0"];
      for (let i = 0; i < 320; i++) {
        g.fillStyle = cols[(Math.random() * cols.length) | 0];
        g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 3.0, 0, Math.PI * 2); g.fill();
      }
    }, 256, 128);
  }

  // Una gradería estilo estadio: GRADAS ESCALONADAS (filas de público que miran
  // a la pista) + techo volado sobre columnas. El público va en la cara vertical
  // de cada escalón, así se ve de frente (no en ángulo rasante).
  _buildGrandstand(gs, side) {
    const mid = (gs.u0 + gs.u1) / 2;
    const L = Math.max(90, (gs.u1 - gs.u0) * TRACK_LENGTH);   // largo
    const offset = ROAD_HALF + 24;                            // retirada de la pista

    const group = new THREE.Group();
    const crowdMat = new THREE.MeshLambertMaterial({ map: this._crowdTexture() });
    crowdMat.map.wrapS = crowdMat.map.wrapT = THREE.RepeatWrapping;
    crowdMat.map.repeat.set(Math.max(4, L / 30), 1);
    const concrete = new THREE.MeshLambertMaterial({ color: 0xd7dbe0 });   // grada (hormigón)
    const steel = new THREE.MeshLambertMaterial({ color: 0xb9c0c8 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xe23b3b, side: THREE.DoubleSide }); // techo rojo

    const rows = 7;            // filas de gradas
    const step = 2.2;          // alto de cada escalón
    const depth = 2.6;         // fondo de cada escalón
    // La FACHADA (público) mira hacia la pista = local +X. Las gradas suben
    // hacia -X (al fondo), así el público queda de frente a la pista.
    const baseH = 2.5;
    const base = new THREE.Mesh(new THREE.BoxGeometry(rows * depth + 2, baseH, L), concrete);
    base.position.set(-rows * depth / 2, baseH / 2, 0); group.add(base);

    // colores de camiseta para las personitas del público
    const shirtCols = [0xd14b4b, 0x2d6cc0, 0xf0d35a, 0x3aa33f, 0xe0e0e0, 0xe87fb0, 0x9b59b6, 0xff8a3d];
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xe8b48c });

    for (let r = 0; r < rows; r++) {
      const y = baseH + r * step;
      const x = -r * depth;
      // contrahuella vertical con el PÚBLICO mirando a la pista (cara +X)
      const faceMats = [crowdMat, steel, steel, steel, steel, steel]; // +X,-X,+Y,-Y,+Z,-Z
      const riser = new THREE.Mesh(new THREE.BoxGeometry(0.4, step, L), faceMats);
      riser.position.set(x, y + step / 2, 0); group.add(riser);
      // huella horizontal (piso del escalón)
      const tread = new THREE.Mesh(new THREE.BoxGeometry(depth, 0.4, L), concrete);
      tread.position.set(x - depth / 2, y, 0); group.add(tread);

      // personitas sentadas en el escalón, mirando a la pista (+X)
      const nPeople = Math.max(5, Math.round(L / 9));
      for (let p = 0; p < nPeople; p++) {
        const pz = -L / 2 + 3 + (p + (r % 2) * 0.5) * (L / nPeople);
        const sMat = new THREE.MeshLambertMaterial({ color: shirtCols[(Math.random() * shirtCols.length) | 0] });
        const bodyH = 1.1;
        const bodyM = new THREE.Mesh(new THREE.BoxGeometry(0.7, bodyH, 0.7), sMat);
        bodyM.position.set(x - 1.0, y + bodyH / 2 + 0.2, pz); group.add(bodyM);
        const headM = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), skinMat);
        headM.position.set(x - 1.0, y + bodyH + 0.5, pz); group.add(headM);
      }
    }

    // muro trasero (al fondo, lado -X)
    const backH = baseH + rows * step + 2;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, backH, L + 2), concrete);
    back.position.set(-rows * depth - 0.5, backH / 2, 0); group.add(back);

    // techo volado hacia la pista (+X) sobre columnas, sin tapar el asfalto
    const roofD = rows * depth + 4;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(roofD, 1.0, L + 4), roofMat);
    roof.position.set(-rows * depth / 2 + 1, backH + 2, 0);
    roof.rotation.z = -0.12; group.add(roof);
    for (let i = 0; i < 6; i++) {
      const zz = -L / 2 + 6 + (i * (L - 12)) / 5;
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.0, backH + 2, 1.0), steel);
      col.position.set(1, (backH + 2) / 2, zz); group.add(col);
    }

    this._buildBeachBalls(group, L, rows, step, depth, baseH);

    const { f, x, y, z } = trackPoint(mid, offset * side);
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    group.position.set(x, y, z);
    // que las gradas miren hacia la pista en ambos lados
    group.rotation.y = yaw + (side === 1 ? 0 : Math.PI);
    this.scene.add(group);
  }

  // ---------------- Túneles (Mundo 2) ----------------
  // Túnel de LADRILLO con BÓVEDA ARQUEADA (como Mario Kart 64): paredes rectas
  // que suben a un arco de medio punto, textura de ladrillo cálido con emisión
  // propia y luces en el techo. Sin colina verde encima (eso tapaba la cámara).
  _buildTunnels(tunnels) {
    const brickTex = this._brickTexture();
    brickTex.wrapS = brickTex.wrapT = THREE.RepeatWrapping;
    brickTex.anisotropy = this.maxAniso;
    const innerMat = new THREE.MeshLambertMaterial({
      map: brickTex, side: THREE.DoubleSide, emissive: 0x4a3a18, emissiveMap: brickTex,
    });

    const SIDE = ROAD_HALF + 1.5;   // media anchura interior
    const wallH = 4.0;              // alto de la pared recta antes del arco

    // Perfil de la bóveda (de la base izq, subiendo por el arco, a la base der)
    const prof = [{ s: -SIDE, h: 0 }, { s: -SIDE, h: wallH }];
    const archN = 12;
    for (let k = 0; k <= archN; k++) {
      const a = Math.PI - (Math.PI * k) / archN;         // PI → 0
      prof.push({ s: SIDE * Math.cos(a), h: wallH + SIDE * Math.sin(a) });
    }
    prof.push({ s: SIDE, h: 0 });
    // longitud acumulada del perfil (para la V del ladrillo)
    const profLen = [0];
    for (let k = 1; k < prof.length; k++) {
      profLen.push(profLen[k - 1] + Math.hypot(prof[k].s - prof[k - 1].s, prof[k].h - prof[k - 1].h));
    }
    const topH = wallH + SIDE;      // altura de la clave del arco
    const brickScale = 7;           // tamaño del ladrillo en unidades

    for (const t of tunnels) {
      const span = t.u1 - t.u0;
      const steps = Math.max(16, Math.round(span * TRACK_LENGTH / 4));
      const pos = [], uv = [], idx = [];
      const row = prof.length;
      let along = 0, prev = null;

      for (let i = 0; i <= steps; i++) {
        const u = t.u0 + (span * i) / steps;
        const f = trackFrame(u);
        if (prev) along += Math.hypot(f.pos.x - prev.x, f.pos.z - prev.z);
        prev = { x: f.pos.x, z: f.pos.z };
        for (let j = 0; j < row; j++) {
          pos.push(
            f.pos.x + f.normal.x * prof[j].s,
            f.pos.y + prof[j].h,
            f.pos.z + f.normal.z * prof[j].s
          );
          uv.push(along / brickScale, profLen[j] / brickScale);
        }
        if (i < steps) {
          for (let j = 0; j < row - 1; j++) {
            const a = i * row + j, b = a + row;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
          }
        }
      }
      this.scene.add(this._mesh(pos, uv, idx, innerMat));

      // Luces del techo (lámpara + foco cálido), como en la referencia
      const lenU = span * TRACK_LENGTH;
      const nLamps = Math.max(2, Math.round(lenU / 20));
      const lampGeo = new THREE.BoxGeometry(3.2, 0.5, 1.8);
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4 });
      for (let k = 0; k < nLamps; k++) {
        const u = t.u0 + span * ((k + 0.5) / nLamps);
        const f = trackFrame(u);
        const lamp = new THREE.Mesh(lampGeo, lampMat);
        lamp.position.set(f.pos.x, f.pos.y + topH - 1.4, f.pos.z);
        lamp.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);
        this.scene.add(lamp);
        const glow = new THREE.PointLight(0xffe6a8, 0.3, 50, 1.4);   // tenue: varias se suman
        glow.position.set(f.pos.x, f.pos.y + topH - 3, f.pos.z);
        this.scene.add(glow);
      }
    }
  }

  // Grandes colinas verdes de fondo (Mundo 2: look de pradera)
  _buildBigHills() {
    const hillMat = new THREE.MeshLambertMaterial({ color: 0x5bb24a, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const r = 70 + Math.random() * 90;              // radio 70..160
      // distancia garantizando que la BASE (d - r) quede lejos de la pista,
      // para que ninguna colina invada ni tape el circuito
      const d = 440 + r + Math.random() * 180;        // borde interno >= 440
      const hill = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.15, 14), hillMat);
      hill.position.set(Math.cos(a) * d, r * 0.3 - 20, Math.sin(a) * d);
      this.scene.add(hill);
    }
  }

  // ---------------- Fuente central (Mundo 3) ----------------
  _buildFountain(fc) {
    const group = new THREE.Group();
    const stone = new THREE.MeshLambertMaterial({ color: 0xcfc3a8 });
    const water = new THREE.MeshLambertMaterial({ color: 0x4fb3d9, transparent: true, opacity: 0.85 });
    // base circular escalonada
    const base = new THREE.Mesh(new THREE.CylinderGeometry(fc.radius, fc.radius + 4, 3, 40), stone);
    base.position.y = 1.5; group.add(base);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(fc.radius - 3, fc.radius - 3, 4, 40), stone);
    rim.position.y = 3; group.add(rim);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(fc.radius - 6, fc.radius - 6, 1.2, 40), water);
    pool.position.y = 4.4; group.add(pool);
    // pilar central + copa (como la campana de la fuente de referencia)
    const col = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 14, 20), stone);
    col.position.y = 11; group.add(col);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(10, 8, 20), stone);
    bell.position.y = 20; group.add(bell);
    group.position.set(fc.x, 0, fc.z);
    this.scene.add(group);
  }

  // ---------------- Estatuas de bronce (Mundo 3) ----------------
  _bronzeMat() {
    return new THREE.MeshLambertMaterial({ color: 0xffcf3f, emissive: 0x6b4e12 }); // dorado brillante
  }

  _buildStatues(statues) {
    for (const s of statues) {
      const g = s.type === "woman" ? this._statueWoman() : this._statueMan();
      g.position.set(s.x, 0, s.z);
      g.rotation.y = s.rot || 0;
      g.scale.multiplyScalar(s.scale || 1);
      this.scene.add(g);
    }
  }

  // Pedestal de piedra reutilizable
  _pedestal(w, d) {
    const stone = new THREE.MeshLambertMaterial({ color: 0xbdb49a });
    const ped = new THREE.Mesh(new THREE.BoxGeometry(w, 3, d), stone);
    ped.position.y = 1.5;
    return ped;
  }

  // Hombre sentado en una banca (estatua dorada, estilo homenaje)
  _statueMan() {
    const g = new THREE.Group();
    const bz = this._bronzeMat();
    g.add(this._pedestal(10, 8));
    // banca
    const bench = new THREE.Mesh(new THREE.BoxGeometry(9, 0.8, 4), bz);
    bench.position.y = 5; g.add(bench);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(9, 3, 0.6), bz);
    backrest.position.set(0, 6.8, -1.7); g.add(backrest);
    // cuerpo sentado
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 3), bz);
    pelvis.position.set(0, 6, -0.3); g.add(pelvis);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4, 2.4), bz);
    torso.position.set(0, 8.6, -0.8); torso.rotation.x = -0.12; g.add(torso);
    // muslos hacia adelante + pantorrillas hacia abajo
    const thighGeo = new THREE.BoxGeometry(1.3, 1.3, 4);
    const thighL = new THREE.Mesh(thighGeo, bz); thighL.position.set(-0.9, 5.9, 1.8); g.add(thighL);
    const thighR = new THREE.Mesh(thighGeo, bz); thighR.position.set(0.9, 5.9, 1.8); g.add(thighR);
    const shinGeo = new THREE.BoxGeometry(1.2, 4, 1.2);
    const shinL = new THREE.Mesh(shinGeo, bz); shinL.position.set(-0.9, 3.6, 3.6); g.add(shinL);
    const shinR = new THREE.Mesh(shinGeo, bz); shinR.position.set(0.9, 3.6, 3.6); g.add(shinR);
    // brazos: uno sobre el espaldar, el otro con la mano abierta (saludo)
    const armGeo = new THREE.BoxGeometry(1, 3.4, 1);
    const armL = new THREE.Mesh(armGeo, bz); armL.position.set(-2.4, 8.4, -0.4); armL.rotation.z = 0.5; g.add(armL);
    const armR = new THREE.Mesh(armGeo, bz); armR.position.set(2.4, 8.6, 0.6); armR.rotation.z = -0.9; g.add(armR);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), bz);
    hand.position.set(3.7, 9.6, 1.1); g.add(hand);
    // cabeza con sonrisa (solo silueta)
    const neck = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), bz); neck.position.set(0, 10.8, -0.9); g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 2.2), bz); head.position.set(0, 12.4, -0.9); g.add(head);
    return g;
  }

  // Mujer de pie con falda al viento (estatua dorada)
  _statueWoman() {
    const g = new THREE.Group();
    const bz = this._bronzeMat();
    g.add(this._pedestal(8, 8));
    // falda larga tipo cono (vuelo)
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(4.5, 9, 16), bz);
    skirt.position.y = 7.5; g.add(skirt);
    // tela al viento (plano lateral)
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 6), bz);
    cloth.position.set(4, 7.5, 0); cloth.rotation.z = -0.5; g.add(cloth);
    // torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.6, 1.8), bz);
    torso.position.y = 13; g.add(torso);
    // brazos
    const armGeo = new THREE.BoxGeometry(0.8, 3.4, 0.8);
    const armL = new THREE.Mesh(armGeo, bz); armL.position.set(-1.8, 12.8, 0.2); armL.rotation.z = 0.35; g.add(armL);
    const armR = new THREE.Mesh(armGeo, bz); armR.position.set(1.8, 12.8, 0.2); armR.rotation.z = -0.35; g.add(armR);
    // cabeza + melena
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 1.8), bz); head.position.y = 16; g.add(head);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 2.4), bz); hair.position.set(0, 16, -0.5); g.add(hair);
    return g;
  }

  // ---------------- Edificios de la plaza (Mundo 3) ----------------
  _buildBuildings() {
    const wallMats = [0xe9d8b0, 0xd9c48c, 0xe7c7a0].map((c) => new THREE.MeshLambertMaterial({ color: c }));
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xc24b3a });
    // casas en el infield central (lejos de la pista y de la fuente)
    const spots = [[-75, -55], [75, -55], [-75, 60], [75, 60]];
    for (let i = 0; i < spots.length; i++) {
      const [x, z] = spots[i];
      const grp = new THREE.Group();
      const w = 20 + Math.random() * 14, h = 14 + Math.random() * 10, d = 18 + Math.random() * 12;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[i % wallMats.length]);
      body.position.y = h / 2; grp.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, 8, 4), roofMat);
      roof.position.y = h + 4; roof.rotation.y = Math.PI / 4; grp.add(roof);
      grp.position.set(x, 0, z);
      this.scene.add(grp);
    }
    // unas palmeras cerca de la fuente
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8a5a2b });
    const palmMat = new THREE.MeshLambertMaterial({ color: 0x2f8f36, flatShading: true });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.cos(a) * 70, z = Math.sin(a) * 70;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1, 12, 7), trunkMat);
      trunk.position.set(x, 6, z); this.scene.add(trunk);
      const top = new THREE.Mesh(new THREE.IcosahedronGeometry(3.5, 0), palmMat);
      top.position.set(x, 12.5, z); this.scene.add(top);
    }
  }

  _buildStartLights() {
    const group = new THREE.Group();
    // caja del semáforo flotante (sin poste, para no tapar la cámara)
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 6.4, 1.2),
      new THREE.MeshLambertMaterial({ color: 0x111111 })
    );
    housing.position.y = 10;
    group.add(housing);

    // tres luces (rojo, amarillo, verde)
    const lightDefs = [
      { on: 0xff2b2b, off: 0x4a0d0d, y: 11.8 },
      { on: 0xffd21a, off: 0x4a3d0a, y: 10.0 },
      { on: 0x27e23a, off: 0x0d4a16, y: 8.2 },
    ];
    this.lightBulbs = lightDefs.map((d) => {
      const mat = new THREE.MeshLambertMaterial({ color: d.off, emissive: 0x000000 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 16), mat);
      bulb.position.set(0, d.y, 0.68);
      group.add(bulb);
      return { mat, on: d.on, off: d.off };
    });

    // Flotando sobre la pista, bastante adelante de la meta
    const f = trackFrame(26 / TRACK_LENGTH);
    group.position.set(f.pos.x, f.pos.y, f.pos.z);
    group.visible = false;
    this.scene.add(group);
    this.startLights = group;
  }

  // level: 0 nada, 1 rojo, 2 rojo+amarillo, 3 verde
  _setStartLights(level) {
    if (!this.lightBulbs) return;
    const states = [
      [false, false, false],
      [true, false, false],
      [true, true, false],
      [false, false, true],
    ][level];
    this.lightBulbs.forEach((b, i) => {
      if (states[i]) { b.mat.color.setHex(b.on); b.mat.emissive.setHex(b.on); }
      else { b.mat.color.setHex(b.off); b.mat.emissive.setHex(0x000000); }
    });
  }

  _mesh(pos, uv, idx, material, yOffset = 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.position.y = yOffset;
    return m;
  }

  _buildFinishLine() {
    const f = trackFrame(0.0005);
    const tex = this._checkerTexture();
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(ROAD_WIDTH / 2.5, 1);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_WIDTH, 5),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    plane.rotation.x = -Math.PI / 2;
    const angle = Math.atan2(f.tangent.x, f.tangent.z);
    plane.rotation.z = angle;
    plane.position.set(f.pos.x, f.pos.y + 0.05, f.pos.z);
    this.scene.add(plane);
  }

  // Muestras del trazado (x, y, z) para buscar el punto de pista más cercano.
  _samples() {
    if (!this._trackSamples) {
      this._trackSamples = Array.from({ length: 260 }, (_, i) => TRACK.curve.getPointAt(i / 260));
    }
    return this._trackSamples;
  }

  // ¿el punto (x,z) está sobre/cerca de CUALQUIER parte de la pista? Se usa para
  // no plantar árboles/flores encima del asfalto en circuitos serpenteantes
  // (el Mundo 3 se cruza consigo mismo y causaba distorsión en el piso).
  _nearTrack(x, z, margin) {
    return this._samples().some((p) => Math.hypot(p.x - x, p.z - z) < margin);
  }

  // Largo horizontal de la ladera (45°) que baja de la pista al césped.
  _bankRun(trackY) {
    return Math.max(0.01, trackY - 0.3 - this.groundY);
  }

  // Altura del suelo a 'dist' del eje de la pista, cuya altura ahí es trackY.
  _groundAt(trackY, dist) {
    const drop = Math.max(0, dist - ROAD_HALF - SHELF);
    return Math.max(this.groundY, trackY - 0.3 - drop);
  }

  // Altura del suelo en cualquier punto (x,z) del mundo.
  _terrainY(x, z) {
    let best = Infinity, trackY = 0;
    for (const p of this._samples()) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best) { best = d; trackY = p.y; }
    }
    return this._groundAt(trackY, best);
  }

  _buildTrees() {
    const trunkMat = new THREE.MeshLambertMaterial({ map: this._woodTexture() });
    const foliageTex = this._foliageTexture();
    const leafMat = new THREE.MeshLambertMaterial({ map: foliageTex, flatShading: true });
    const trunkGeo = new THREE.CylinderGeometry(0.4, 0.6, 3, 7);
    // follaje en varias esferas apiladas para un árbol más frondoso
    const leafGeos = [
      new THREE.IcosahedronGeometry(2.6, 0),
      new THREE.IcosahedronGeometry(2.0, 0),
      new THREE.IcosahedronGeometry(1.5, 0),
    ];
    const bushMat = new THREE.MeshLambertMaterial({ map: foliageTex, flatShading: true });
    const bushGeo = new THREE.IcosahedronGeometry(1.3, 0);

    const count = 60;
    for (let i = 0; i < count; i++) {
      const u = i / count;
      // alterna árboles en ambos lados, a distintas distancias
      const side = i % 2 === 0 ? -1 : 1;
      const dist = ROAD_HALF + 8 + (i % 4) * 6 + Math.random() * 6;
      const { x, z } = trackPoint(u, dist * side);
      // no plantar sobre otra parte de la pista (evita follaje sobre el asfalto)
      if (this._nearTrack(x, z, ROAD_HALF + 5)) continue;

      const g = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.5;
      g.add(trunk);
      let y = 3.4;
      leafGeos.forEach((geo, k) => {
        const leaf = new THREE.Mesh(geo, leafMat);
        leaf.position.y = y;
        leaf.rotation.y = Math.random() * Math.PI;
        g.add(leaf);
        y += 1.4 - k * 0.2;
      });
      g.position.set(x, this._terrainY(x, z), z);
      const s = 0.85 + Math.random() * 0.7;
      g.scale.set(s, s, s);
      this.scene.add(g);

      // arbusto al pie de algunos árboles (si no cae sobre la pista)
      if (i % 2 === 0) {
        const bx = x + (Math.random() - 0.5) * 6, bz = z + (Math.random() - 0.5) * 6;
        if (!this._nearTrack(bx, bz, ROAD_HALF + 3)) {
          const bush = new THREE.Mesh(bushGeo, bushMat);
          bush.position.set(bx, this._terrainY(bx, bz) + 0.8, bz);
          bush.scale.setScalar(0.7 + Math.random() * 0.6);
          this.scene.add(bush);
        }
      }
    }
  }

  _buildScenery() {
    const night = !!this.world.theme.night;
    if (night) { this._buildNightScenery(); return; }
    // Panorama de montañas verdes alrededor (cilindro con textura pintada)
    this._addPanorama([["#6fae5a", 0.55], ["#5c9e4a", 0.68], ["#4a8a3b", 0.82]]);

    // Nubes (sprites blancos en el cielo)
    const cloudTex = this._canvasTexture((g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.95)";
      const blobs = [[64, 70, 40], [110, 80, 34], [160, 72, 30], [95, 55, 30], [135, 58, 26]];
      for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    }, 220, 128);
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, fog: false, depthWrite: false }));
      const a = Math.random() * Math.PI * 2;
      const d = 300 + Math.random() * 200;
      s.position.set(Math.cos(a) * d, 90 + Math.random() * 60, Math.sin(a) * d);
      const sc = 60 + Math.random() * 50;
      s.scale.set(sc * 1.7, sc, 1);
      this.scene.add(s);
    }

    // Flores de colores sobre el césped
    const flowerTex = this._canvasTexture((g, w, h) => {
      g.clearRect(0, 0, w, h);
      const petals = ["#ff5d8f", "#ffd93d", "#ff8c42", "#c77dff", "#ffffff"];
      g.fillStyle = petals[(Math.random() * petals.length) | 0];
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2;
        g.beginPath();
        g.arc(32 + Math.cos(ang) * 14, 32 + Math.sin(ang) * 14, 11, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#ffdf3d";
      g.beginPath(); g.arc(32, 32, 9, 0, Math.PI * 2); g.fill();
    }, 64, 64);
    for (let i = 0; i < 70; i++) {
      const u = Math.random();
      const side = Math.random() < 0.5 ? -1 : 1;
      const dist = ROAD_HALF + 4 + Math.random() * 40;
      const { x: fx, z: fz } = trackPoint(u, dist * side);
      if (this._nearTrack(fx, fz, ROAD_HALF + 2)) continue;   // no sobre el asfalto
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flowerTex, transparent: true, depthWrite: false }));
      s.position.set(fx, this._terrainY(fx, fz) + 0.8, fz);
      s.scale.setScalar(1.3);
      this.scene.add(s);
    }
  }

  // Cilindro de fondo con capas de montañas [color, altura]. El cielo queda
  // transparente para que se vea el de la escena, sin borde entre ambos.
  // extra(g, w, h) pinta encima lo propio de cada escenario.
  _addPanorama(layers, extra) {
    const tex = this._canvasTexture((g, w, h) => {
      const N = 11, step = w / N;   // N montañas enteras: el final empalma con el inicio
      for (const [color, base] of layers) {
        g.fillStyle = color;
        g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * base);
        for (let i = 0; i < N; i++) {
          const peak = h * base - (40 + Math.random() * 90);
          g.quadraticCurveTo((i + 0.45) * step, peak, (i + 1) * step, h * base);
        }
        g.lineTo(w, h); g.closePath(); g.fill();
      }
      if (extra) extra(g, w, h);
    }, 1024, 256);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    const pano = new THREE.Mesh(
      new THREE.CylinderGeometry(620, 620, 220, 48, 1, true),
      new THREE.MeshBasicMaterial({
        map: tex, side: THREE.BackSide, fog: false, transparent: true, depthWrite: false,
      })
    );
    pano.position.y = 60;
    pano.renderOrder = -1;   // detrás de nubes y demás sprites transparentes
    this.scene.add(pano);
  }

  // ---------------- Escenario NOCTURNO (Mundo 4: Navidad) ----------------
  _buildNightScenery() {
    // Panorama: montañas oscuras en silueta con lucecitas del pueblo en la falda.
    this._addPanorama(
      [["#0c1526", 0.58], ["#0a1120", 0.70], ["#070c18", 0.84]],
      (g, w, h) => {
        // lucecitas del pueblo salpicadas en la falda de la montaña
        const tints = ["#ffd98a", "#ff6b6b", "#7dff8a", "#89c9ff", "#fff2b0"];
        for (let i = 0; i < 260; i++) {
          g.fillStyle = tints[(Math.random() * tints.length) | 0];
          const y = h * (0.6 + Math.random() * 0.32);
          g.fillRect(Math.random() * w, y, 1.6, 1.6);
        }
      }
    );

    // Campo de estrellas (puntos blancos altos en el cielo)
    const starGeo = new THREE.BufferGeometry();
    const N = 600, sp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 400 + Math.random() * 180;
      sp[i * 3] = Math.cos(a) * d;
      sp[i * 3 + 1] = 120 + Math.random() * 260;
      sp[i * 3 + 2] = Math.sin(a) * d;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      map: this._sparkTexture(), color: 0xffffff, size: 3.5, sizeAttenuation: false,
      transparent: true, opacity: 0.95, depthWrite: false, fog: false,
    }));
    stars.frustumCulled = false;
    this.scene.add(stars);

    // Luna
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(26, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xf3f0d8, fog: false })
    );
    moon.position.set(-320, 230, -260);
    this.scene.add(moon);
  }

  // ---------------- Fuegos artificiales / pólvora (Mundo 4) ----------------
  // Textura redonda y suave (brillo radial) para que los Points se vean como
  // chispas/estrellas y NO como cuadrados.
  _sparkTexture() {
    if (this._sparkTex) return this._sparkTex;
    const t = this._canvasTexture((g, w, h) => {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.35, "rgba(255,255,255,0.85)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }, 64, 64);
    this._sparkTex = t;
    return t;
  }

  _buildFireworks() {
    this.fireworks = [];
    const COLORS = [0xff4d4d, 0x4dff6a, 0xffd24d, 0x4db6ff, 0xff6bd6, 0xffffff, 0xb36bff];
    const COUNT = 16;                       // estallidos simultáneos en el cielo
    const spark = this._sparkTexture();
    for (let i = 0; i < COUNT; i++) {
      const N = 160;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      const mat = new THREE.PointsMaterial({
        map: spark, color: 0xffffff, size: 11, sizeAttenuation: true, transparent: true,
        opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;            // nunca recortar (el origen cambia cada ciclo)
      this.scene.add(pts);
      const b = {
        pts, geo, mat, N, colors: COLORS,
        origin: new THREE.Vector3(),
        vel: new Float32Array(N * 3),
        t: 0, life: 1.8, wait: 0.2 + i * 0.35 + Math.random() * 0.6, // arranque escalonado
      };
      this.fireworks.push(b);
    }
  }

  _resetFirework(b) {
    // En el cielo, bien ALTO y POR FUERA del anillo de la pista (radio ~235),
    // para que las chispas que caen nunca lluevan sobre la cámara del jugador.
    const a = Math.random() * Math.PI * 2;
    const d = 260 + Math.random() * 200;
    b.origin.set(Math.cos(a) * d, 175 + Math.random() * 135, Math.sin(a) * d);
    b.mat.color.setHex(b.colors[(Math.random() * b.colors.length) | 0]);
    b.life = 1.2 + Math.random() * 1.0;
    b.t = 0;
    const spd = 40 + Math.random() * 42;
    for (let i = 0; i < b.N; i++) {
      // dirección aleatoria sobre una esfera -> estallido redondo
      const th = Math.acos(2 * Math.random() - 1), ph = Math.random() * Math.PI * 2;
      const r = spd * (0.55 + Math.random() * 0.45);
      b.vel[i * 3] = Math.sin(th) * Math.cos(ph) * r;
      b.vel[i * 3 + 1] = Math.cos(th) * r;
      b.vel[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * r;
    }
    // no en todos los estallidos, para una cadencia de pólvora más natural
    if (Math.random() < 0.45) Sound.play("firework");
  }

  _updateFireworks(dt) {
    if (!this.fireworks) return;
    const G = 11;
    for (const b of this.fireworks) {
      if (b.wait > 0) {
        b.wait -= dt;
        b.mat.opacity = 0;
        if (b.wait > 0) continue;
        this._resetFirework(b);     // se acabó la espera: lanza el estallido
      }
      b.t += dt;
      const p = b.geo.attributes.position.array, t = b.t;
      for (let i = 0; i < b.N; i++) {
        const k = i * 3;
        p[k]     = b.origin.x + b.vel[k] * t;
        p[k + 1] = b.origin.y + b.vel[k + 1] * t - 0.5 * G * t * t;
        p[k + 2] = b.origin.z + b.vel[k + 2] * t;
      }
      b.geo.attributes.position.needsUpdate = true;
      // destello fuerte al inicio que se apaga poco a poco
      b.mat.opacity = Math.max(0, 1 - t / b.life);
      b.mat.size = 11 * (1 - 0.35 * (t / b.life));
      if (t >= b.life) b.wait = 0.25 + Math.random() * 1.8;
    }
  }

  // ---------------- Pueblo navideño: casas con luces + iglesia (Mundo 4) ----
  _buildChristmasTown() {
    const LIGHTS = [0xff4d4d, 0x4dff6a, 0xffd24d, 0x4db6ff, 0xff6bd6];
    // casas con techo a dos aguas y ristras de luces de colores en el alero
    const wallMats = [0xe9d8b0, 0xcdb48c, 0xb0623f, 0x8fa9c0].map(
      (c) => new THREE.MeshLambertMaterial({ color: c })
    );
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x5a3326 });
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffe6a0 });   // ventanas encendidas
    const spots = [[-80, -60], [80, -60], [-80, 70], [70, 50], [0, -150], [-150, 20]];
    for (let i = 0; i < spots.length; i++) {
      const [x, z] = spots[i];
      if (this._nearTrack(x, z, ROAD_HALF + 10)) continue;
      const grp = new THREE.Group();
      const w = 20 + Math.random() * 12, h = 13 + Math.random() * 8, d = 18 + Math.random() * 10;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[i % wallMats.length]);
      body.position.y = h / 2; grp.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.82, 7, 4), roofMat);
      roof.position.y = h + 3.5; roof.rotation.y = Math.PI / 4; grp.add(roof);
      // ventanas encendidas en la fachada
      for (const sx of [-w / 4, w / 4]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 4), winMat);
        win.position.set(sx, h * 0.5, d / 2 + 0.05); grp.add(win);
      }
      // ristra de luces de colores bajo el alero (esferitas emisivas)
      const nb = 14;
      for (let b = 0; b <= nb; b++) {
        const color = LIGHTS[b % LIGHTS.length];
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.45, 8, 8),
          new THREE.MeshBasicMaterial({ color })
        );
        const t = b / nb;
        bulb.position.set(-w / 2 + t * w, h + 0.4 + Math.sin(t * Math.PI) * 0.6, d / 2 + 0.3);
        grp.add(bulb);
      }
      grp.position.set(x, this._terrainY(x, z) - 0.5, z);
      this.scene.add(grp);
    }

    // Iglesia del pueblo: colocada en un claro del infield, lejos de la pista.
    // Se buscan varios puntos y se usa el primero que no toque el asfalto.
    const churchSpots = [[0, 0], [-40, 20], [40, -20], [0, 40], [0, -40]];
    for (const [cx, cz] of churchSpots) {
      if (!this._nearTrack(cx, cz, ROAD_HALF + 55)) { this._buildChurch(cx, cz); break; }
    }

    // Árboles de Navidad grandes con luces y estrella en la punta.
    this._buildChristmasTrees();
  }

  // Estrella de 5 puntas con brillo (para la punta de los pinos)
  _starTexture() {
    return this._canvasTexture((g, w, h) => {
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, R = w * 0.46, r = R * 0.42;
      g.fillStyle = "#fff6b0";
      g.shadowColor = "#ffe24d"; g.shadowBlur = w * 0.18;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + i * Math.PI / 5;
        const rad = i % 2 === 0 ? R : r;
        const px = cx + Math.cos(ang) * rad, py = cy + Math.sin(ang) * rad;
        i === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
      }
      g.closePath(); g.fill();
    }, 64, 64);
  }

  _buildChristmasTrees() {
    const green = new THREE.MeshLambertMaterial({ color: 0x1f6b35, flatShading: true });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a3a22 });
    const LIGHTS = [0xff4d4d, 0x4dff6a, 0xffd24d, 0x4db6ff, 0xff6bd6, 0xffffff];
    const starTex = this._starTexture();
    // pinos repartidos al borde de la pista, en ambos lados
    const specs = [
      { u: 0.03, side: -1 }, { u: 0.18, side: 1 }, { u: 0.33, side: -1 },
      { u: 0.47, side: 1 }, { u: 0.62, side: -1 }, { u: 0.74, side: 1 },
      { u: 0.86, side: -1 }, { u: 0.95, side: 1 },
    ];
    for (const sp of specs) {
      const { x, y, z } = trackPoint(sp.u, (ROAD_HALF + 16) * sp.side);
      if (this._nearTrack(x, z, ROAD_HALF + 7)) continue;   // nunca sobre el asfalto
      const g = new THREE.Group();
      // tronco
      const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.1, 3, 8), trunkMat);
      tk.position.y = 1.5; g.add(tk);
      // copa en tres pisos de conos
      const tiers = [{ r: 5, h: 7, y: 5.5 }, { r: 3.9, h: 6, y: 9.5 }, { r: 2.7, h: 5, y: 13 }];
      for (const t of tiers) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 10), green);
        cone.position.y = t.y; g.add(cone);
      }
      // luces de colores salpicadas por la copa (esferitas emisivas)
      for (let k = 0; k < 28; k++) {
        const yy = 4 + Math.random() * 11;
        const rad = ((16 - yy) / 2.6) * (0.55 + Math.random() * 0.5);
        const ang = Math.random() * Math.PI * 2;
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 6, 6),
          new THREE.MeshBasicMaterial({ color: LIGHTS[k % LIGHTS.length] })
        );
        bulb.position.set(Math.cos(ang) * rad, yy, Math.sin(ang) * rad);
        g.add(bulb);
      }
      // estrella dorada que brilla en la punta
      const star = new THREE.Sprite(new THREE.SpriteMaterial({
        map: starTex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false,
      }));
      star.position.y = 17.3; star.scale.setScalar(4.2);
      g.add(star);

      g.position.set(x, y - 1, z);
      this.scene.add(g);
    }
  }

  // Iglesia estilo colonial: nave con techo a dos aguas, campanario con cúpula,
  // cruz, puerta y vitrales iluminados. Mide bien y se arma sobre su propia base.
  _buildChurch(x, z) {
    const g = new THREE.Group();
    const stone = new THREE.MeshLambertMaterial({ color: 0xe6ddc4 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x7a2d24 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffd98a });
    const NW = 20, NH = 18, ND = 30;        // nave: ancho, alto, fondo

    // nave
    const nave = new THREE.Mesh(new THREE.BoxGeometry(NW, NH, ND), stone);
    nave.position.y = NH / 2; g.add(nave);
    // techo a dos aguas: prisma triangular (3 lados) ACOSTADO a lo largo del fondo
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(NW * 0.62, NW * 0.62, ND, 3), roofMat);
    roof.rotation.x = Math.PI / 2;          // el eje del prisma queda a lo largo de Z
    roof.rotation.y = Math.PI / 6;          // apoya el lomo arriba (cumbrera)
    roof.position.y = NH + NW * 0.30; g.add(roof);

    // campanario al frente (sobre la fachada +Z)
    const TW = 9, TH = 30;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(TW, TH, TW), stone);
    tower.position.set(0, TH / 2, ND / 2 + 1); g.add(tower);
    // arco del campanario (hueco iluminado)
    const belfry = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 6), glow);
    belfry.position.set(0, TH - 7, ND / 2 + TW / 2 + 1.05); g.add(belfry);
    // cúpula + cruz
    const dome = new THREE.Mesh(new THREE.ConeGeometry(TW * 0.7, 8, 12), roofMat);
    dome.position.set(0, TH + 4, ND / 2 + 1); g.add(dome);
    const crossMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
    const cv = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.5, 0.7), crossMat);
    cv.position.set(0, TH + 11, ND / 2 + 1); g.add(cv);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.7), crossMat);
    ch.position.set(0, TH + 11, ND / 2 + 1); g.add(ch);

    // puerta y vitrales iluminados en la fachada (+Z)
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 8), glow);
    door.position.set(0, 4, ND / 2 + 0.1); g.add(door);
    // vitrales a los lados (caras +X y -X de la nave)
    for (const sx of [-1, 1]) {
      for (let k = -1; k <= 1; k++) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6), glow);
        win.position.set(sx * (NW / 2 + 0.1), 10, k * 8);
        win.rotation.y = sx * Math.PI / 2; g.add(win);
      }
    }
    // luz cálida que baña la fachada
    const lamp = new THREE.PointLight(0xffcf8a, 1.4, 140, 2);
    lamp.position.set(0, 16, ND / 2 + 14); g.add(lamp);

    g.position.set(x, this._terrainY(x, z) - 0.5, z);
    g.rotation.y = Math.atan2(-x, -z);      // la fachada mira hacia el centro/pista
    this.scene.add(g);
  }

  // ---------------- Muñecos de AÑO VIEJO sentados (Mundo 4) ----------------
  // Van SIEMPRE al borde de la pista (por fuera del muro), mirando a la carrera.
  _buildAnoViejos(list) {
    for (const s of list) {
      const side = s.side || 1;
      const { f, x, y, z } = trackPoint(s.u, (ROAD_HALF + 9 + (s.dist || 0)) * side);
      const g = this._anoViejo();
      g.position.set(x, y - 1, z);
      // la cara/frente del muñeco (+Z local) mira hacia la pista
      g.rotation.y = Math.atan2(-f.normal.x * side, -f.normal.z * side) + (s.rot || 0);
      g.scale.multiplyScalar(s.scale || 1);
      this.scene.add(g);
    }
  }

  // Muñeco de trapo sentado: camisa roja, pantalón blanco, sombrero, guantes
  // negros, franjas naranjas reflectivas y botella de aguardiente en la mano.
  _anoViejo() {
    const g = new THREE.Group();
    const shirt = new THREE.MeshLambertMaterial({ color: 0xc94f55 });   // camisa rosada/roja
    const pants = new THREE.MeshLambertMaterial({ color: 0xeeeae0 });   // pantalón blanco
    const glove = new THREE.MeshLambertMaterial({ color: 0x111111 });   // guantes negros
    const skin = new THREE.MeshLambertMaterial({ color: 0xd9a06a });
    const hair = new THREE.MeshLambertMaterial({ color: 0x111111 });
    const hatMat = new THREE.MeshLambertMaterial({ color: 0xf2ead2 });  // sombrero paisa
    const vest = new THREE.MeshLambertMaterial({ color: 0xff7a1a, emissive: 0x5a2600 }); // reflectivo
    const bottleMat = new THREE.MeshLambertMaterial({ color: 0xc98a2a, emissive: 0x3a2706 });

    // silla plástica roja de fondo
    const chair = new THREE.MeshLambertMaterial({ color: 0x9a2b2b });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 4.5), chair);
    seat.position.set(0, 3, 0); g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 0.5), chair);
    back.position.set(0, 5.5, -2); g.add(back);

    // pelvis + torso (sentado, apoyado en la silla)
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 2.8), pants);
    pelvis.position.set(0, 3.9, -0.4); g.add(pelvis);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.4, 2.4), shirt);
    torso.position.set(0, 6.6, -0.8); torso.rotation.x = -0.1; g.add(torso);

    // muslos hacia adelante + pantorrillas hacia abajo (pantalón blanco)
    const thighGeo = new THREE.BoxGeometry(1.4, 1.4, 4);
    for (const sx of [-0.9, 0.9]) {
      const th = new THREE.Mesh(thighGeo, pants); th.position.set(sx, 3.9, 1.6); g.add(th);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 4, 1.3), pants);
      shin.position.set(sx, 1.9, 3.3); g.add(shin);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1, 2.2), glove);
      boot.position.set(sx, 0.4, 4.1); g.add(boot);
    }

    // brazos con franja reflectiva y guante; el derecho sostiene la botella
    const armGeo = new THREE.BoxGeometry(1.1, 3.6, 1.1);
    const armL = new THREE.Mesh(armGeo, shirt); armL.position.set(-2.4, 6.4, -0.2); armL.rotation.z = 0.35; g.add(armL);
    const armR = new THREE.Mesh(armGeo, shirt); armR.position.set(2.4, 6.2, 0.4); armR.rotation.z = -0.5; g.add(armR);
    // franjas naranjas en las muñecas
    for (const [sx, sy] of [[-2.7, 4.9], [2.8, 4.8]]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.6, 1.25), vest);
      band.position.set(sx, sy, 0.1); g.add(band);
    }
    const handL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), glove); handL.position.set(-2.9, 4.4, 0); g.add(handL);
    const handR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), glove); handR.position.set(3.0, 4.3, 0.6); g.add(handR);
    // botella de aguardiente en la mano derecha / regazo
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 3.2, 10), bottleMat);
    bottle.position.set(1.5, 5.2, 1.6); bottle.rotation.x = 0.5; g.add(bottle);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 8), bottleMat);
    neck.position.set(1.9, 6.6, 1.0); neck.rotation.x = 0.5; g.add(neck);

    // cabeza: cara de trapo, pelo negro y sombrero paisa
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.3), skin);
    head.position.set(0, 10, -0.9); g.add(head);
    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.4, 2.6), hair);
    hairTop.position.set(0, 11.2, -1.1); g.add(hairTop);
    // bigote
    const mous = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 0.3), hair);
    mous.position.set(0, 9.4, 0.3); g.add(mous);
    // sombrero: ala + copa
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.25, 16), hatMat);
    brim.position.set(0, 11.9, -0.9); g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 1.4, 16), hatMat);
    crown.position.set(0, 12.6, -0.9); g.add(crown);
    const bandHat = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.62, 0.4, 16), new THREE.MeshLambertMaterial({ color: 0x2a2a2a }));
    bandHat.position.set(0, 12.1, -0.9); g.add(bandHat);
    return g;
  }

  // ---------------- Karts (carros de balineras colombianos) ----------------
  // Cuelga de cada corredor de la simulación lo que solo importa para dibujarlo.
  _buildKarts() {
    for (const r of this.racers) {
      r.kart = this._makeBalineraKart(r.character);
      this.scene.add(r.kart.group);
      if (r.isPlayer) {
        r.wind = this._buildWind(r.kart.group);
        r.sparks = this._buildSparks(r.kart.group);
      }
    }
    for (const P of this.viewers) {
      P.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 2000);
      P.camPos = new THREE.Vector3();
      P.camLook = new THREE.Vector3();
      P.finishTime = 0;
    }
  }

  // Rayas de viento del rebufo, pegadas al kart; se ven mientras se carga.
  _buildWind(group) {
    const points = [];
    for (const [x, y, z] of [[-2.6, 1.2, 0], [2.6, 1.6, -1.5], [-2.0, 3.2, -2.5], [2.2, 3.0, 0.8], [0, 4.2, -1]]) {
      points.push(new THREE.Vector3(x, y, z - 2), new THREE.Vector3(x, y, z + 2));
    }
    const wind = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0xd6f4ff, transparent: true, depthWrite: false }));
    wind.visible = false;
    group.add(wind);
    return wind;
  }

  // Chispas del derrape en las ruedas de atrás; el color dice la carga.
  _buildSparks(group) {
    const points = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const k = i / 14;
        points.push(new THREE.Vector3(side * (1.7 + k * 0.9), 0.3 + ((i * 5) % 7) * 0.16, -1.8 - k * 2.2));
      }
    }
    const sparks = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.PointsMaterial({ size: 0.35, transparent: true, depthWrite: false }));
    sparks.visible = false;
    group.add(sparks);
    return sparks;
  }

  // Carro de balinera con el conductor en 3D (ver characters3d.js). Mira a +Z.
  _makeBalineraKart(character) {
    return Characters3D.buildKart(character, {
      woodTexture: this._woodTexture(),
      anisotropy: this.maxAniso,
    });
  }

  // El kart del récord, translúcido. No está en la simulación: no choca.
  _buildGhost() {
    const record = this.timeTrial?.record;
    if (!record) return;
    this.ghost = this._makeBalineraKart(CHARACTERS.find((c) => c.id === record.character));
    this.ghost.group.traverse((o) => {
      if (!o.material) return;
      // copia: varios materiales los comparte el kart del jugador
      const see = (m) => {
        const copy = m.clone();
        copy.color = m.color;   // el tono de piel llega cuando carga la cara
        return Object.assign(copy, { transparent: true, opacity: 0.4, depthWrite: false });
      };
      o.material = Array.isArray(o.material) ? o.material.map(see) : see(o.material);
    });
    this.ghost.group.visible = false;
    this.scene.add(this.ghost.group);
  }

  _poseGhost() {
    if (!this.ghost) return;
    const { group } = this.ghost;
    group.visible = this.sim.racing;
    if (!group.visible) return;
    const { x, y, z, yaw, roll } = ghostPose(this.timeTrial.record, this.sim.raceTime);
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    group.rotation.z = roll;
  }

  // ---------------- Texturas ----------------
  _loadTexture(url) {
    const t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.maxAniso;
    return t;
  }

  _canvasTexture(draw, w = 256, h = 256) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _grassTexture() {
    const t = this._canvasTexture((g, w, h) => {
      const gc = this.world.theme.grass;
      const base = g.createLinearGradient(0, 0, w, h);
      base.addColorStop(0, gc[0]); base.addColorStop(1, gc[1]);
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      // matas de pasto en varios tonos
      const shades = ["#2f8a2f", "#37902f", "#4bb04b", "#58bf58", "#2a7f2a"];
      for (let i = 0; i < 2600; i++) {
        g.strokeStyle = shades[(Math.random() * shades.length) | 0];
        g.lineWidth = 1;
        const x = Math.random() * w, y = Math.random() * h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 3); g.stroke();
      }
    }, 256, 256);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(160, 160);
    t.anisotropy = this.maxAniso;
    return t;
  }

  _woodTexture() {
    return this._canvasTexture((g, w, h) => {
      g.fillStyle = "#8a5a2b"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        g.strokeStyle = `rgba(90,55,25,${0.2 + Math.random() * 0.3})`;
        g.lineWidth = 1 + Math.random() * 2;
        g.beginPath();
        const y = Math.random() * h;
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + 8, w * 0.6, y - 8, w, y + 4);
        g.stroke();
      }
    }, 128, 128);
  }

  _foliageTexture() {
    return this._canvasTexture((g, w, h) => {
      g.fillStyle = "#2f8f36"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) {
        const greens = ["#267a2d", "#3aa33f", "#1f6b26", "#45b84a"];
        g.fillStyle = greens[(Math.random() * greens.length) | 0];
        const r = 3 + Math.random() * 7;
        g.beginPath();
        g.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
        g.fill();
      }
    }, 128, 128);
  }

  _roadTexture() {
    return this._canvasTexture((g, w, h) => {
      g.fillStyle = "#828282"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1200; i++) {
        const v = 118 + Math.floor(Math.random() * 28);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      // líneas blancas de borde
      g.fillStyle = "#efefef";
      g.fillRect(5, 0, 5, h); g.fillRect(w - 10, 0, 5, h);
      // línea central blanca discontinua (como raceway)
      g.fillStyle = "#f4f4f4";
      g.fillRect(w / 2 - 3, 0, 6, h * 0.42);
    });
  }

  _rumbleTexture() {
    return this._canvasTexture((g, w, h) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? "#d63031" : "#f3f3f3";
        g.fillRect((i * w) / 8, 0, w / 8, h);
      }
    }, 128, 16);
  }

  // Textura de ladrillo cálido para el interior de los túneles (estilo MK64)
  _brickTexture() {
    return this._canvasTexture((g, w, h) => {
      g.fillStyle = "#a9823f"; g.fillRect(0, 0, w, h);      // mortero tostado
      const rows = 8, bh = h / rows;
      const bricks = ["#c79a4e", "#bd8f45", "#cfa659", "#b5863d", "#c89b50"];
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (w / 14);                      // traba de hiladas
        for (let x = -w / 14; x < w; x += w / 7) {
          g.fillStyle = bricks[(Math.random() * bricks.length) | 0];
          g.fillRect(x + off + 1.5, r * bh + 1.5, w / 7 - 3, bh - 3);
        }
      }
      // sombreado inferior para dar profundidad
      const sh = g.createLinearGradient(0, 0, 0, h);
      sh.addColorStop(0, "rgba(0,0,0,0.28)");
      sh.addColorStop(0.5, "rgba(0,0,0,0)");
      sh.addColorStop(1, "rgba(0,0,0,0.22)");
      g.fillStyle = sh; g.fillRect(0, 0, w, h);
    }, 256, 256);
  }

  _wallTexture() {
    return this._canvasTexture((g, w, h) => {
      const wc = this.world.theme.wall;
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? wc[0] : wc[1];
        g.fillRect((i * w) / 6, 0, w / 6, h);
      }
    }, 96, 48);
  }

  _checkerTexture() {
    return this._canvasTexture((g, w, h) => {
      const n = 6;
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < n; x++) {
          g.fillStyle = (x + y) % 2 ? "#111" : "#f5f5f5";
          g.fillRect((x * w) / n, (y * h) / 2, w / n, h / 2);
        }
    }, 128, 64);
  }

  // ---------------- Cajas mágicas (Aguardiente Amarillo) y poderes ----------------
  _buildSprites() {
    // Cajas: imagen con fondo recortado en un billboard flotante
    const box = this._loadTexture("assets/ui/caja.png");
    this.boxes = this.sim.items.map((item) => {
      const sprite = this._sprite(box, 3.0, 5.8);   // proporción alta de la cajita
      sprite.position.set(item.x, item.y + 3.4, item.z);
      return { item, sprite, bob: Math.random() * Math.PI * 2 };
    });

    // Lo que vuela o queda en la pista usa el icono de su poder.
    this.icons = {};
    for (const p of POWERS) {
      const icon = p.shot ? p.shot.icon : p.trap ? p.id : null;
      if (icon) this.icons[icon] = this._loadTexture(`assets/ui/powers/${icon}.png?v=14`);
    }
    this.thingSprites = [];
  }

  _drawBoxes(dt) {
    for (const b of this.boxes) {
      b.sprite.visible = b.item.active;
      if (!b.item.active) continue;
      b.bob += dt * 3;      // flota y se mece en su sitio
      b.sprite.position.y = b.item.y + 3.4 + Math.sin(b.bob) * 0.4;
      b.sprite.material.rotation = Math.sin(b.bob * 0.5) * 0.25;
    }
  }

  // Proyectiles y trampas: un sprite por cosa, reutilizando los que ya haya.
  _drawThings() {
    const things = this.sim.things(), pool = this.thingSprites;
    while (pool.length > things.length) {
      const sprite = pool.pop();
      this.scene.remove(sprite);
      sprite.material.dispose();
    }
    things.forEach((t, i) => {
      if (!pool[i]) pool[i] = this._sprite(this.icons[t.icon], 2.4, 2.4);
      const { position, material } = pool[i];
      position.set(t.x, t.y, t.z);
      material.map = this.icons[t.icon];
      material.rotation = t.rot;
    });
  }

  // ---------------- Efectos en esta pantalla (ver race-effects.js) ----------------
  _output() {
    return {
      sound: (name) => { if (name) Sound.play(name); },
      banner: (text, color) => {
        const el = document.getElementById("powerup-announce");
        el.textContent = text;
        el.style.color = color;
        this._replayAnim(el, "show");
      },
      flash: () => this._replayAnim(document.getElementById("flash-overlay"), "flash"),
      ink: (ms) => {
        const el = document.getElementById("ink-overlay");
        el.classList.add("show");
        clearTimeout(this._inkTimer);
        this._inkTimer = setTimeout(() => el.classList.remove("show"), ms);
      },
      message: (text, who, ms) => this._flashMessage(text, ms, this.players[who]),
    };
  }

  // Reinicia una animación CSS que se dispara con una clase
  _replayAnim(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;   // fuerza el reflow
    el.classList.add(cls);
  }

  _updateItemHUD(P) {
    const h = P.hud.item, power = P.heldPower;
    if (h.shown === power) return;
    h.shown = power;
    h.box.classList.toggle("empty", !power);
    h.box.classList.toggle("ready", !!power);
    if (power) h.img.src = `assets/ui/powers/${power.id}.png?v=14`;
    else h.img.removeAttribute("src");
    h.name.textContent = power ? power.name : "";
  }

  // ---------------- HUD (uno por jugador) ----------------
  _buildHUD() {
    const root = document.getElementById("hud-root");
    root.innerHTML = "";
    root.classList.toggle("split", this.viewers.length > 1);

    // límites del minimapa (comunes a todas las vistas)
    const miniPts = minimapPoints();
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of miniPts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const pad = 14, W = 180, H = 180;     // tamaño del canvas .hud-minimap
    const sc = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    this.miniXY = (x, z) => [pad + (x - minX) * sc, pad + (z - minZ) * sc];
    // El trazado no cambia en toda la carrera: se pinta una vez y luego se copia.
    this.miniTrack = document.createElement("canvas");
    this.miniTrack.width = W; this.miniTrack.height = H;
    const mctx = this.miniTrack.getContext("2d");
    mctx.strokeStyle = "rgba(255,255,255,0.9)";
    mctx.lineWidth = 5;
    mctx.beginPath();
    for (const p of miniPts) mctx.lineTo(...this.miniXY(p.x, p.z));
    mctx.stroke();

    const total = FIELD_SIZE; // 8 marcos de posición (tantos como corredores en pista)
    for (const P of this.viewers) {
      const view = document.createElement("div");
      view.className = "hud-view p" + (P.index + 1) + (this.timeTrial ? " solo" : "");
      view.innerHTML =
        '<div class="hud-positions"></div>' +
        `<div class="hud-lap">LAP 1/${this.sim.totalLaps}</div>` +
        '<div class="hud-time">0\'00"00</div>' +
        (this.timeTrial ? `<div class="hud-record">${this.timeTrial.record
          ? "RÉCORD " + formatTime(this.timeTrial.record.time) : "SIN RÉCORD"}</div>` : "") +
        '<div class="hud-place">1<span>st</span></div>' +
        '<canvas class="hud-minimap" width="180" height="180"></canvas>' +
        '<div class="race-message"></div>' +
        '<div class="hud-reten-aviso">🚨 ¡RETÉN ADELANTE! 🚨</div>' +
        '<div class="hud-item empty"><img class="hud-item-img" alt="" /><span class="hud-item-name"></span></div>' +
        '<div class="hud-reten"><img class="hud-reten-img" src="assets/characters/reten_policia.png" alt="" /><div class="hud-reten-label">RETÉN DE LA PATRIA</div></div>' +
        (this.viewers.length > 1 ? `<div class="hud-ptag">P${P.index + 1}</div>` : "");
      root.appendChild(view);

      const positions = view.querySelector(".hud-positions");
      const posSlots = [];
      for (let i = 0; i < total; i++) {
        const slot = document.createElement("div");
        slot.className = "pos-slot";
        slot.innerHTML = `<div class="pos-frame"><img class="pos-face" /><span class="pos-num">${i + 1}</span></div>`;
        positions.appendChild(slot);
        // id / mine: lo último pintado (ver _updateHUD)
        posSlots.push({ slot, face: slot.querySelector(".pos-face"), id: null, mine: false });
      }
      P.hud = {
        root: view,
        lap: view.querySelector(".hud-lap"),
        time: view.querySelector(".hud-time"),
        place: view.querySelector(".hud-place"),
        posSlots, shownLap: null, shownPlace: null,
        minimap: view.querySelector(".hud-minimap"),
        message: view.querySelector(".race-message"),
        reten: view.querySelector(".hud-reten"), retenShown: false, retenHeard: false,
        retenAviso: view.querySelector(".hud-reten-aviso"),
        item: {
          box: view.querySelector(".hud-item"),
          img: view.querySelector(".hud-item-img"),
          name: view.querySelector(".hud-item-name"),
          shown: null,          // el poder que ya está pintado
        },
      };
    }
  }

  // Pone el mensaje central ("¡YA!", "¡META!") en la vista de P (o en todas)
  _setMessage(text, P) {
    for (const q of P ? [P] : this.viewers) if (q.hud) q.hud.message.textContent = text;
  }

  // Igual, pero se borra solo si nadie puso otro mientras tanto.
  _flashMessage(text, ms, P) {
    this._setMessage(text, P);
    setTimeout(() => {
      for (const q of P ? [P] : this.viewers) {
        if (q.hud && q.hud.message.textContent === text) q.hud.message.textContent = "";
      }
    }, ms);
  }

  // ---------------- Retén de la patria ----------------
  // Avisa del que viene. Mientras P esté retenido enseña a la policía; la voz solo
  // suena la primera vez, porque los demás retenes duran menos que ella.
  _drawReten(P) {
    P.hud.retenAviso.classList.toggle("show", this.sim.racing && this.sim.retenAhead(P));
    const on = !!P.reten && !this.resultsShown;
    if (P.hud.retenShown === on) return;
    P.hud.retenShown = on;
    P.hud.reten.classList.toggle("show", on);
    this._setMessage(on ? "¡RETÉN DE LA PATRIA!" : "", P);
    // El audio es corto y termina solo: no se corta al salir, para no silenciar al
    // otro jugador si él sigue retenido.
    if (on) Sound.play(P.hud.retenHeard ? "bump" : "reten");
    if (on) P.hud.retenHeard = true;
  }

  // Cámara durante el retén: zoom lento hacia el personaje, de frente.
  _updateRetenCamera(P) {
    const g = P.kart.group.position;
    const yaw = P.kart.group.rotation.y;
    const prog = Math.min(1, P.reten.t / 1.0);          // 1s de acercamiento
    const dist = 11 - 6 * prog;                          // de 11 a 5 (zoom in)
    const height = 4.5 - 2.0 * prog;
    // delante del kart (mira +Z local), mirando a la cara del personaje
    P.camera.position.set(
      g.x + Math.sin(yaw) * dist,
      g.y + height,
      g.z + Math.cos(yaw) * dist
    );
    P.camera.lookAt(g.x, g.y + 2.2, g.z);
  }

  // ---------------- Ciclo ----------------
  start() {
    Race.current = this;
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    this._resizeHandler = () => this.resize();
    window.addEventListener("resize", this._resizeHandler);
    this.resize();
    this.running = true;
    this.lastTs = performance.now();
    this._clearOverlays();
    this._poseKarts();
    // inicializa la cámara de cada jugador para evitar un salto en el 1er frame
    for (const P of this.viewers) {
      const { pos, look } = this._chaseTarget(P);
      P.camPos.copy(pos);
      P.camLook.copy(look);
    }
    requestAnimationFrame(this._loop);
  }

  stop() {
    if (Race.current === this) Race.current = null;
    this.running = false;
    clearTimeout(this._inkTimer);
    Sound.stop("reten");
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
    window.removeEventListener("resize", this._resizeHandler);
    this._clearOverlays();
    this._disposeScene();
    this.renderer.dispose();
  }

  _clearOverlays() {
    document.getElementById("race-results").classList.remove("show", "trial");
    document.getElementById("ink-overlay").classList.remove("show");
    document.getElementById("flash-overlay").classList.remove("flash");
  }

  // Todas las carreras comparten el canvas (y su contexto WebGL): sin esto, la
  // geometría y las texturas de cada una se quedan en la GPU. Los materiales
  // compartidos de Characters3D también: three los recompila al volver a usarlos.
  _disposeScene() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    });
    this.scene.background.dispose();
    for (const t of Object.values(this.icons)) t.dispose();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
  }

  // Rectángulo (en píxeles) de la vista de un jugador. Pantalla dividida
  // vertical: jugador 1 a la izquierda, jugador 2 a la derecha.
  _viewportFor(index, w, h) {
    if (this.viewers.length === 1) return { x: 0, y: 0, w, h };
    const half = Math.floor(w / 2);
    if (index === 0) return { x: 0, y: 0, w: half, h };
    return { x: half, y: 0, w: w - half, h };
  }

  // ---------------- Online (lo usa online.js) ----------------
  // Input del jugador de esta pantalla, para mandárselo al anfitrión.
  localInput() { return this._readKeys(this.viewers[0]); }

  // Anfitrión: lo que está pulsando un jugador remoto.
  setRemoteInput(index, keys) {
    const input = {};
    for (const action of Object.keys(NO_INPUT)) input[action] = !!keys[action];
    this.remoteInputs[index] = input;
  }

  // Anfitrión: el estado y lo que ha pasado desde la foto anterior. Cada foto lleva
  // sus eventos una sola vez: pedirla solo cuando de verdad se vaya a mandar.
  netSnapshot() {
    return { ...snapshotOf(this.sim), ev: this.effects.takeOutbox() };
  }

  // Invitado: llegó una foto del anfitrión.
  netApply(s) {
    if (!this.replica) return;
    this.replica.receive(s, performance.now());
    for (const ev of s.ev) if (ev.k === "hit") this.replica.hit(ev.who, ev.spin);
    this.effects.receive(s.ev);
  }

  // Ids en orden (del 1º al último) tal como va la carrera.
  standings() { return this.sim.standings().map((r) => r.character.id); }

  // ---------------- Cada frame ----------------
  _loop(ts) {
    if (!this.running) return;
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.update(dt);

    const renderer = this.renderer;
    renderer.setScissorTest(this.viewers.length > 1);
    for (const P of this.viewers) {
      const vp = this._viewportFor(P.index, window.innerWidth, window.innerHeight);
      renderer.setViewport(vp.x, vp.y, vp.w, vp.h);
      renderer.setScissor(vp.x, vp.y, vp.w, vp.h);
      P.camera.aspect = vp.w / vp.h;
      P.camera.updateProjectionMatrix();
      renderer.render(this.scene, P.camera);
    }
    renderer.setScissorTest(false);
    requestAnimationFrame(this._loop);
  }

  update(dt) {
    const sim = this.sim;
    // toma de la intro que toca en este frame (el paso puede cambiar de fase)
    const shot = { phase: sim.phase, t: sim.phaseTime + dt };

    if (this.replica) {
      this.replica.step(dt, performance.now(), this.localInput());
    } else {
      sim.step(dt, this.players.map((P) =>
        this.viewers.includes(P) ? this._readKeys(P) : this.remoteInputs[P.index]));
    }

    const events = sim.takeEvents();
    this._poseKarts(dt);
    this._poseGhost();
    this._poseVendedoresCruce();
    this._drawBoxes(dt);
    this._drawThings();
    this._drawStartLights();
    this._updateFireworks(dt);
    this._updateBeachBalls(dt);
    this.effects.emit(events);

    if (sim.racing) {
      if (!this._started) this._go();
      Sound.engine(this.viewers[0].speed / MAX_SPEED);
    }
    for (const P of this.viewers) {
      this._drawReten(P);
      this._updateItemHUD(P);
      this._aimCamera(P, shot, dt);
    }
    this._updateHUD();
    this._maybeShowResults(events);
  }

  _poseKarts(dt = 0) {
    for (const { kart, pose, speed, wheelSteer, wind, draft, sparks, drift } of this.racers) {
      if (sparks) {
        sparks.visible = Boolean(drift);
        if (drift) {
          sparks.material.color.setHex(drift.t >= 3 ? 0xff7a1a : drift.t >= 1 ? 0xffd21f : 0xffffff);
          sparks.scale.y = 0.7 + Math.random() * 0.6;   // chisporrotean
        }
      }
      if (wind) {
        wind.visible = draft > 0.2;
        wind.material.opacity = Math.min(1, draft);
        wind.position.z = 2 - ((this.sim.raceTime * 18) % 4);   // corren hacia atrás
      }
      kart.group.position.set(pose.x, pose.y, pose.z);
      kart.group.rotation.y = pose.yaw;
      kart.group.rotation.z = pose.roll;
      kart.group.scale.setScalar(pose.scale);
      kart.wheels.forEach((w, i) => {
        w.rotation.x += speed * WHEEL_SPIN * dt;
        if (i < 2) w.rotation.y = wheelSteer;   // ruedas delanteras giran
      });
    }
  }

  // Se puso el semáforo en verde.
  _go() {
    this._started = true;
    Sound.play("raceStart");
    this._flashMessage("¡YA!", 700);
    setTimeout(() => { this.startLights.visible = false; }, 500);
  }

  _drawStartLights() {
    const { lights } = this.sim;
    if (this._started || lights === this._lightsShown) return;
    this._lightsShown = lights;
    this.startLights.visible = lights > 0;
    this._setStartLights(lights);
  }

  _aimCamera(P, shot, dt) {
    // El invitado no sabe en qué toma va la intro: la ve desde atrás. Y sin temblor,
    // que sobre un kart predicho se nota demasiado.
    if (this.replica) { this._chase(P, CAM_FOLLOW_NET, dt, 0); return; }
    if (shot.phase === "introFront") this._introFrontCam(P, shot.t);
    else if (shot.phase === "introBack") this._introBackCam(P, shot.t);
    else if (P.finished) { P.finishTime += dt; this._updateFinishCamera(P); }
    else if (P.reten) this._updateRetenCamera(P);
    else this._chase(P, CAM_FOLLOW, dt, P.shake);
    if (shot.phase === "lights" && P === this.viewers[0]) this._billboardLights();
  }

  // En local salen cuando cruzan TODOS los humanos. Online, cada quien ve los suyos
  // al cruzar SU meta y la carrera sigue para los demás.
  _maybeShowResults(events) {
    if (this.resultsShown) return;
    const done = this.net ? this.viewers[0].finished || this.sim.phase === "finished"
      : this.sim.phase === "finished";
    if (!done) return;
    // el orden del instante en que cruzó, no el de un frame después
    const last = events.filter((e) => e.k === "finish").pop();
    this._showResults(last ? last.order : this.standings());
  }

  // Cámara de resultados: orbita alrededor del kart mostrando todos los ángulos
  _updateFinishCamera(P) {
    const px = P.kart.group.position.x;
    const py = P.kart.group.position.y;
    const pz = P.kart.group.position.z;
    const t = P.finishTime;
    const ang = t * 1.0;                 // giro continuo (frente, lados, atrás)
    const dist = 12;
    const h = 4.5 + Math.sin(t * 0.7) * 2.5;
    P.camera.position.set(px + Math.cos(ang) * dist, py + h, pz + Math.sin(ang) * dist);
    P.camera.lookAt(px, py + 2.2, pz);
  }

  // Panel de resultados. order: ids del 1º al último.
  _showResults(order) {
    this.resultsShown = true;
    Sound.stop("reten");       // por si alguien terminó dentro de un retén
    if (this.timeTrial) { this._showTrialResult(); return; }
    const placeOf = (P) => order.indexOf(P.character.id) + 1;

    const listEl = document.getElementById("results-list");
    listEl.innerHTML = "";
    order.forEach((id, i) => {
      const { character: c, isPlayer, index } = this.racers.find((r) => r.character.id === id);
      const tag = isPlayer && this.players.length > 1 ? ` <b>P${index + 1}</b>` : "";
      const row = document.createElement("div");
      row.className = "results-row" + (isPlayer ? " me" : "");
      row.innerHTML = `<span class="rr-pos">${i + 1}º</span><img src="${c.photo}" /><span>${c.name}${tag}</span>`;
      listEl.appendChild(row);
    });
    document.getElementById("results-place").textContent = this.viewers.length > 1
      ? this.viewers.map((P) => `P${P.index + 1}: ${placeOf(P)}º`).join("   ")
      : `${placeOf(this.viewers[0])}º LUGAR`;
    document.getElementById("results-frase").textContent =
      `${CHARACTERS.find((c) => c.id === order[0]).name}: «${fraseVictoria(order)}»`;
    const panel = document.getElementById("race-results");
    panel.querySelector(".results-hint").textContent = !this.net ? "ENTER / ESC para volver"
      : this.net.role === "host" ? "A / ENTER: clasificación" : "Esperando al anfitrión…";
    panel.classList.add("show");

    if (this.onFinish) this.onFinish(order);
  }

  // Contrarreloj: tu tiempo frente al récord, sin tabla de puestos.
  _showTrialResult() {
    const run = this.sim.run();
    const { record, onRun } = this.timeTrial;
    const diff = !record ? "¡PRIMER RÉCORD!"
      : run.time < record.time ? "¡RÉCORD NUEVO!"
      : `+${(run.time - record.time).toFixed(2)} s DEL RÉCORD`;
    document.getElementById("results-place").textContent = formatTime(run.time);
    document.getElementById("results-frase").textContent = diff;
    document.getElementById("race-results").classList.add("show", "trial");
    onRun(run);
  }

  // ---------------- Cámaras ----------------
  // TOMA DE FRENTE: cámara delante del kart, mirándolo, con paneo lento
  _introFrontCam(P, time) {
    const f = P.pos; const g = P.kart.group.position;
    const t = time / INTRO_FRONT;
    const ang = -0.9 + t * 1.8;   // orbita suave por el frente
    const dist = 12;
    P.camera.position.set(
      g.x + f.tangent.x * dist + f.normal.x * Math.sin(ang) * 6,
      g.y + 3.4,
      g.z + f.tangent.z * dist + f.normal.z * Math.sin(ang) * 6
    );
    P.camera.lookAt(g.x, g.y + 2.3, g.z);
  }

  // TOMA DE ATRÁS: cámara baja detrás que sube a la posición de juego
  _introBackCam(P, time) {
    const f = P.pos; const g = P.kart.group.position;
    const t = Math.min(1, time / INTRO_BACK);
    const back = 7 + t * 4, height = 2 + t * 4;
    P.camera.position.set(g.x - f.tangent.x * back, g.y + height, g.z - f.tangent.z * back);
    P.camera.lookAt(g.x + f.tangent.x * 6, g.y + 2.2, g.z + f.tangent.z * 6);
    P.camPos.copy(P.camera.position);
    P.camLook.set(g.x + f.tangent.x * 14, g.y + 2.2, g.z + f.tangent.z * 14);
  }

  _billboardLights() {
    const cam = this.viewers[0].camera;
    this.startLights.rotation.y = Math.atan2(
      cam.position.x - this.startLights.position.x,
      cam.position.z - this.startLights.position.z
    );
  }

  // Encuadre de persecución: detrás del kart y mirando adelante. Sigue la dirección
  // de la PISTA, no la del kart: en un trompo la cámara se queda detrás en vez de
  // orbitar como un remolino.
  _chaseTarget(P) {
    const g = P.pose, { x: dx, z: dz } = P.pos.tangent;
    return {
      pos: new THREE.Vector3(g.x - dx * 11, g.y + 6, g.z - dz * 11),
      look: new THREE.Vector3(g.x + dx * 14, g.y + 2.2, g.z + dz * 14),
    };
  }

  // rate: rapidez del seguimiento (misma fórmula que THREE.MathUtils.damp).
  _chase(P, rate, dt, shake) {
    const k = 1 - Math.exp(-rate * dt);
    const { pos, look } = this._chaseTarget(P);
    P.camPos.lerp(pos, k);
    P.camLook.lerp(look, k);
    P.camera.position.copy(P.camPos);
    if (shake > 0) {
      P.camera.position.x += (Math.random() - 0.5) * shake * 1.6;
      P.camera.position.y += (Math.random() - 0.5) * shake * 1.6;
    }
    P.camera.lookAt(P.camLook);
  }

  _updateHUD() {
    const timeStr = formatTime(this.sim.raceTime);

    const ranking = this.sim.standings();

    const suffix = ["th", "st", "nd", "rd"];
    for (const P of this.viewers) {
      const h = P.hud;
      // Solo se toca el DOM cuando el valor cambia (esto corre en cada frame).
      const lap = P.laps + 1;
      if (h.shownLap !== lap) { h.shownLap = lap; h.lap.textContent = `LAP ${lap}/${this.sim.totalLaps}`; }
      h.time.textContent = timeStr;

      let place = 1;
      ranking.forEach((r, i) => {
        const s = h.posSlots[i]; if (!s) return;
        const c = r.character, mine = r === P;
        if (s.id !== c.id) { s.id = c.id; s.face.src = c.photo; }
        if (s.mine !== mine) { s.mine = mine; s.slot.classList.toggle("is-player", mine); }
        if (mine) place = i + 1;
      });

      if (h.shownPlace !== place) {
        h.shownPlace = place;
        const ord = (place % 10 < 4 && Math.floor(place / 10) !== 1) ? suffix[place % 10] : "th";
        h.place.innerHTML = `${place}<span>${ord}</span>`;
      }

      this._drawMinimap(P);
    }
  }

  _drawMinimap(P) {
    const cv = P.hud.minimap;
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(this.miniTrack, 0, 0);

    // los demás corredores
    for (const r of this.racers) {
      if (r === P) continue;
      const [X, Y] = this.miniXY(r.xz.x, r.xz.z);
      ctx.fillStyle = r.character.color || "#fff";
      ctx.beginPath(); ctx.arc(X, Y, 4, 0, Math.PI * 2); ctx.fill();
    }
    // este jugador (punto grande con borde)
    const [X, Y] = this.miniXY(P.xz.x, P.xz.z);
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(X, Y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#000"; ctx.lineWidth = 2; ctx.stroke();
  }
}
