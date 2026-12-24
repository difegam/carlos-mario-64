# Characters

`<id>` is lowercase `a-z0-9_-` and names every file.

| Touchpoint | What |
|---|---|
| `public/js/data.js` `CHARACTERS` | `{ id, name, photo, photo3d, color }`. `color` tints the kart and the name. |
| `public/assets/characters/<id>.png` | Menu portrait, roughly square (333 to 560 px). |
| `public/assets/characters_3d/<id>.png` | Head render with transparent background (about 345x355). It is also the face texture of the 3D driver. |
| `public/sonidos/voces/<id>.mp3` | Voice played on selection, 3 to 8 s. Cut it with `npm run clipper` (kind Voz). |
| `public/js/characters3d.js` `LOOKS[<id>]` | 3D look. Without it the driver silently looks like `jijiji`. |

## LOOKS

```js
gallo: {
  face: [176, 32, 158, 48], hair: "#2a1a13", style: "long",
  hairline: [45, -16, -40], outfit: { base: "#1b1617" },
},
```

- `face`: `[centerX, forehead top, chin, half width]` in **pixels of your `photo3d` image**. Measure them on the image; copied values put the face in the wrong place.
- `style`, `hairline`, `outfit` and extras (`glasses`, `earrings`, `hat`, `curls`, `child`...): copy the closest existing entry and check the result in the 3D viewer on the selection screen.

## Limits

- **Selection grid is fixed** in `public/style.css` (`#screen-select`): `--cols` x `--rows` is set three times (wide, narrow, portrait). Each product must be at least `CHARACTERS.length`. `npm run check` reports this. Check all three layouts by resizing.
- **Only 8 karts race** (`FIELD_SIZE`, `race-sim.js`). CPU rivals are the first non-player entries of `CHARACTERS`, so a character added at the end only races when a player picks it.
- **Standings** list only the characters that raced.
