---
name: extend-game
description: Use when adding, changing or removing content in Carlos Mario 64 - characters (personajes), worlds or tracks (mundos, pistas), powers or items (poderes, cajas), sound effects, character voices or music.
---

# Extend Carlos Mario 64

Plain browser JS with global scripts: no build step, no modules. Code, ids and on-screen text are in Spanish; keep it that way.

## Where things live (`public/js/`)

| File | Owns |
|---|---|
| `data.js`, `track.js` | content: characters, powers, worlds |
| `race-sim.js` | race rules: physics, powers, CPU rivals. No page, WebGL or sound code, so it runs in tests |
| `race-effects.js` | who sees and hears each thing the simulation emits |
| `race-net.js` | online snapshots and the guest's prediction |
| `race.js` | drawing: scenery, karts, cameras, HUD |
| `sound.js` | effects, voices, engine, music |
| `gran-premio.js` | points, starting grid, cup progress |
| `main.js`, `online.js` | menus and screens; online rooms |

Read the reference for what you are changing instead of the whole code.
When searching `public/js`, exclude `public/js/vendor/` from text searches to avoid minified library output.

| Change | Read |
|---|---|
| Character | [references/character.md](references/character.md) |
| World / track | [references/world.md](references/world.md) |
| Power / item | [references/power.md](references/power.md) |
| Sound, voice, music | [references/sound.md](references/sound.md) |

## Every change

1. Make the edits from the reference.
2. Bump `?v=N` in `public/index.html` for each `js/*.js` or `style.css` you edited. Browsers keep the old file otherwise. The visible `#build-tag` there is optional.
3. `npm run check` must report 0 errors. It covers missing files, missing registrations and a too-small selection grid.
4. `npm test` must pass. It runs the race rules in Node (`test/`) and the tools' own tests (needs ffmpeg). Neither check covers how things look or sound.
5. Start with `PORT=4637 npm start`, open `http://localhost:4637` and try it. Choose another free, uncommon port if needed. For powers and sounds also test online with two tabs (🌐 ONLINE): the host simulates the race; a guest predicts only its own kart (`RaceReplica`) and replays the rest. If you cannot run a server, say that nothing was checked visually.

A new `public/js/` file needs a `<script>` in `index.html`, placed after what it uses, and an entry in `files` in `test/load-game.mjs` if tests use it.

Do not add audio or images you have no rights to use.
