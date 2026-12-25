# Characters

`<id>` is lowercase `a-z0-9_-` and names every file.

| Touchpoint | What |
|---|---|
| `public/js/data.js` `CHARACTERS` | `{ id, name, photo, photo3d, color }`. `color` tints the kart and the name. |
| `public/assets/characters/<id>.png` | Menu portrait, roughly square (333 to 560 px). |
| `public/assets/characters_3d/<id>.png` | Head render with transparent background (about 345x355). It is also the face texture of the 3D driver. |
| `public/sonidos/voces/<id>.mp3` | Voice played on selection, 3 to 8 s. Cut it with `npm run clipper` (kind Voz). |
| `public/js/characters3d.js` `LOOKS[<id>]` | 3D look. Without it the driver silently looks like `jijiji`. |
| `public/js/characters3d.js` `SCULPTS`, `BODY_WIDTH`, `FRAMES` | Head proportions, shoulder width and optional glasses. Missing sculpt and width entries use defaults. |

## LOOKS

```js
gallo: {
  face: [176, 32, 158, 48], hair: "#2a1a13", style: "long",
  hairline: [45, -16, -40], outfit: { base: "#1b1617" },
},
```

- `face`: `[centerX, forehead top, chin, half width]` in **pixels of your `photo3d` image**. Measure them on the image; copied values put the face in the wrong place.
- `style`, `hairline`, `outfit` and extras (`earrings`, `hat`, `child`...): start with the closest existing entry and check the result in the 3D viewer. Hair and clothing also need a recognizable silhouette from the side and back.
- `SCULPTS`: width, height, depth, jaw, cheekbones, nose and chin. `BODY_WIDTH` adjusts shoulders. Add explicit entries when differentiating drivers; compare the whole roster to catch repeated silhouettes.
- `FRAMES`: for drivers wearing glasses, measure the two lens centers, vertical center and lens radii on the final `photo3d` image. Follow the existing tuple for color and roundness. Check the bridge and temples in profile. The `glasses` flag in `LOOKS` does not create frames.

## Verify geometry changes

For geometry-only requests, keep selector portraits and textures unchanged unless requested. Open **VER EN 3D** on the selection screen and inspect each affected driver in front, face, side and back views. Then check the normal race camera with a full field of eight karts. Compare render statistics before and after if adding meshes.

Run `npm run check` and `npm test`. The geometry test checks roster coverage, wheel parenting, finite vertex attributes and a triangle budget. Visual resemblance and clipping still require the viewer.

## Limits

- **Selection grid is fixed** in `public/style.css` (`#screen-select`): `--cols` x `--rows` is set three times (wide, narrow, portrait). Each product must be at least `CHARACTERS.length`. `npm run check` reports this. Check all three layouts by resizing.
- **Only 8 karts race** (`FIELD_SIZE`, `race-sim.js`). CPU rivals are the first non-player entries of `CHARACTERS`, so a character added at the end only races when a player picks it.
- **Standings** list only the characters that raced.
