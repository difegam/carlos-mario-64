// Interfaz del recortador. CHARACTERS viene de public/js/data.js.
const $ = (id) => document.getElementById(id);
const regions = WaveSurfer.Regions.create();
const wave = WaveSurfer.create({
  container: "#wave", height: 140, waveColor: "#888", progressColor: "#1d4ed8", plugins: [regions],
});
regions.enableDragSelection({ color: "rgba(255, 200, 0, 0.3)" });

let source = null;     // promesa con el id del audio subido
let count = 0;
const rows = new Map(); // region -> { row, data() }

for (const c of CHARACTERS) $("characters").append(new Option(c.name, c.id));

const say = (text) => { $("status").textContent = text; };
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

async function api(path, body) {
  const res = await fetch(path, { method: "POST", body });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), data);
  return data;
}

$("file").addEventListener("change", async () => {
  const file = $("file").files[0];
  if (!file) return;
  regions.clearRegions();
  $("play").disabled = true;
  say("Cargando…");
  try {
    source = api("/source", file).then((r) => r.id);
    await Promise.all([source, wave.loadBlob(file)]);
    $("play").disabled = false;
    say("Arrastra sobre la onda para crear un clip.");
  } catch (e) {
    say(`No se pudo abrir el audio: ${e.message}`);
  }
});

$("play").onclick = () => wave.playPause();
$("zoom").oninput = () => { if (wave.getDuration()) wave.zoom(Number($("zoom").value)); };

regions.on("region-created", (region) => {
  const n = ++count;
  const start = el("input", { type: "number", step: "0.01", min: "0" });
  const end = el("input", { type: "number", step: "0.01", min: "0" });
  const kind = el("select", {}, new Option("Voz", "voice"), new Option("Efecto", "sfx"), new Option("Música", "music"));
  const name = el("input", { value: `clip${n}`, ariaLabel: "Nombre del archivo" });
  name.setAttribute("list", "characters");
  const sync = () => { start.value = region.start.toFixed(2); end.value = region.end.toFixed(2); };
  const apply = () => region.setOptions({ start: Number(start.value), end: Number(end.value) });
  start.onchange = apply;
  end.onchange = apply;
  kind.onchange = () => { kind.value === "voice" ? name.setAttribute("list", "characters") : name.removeAttribute("list"); };
  const data = () => ({ start: region.start, end: region.end, kind: kind.value, name: name.value.trim() });

  const row = el("div", { className: "clip" },
    el("button", { textContent: "▶", ariaLabel: "Escuchar clip", onclick: () => region.play(true) }),
    el("label", {}, "Inicio", start),
    el("label", {}, "Fin", end),
    kind, name,
    el("button", { textContent: "Exportar", onclick: () => exportClip(data()).then(say) }),
    el("button", { textContent: "Quitar", onclick: () => region.remove() }),
  );
  sync();
  rows.set(region, { row, sync, data });
  $("clips").append(row);
  $("export-all").disabled = false;
});

regions.on("region-updated", (region) => rows.get(region)?.sync());
regions.on("region-removed", (region) => {
  rows.get(region)?.row.remove();
  rows.delete(region);
  $("export-all").disabled = rows.size === 0;
});

// Devuelve el mensaje a mostrar; nunca lanza.
async function exportClip(clip) {
  const body = {
    ...clip,
    fadeMs: Number($("fade").value),
    normalize: $("normalize").checked,
  };
  try {
    body.source = await source;
    let result;
    try {
      result = await api("/export", JSON.stringify(body));
    } catch (e) {
      if (!e.exists || !confirm(`${e.message}. ¿Sobrescribir?`)) throw e;
      result = await api("/export", JSON.stringify({ ...body, overwrite: true }));
    }
    return `✔ ${result.path}`;
  } catch (e) {
    return `✘ ${clip.name}: ${e.message}`;
  }
}

$("export-all").onclick = async () => {
  const log = [];
  for (const { data } of rows.values()) {
    log.push(await exportClip(data()));
    say(log.join("\n"));
  }
};
