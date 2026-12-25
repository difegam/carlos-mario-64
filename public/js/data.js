// Datos de los personajes jugables de Carlos Mario 64
const CHARACTERS = [
  { id: "betty",       name: "BETTY",        photo: "assets/characters/betty.png",       photo3d: "assets/characters_3d/betty.png",       color: "#e84393" },
  { id: "diomedes",    name: "DIOMEDES",     photo: "assets/characters/diomedes.png",    photo3d: "assets/characters_3d/diomedes.png",    color: "#2d3436" },
  { id: "yupitayson",  name: "YUPITAYSON",   photo: "assets/characters/yupitayson.png",  photo3d: "assets/characters_3d/yupitayson.png",  color: "#0984e3" },
  { id: "jijiji",      name: "JIJIJI",       photo: "assets/characters/jijiji.png",      photo3d: "assets/characters_3d/jijiji.png",      color: "#e17055" },
  { id: "jmario",      name: "J MARIO",      photo: "assets/characters/jmario.png",      photo3d: "assets/characters_3d/jmario.png",      color: "#d63031" },
  { id: "elnuevorey",  name: "EL NUEVO REY", photo: "assets/characters/elnuevorey.png",  photo3d: "assets/characters_3d/elnuevorey.png",  color: "#8e44ad" },
  { id: "westcol",     name: "WESTCOL",      photo: "assets/characters/westcol.png",     photo3d: "assets/characters_3d/westcol.png",     color: "#00b894" },
  { id: "octaviomesa", name: "OCTAVIO MESA", photo: "assets/characters/octaviomesa.png", photo3d: "assets/characters_3d/octaviomesa.png", color: "#dfe6e9" },
  { id: "presi",       name: "EL PRESI",     photo: "assets/characters/presi.png",       photo3d: "assets/characters_3d/presi.png",       color: "#f1c40f" },
  { id: "uribito",     name: "EL URIBITO",   photo: "assets/characters/uribito.png",     photo3d: "assets/characters_3d/uribito.png",     color: "#273c75" },
  { id: "gallo",       name: "EL GALLO",     photo: "assets/characters/gallo.png",       photo3d: "assets/characters_3d/gallo.png",       color: "#c0392b" },
  { id: "epacolombia", name: "EPA COLOMBIA", photo: "assets/characters/epacolombia.png", photo3d: "assets/characters_3d/epacolombia.png", color: "#fdcb6e" },
  { id: "cevichica",   name: "CEVICHICA",    photo: "assets/characters/cevichica.png",   photo3d: "assets/characters_3d/cevichica.png",   color: "#27ae60" },
];

// Poderes que entrega la caja mágica (Aguardiente Amarillo). Aquí está TODO lo de
// cada poder; race-sim.js lo aplica igual a jugadores y rivales.
// NOTA: los ids verde/rojo/azul se conservan por compatibilidad del motor,
// pero ahora son comida colombiana: empanada, pandebono y buñuelo.
//
//   sound       lo que oye quien lo usa (ver sound.js)
//   odds        papeletas en el sorteo de un jugador: [si va primero, si va último].
//               En los puestos del medio se reparte entre las dos (0 = no le toca).
//   rivalOdds   papeletas en el sorteo de los rivales (0 = nunca les toca). Es un
//               reparto muy ofensivo, para castigar a quien va de primero.
// y un efecto:
//   boost / star   segundos de turbo / de invencibilidad con turbo
//   trap           deja una trampa detrás
//   ink            mancha y frena a los que van delante
//   lightning      encoge y frena a todos los demás
//   retencion      quita el poder al de adelante; si no lleva nada, lo frena 1 s
//   shot           proyectil: { icon, speed (× la máxima), life (s), aim: "ahead" |
//                  "leader" (sin aim va recto), spin: [jugador, rival] (s de trompo),
//                  spread: desvíos laterales si lo lanza un jugador, sound }
const POWERS = [
  { id: "platano",  name: "PLÁTANO",          emoji: "🍌", color: "#f4d03f", odds: [3, 1], rivalOdds: 1, sound: "power", trap: true },
  { id: "verde",    name: "EMPANADA",         emoji: "🥟", color: "#e8720e", odds: [3, 1], rivalOdds: 1,
    shot: { icon: "verde", speed: 1.6, life: 6, spin: [1.0, 1.3], sound: "shoot" } },
  { id: "rojo",     name: "PANDEBONO",        emoji: "🥯", color: "#e0a62a", odds: [1, 3], rivalOdds: 2,
    shot: { icon: "rojo", speed: 1.6, life: 6, aim: "ahead", spin: [1.0, 1.3], sound: "shoot" } },
  { id: "azul",     name: "BUÑUELO",          emoji: "🟤", color: "#e59412", odds: [0, 3], rivalOdds: 2,
    shot: { icon: "azul", speed: 1.9, life: 6, aim: "leader", spin: [1.4, 2.0], sound: "shoot" } },
  { id: "turbo",    name: "VIVE 100",         emoji: "⚡", color: "#2e7d32", odds: [8, 5], rivalOdds: 2, sound: "power", boost: 1.8 },
  // Turbo más largo que el VIVE 100, para el que viene atrás.
  { id: "borojo",   name: "BOROJÓ CON VITAFER", emoji: "🥤", color: "#a0522d", odds: [0, 4], rivalOdds: 1, sound: "power", boost: 3.5 },
  { id: "estrella", name: "CHONTADURO DORADO", emoji: "✨", color: "#ffd21a", odds: [0, 6], rivalOdds: 0, sound: "star", star: 7 },
  { id: "rayo",     name: "REMPÁLAGO",         emoji: "⚡", color: "#f1c40f", odds: [0, 3], rivalOdds: 0, lightning: true },
  { id: "blooper",  name: "BANDEJA PAISA",     emoji: "🍲", color: "#6f4e37", odds: [0, 2], rivalOdds: 1, sound: "power", ink: true },
  // Se lanzan tres arepas: cada proyectil usa el icono de una sola.
  { id: "fuego",    name: "TRIPLE AREPA DE HUEVO", emoji: "🍳", color: "#e0a62a", odds: [2, 1], rivalOdds: 1,
    shot: { icon: "arepa", speed: 1.6, life: 3, spin: [1.0, 1.3], spread: [0, 4, -4], turn: 4, sound: "fire" } },
  { id: "bonice",   name: "BONICE",           emoji: "🧊", color: "#1944a2", odds: [0, 2], rivalOdds: 1,
    shot: { icon: "bonice", speed: 1.6, life: 6, aim: "ahead", spin: [1.0, 1.0], sound: "shoot" } },
  { id: "retencion", name: "RETENCIÓN EN LA FUENTE", emoji: "🧾", color: "#d63031", odds: [0, 2], rivalOdds: 1, sound: "power", retencion: true },
];

// Frases del ganador en los resultados. Genéricas: no se le atribuyen a nadie.
const FRASES_VICTORIA = [
  "¡Qué chimba de carrera!",
  "Eso fue pan comido, parce.",
  "¡Quiubo, pues! ¿Otra o qué?",
  "Ni el trancón me frenó.",
  "Primero en la fila, como debe ser.",
  "¡Hágale que no hay afán… para ustedes!",
  "Se les creció el enano.",
  "Vayan pidiendo el tinto, que ya llegué.",
  "¡Eso, mamita, así se maneja!",
  "Les dejé el polvero de recuerdo.",
];

// Sale del orden de llegada, así todas las pantallas en línea muestran la misma.
function fraseVictoria(order) {
  const suma = [...order.join("")].reduce((n, c, i) => n + c.charCodeAt(0) * (i + 1), 0);
  return FRASES_VICTORIA[suma % FRASES_VICTORIA.length];
}
