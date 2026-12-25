import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { game } from "./load-game.mjs";

const require = createRequire(import.meta.url);
const three = require("../public/js/vendor/three.min.js");
const source = fs.readFileSync(fileURLToPath(new URL("../public/js/characters3d.js", import.meta.url)), "utf8");

// Canvas e imágenes mínimos para comprobar la geometría sin un navegador.
const context = new Proxy({
  getImageData() { return { data: new Uint8ClampedArray([190, 130, 95, 255]) }; },
  createRadialGradient() { return { addColorStop() {} }; },
}, { get(target, key) { return key in target ? target[key] : () => {}; } });
class Image {
  set src(value) {
    this.width = 350;
    this.height = 360;
    queueMicrotask(() => this.onload());
  }
}
const document = { createElement: () => ({ getContext: () => context }) };
const models = vm.runInNewContext(source + "; Characters3D;", { THREE: three, document, Image });

test("cada piloto tiene un kart con cuatro ruedas y geometría finita", async () => {
  const looks = new Set(Object.keys(models.LOOKS));
  assert.equal(looks.size, game.CHARACTERS.length);
  for (const character of game.CHARACTERS) {
    assert.ok(looks.has(character.id), character.id);
    const { group, wheels } = models.buildKart(character);
    assert.equal(wheels.length, 4, character.id);
    for (const wheel of wheels) assert.equal(wheel.parent, group);
    let triangles = 0;
    group.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry;
      for (const name of ["position", "normal", "uv"]) {
        const attribute = geometry.getAttribute(name);
        assert.ok(attribute, `${character.id}: ${name}`);
        assert.ok(attribute.array.every(Number.isFinite), `${character.id}: ${name} no finito`);
      }
      triangles += (geometry.index?.count || geometry.getAttribute("position").count) / 3;
    });
    assert.ok(triangles > 0 && triangles < 100000, `${character.id}: ${triangles} triángulos`);
  }
  await new Promise((resolve) => setImmediate(resolve));
});
