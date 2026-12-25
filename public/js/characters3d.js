// Modelos 3D de los conductores (estilo caricatura, como los renders de
// assets/characters_3d) y del carro de balineras. Todo se arma con geometría
// redondeada en el navegador: se ve bien de frente, de lado y de atrás.
//
// La cara se toma del render de cada personaje y se envuelve sobre una cabeza
// 3D; pelo, sombreros, orejas, ropa y cuerpo son geometría propia.

const Characters3D = (() => {
  // face: [centroX, inicioFrente, mentón, medioAncho] en píxeles del render.
  const LOOKS = {
    betty: {
      face: [162, 61, 168, 58], hair: "#17110f", style: "long", wavy: true, bangs: true,
      hairline: [38, -12, -38], outfit: { base: "#a8382c", inner: "#d69a2d", lapels: true },
      earrings: "#e8b93a", hairLength: 1.04,
    },
    diomedes: {
      face: [167, 26, 153, 55], hair: "#15100d", style: "mullet",
      hairline: [46, 2, -38], volume: 0.11, sweep: 0.12, outfit: { base: "#1c1c1f", lapels: true, inner: "#111114" },
    },
    yupitayson: {
      face: [166, 36, 168, 53], hair: "#14100e", style: "short",
      hairline: [47, 12, -22], volume: 0.06, curls: { n: 150, r: 0.045, top: true },
      outfit: { base: "#f1efec", pattern: "dots", tie: "#1d2130" },
    },
    jijiji: {
      face: [174, 40, 163, 57], hair: "#241a15", style: "short",
      hairline: [44, 4, -30], volume: 0.06, sweep: 0.45, outfit: { base: "#eceae4", collar: true, shortSleeves: true },
    },
    jmario: {
      face: [170, 24, 164, 58], hair: "#6b5d52", style: "bald",
      hairline: [90, 8, -28], outfit: { base: "#17171a", shortSleeves: true },
    },
    elnuevorey: {
      face: [185, 46, 150, 50], hair: "#3a2416", style: "short", child: true,
      hairline: [38, -4, -34], volume: 0.07, curls: { n: 190, r: 0.085 },
      outfit: { base: "#eef1f6", pattern: "stripes", suspenders: "#2b2b2f", collar: true },
    },
    westcol: {
      face: [170, 50, 172, 50], hair: "#121011", style: "short", bangs: true,
      hairline: [34, 6, -22], volume: 0.09, outfit: { base: "#26344d", lapels: true, inner: "#1d5560" },
      earrings: "#cfd3d8",
    },
    octaviomesa: {
      face: [161, 66, 158, 46], hair: "#2e2521", style: "short", hat: "sombrero",
      hairline: [46, -6, -30], outfit: { base: "#f4f1ea", collar: true, strap: "#5a3418" },
    },
    presi: {
      face: [174, 24, 155, 53], hair: "#3d3a3a", style: "short",
      hairline: [45, 0, -32], volume: 0.11, sweep: -0.4,
      outfit: { base: "#f3f1ea", lapels: true, inner: "#dedbd2" },
    },
    uribito: {
      face: [175, 32, 180, 56], hair: "#cfccc8", style: "short",
      hairline: [46, 6, -26], volume: 0.1, sweep: 0.55, outfit: { base: "#25272e", lapels: true, inner: "#e8c9d2" },
    },
    gallo: {
      face: [176, 32, 158, 48], hair: "#2a1a13", style: "long",
      hairline: [45, -16, -40], outfit: { base: "#1b1617" },
    },
    epacolombia: {
      face: [187, 80, 182, 48], hair: "#43261a", style: "long", hat: "fiesta",
      hairline: [38, -16, -40], outfit: { base: "#e8572a", pattern: "confetti" }, hairLength: 0.94,
    },
    cevichica: {
      face: [127, 50, 131, 41], hair: "#1c110c", style: "afro", child: true,
      hairline: [42, -2, -30], curls: { n: 230, r: 0.1 },
      outfit: { base: "#e66fa0", sleeves: "#f4cf3c" }, cape: "#d8322a", earrings: "#d8262c",
    },
  };

  const R = 0.74; // medio ancho de la cabeza

  // Ancho, alto, profundidad, mandíbula, pómulos, nariz y mentón.
  const SCULPTS = {
    betty:      [0.98, 1.02, 1.00, -0.13, 0.10, 0.08, 0.04],
    diomedes:   [1.07, 1.00, 1.04,  0.09, 0.07, 0.17, 0.09],
    yupitayson: [1.04, 1.02, 1.03, -0.04, 0.12, 0.15, 0.06],
    jijiji:     [1.04, 0.98, 1.02,  0.02, 0.13, 0.11, 0.02],
    jmario:     [1.06, 1.00, 1.02,  0.05, 0.08, 0.12, 0.07],
    elnuevorey: [1.06, 0.96, 0.98, -0.14, 0.14, 0.06, 0.02],
    westcol:    [0.97, 1.04, 1.02,  0.08, 0.06, 0.10, 0.10],
    octaviomesa:[1.03, 1.03, 1.03,  0.02, 0.12, 0.18, 0.08],
    presi:      [1.00, 1.04, 1.03,  0.03, 0.07, 0.13, 0.07],
    uribito:    [0.96, 1.08, 1.04, -0.04, 0.06, 0.17, 0.10],
    gallo:      [0.98, 1.04, 1.01, -0.10, 0.10, 0.08, 0.05],
    epacolombia:[0.99, 1.03, 1.01, -0.13, 0.12, 0.08, 0.04],
    cevichica:  [1.05, 0.97, 1.00, -0.12, 0.15, 0.09, 0.02],
  };
  const BODY_WIDTH = {
    betty: 0.96, diomedes: 1.08, yupitayson: 1.08, jijiji: 1.03,
    jmario: 1.10, elnuevorey: 0.92, westcol: 1.06, octaviomesa: 1.04,
    presi: 1.02, uribito: 0.98, gallo: 0.95, epacolombia: 0.97, cevichica: 0.92,
  };
  // Centros y radios de los lentes en píxeles de photo3d.
  const FRAMES = {
    betty:    [128, 191,  92, 26, 20, "#9d7347", 0.95],
    jmario:   [137, 186,  91, 21, 13, "#77756e", 0.70],
    westcol:  [134, 190,  95, 25, 16, "#898077", 0.75],
    presi:    [127, 179,  93, 23, 15, "#696765", 0.70],
    uribito:  [138, 192,  97, 24, 16, "#888785", 0.70],
  };

  // ---------------- Utilidades ----------------
  const matCache = new Map();
  function mat(color, opts) {
    const key = color + JSON.stringify(opts || {});
    if (!matCache.has(key)) {
      matCache.set(key, new THREE.MeshLambertMaterial(Object.assign({ color: new THREE.Color(color) }, opts)));
    }
    return matCache.get(key);
  }

  function add(parent, geo, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function ball(parent, material, r, x, y, z, sx = 1, sy = 1, sz = 1) {
    const m = add(parent, new THREE.SphereGeometry(r, 14, 10), material, x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  }

  // caja con bordes redondeados
  function rbox(w, h, d, r = 0.06) {
    r = Math.min(r, w / 2.1, h / 2.1, d / 2.1);
    const s = new THREE.Shape();
    const x = w / 2 - r, y = h / 2 - r;
    s.absarc(x, y, r, 0, Math.PI / 2);
    s.absarc(-x, y, r, Math.PI / 2, Math.PI);
    s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d - r * 2, bevelEnabled: true, bevelSize: r * 0.6, bevelThickness: r,
      bevelSegments: 2, curveSegments: 4,
    });
    g.translate(0, 0, -(d / 2 - r));
    return g;
  }

  // tubo redondeado que pasa por varios puntos, con puntas redondas
  function limb(parent, material, pts, r) {
    const v = pts.map((p) => new THREE.Vector3(...p));
    add(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), 16, r, 10, false), material);
    [v[0], v[v.length - 1]].forEach((p) => ball(parent, material, r, p.x, p.y, p.z));
  }

  // generador pseudoaleatorio fijo (cada personaje sale igual siempre)
  function rng(seed) {
    return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  }

  function canvasTex(w, h, draw, aniso) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = aniso || 4;
    return t;
  }

  // ---------------- Cara ----------------
  const images = new Map();
  function loadImage(src) {
    if (!images.has(src)) {
      images.set(src, new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = fail;
        img.src = src;
      }));
    }
    return images.get(src);
  }

  // Pega la cara del render (óvalo difuminado) sobre el color de piel.
  // Devuelve la textura y avisa el color de piel para orejas, cuello y manos.
  function faceTexture(character, look, ry, skinMats, aniso) {
    const S = 512;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    const g = canvas.getContext("2d");
    g.fillStyle = "#c98d66"; g.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = aniso || 4;

    loadImage(character.photo3d).then((img) => {
      const [fx, top, chin, hw] = look.face;
      const s = (R * 0.95) / hw;                 // unidades 3D por píxel
      const k = S / (2 * R) * s;                 // píxeles de canvas por píxel de imagen
      const kyAdj = R / ry;                      // la cabeza es más alta que ancha
      const imgCY = chin - (ry * 0.94) / s;      // píxel que cae al centro de la cabeza
      const toX = (x) => S / 2 + (x - fx) * k;
      const toY = (y) => S / 2 + (y - imgCY) * k * kyAdj;

      const layer = document.createElement("canvas");
      layer.width = layer.height = S;
      const l = layer.getContext("2d");
      l.drawImage(img, toX(0), toY(0), img.width * k, img.height * k * kyAdj);

      // color de piel: mediana de las mejillas y la nariz
      const cx = toX(fx), cy = toY((top + chin) / 2);
      const ex = hw * k, ey = ((chin - top) / 2) * k * kyAdj;
      const px = l.getImageData(
        Math.round(cx - ex * 0.65), Math.round(cy - ey * 0.1),
        Math.round(ex * 1.3), Math.round(ey * 0.45)
      ).data;
      const chan = [[], [], []];
      for (let i = 0; i < px.length; i += 4 * 7) {
        if (px[i + 3] < 200) continue;
        chan[0].push(px[i]); chan[1].push(px[i + 1]); chan[2].push(px[i + 2]);
      }
      const med = chan.map((a) => a.sort((p, q) => p - q)[a.length >> 1] || 150);
      const skin = `rgb(${med.join(",")})`;
      skinMats.forEach((m) => m.color.setRGB(med[0] / 255, med[1] / 255, med[2] / 255));

      // máscara ovalada con borde suave
      l.globalCompositeOperation = "destination-in";
      l.translate(cx, cy);
      l.scale(ex * 1.08, ey * 1.1);
      const grad = l.createRadialGradient(0, 0, 0.78, 0, 0, 1);
      grad.addColorStop(0, "#000");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      l.fillStyle = grad;
      l.fillRect(-2, -2, 4, 4);

      g.fillStyle = skin; g.fillRect(0, 0, S, S);
      g.drawImage(layer, 0, 0);
      tex.needsUpdate = true;
    }).catch(() => {});
    return tex;
  }

  // Cabeza esculpida: la textura se proyecta desde el frente y se estira hacia
  // la nuca (que queda color piel, tapada por el pelo).
  function headPoint(x, y, z, ry, sculpt) {
    const low = Math.max(0, -y), front = Math.max(0, z);
    const bump = (cx, cy, sx, sy) => Math.exp(-((x - cx) ** 2) / sx - ((y - cy) ** 2) / sy);
    const nose = bump(0, -0.12, 0.012, 0.035) * (0.09 + sculpt[5]);
    const cheeks = (bump(0.43, -0.17, 0.055, 0.045) + bump(-0.43, -0.17, 0.055, 0.045)) * sculpt[4];
    const chin = bump(0, -0.76, 0.16, 0.035) * sculpt[6];
    return new THREE.Vector3(x * R * (1 - 0.14 * low * low + sculpt[3] * low * low),
      y * ry, z * R * (z > 0 ? 0.94 : 1.0) + front * (nose + cheeks + chin));
  }

  function headGeometry(ry, sculpt) {
    const geo = new THREE.SphereGeometry(1, 64, 48);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const theta = Math.acos(Math.max(-1, Math.min(1, z)));
      const rad = theta <= Math.PI / 2 ? Math.sin(theta) : 1 + (theta - Math.PI / 2);
      const len = Math.hypot(x, y) || 1;
      uv.setXY(i, 0.5 + (x / len) * rad * 0.5, 0.5 + (y / len) * rad * 0.5);

      const point = headPoint(x, y, z, ry, sculpt);
      p.setXYZ(i, point.x, point.y, point.z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function addFrames(head, look, ry, sculpt, frame) {
    const [left, right, cy, rx, fy, color, round] = frame;
    const [fx, , chin, hw] = look.face;
    const scale = R * 0.95 / hw, imageCY = chin - ry * 0.94 / scale;
    // Proyecta el borde sobre la misma superficie y coordenadas que la textura.
    const point = (px, py) => {
      let x = (px - fx) * 0.95 / hw;
      let y = (imageCY - py) * 0.95 / hw * R / ry;
      const len = Math.hypot(x, y);
      if (len > 0.98) { x *= 0.98 / len; y *= 0.98 / len; }
      const p = headPoint(x, y, Math.sqrt(1 - x * x - y * y), ry, sculpt);
      p.z += 0.018;
      return p;
    };
    const material = mat(color);
    [left, right].forEach((cx) => {
      const pts = [];
      const signed = (n) => Math.sign(n) * Math.abs(n) ** round;
      for (let i = 0; i < 32; i++) {
        const a = i / 32 * Math.PI * 2;
        pts.push(point(cx + rx * signed(Math.cos(a)), cy + fy * signed(Math.sin(a))));
      }
      add(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 32, 0.018, 6, true), material);
    });
    const a = point(left + rx * 0.85, cy - fy * 0.5);
    const b = point(right - rx * 0.85, cy - fy * 0.5);
    const middle = a.clone().lerp(b, 0.5); middle.y += 0.025; middle.z += 0.02;
    add(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, middle, b]), 8, 0.018, 6, false), material);
    [-1, 1].forEach((side) => {
      const start = point(side < 0 ? left - rx : right + rx, cy);
      const end = new THREE.Vector3(side * R * 1.02, start.y - 0.04, -0.08);
      const mid = start.clone().lerp(end, 0.55); mid.x += side * 0.025;
      add(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, mid, end]), 12, 0.016, 6, false), material);
    });
  }

  // ---------------- Pelo ----------------
  const smooth = (t) => t * t * (3 - 2 * t);

  // Elevación (radianes) de la línea del pelo según el ángulo desde la frente.
  function hairlineAt(look, phi) {
    const [f, s, b] = look.hairline.map((d) => d * Math.PI / 180);
    const a = Math.abs(phi);
    if (a < 0.95) {
      let e = f;
      if (look.bangs) e -= 0.035 * Math.abs(Math.sin(phi * 14)) - 0.03;
      return a < 0.6 ? e : e + (s - e) * smooth((a - 0.6) / 0.35) * 0.55;
    }
    const mid = f + (s - f) * 0.55;
    if (a < 1.75) return mid + (s - mid) * smooth((a - 0.95) / 0.8);
    return s + (b - s) * smooth(Math.min(1, (a - 1.75) / 0.9));
  }

  // Casquete de pelo pegado a la cabeza, con volumen arriba.
  function hairCap(look, ry, thick, volume) {
    const NA = 96, NE = 20, pos = [], idx = [];
    for (let j = 0; j <= NE; j++) {
      for (let i = 0; i <= NA; i++) {
        const phi = -Math.PI + (i / NA) * Math.PI * 2;
        const e0 = hairlineAt(look, phi);
        const e = e0 + (Math.PI / 2 - e0) * (j / NE);
        const lift = smooth(Math.min(1, j / 6));
        const top = Math.max(0, Math.sin(e));
        const strand = 1 + 0.012 * Math.sin(phi * 38 + e * 7);
        const k = (1.012 + lift * (thick + volume * top * top * (1 + 0.5 * Math.cos(phi)))) * strand;
        pos.push(Math.cos(e) * Math.sin(phi) * R * k, Math.sin(e) * ry * k, Math.cos(e) * Math.cos(phi) * R * k);
      }
    }
    for (let j = 0; j < NE; j++) {
      for (let i = 0; i < NA; i++) {
        const a = j * (NA + 1) + i, b = a + NA + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Rizos: esferitas repartidas sobre el pelo.
  function addCurls(head, look, ry, material, seed) {
    const { n, r, top } = look.curls;
    const rand = rng(seed);
    const geo = new THREE.SphereGeometry(r, 8, 6);
    let placed = 0;
    for (let tries = 0; placed < n && tries < n * 6; tries++) {
      const phi = rand() * Math.PI * 2 - Math.PI;
      const e = Math.asin(rand() * 1.7 - 0.7);
      if (e < hairlineAt(look, phi) + (top ? 0.3 : r * 1.1)) continue;
      const k = (look.style === "afro" ? 1.2 : 1.06) + rand() * 0.05 + (look.volume || 0) * Math.max(0, Math.sin(e));
      const m = add(head, geo, material,
        Math.cos(e) * Math.sin(phi) * R * k, Math.sin(e) * ry * k, Math.cos(e) * Math.cos(phi) * R * k);
      m.scale.setScalar(0.75 + rand() * 0.5);
      placed++;
    }
  }

  // Mechones peinados de la frente hacia atrás (copete).
  function addSweep(head, look, ry, material, seed) {
    const rand = rng(seed + 11);
    const front = look.hairline[0] * Math.PI / 180;
    for (let i = -4; i <= 4; i++) {
      const a0 = i * 0.2;
      const pts = [];
      for (let j = 0; j <= 4; j++) {
        const u = j / 4;
        const a = a0 + look.sweep * Math.sin(u * Math.PI * 0.6);
        const t = front + 0.12 + Math.abs(i) * 0.035 + u * 1.55;
        const k = 1.045 + (look.volume || 0) * 1.1 * Math.sin(Math.min(1, u * 1.5) * Math.PI) + rand() * 0.015;
        pts.push([Math.sin(a) * R * k, Math.cos(a) * Math.sin(t) * ry * k, Math.cos(a) * Math.cos(t) * R * k]);
      }
      limb(head, material, pts, 0.075 + rand() * 0.02);
    }
  }

  // Mechones aplanados orientados hacia fuera de la cabeza.
  function hairLock(parent, material, points, width, thickness) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const positions = [], uvs = [], indices = [];
    const steps = 12, sides = 8;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, center = curve.getPoint(t), tangent = curve.getTangent(t);
      const outward = new THREE.Vector3(center.x, 0, center.z).normalize();
      const across = new THREE.Vector3().crossVectors(tangent, outward).normalize();
      const normal = new THREE.Vector3().crossVectors(across, tangent).normalize();
      const taper = Math.max(0.04, Math.sin(Math.PI * (0.25 + 0.75 * t)) ** 0.45);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2;
        const p = center.clone().addScaledVector(across, Math.cos(a) * width * taper)
          .addScaledVector(normal, Math.sin(a) * thickness * taper);
        positions.push(p.x, p.y, p.z);
        uvs.push(j / sides, t);
        if (i < steps && j < sides) {
          const n = i * (sides + 1) + j, next = n + sides + 1;
          indices.push(n, next, n + 1, n + 1, next, next + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    add(parent, geo, material);
  }

  function addHair(head, look, ry, hairMat, seed) {
    if (look.style === "bald") {
      add(head, hairCap(look, ry, 0.002, 0), mat(look.hair, { side: THREE.DoubleSide, transparent: true, opacity: 0.32 }));
      return;
    }
    const afro = look.style === "afro";
    add(head, hairCap(look, ry, afro ? 0.2 : 0.055, look.volume || 0), hairMat);
    if (look.curls) addCurls(head, look, ry, hairMat, seed);
    if (look.sweep !== undefined) addSweep(head, look, ry, hairMat, seed);

    if (look.style === "mullet") {
      for (let i = -3; i <= 3; i++) {
        limb(head, hairMat, [[i * 0.14, -0.1, -0.55], [i * 0.15, -0.5, -0.55], [i * 0.16, -0.74, -0.42]], 0.1);
      }
    }
    if (look.style === "long") {
      // melena: mechones que bajan por detrás y por los lados de la cara
      const rand = rng(seed);
      const pos = [], uv = [], idx = [];
      const cols = 64, rows = 16, length = look.hairLength || 0.86;
      // Una superficie continua une los mechones en la nuca.
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        for (let i = 0; i <= cols; i++) {
          const phi = 1.25 + i / cols * (Math.PI * 2 - 2.5);
          const wave = Math.sin(phi * 12 + t * (look.wavy ? 6 : 2));
          const radius = R * (0.99 + 0.23 * Math.sin(t * Math.PI * 0.8) + 0.025 * wave);
          const y = 0.24 - t * (1.42 * length + 0.045 * t * Math.cos(phi * 12));
          pos.push(Math.sin(phi) * radius, y, Math.cos(phi) * radius - 0.04);
          uv.push(i / cols, t);
          if (j < rows && i < cols) {
            const a = j * (cols + 1) + i, b = a + cols + 1;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
          }
        }
      }
      const curtain = new THREE.BufferGeometry();
      curtain.setIndex(idx);
      curtain.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      curtain.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      curtain.computeVertexNormals();
      add(head, curtain, hairMat);
      const locks = 9;
      for (let i = 0; i < locks; i++) {
        const phi = 1.25 + (i / (locks - 1)) * (Math.PI * 2 - 2.5);
        const s = Math.sin(phi), c = Math.cos(phi);
        const w = look.wavy ? 0.07 : 0.015;
        const pts = [];
        const end = -(1.13 + rand() * 0.12) * length;
        for (let j = 0; j <= 5; j++) {
          const t = j / 5;
          const rr = R * (0.93 + 0.22 * Math.sin(t * Math.PI * 0.8));
          const wave = w * Math.sin(t * 13 + i) * (t > 0.2 ? 1 : 0);
          pts.push([s * (rr + wave), 0.2 + (end - 0.2) * t, c * rr * (c < 0 ? 0.95 : 0.6) - 0.04 + wave]);
        }
        hairLock(head, hairMat, pts, 0.21 + rand() * 0.035, 0.055);
      }
      const shine = new THREE.MeshPhongMaterial({
        color: new THREE.Color(look.hair).lerp(new THREE.Color("#806955"), 0.16),
        emissive: 0x100c09, specular: 0x362b24, shininess: 14, side: THREE.DoubleSide,
      });
      for (let i = 0; i < 5; i++) {
        const phi = 1.65 + i / 4 * (Math.PI * 2 - 3.3), pts = [];
        for (let j = 0; j <= 5; j++) {
          const t = j / 5, a = phi + (look.wavy ? 0.055 : 0.015) * Math.sin(t * 7 + i);
          const r = R * (0.99 + 0.23 * Math.sin(t * Math.PI * 0.8)) + 0.025;
          pts.push([Math.sin(a) * r, 0.22 - t * 1.30 * length, Math.cos(a) * r - 0.04]);
        }
        hairLock(head, shine, pts, 0.035, 0.018);
      }
    }
  }

  function addHat(head, type, ry, k) {
    const hat = new THREE.Group();
    hat.scale.set(k, k, k);
    head.add(hat);
    const profile = (pts) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), 40);
    if (type === "sombrero") {
      hat.position.set(0, ry * 0.66, -0.04);
      hat.rotation.x = -0.16;
      const felt = mat("#efe6cf", { side: THREE.DoubleSide });
      add(hat, profile([[0.6, 0.02], [0.85, -0.02], [1.04, 0.05], [1.1, 0.13], [1.06, 0.14]]), felt);
      add(hat, profile([[0.62, 0], [0.58, 0.25], [0.5, 0.48], [0.36, 0.56], [0.18, 0.5], [0, 0.48]]), felt);
      add(hat, new THREE.CylinderGeometry(0.612, 0.632, 0.13, 40, 1, true), mat("#1f1b1a"), 0, 0.09, 0);
      return;
    }
    // sombrero de fiesta tricolor
    hat.position.set(0, ry * 0.6, -0.08);
    hat.rotation.x = -0.14;
    const colors = ["#f2c318", "#1f46b5", "#d92c2c", "#f2c318", "#1f46b5", "#d92c2c"];
    colors.forEach((c, i) => {
      const a = (i / colors.length) * Math.PI * 2, len = Math.PI * 2 / colors.length;
      const m = mat(c, { side: THREE.DoubleSide });
      add(hat, new THREE.CylinderGeometry(0.54, 0.66, 0.52, 8, 1, true, a, len), m, 0, 0.27, 0);
      add(hat, new THREE.RingGeometry(0.62, 1.0, 8, 1, a, len), m, 0, 0.02, 0).rotation.x = -Math.PI / 2;
      add(hat, new THREE.CircleGeometry(0.54, 8, a, len), m, 0, 0.53, 0).rotation.x = -Math.PI / 2;
      const x = Math.sin(a) * 0.34, z = Math.cos(a) * 0.34;
      limb(hat, mat(colors[(i + 1) % colors.length]),
        [[x, 0.5, z], [x * 1.8, 0.85, z * 1.8], [x * 2.8, 0.66, z * 2.8]], 0.05);
    });
  }

  // ---------------- Cabeza completa ----------------
  function buildHead(character, look, skinMats, seed, aniso) {
    const head = new THREE.Group();
    const k = R / 0.62; // ojeras, gafas y sombreros se diseñaron para 0.62
    const sculpt = SCULPTS[character.id] || SCULPTS.jijiji;
    const ry = R * (look.child ? 1.03 : 1.09) * sculpt[1];
    head.scale.set(sculpt[0], 1, sculpt[2]);
    const tex = faceTexture(character, look, ry, skinMats, aniso);
    // un poco de luz propia para que la cara no se apague en los circuitos oscuros
    add(head, headGeometry(ry, sculpt), new THREE.MeshLambertMaterial({
      map: tex, color: 0xd6d6d6, emissive: 0x262626, emissiveMap: tex,
    }));
    const skin = skinMats[0];

    [-1, 1].forEach((side) => {
      const ear = ball(head, skin, 0.13 * k, side * R * 0.98, -0.07, -0.06, 0.55, 1.15, 0.85);
      ear.rotation.z = -side * 0.12;
      if (look.earrings) ball(head, mat(look.earrings), 0.055, side * R * 1.07, -0.22, -0.02);
    });

    if (FRAMES[character.id]) addFrames(head, look, ry, sculpt, FRAMES[character.id]);

    const hairMat = new THREE.MeshPhongMaterial({
      color: new THREE.Color(look.hair), side: THREE.DoubleSide,
      emissive: 0x100d0b, specular: 0x2c2622, shininess: 14,
    });
    addHair(head, look, ry, hairMat, seed);
    if (look.hat) addHat(head, look.hat, ry, k);
    return { head, ry };
  }

  // ---------------- Cuerpo ----------------
  function shirtTexture(o, aniso) {
    return canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = o.base; g.fillRect(0, 0, w, h);
      const cx = w / 2; // en el torno, u=0.5 es el pecho (ver rotación abajo)
      if (o.pattern === "stripes") {
        g.fillStyle = "#8a9cc4";
        for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 3, h);
      }
      if (o.pattern === "dots") {
        g.fillStyle = "#2b3350";
        for (let y = 8; y < h; y += 22) {
          for (let x = (y / 22) % 2 ? 6 : 17; x < w; x += 22) g.fillRect(x, y, 5, 5);
        }
      }
      if (o.pattern === "confetti") {
        const rand = rng(7), cols = ["#f2c318", "#1f46b5", "#d92c2c", "#2e9e54", "#ffffff"];
        for (let i = 0; i < 260; i++) {
          g.fillStyle = cols[i % cols.length];
          g.fillRect(rand() * w, rand() * h, 14, 8);
        }
      }
      if (o.lapels) {
        g.fillStyle = o.inner;
        g.beginPath(); g.moveTo(cx - 52, 0); g.lineTo(cx + 52, 0); g.lineTo(cx, 180); g.fill();
        g.strokeStyle = "rgba(255,255,255,0.22)"; g.lineWidth = 6;
        g.beginPath(); g.moveTo(cx - 55, 0); g.lineTo(cx, 186); g.lineTo(cx + 55, 0); g.stroke();
      }
      if (o.tie) {
        g.fillStyle = o.tie;
        g.beginPath(); g.moveTo(cx - 14, 0); g.lineTo(cx + 14, 0); g.lineTo(cx + 22, 190);
        g.lineTo(cx, 215); g.lineTo(cx - 22, 190); g.fill();
      }
      if (o.suspenders) {
        g.fillStyle = o.suspenders;
        [cx - 62, cx + 48, w * 0.04, w * 0.92].forEach((x) => g.fillRect(x, 0, 14, h));
      }
      if (o.strap) {
        g.strokeStyle = o.strap; g.lineWidth = 24;
        g.beginPath(); g.moveTo(cx + 90, 0); g.lineTo(cx - 90, h); g.stroke();
      }
    }, aniso);
  }

  // Torso, brazos, manos, piernas y zapatos, sentado y agarrando el volante.
  function buildBody(group, look, skinMats, aniso, id) {
    const o = look.outfit;
    const tex = shirtTexture(o, aniso);
    tex.wrapS = THREE.RepeatWrapping;
    const shirt = new THREE.MeshLambertMaterial({ map: tex, emissive: 0x141414 });
    const sleeve = mat(o.sleeves || o.base);
    const skin = skinMats[0];
    const pants = mat("#26344a"), shoe = mat("#2a1d18");

    const torsoPts = [[0.0, 0], [0.44, 0.02], [0.47, 0.2], [0.45, 0.45], [0.5, 0.72], [0.48, 0.88], [0.34, 1.0], [0.15, 1.05]]
      .map((p) => new THREE.Vector2(p[0], p[1]));
    // phiStart=PI deja el centro de la textura mirando hacia adelante (+Z)
    const torso = add(group, new THREE.LatheGeometry(torsoPts, 40, Math.PI), shirt, 0, 0.82, -0.42);
    const width = BODY_WIDTH[id] || 1;
    torso.scale.set(width, 1, 0.72);
    torso.rotation.x = 0.06;

    // Costuras y piezas de ropa con relieve, visibles también desde atrás.
    const edge = mat(o.inner || "#72767c");
    const seam = (points, radius = 0.014) => add(group,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
        12, radius, 6, false), edge);
    if (o.lapels || o.collar) {
      seam([[-0.36 * width, 1.77, -0.66], [0, 1.79, -0.76], [0.36 * width, 1.77, -0.66]]);
    }
    if (o.lapels) {
      seam([[0, 1.76, -0.79], [0, 1.48, -0.79], [0, 1.10, -0.76]], 0.01);
      [-1, 1].forEach((s) => {
        const shape = new THREE.Shape();
        shape.moveTo(s * 0.10, 1.84);
        shape.lineTo(s * 0.32, 1.75);
        shape.lineTo(s * 0.26, 1.69);
        shape.lineTo(s * 0.34, 1.66);
        shape.lineTo(s * 0.09, 1.40);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: false });
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), localY = y - 0.82;
          let radius = torsoPts[torsoPts.length - 1].x;
          for (let j = 1; j < torsoPts.length; j++) {
            const a = torsoPts[j - 1], b = torsoPts[j];
            if (localY >= a.y && localY <= b.y) {
              radius = a.x + (b.x - a.x) * (localY - a.y) / (b.y - a.y);
              break;
            }
          }
          const z = -0.42 + localY * 0.06 + 0.72 * Math.sqrt(Math.max(0, radius * radius - (x / width) ** 2));
          pos.setZ(i, pos.getZ(i) + z + 0.015);
        }
        geo.computeVertexNormals();
        add(group, geo, sleeve);
      });
    }

    add(group, new THREE.CylinderGeometry(0.15, 0.17, 0.3, 14), skin, 0, 1.93, -0.36);
    if (o.collar || o.lapels || o.tie) {
      const cm = mat(o.lapels && !o.tie ? o.inner : o.base);
      [-1, 1].forEach((s) => {
        const c = add(group, rbox(0.22, 0.07, 0.2, 0.03), cm, s * 0.14, 1.86, -0.14);
        c.rotation.set(0.5, -s * 0.45, -s * 0.35);
      });
    }

    [-1, 1].forEach((s) => {
      ball(group, sleeve, 0.2, s * 0.43 * width, 1.65, -0.4);
      const elbow = [s * 0.62, 1.3, -0.08];
      limb(group, sleeve, [[s * 0.44 * width, 1.66, -0.4], [s * 0.6, 1.47, -0.28], elbow], 0.14);
      limb(group, o.shortSleeves ? skin : sleeve, [elbow, [s * 0.5, 1.27, 0.24], [s * 0.34, 1.38, 0.52]], 0.105);
      // mano con pulgar y dedos cerrados sobre el volante
      ball(group, skin, 0.14, s * 0.33, 1.4, 0.58, 0.95, 1.05, 0.9);
      ball(group, skin, 0.065, s * 0.24, 1.48, 0.55);
      for (let f = 0; f < 3; f++) ball(group, skin, 0.055, s * 0.3, 1.45 - f * 0.075, 0.69);

      limb(group, pants, [[s * 0.24, 0.9, -0.4], [s * 0.3, 1.02, 0.25], [s * 0.3, 0.84, 0.7], [s * 0.27, 0.8, 1.05]], 0.17);
      ball(group, shoe, 0.19, s * 0.27, 0.8, 1.22, 0.95, 0.8, 1.45);
    });

    if (look.cape) {
      const geo = new THREE.PlaneGeometry(1, 1.1, 10, 10);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), t = 0.5 - y / 1.1;
        p.setXYZ(i, x * (0.75 + t * 0.7), y, -t * t * 0.75 + 0.06 * Math.sin(x * 16) * t);
      }
      geo.computeVertexNormals();
      add(group, geo, mat(look.cape, { side: THREE.DoubleSide }), 0, 1.32, -0.8);
    }
  }

  // ---------------- Carro de balineras ----------------
  function buildCart(group, accent, woodTex) {
    const wood = woodTex ? new THREE.MeshLambertMaterial({ map: woodTex }) : mat("#8a5a2b");
    if (woodTex) { woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping; woodTex.repeat.set(0.7, 0.7); }
    const paint = mat("#f0c22c", { emissive: 0x241a00 });
    const accentMat = mat("#" + accent.getHexString());
    const black = mat("#1a1a1d"), metal = mat("#7d828c"), gold = mat("#d9a521", { emissive: 0x2a1d00 });

    add(group, rbox(1.24, 0.2, 4.1, 0.08), wood, 0, 0.56, 0);
    add(group, rbox(1.3, 0.3, 0.3, 0.12), wood, 0, 0.6, 2.1);
    [-1, 1].forEach((s) => {
      add(group, rbox(0.17, 0.26, 3.9, 0.07), paint, s * 0.72, 0.66, 0.05);
      add(group, rbox(0.06, 0.08, 2.6, 0.03), accentMat, s * 0.81, 0.68, -0.1);
      // poste del marco delantero
      add(group, rbox(0.12, 0.95, 0.12, 0.04), paint, s * 0.62, 1.05, 1.62).rotation.x = 0.12;
    });
    add(group, rbox(1.42, 0.13, 0.14, 0.05), paint, 0, 1.52, 1.68);

    // asiento y espaldar (bajo, para que se vea la espalda del conductor)
    add(group, rbox(1.02, 0.2, 0.9, 0.09), black, 0, 0.76, -0.55);
    add(group, rbox(1.02, 0.85, 0.2, 0.09), black, 0, 1.15, -1.02).rotation.x = -0.14;
    add(group, rbox(0.62, 0.14, 0.07, 0.03), accentMat, 0, 1.38, -1.17).rotation.x = -0.14;

    // volante inclinado y su columna
    const wheel = add(group, new THREE.TorusGeometry(0.36, 0.06, 10, 28), black, 0, 1.38, 0.66);
    wheel.rotation.x = -0.35;
    add(group, rbox(0.66, 0.07, 0.07, 0.03), black, 0, 1.38, 0.66).rotation.x = -0.35;
    limb(group, metal, [[0, 1.36, 0.66], [0, 0.66, 1.05]], 0.055);

    [-1.6, 1.6].forEach((z) => add(group, rbox(1.95, 0.12, 0.15, 0.05), metal, 0, 0.42, z));

    const tireGeo = new THREE.TorusGeometry(0.3, 0.13, 12, 24); tireGeo.rotateY(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.2, 20); rimGeo.rotateZ(Math.PI / 2);
    const capGeo = new THREE.SphereGeometry(0.1, 10, 8);
    const boltGeo = new THREE.SphereGeometry(0.035, 6, 5);
    const fenderGeo = new THREE.TorusGeometry(0.53, 0.07, 8, 20, Math.PI * 0.78);
    fenderGeo.rotateZ(Math.PI * 0.11); fenderGeo.rotateY(Math.PI / 2);

    return [[-1, 1.6], [1, 1.6], [-1, -1.6], [1, -1.6]].map(([s, z]) => {
      const w = new THREE.Group();
      add(w, tireGeo, black);
      add(w, rimGeo, gold);
      add(w, capGeo, metal, s * 0.12, 0, 0);
      for (let i = 0; i < 5; i++) {   // balines visibles: se nota el giro
        const a = (i / 5) * Math.PI * 2;
        add(w, boltGeo, metal, s * 0.11, Math.sin(a) * 0.15, Math.cos(a) * 0.15);
      }
      bake(w, []);   // antes de colocarla: 8 mallas -> 3 (una por material)
      w.position.set(s * 1.02, 0.43, z);
      group.add(w);
      const fender = add(group, fenderGeo, black, s * 1.02, 0.43, z);
      fender.scale.x = 2.6;
      return w;
    });
  }

  // Une las mallas quietas que comparten material (menos llamadas de dibujo).
  function bake(group, skip) {
    group.updateMatrixWorld(true);
    const buckets = new Map(), meshes = [];
    group.traverse((o) => {
      if (!o.isMesh) return;
      for (let p = o; p !== group; p = p.parent) if (skip.includes(p)) return;
      meshes.push(o);
    });
    meshes.forEach((m) => {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      if (!buckets.has(m.material)) buckets.set(m.material, []);
      buckets.get(m.material).push(g);
      m.removeFromParent();
    });
    buckets.forEach((geos, material) => {
      const merged = new THREE.BufferGeometry();
      const indices = [];
      let base = 0;
      geos.forEach((g) => {
        const n = g.attributes.position.count;
        if (g.index) for (const i of g.index.array) indices.push(base + i);
        else for (let i = 0; i < n; i++) indices.push(base + i);
        base += n;
      });
      merged.setIndex(indices);
      ["position", "normal", "uv"].forEach((name) => {
        const size = name === "uv" ? 2 : 3;
        const out = new Float32Array(geos.reduce((n, g) => n + g.attributes.position.count * size, 0));
        let at = 0;
        geos.forEach((g) => {
          if (g.attributes[name]) out.set(g.attributes[name].array, at);
          at += g.attributes.position.count * size;
        });
        merged.setAttribute(name, new THREE.BufferAttribute(out, size));
      });
      geos.forEach((g) => g.dispose());
      group.add(new THREE.Mesh(merged, material));
    });
  }

  // Kart completo con su conductor. Mira hacia +Z.
  function buildKart(character, opts = {}) {
    const look = LOOKS[character.id] || LOOKS.jijiji;
    const group = new THREE.Group();
    const seed = [...character.id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 2147483646 + 1;
    const wheels = buildCart(group, new THREE.Color(character.color || "#2aa0d8"), opts.woodTexture);

    // material de piel propio: su color se ajusta al leer la cara
    const skinMats = [new THREE.MeshLambertMaterial({ color: 0xc98d66, emissive: 0x1a0d08 })];
    const driver = new THREE.Group();
    group.add(driver);
    buildBody(driver, look, skinMats, opts.anisotropy, character.id);
    const { head, ry } = buildHead(character, look, skinMats, seed, opts.anisotropy);
    head.position.set(0, 1.93 + ry * 0.86, -0.32);
    driver.add(head);
    if (look.child) driver.scale.setScalar(0.94);

    bake(group, wheels);
    return { group, wheels };
  }

  return { buildKart, LOOKS };
})();
