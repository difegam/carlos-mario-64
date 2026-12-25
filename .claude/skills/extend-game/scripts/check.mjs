// Revisa que personajes, poderes, mundos y sonidos estén completos.
//   npm run check            (o: node check.mjs <raíz del repo>)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../.."));
const pub = path.join(root, "public");
const read = (f) => fs.readFileSync(path.join(pub, f), "utf8");
const exists = (f) => Boolean(f) && fs.existsSync(path.join(pub, f));
const errors = [];
const need = (ok, message) => { if (!ok) errors.push(message); };
const dupes = (list) => list.filter((x, i) => list.indexOf(x) !== i);

const THREE = createRequire(import.meta.url)(path.join(pub, "js/vendor/three.min.js"));
const load = (file, result) => vm.runInNewContext(`${read(file)}\n;${result}`, { THREE, console }, { filename: file });

const { CHARACTERS, POWERS } = load("js/data.js", "({ CHARACTERS, POWERS })");
const { WORLDS } = load("js/track.js", "({ WORLDS })");
const LOOKS = load("js/characters3d.js", "Characters3D.LOOKS");
const sound = read("js/sound.js");

// ---------- Personajes ----------
for (const id of dupes(CHARACTERS.map((c) => c.id))) errors.push(`personaje repetido: ${id}`);
for (const c of CHARACTERS) {
  need(/^[a-z0-9_-]+$/.test(c.id), `personaje ${c.id}: id inválido`);
  need(c.name && c.color, `personaje ${c.id}: falta name o color`);
  for (const key of ["photo", "photo3d"]) need(exists(c[key]), `personaje ${c.id}: no existe ${key} (${c[key]})`);
  need(exists(`sonidos/voces/${c.id}.mp3`), `personaje ${c.id}: falta sonidos/voces/${c.id}.mp3`);
  need(LOOKS[c.id]?.face?.length === 4, `personaje ${c.id}: falta LOOKS en characters3d.js (se vería como jijiji)`);
}
// La rejilla de selección es fija: --cols x --rows en cada media query.
for (const [, cols, rows] of read("style.css").matchAll(/--cols:\s*(\d+);\s*--rows:\s*(\d+)/g)) {
  need(cols * rows >= CHARACTERS.length, `style.css: rejilla ${cols}x${rows} no alcanza para ${CHARACTERS.length} personajes`);
}

// ---------- Poderes ----------
const EFFECTS = ["boost", "star", "trap", "ink", "lightning", "retencion", "shot"];
for (const id of dupes(POWERS.map((p) => p.id))) errors.push(`poder repetido: ${id}`);
for (const p of POWERS) {
  need(exists(`assets/ui/powers/${p.id}.png`), `poder ${p.id}: falta assets/ui/powers/${p.id}.png`);
  need(EFFECTS.some((e) => p[e]), `poder ${p.id}: sin efecto (${EFFECTS.join(", ")})`);
  need(p.odds?.length === 2 && p.odds.every((n) => n >= 0) && p.odds.some((n) => n > 0),
    `poder ${p.id}: falta odds [primero, último]`);
  need(Number.isInteger(p.rivalOdds), `poder ${p.id}: falta rivalOdds (0 = los rivales no lo reciben)`);
  if (p.shot) need(exists(`assets/ui/powers/${p.shot.icon}.png`), `poder ${p.id}: falta el icono de shot (${p.shot.icon}.png)`);
}

// ---------- Mundos ----------
for (const id of dupes(WORLDS.map((w) => w.id))) errors.push(`mundo repetido: ${id}`);
for (const w of WORLDS) {
  for (const key of ["name", "subtitle", "roadWidth", "musicVolume", "theme", "features"]) {
    need(w[key] !== undefined, `mundo ${w.id}: falta ${key}`);
  }
  for (const key of ["sky", "fog", "hemi", "grass", "wall"]) need(w.theme?.[key], `mundo ${w.id}: falta theme.${key}`);
  try {
    const points = w.build();
    need(points.length >= 4 && points.every((p) => [p.x, p.y, p.z].every(Number.isFinite)),
      `mundo ${w.id}: build() debe devolver al menos 4 puntos finitos`);
  } catch (e) {
    errors.push(`mundo ${w.id}: build() falla: ${e.message}`);
  }
}

// ---------- Sonidos ----------
for (const [, file] of sound.matchAll(/["'](sonidos\/[^"'?$]+\.mp3)/g)) need(exists(file), `sound.js: no existe ${file}`);
// Los nombres son las claves de CLIPS y SYNTHS en sound.js.
const names = new Set([...sound.matchAll(/^    (\w+)(?::\s*\{ urls|\(t0\) \{)/gm)].map((m) => m[1]));
need(names.size, "check desactualizado: no encontré los sonidos en sound.js");
const used = [
  ...POWERS.flatMap((p) => [p.sound, p.shot?.sound]),
  ...[...(read("js/race-effects.js") + read("js/race.js")).matchAll(/(?:out\.sound|Sound\.play)\("(\w+)"\)/g)].map((m) => m[1]),
];
for (const name of new Set(used.filter(Boolean))) need(names.has(name), `sonido ${name}: no está en sound.js`);

for (const e of errors) console.error(`ERROR  ${e}`);
console.log(`${CHARACTERS.length} personajes, ${POWERS.length} poderes, ${WORLDS.length} mundos: ${errors.length} errores`);
process.exit(errors.length ? 1 : 0);
