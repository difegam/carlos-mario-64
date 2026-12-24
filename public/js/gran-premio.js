// =============================================================================
//  GRAN PREMIO: carreras seguidas con puntos acumulados
//  -----------------------------------------------------------
//  Lo usan main.js (local) y online.js (en sala). No sabe de pantallas ni de red:
//  recibe el orden de llegada de cada carrera y responde qué mundo toca, cómo
//  salen a la parrilla y cómo va la tabla.
//
//  toJSON() / fromJSON() lo mandan entero por la red: así todos los de la sala
//  tienen la misma tabla y, si el anfitrión se va, otro puede continuarlo.
// =============================================================================

// Puntos por puesto (8 corredores), estilo Mario Kart.
const PLACE_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];

class GranPremio {
  constructor(maps) {
    this.maps = maps;        // índices de mundo, en orden
    this.leg = 0;            // carrera actual (0 = primera)
    this.points = {};        // id de personaje -> puntos (solo los que han corrido)
    this.lastOrder = null;   // ids, del 1º al último de la carrera anterior
    this.scored = false;     // ¿ya se puntuó la carrera actual?
  }

  static fromJSON(data) {
    return Object.assign(new GranPremio(data.maps), data);
  }

  toJSON() {
    const { maps, leg, points, lastOrder, scored } = this;
    return { maps, leg, points, lastOrder, scored };
  }

  get world() { return this.maps[this.leg]; }
  get raceNumber() { return this.leg + 1; }
  get totalRaces() { return this.maps.length; }
  get isLast() { return this.leg >= this.maps.length - 1; }

  // Puntúa la carrera actual con los ids en orden de llegada (una sola vez).
  score(order) {
    if (this.scored) return false;
    order.forEach((id, i) => {
      this.points[id] = (this.points[id] || 0) + (PLACE_POINTS[i] || 0);
    });
    this.lastOrder = order;
    this.scored = true;
    return true;
  }

  // Pasa a la siguiente carrera; false si ya no quedan.
  next() {
    if (this.isLast) return false;
    this.leg += 1;
    this.scored = false;
    return true;
  }

  // Parrilla (ids de delante hacia atrás): el orden de llegada de la carrera
  // anterior. null en la primera.
  grid() { return this.lastOrder; }

  // Tabla [{ id, points }] de más a menos. A igualdad de puntos va delante quien
  // llegó antes en la última carrera.
  standings() {
    const last = this.lastOrder || [];
    return Object.keys(this.points)
      .map((id) => ({ id, points: this.points[id] }))
      .sort((a, b) => b.points - a.points || last.indexOf(a.id) - last.indexOf(b.id));
  }
}
