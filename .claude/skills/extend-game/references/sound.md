# Sounds, voices, music

## Where to find sounds

- [Sound Instants, "colombia"](https://soundinstants.com/es/search/colombia)
- [Myinstants, "colombia"](https://www.myinstants.com/en/search/?name=colombia)

These are for finding and previewing clips. A download is not a license: [Myinstants' terms](https://www.myinstants.com/en/terms_of_use.html) forbid redistribution, and Sound Instants' terms have not been checked. Commit a clip only if you have the rights to it.

## Cut the file

`npm run clipper` (needs ffmpeg), open `http://127.0.0.1:4517`, drag over the waveform, pick the kind and export. It writes MP3, 44.1 kHz, 128k, peak-normalized to -1 dB:

| Kind | Folder | Channels |
|---|---|---|
| Voz | `public/sonidos/voces/<id>.mp3` | mono |
| Efecto | `public/sonidos/<name>.mp3` | stereo |
| Música | `public/sonidos/<name>.mp3` | stereo |

## Wire it up (`public/js/sound.js`)

**Voice:** nothing to do; the file name must be the character id.

**Music:** add the path to `MUSIC_POOL`. Each race picks one at random; it is not tied to a world.

**Effect:** add one line to `CLIPS`. Loading, unlocking on phones and the fallback come with it.

```js
nombre: { urls: ["sonidos/nombre.mp3"], vol: 0.9 },
```

Several `urls` means one is picked at random. `gap` is the minimum milliseconds between two plays.

Then play it by name:

- From a power: `sound: "nombre"` in its `POWERS` entry.
- From a race event: `out.sound("nombre")` in `RACE_EFFECTS` (`race-effects.js`). Online guests hear it with no extra work.
- Anywhere else: `Sound.play("nombre")`.

Synthesized effects (`star`, `shoot`) are functions in `SYNTHS` and need no file.
