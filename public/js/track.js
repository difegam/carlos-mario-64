// Sistema de MUNDOS del Grand Prix de Carlos Mario 64.
// Cada mundo define sus puntos de control (curva cerrada Catmull-Rom en XZ,
// con 'y' para lomas y bajadas), su ancho de carretera, su tema de colores y
// sus adornos especiales (túneles, estatuas, colinas, edificios).
// musicVolume: los mundos 2 y 3 van más bajos para no tapar efectos y voces.
//
// Globals mutables que consume race.js para dibujar: TRACK, TRACK_LENGTH,
// ROAD_WIDTH, ROAD_HALF, WORLD. Se cambian con setWorld(i).

// ---------- Definición de los tres mundos ----------
const WORLDS = [
  // ---------------- MUNDO 1: el circuito original (plano) ----------------
  {
    id: "carlosmario",
    name: "COLOMBIA CITY",
    subtitle: "COLOMBIA CITY",
    musicVolume: 0.5,
    roadWidth: 34,
    build: function () {
      const pts = [];
      const rx = 185, rz = 140, n = 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const wobble = 1 + 0.06 * Math.sin(a * 2) + 0.04 * Math.cos(a * 3);
        pts.push(new THREE.Vector3(Math.cos(a) * rx * wobble, 0, Math.sin(a) * rz * wobble));
      }
      return pts;
    },
    theme: {
      sky: ["#1f78e0", "#7fc0ff", "#d9f0ff"],
      fog: [0xbfe3ff, 110, 380],
      hemi: [0xffffff, 0x557733],
      grass: ["#3f9e3f", "#46ab46"],
      wall: ["#f4c20d", "#1d4ed8"],   // bloques azul/amarillo
    },
    features: {
      cruceVendedores: {
        u: 0.86,
        margen: 3.8,
        giro: 0.85,
        vendedores: [
          { id: "bonice", lado: -1, separacion: -3.85, duracion: 7.5 },
          { id: "vive100", lado: 1, separacion: 3.85, duracion: 10 },
        ],
      },
    },
  },

  // ---------------- MUNDO 2: lomas, bajadas y túneles ----------------
  {
    id: "lomas",
    name: "MUNDO 2",
    subtitle: "LOMAS Y TÚNELES",
    musicVolume: 0.3,
    roadWidth: 36,
    build: function () {
      const pts = [];
      const rx = 250, rz = 180, n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        // curvas complejas: varias armónicas de radio
        const wobble = 1 + 0.14 * Math.sin(a * 3) + 0.08 * Math.cos(a * 2) + 0.05 * Math.sin(a * 5);
        const x = Math.cos(a) * rx * wobble;
        const z = Math.sin(a) * rz * wobble;
        // lomas y bajadas suaves que se mantienen SOBRE el césped (no trincheras)
        const y = 8 + 7 * Math.sin(a * 2) + 4 * Math.sin(a * 3);
        pts.push(new THREE.Vector3(x, y, z));
      }
      return pts;
    },
    theme: {
      sky: ["#ffd54a", "#ffe9a0", "#eaf7c8"],   // cielo cálido estilo pradera
      fog: [0xf3eab0, 150, 460],
      hemi: [0xfff3c4, 0x6b8f3a],
      grass: ["#4fb24a", "#58c152"],
      wall: ["#e84d3d", "#2f8f36"],             // bloques rojo/verde
    },
    features: {
      // túneles: tramos (u0..u1) donde la pista pasa bajo una bóveda
      tunnels: [{ u0: 0.16, u1: 0.25 }, { u0: 0.62, u1: 0.72 }],
      bigHills: true,
    },
  },

  // ---------------- MUNDO 3: circuito del estadio (serpenteante, con rampas) --
  {
    id: "estadio",
    name: "MUNDO 3",
    subtitle: "ESTADIO DE LAS ESTATUAS",
    musicVolume: 0.3,
    roadWidth: 38,
    // Trazado complejo inspirado en el mapa: horquillas, eses y rectas.
    // Algunos puntos llevan altura (y) para formar RAMPAS con salto.
    build: function () {
      const P = [
        [ -50, 240,  0],   // 0  meta (recta inferior)
        [-205, 235,  0],   // 1  recta inferior-izq
        [-305, 165,  0],   // 2  curva inferior-izq
        [-305,  35,  0],   // 3  recta izquierda
        [-225, -25,  0],   // 4  entra (pellizco izq)
        [-290,-125,  0],   // 5  sale, sube
        [-225,-220,  0],   // 6  esquina superior-izq
        [-105,-220,  0],   // 7  recta superior
        [ -70,-105,  0],   // 8  ese: baja
        [  35,-130,  0],   // 9  ese: vuelve
        [  45,-235,  0],   // 10 pico superior-centro
        [ 180,-230,  0],   // 11 recta superior-der
        [ 300,-150,  0],   // 12 esquina superior-der
        [ 250, -35,  0],   // 13 pellizco der
        [ 325,  65,  0],   // 14 panza derecha
        [ 280, 170,  0],   // 15 baja por la derecha
        [ 210, 240,  0],   // 16 esquina inferior-der (entra a la recta de meta)
        // La recta de meta es un tramo limpio z=240 desde aquí hasta el punto 0.
        // (Antes había una horquilla que se doblaba sobre la meta y hacía que
        //  la parrilla de salida apareciera dentro de un muro cruzado.)
      ];
      return P.map((p) => new THREE.Vector3(p[0], p[2], p[1]));
    },
    theme: {
      sky: ["#1f9fd0", "#7fd4e8", "#eafbff"],   // cielo de estadio, azul brillante
      fog: [0xdff4ff, 170, 540],
      hemi: [0xffffff, 0x4f6a44],
      grass: ["#49ab49", "#57bb57"],
      wall: ["#ffffff", "#e23b3b"],             // vallas rojo/blanco
    },
    features: {
      // estatuas DORADAS grandes, junto a la pista para que se vean al pasar
      statues: [
        { type: "man",   x: -120, z: 120, scale: 3.0, rot: 0.9 },
        { type: "woman", x:  120, z: -60, scale: 3.0, rot: -1.2 },
      ],
      fountain: { x: 10, z: 10, radius: 30 },
      buildings: true,
      grandstand: { u0: 0.015, u1: 0.075 },      // gradería junto a la recta de meta
      ramps: [0.21, 0.52, 0.80],                  // paneles-rampa (salto pequeño)
    },
  },

  // ---------------- MUNDO 4: Navidad colombiana (de noche, pólvora) ----------
  {
    id: "navidad",
    name: "MUNDO 4",
    subtitle: "NAVIDAD COLOMBIANA",
    musicVolume: 0.5,
    roadWidth: 36,
    // Pueblo de montaña en diciembre: subidas y bajadas EMPINADAS.
    build: function () {
      const pts = [];
      const rx = 235, rz = 175, n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const wobble = 1 + 0.12 * Math.sin(a * 3) + 0.07 * Math.cos(a * 2);
        const x = Math.cos(a) * rx * wobble;
        const z = Math.sin(a) * rz * wobble;
        // relieve fuerte: lomas altas y bajones (pueblo empinado)
        const y = 20 + 15 * Math.sin(a * 2) + 9 * Math.sin(a * 3);
        pts.push(new THREE.Vector3(x, y, z));
      }
      return pts;
    },
    theme: {
      sky: ["#04060f", "#0a1430", "#2a1d3a"],     // noche: cenit negro-azul, horizonte morado
      fog: [0x0a1226, 150, 500],
      hemi: [0x2a3a66, 0x0a0c16],                 // luna tenue arriba, suelo oscuro
      grass: ["#16311d", "#1b3b24"],              // césped oscuro de noche
      wall: ["#c81d25", "#1f8a3b"],               // vallas rojo/verde navidad
      night: true,
    },
    features: {
      bigHills: true,
      fireworks: true,                            // pólvora estallando en el cielo
      christmas: true,                            // casas con luces + iglesia + pinos
      // muñecos de año viejo SENTADOS al borde de la pista (nunca en el asfalto).
      // u = punto del circuito (0..1), side = 1 derecha / -1 izquierda.
      anoViejos: [
        { u: 0.08, side: 1, scale: 1.2 },
        { u: 0.30, side: -1, scale: 1.2 },
        { u: 0.55, side: 1, scale: 1.2 },
        { u: 0.80, side: -1, scale: 1.2 },
      ],
    },
  },
];

// ---------- Estado activo (lo que lee race.js) ----------
// Un circuito ya construido: su curva, sus medidas y su mundo. Quien guarda uno
// (la simulación de una carrera) no se entera si luego se cambia el mundo activo.
function createTrack(index) {
  const world = WORLDS[((index % WORLDS.length) + WORLDS.length) % WORLDS.length];
  const curve = new THREE.CatmullRomCurve3(world.build(), true, "catmullrom", 0.5);

  // Posición y marco de referencia en el parámetro u (0..1).
  // pos incluye la altura (y) para las lomas; la normal es horizontal.
  function frame(u) {
    u = ((u % 1) + 1) % 1;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    return { pos, tangent, normal };
  }

  // Punto a 'lateral' unidades del centro de la pista en u (+ derecha, - izquierda)
  function point(u, lateral) {
    const f = frame(u);
    return {
      f, x: f.pos.x + f.normal.x * lateral, y: f.pos.y, z: f.pos.z + f.normal.z * lateral,
    };
  }

  return { world, curve, frame, point, length: curve.getLength(), half: world.roadWidth / 2 };
}

let TRACK, WORLD, ROAD_WIDTH, ROAD_HALF, TRACK_LENGTH;

// Cambia el circuito activo (el que dibujan race.js y las vistas previas).
function setWorld(index) {
  TRACK = createTrack(index);
  WORLD = TRACK.world;
  ROAD_WIDTH = WORLD.roadWidth;
  ROAD_HALF = TRACK.half;
  TRACK_LENGTH = TRACK.length;
  return WORLD;
}
setWorld(0);

// Atajos sobre el circuito activo
function trackFrame(u) { return TRACK.frame(u); }
function trackPoint(u, lateral) { return TRACK.point(u, lateral); }

// Puntos 2D (XZ) para dibujar el minimapa
function minimapPoints(samples = 120) {
  const arr = [];
  for (let i = 0; i <= samples; i++) {
    const p = TRACK.curve.getPointAt(i / samples);
    arr.push({ x: p.x, z: p.z });
  }
  return arr;
}
