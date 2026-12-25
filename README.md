# Carlos Mario 64 🏁

![Carrera nocturna en Carlos Mario 64: un kart recoge una triple arepa de huevo y la lanza a un rival](promo/demo.gif)

Un homenaje casero a **Mario Kart 64**, con personajes propios. Corre en el navegador y es **open source** (licencia [MIT](LICENSE)) — cualquiera puede jugarlo, modificarlo y aportar.

## 🎮 Cuatro formas de jugar

1. **Teclado** (PC o TV por HDMI) — flechas / `WASD`.
2. **Celular como mando** — escaneas un QR y tu celular controla el juego del PC (hasta **2 jugadores** en pantalla dividida, un celular cada uno).
3. **Directo en el celular** — abres el juego en el celular y aparecen **controles táctiles** en pantalla (D-pad + botones A/B). Sin PC.
4. **Online con amigos** — en el menú eliges **🌐 ONLINE**, creas una partida y compartes el enlace (o el código de 4 letras) por WhatsApp. Hasta **4 personas**, cada una desde su propio celular, corren la misma carrera. El primero en entrar es el *anfitrión*: su dispositivo simula la carrera y los demás reciben las posiciones en tiempo real.

## ▶️ Jugar en local

Necesitas [Node.js](https://nodejs.org) (18 o superior). Desde la carpeta del proyecto:

```bash
node control-server.js
```

Abre `http://localhost:8000` en el navegador. Para el control por celular, el PC y el celular deben estar en la **misma red WiFi** y escaneas el QR que aparece en pantalla.

> Solo para jugar con teclado también vale un servidor estático cualquiera (`python3 -m http.server 8080`), pero el control por celular necesita `control-server.js` (hace de puente WebSocket).

## 🌐 Publicar gratis en internet

El proyecto está listo para desplegarse en **[Render](https://render.com)** (plan gratis), que corre el servidor Node y los WebSockets del control por celular:

1. Entra a [render.com](https://render.com) y regístrate con tu cuenta de GitHub.
2. **New → Blueprint**, elige este repositorio. Render lee `render.yaml` y crea el servicio solo.
3. En unos minutos tendrás una URL pública (ej. `https://carlos-mario-64.onrender.com`) que sirve el juego **y** el control por celular por internet.

> El plan gratis de Render "duerme" el servidor tras 15 min sin uso; la primera carga después puede tardar ~1 min en despertar.

## 🎛️ Controles

| Acción | Teclado J1 | Teclado J2 | Celular / Táctil |
|---|---|---|---|
| Acelerar | ↑ | `W` | A |
| Frenar | ↓ | `S` | ▼ |
| Girar | ← → | `A` `D` | ◀ ▶ |
| Derrape (girando) / poder (derecho) | Espacio | `F` | B |
| Confirmar (menús) | Enter | `F` | A |
| Volver (menús) | Esc | `G` | B |

Derrapar 1 y 3 segundos da un turbo corto, igual que seguir 1,5 s detrás de otro kart (rebufo).

## 🗺️ Estructura

```
public/                   el juego (lo único que se despliega como estático)
  index.html              pantallas del juego
  style.css               estilos
  control.html            página del mando (se abre en el celular)
  js/data.js              datos de los personajes y poderes
  js/track.js             definición de las pistas
  js/sound.js             sonidos por nombre, voces, motor y música
  js/gran-premio.js       puntos, parrilla y avance del campeonato
  js/race-sim.js          reglas de la carrera (física, poderes, rivales); sin página ni WebGL
  js/race-net.js          fotos de la carrera por red y predicción del invitado
  js/race-effects.js      quién oye y ve cada cosa que pasa en la carrera
  js/race.js              la carrera en pantalla (mundo, karts, cámaras, HUD)
  js/characters3d.js      pilotos y karts en 3D
  js/viewer3d.js          visor 3D de la selección de personajes
  js/main.js              máquina de estados y navegación
  js/online.js            partidas online
  js/pad-keys.js          botones del mando -> teclas del juego (lo usan remote.js y touch.js)
  js/remote.js            control por celular (lado del juego)
  js/touch.js             controles táctiles para jugar en el celular
  js/vendor/              librerías de terceros (three.js, QR)
  assets/                 arte de personajes y UI
  sonidos/                música y efectos
control-server.js         servidor Node: sirve el juego + puente WebSocket
relay-room.js             reglas de las salas (las usan los dos servidores)
worker.js                 lo mismo para Cloudflare Workers (wrangler.jsonc)
test/                     pruebas de las reglas (carrera, campeonato, salas)
tools/                    herramientas de desarrollo (no se despliegan)
.claude/skills/           guías para extender el juego
```

## 🤝 Contribuir

Los *pull requests* son bienvenidos.

### 1. Preparar el entorno

Haz un *fork* en GitHub y luego:

```bash
git clone https://github.com/TU-USUARIO/carlos-mario-64.git
cd carlos-mario-64
git switch -c mi-cambio
npm start                 # http://localhost:8000
```

Solo necesitas Node.js 18 o superior. No hay dependencias que instalar. [ffmpeg](https://ffmpeg.org/download.html) solo hace falta para el recortador de audio y las pruebas.

### 2. Qué puedes aportar

Ideas abiertas: más mundos/pistas, nuevos ítems, oponentes con mejor IA, afinar la jugabilidad táctil.

Para los cambios más comunes hay una guía (en inglés) con todos los archivos que debes tocar:

| Quiero agregar | Guía |
|---|---|
| Un personaje | [character.md](.claude/skills/extend-game/references/character.md) |
| Un mundo o pista | [world.md](.claude/skills/extend-game/references/world.md) |
| Un poder | [power.md](.claude/skills/extend-game/references/power.md) |
| Un sonido, voz o canción | [sound.md](.claude/skills/extend-game/references/sound.md) |

Si usas Claude Code, carga estas guías con la *skill* `extend-game`.

### 3. Herramientas

```bash
npm run clipper   # recortador de audio en http://127.0.0.1:4517
npm run check     # revisa que personajes, poderes, mundos y sonidos estén completos
npm test          # pruebas del juego y de las herramientas
```

En el recortador abres un audio largo, arrastras sobre la onda para marcar cada clip, eliges Voz / Efecto / Música y lo exportas directo a `public/sonidos`. El puerto se cambia con `CLIPPER_PORT`.

### 4. Convenciones

- Código, identificadores y textos en pantalla **en español**.
- JavaScript de navegador sin paso de compilación ni dependencias de npm.
- Si editas un `.js` o `style.css`, sube su número `?v=` en `public/index.html`; si no, el navegador usa la versión vieja.

### 5. Antes de enviar

- [ ] `npm run check` termina con 0 errores.
- [ ] `npm test` pasa.
- [ ] Probaste con teclado y en el celular.
- [ ] Si cambiaste poderes o sonidos, probaste el modo online con dos pestañas.
- [ ] Si el cambio se ve, adjuntas una captura.

### 6. Enviar el pull request

- Ábrelo contra la rama `main` de [`jorge45/carlos-mario-64`](https://github.com/jorge45/carlos-mario-64).
- Un tema por *pull request*, y cuenta qué probaste.
- Para los *commits* recomendamos el formato `tipo(alcance): resumen`, por ejemplo `fix(game): correct qr buttons online`.

### 7. Derechos

Usa solo audios e imágenes sobre los que tengas derechos. Tu aporte se publica bajo la licencia MIT. Esa licencia no cubre música de terceros ni la imagen de personas reales.

Para buscar y escuchar clips: [Sound Instants](https://soundinstants.com/es/search/colombia) y [Myinstants](https://www.myinstants.com/en/search/?name=colombia).

## 📄 Licencia

[MIT](LICENSE) © Jorge Leitón Arias
