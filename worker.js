// =============================================================================
//  Carlos Mario 64 — Worker de Cloudflare (juego + relay del control)
//  -----------------------------------------------------------
//  Reemplaza a control-server.js para el despliegue en la nube:
//    1. Sirve el juego completo como archivos estáticos (binding ASSETS).
//    2. En  /ws?room=XXXX  hace de "relay" WebSocket entre el PC (juego) y los
//       celulares (pads), usando un Durable Object por SALA (room).
//
//  Las reglas de la sala están en relay-room.js y son las mismas que usa
//  control-server.js, así que el juego funciona igual en local y aquí.
// =============================================================================

import { DurableObject } from "cloudflare:workers";
import relay from "./relay-room.js";

// Cada Durable Object = UNA sala. Dentro de un DO todos los sockets son de la
// misma sala, así que no hace falta guardar el "room" en cada cliente.
export class RelayRoom extends DurableObject {
  // Cloudflare entrega aquí la petición de upgrade que le reenvía el Worker.
  async fetch(request) {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    // WebSocket Hibernation: el DO puede "dormir" entre mensajes sin cortar la
    // conexión (gratis y sin consumir tiempo de CPU mientras nadie pulsa).
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  // Los sockets de la sala como "miembros" de relay-room.js. El estado se guarda en
  // el "attachment" para que sobreviva a la hibernación del Durable Object.
  _member(ws) {
    let state = {};
    try { state = ws.deserializeAttachment() || {}; } catch (_) {}
    return {
      ws, state,
      save(next) { this.state = next; try { ws.serializeAttachment(next); } catch (_) {} },
      send(obj) { try { ws.send(JSON.stringify(obj)); } catch (_) {} },
    };
  }

  // Todos los miembros y, aparte, el de `ws` (que al cerrarse ya puede no estar).
  _room(ws) {
    const members = this.ctx.getWebSockets().map((s) => this._member(s));
    return { members, me: members.find((m) => m.ws === ws) || this._member(ws) };
  }

  webSocketMessage(ws, raw) {
    const msg = relay.parseMessage(raw);
    if (!msg) return;
    const { members, me } = this._room(ws);
    relay.receive(members, me, msg);
  }

  webSocketClose(ws, code, reason) {
    this._onGone(ws);
    try { ws.close(code, reason); } catch (_) {}
  }

  webSocketError(ws) {
    this._onGone(ws);
  }

  _onGone(ws) {
    const { members, me } = this._room(ws);
    relay.leave(members, me);
    me.save({});            // tras un error puede llegar también el cierre: no avisar dos veces
  }
}

// =============================================================================
//  Worker de entrada: /ws -> relay (Durable Object);  resto -> archivos del juego
// =============================================================================
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("Se esperaba una conexión WebSocket.", { status: 426 });
      }
      const room = relay.roomName(url.searchParams.get("room"));
      const stub = env.RELAY.getByName(room);
      return stub.fetch(request);
    }

    // Todo lo demás (index.html, control.html, assets/, js/, sonidos/, style.css)
    // lo sirve el almacén de archivos estáticos.
    const res = await env.ASSETS.fetch(request);
    // El HTML NO se cachea: así, al desplegar una versión nueva, el celular baja
    // el index fresco (que apunta a los .js nuevos) en vez de quedarse con el viejo.
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("text/html")) {
      const h = new Headers(res.headers);
      h.set("Cache-Control", "no-cache, no-store, must-revalidate");
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }
    return res;
  },
};
