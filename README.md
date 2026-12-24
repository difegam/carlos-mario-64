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
| Derrape / poder | Espacio | `F` | B |
| Confirmar (menús) | Enter | `F` | A |
| Volver (menús) | Esc | `G` | B |

## 🗺️ Estructura

```
index.html          pantallas del juego
style.css           estilos
control-server.js   servidor Node: sirve el juego + puente WebSocket del control
worker.js           lo mismo para Cloudflare Workers (wrangler.jsonc)
relay-room.js       reglas de las salas (las usan los dos servidores)
js/data.js          datos de los personajes y poderes
js/track.js         definición de las pistas
js/sound.js         sonidos por nombre, voces, motor y música
js/gran-premio.js   puntos, parrilla y avance del campeonato
js/race-sim.js      reglas de la carrera (física, poderes, rivales); sin página ni WebGL
js/race-net.js      fotos de la carrera por red y predicción del invitado
js/race-effects.js  quién oye y ve cada cosa que pasa en la carrera
js/race.js          la carrera en pantalla (mundo, karts, cámaras, HUD)
js/main.js          máquina de estados y navegación
js/pad-keys.js      botones del mando -> teclas del juego (lo usan remote.js y touch.js)
js/remote.js        control por celular (lado del juego)
js/touch.js         controles táctiles para jugar en el celular
control.html        página del mando (se abre en el celular)
assets/             arte de personajes y UI
sonidos/            música y efectos
test/               pruebas de las reglas: npm test
```

## 🤝 Contribuir

Los *pull requests* son bienvenidos. Ideas abiertas: más mundos/pistas, nuevos ítems, oponentes con mejor IA, afinar la jugabilidad táctil.

## 📄 Licencia

[MIT](LICENSE) © Jorge Leitón Arias
