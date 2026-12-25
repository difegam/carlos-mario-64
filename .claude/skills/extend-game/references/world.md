# Worlds

Append an object to `WORLDS` in `public/js/track.js`. The Grand Prix cup and online play include every world automatically (`CUPS` in `main.js`), so each new world makes the cup one race longer.

```js
{
  id: "atardecer", name: "MUNDO 5", subtitle: "ATARDECER EN EL VALLE",
  musicVolume: 0.4,        // music only; keep low if effects get buried
  roadWidth: 36,           // existing: 34 to 38
  build() {                // closed loop of THREE.Vector3 (x, height, z)
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, w = 1 + 0.1 * Math.sin(a * 3);
      pts.push(new THREE.Vector3(Math.cos(a) * 220 * w, 6 + 5 * Math.sin(a * 2), Math.sin(a) * 165 * w));
    }
    return pts;
  },
  theme: { sky: ["#ff7b39", "#ffb36b", "#ffe3b0"], fog: [0xffc48a, 140, 450],
           hemi: [0xffe0b0, 0xa8a080], grass: ["#5a9e3a", "#66ab44"], wall: ["#7b2d8e", "#f4c20d"] },
  features: {},
}
```

## Track shape

- Point 0 is the start line. The grid lines up behind it, so keep that stretch straight and clear.
- Keep height `y >= 0` (above the grass) and never let the road cross or double back onto itself: walls appear across the track.
- Heights give hills; `rx`/`rz` around 185 to 325 match existing lap lengths.

## Features (all optional, built in `race.js`)

| Key | Value |
|---|---|
| `tunnels`, `grandstand` | `[{u0, u1}]`, `{u0, u1}`: `u` is the lap fraction 0..1 |
| `ramps` | `[u, ...]` jump panels |
| `statues` | `[{type: "man"\|"woman", x, z, scale, rot}]` |
| `fountain` | `{x, z, radius}` |
| `anoViejos` | `[{u, side: 1\|-1, scale}]` |
| `bigHills`, `buildings`, `christmas`, `fireworks` | `true` |
| `theme.night` | `true` (in `theme`) |

A new kind of decoration needs a `_buildX` method and a line in the `if (feat.…)` block of `race.js`. `ramps` also change the physics (`race-sim.js`); a new feature that affects driving goes there too.

`npm test` drives a full race on every world, so a new track that cannot be finished fails there.

## Fields and menus

- `id` is unique. `name` is the title on the world intro; `subtitle` labels the map thumbnail.
- No music to add: each race picks a random song from `MUSIC_POOL` ([sound.md](sound.md)).
- Map select stacks one thumbnail per world (`style.css`). From five worlds on, change that rule to two columns:

```css
.map-previews { display: grid; grid-template-columns: repeat(2, auto); gap: 6px; }
```

## Check by eye

Map select, also on a short landscape window: at about 420 px high, five thumbnails in two columns still overlap the key hints, so add a column or shrink the canvas there. Then drive a full lap, including tunnels and ramps.
