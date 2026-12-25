# Powers

| Touchpoint | What |
|---|---|
| `public/js/data.js` `POWERS` | One entry: everything about the power |
| `public/assets/ui/powers/<id>.png` | Transparent icon, about 220x220 |

A power that combines existing effects needs nothing else: the same entry drives players, CPU rivals, icons, sound and online play.

```js
{ id: "turbo", name: "VIVE 100", emoji: "⚡", color: "#2e7d32", odds: [8, 5], rivalOdds: 2, sound: "power", boost: 1.8 },
```

- `odds`: a player's tickets when running `[first, last]`; places in between are interpolated. Give defensive powers to the leader and comeback powers to the back.
- `rivalOdds`: how many tickets it gets in the CPU rivals' draw; `0` means rivals never get it. Each new power lowers the odds of the others.
- `sound`: a name from `sound.js` (see [sound.md](sound.md)).
- One effect: `boost` (seconds), `star` (seconds), `trap`, `ink`, `lightning`, `retencion`, or `shot`. The comment above `POWERS` describes them and the fields of `shot`.

Ids `verde`, `rojo`, `azul` are legacy names for the food projectiles; do not rename them.

## A new kind of effect

1. Add the rule to `_usePower` in `public/js/race-sim.js`. Racers are uniform: `boost`, `star`, `slow`, `shrink`, `spin` are seconds remaining; players have `isPlayer`, rivals have `skill`. This file must stay free of page, WebGL and sound code.
2. If something is seen or heard, `this._emit("<kind>", { who })` and add `<kind>` to `RACE_EFFECTS` in `public/js/race-effects.js`. `who` is the player index (or list) concerned; leave it out if everyone should perceive it.
3. Add the effect's name to `EFFECTS` in `scripts/check.mjs`, and a case to `test/race.test.mjs`. `test/load-game.mjs` has the helpers: `race()` builds a simulation, `power(id)` gets an entry, `seeded(n)` gives repeatable randomness.

### If the effect lasts some time

A new timer on a racer also needs, in `race-sim.js`:

- its initial value in `_buildRacers` (players and rivals)
- a countdown in `_tickPlayer` (players) **and** in `_stepRivals` (rivals)
- its own call in `step()` if it keeps acting on others while it lasts
- a decision on whether the police checkpoint (`_stepRetenes`) cancels it

Anything that changes how a player's kart moves goes in `_drive`, so the guest's `predict()` applies it too. Send the timer in `race-net.js` (`snapshotOf`) and restore it in `_applyMods`.

### Banners and rival sounds

- `use` is emitted only for human players, so a rival using the power is silent and unannounced. Emit your own event if everyone should notice.
- Draw a banner with `out.banner(text, color)` in `RACE_EFFECTS`. Online, `RaceEffects._perform` already adds a "💥 name" banner on every `use`; add your id to the `rayo` exception there if your power has its own.

## Online

The host runs the simulation. Guests get state in snapshots and the emitted events once each, so nothing extra is needed for sounds and flashes. New **state** that guests must see has to be added to `snapshotOf` and `RaceReplica` in `public/js/race-net.js`; do not carry state in an event.
