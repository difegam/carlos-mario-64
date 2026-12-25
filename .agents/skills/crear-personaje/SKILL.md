---
name: crear-personaje
description: Investiga y crea pilotos meme para Carlos Mario 64 a partir de un nombre y una o varias imágenes. Úsala para proponer o integrar la caricatura, su chiste, un poder temático y una voz o efecto opcional.
---

# Crear un piloto para Carlos Mario 64

Parte del nombre y las imágenes adjuntas o sus rutas. Si faltan imágenes, avanza con la investigación y la ficha. Si hay homónimos, cruza el nombre con el contexto aportado y pide una pista solo si la ambigüedad cambia a quién representar. Una petición de concepto termina en la ficha. Una petición de crear o agregar el piloto incluye producción e integración de los recursos que puedas completar.

## Investiga el chiste

1. Busca en la web el nombre, alias y contexto. Empieza por entrevistas, publicaciones originales o cobertura fiable. Usa esas fuentes para verificar quién es y cuándo ocurrió el gesto, frase, atuendo u objeto. Cita el enlace directo y el minuto cuando corresponda. Si el origen solo aparece en reposts, describe la incertidumbre.
2. Elige un detalle público, reconocible y fácil de convertir en una acción cómica de carrera. Mantén separados el hecho documentado y la exageración inventada. Usa material visual propio, aportado con permiso o con una licencia compatible. Registra el origen y permiso de cada recurso utilizado.
3. Entrega una ficha breve con nombre visible e ID propuesto, enlaces y contexto, chiste en una frase, rasgo visual principal, poder y posible audio. Para un poder, describe qué ve y oye el jugador, el efecto existente que lo representa y cómo se esquiva o cuándo conviene usarlo. Si hay material débil, indica qué parte requiere confirmación.

## Diseña imagen, poder y audio como un solo chiste

- Identifica la función de cada referencia. Usa la frontal para los rasgos, la lateral para el contorno y la de vestuario para la paleta. Si hay generación de imágenes disponible, conserva una misma caricatura para las dos salidas y usa la primera versión aprobada como referencia de la segunda. Pide luz difusa y una expresión legible. [Guía de referencia y edición de imágenes](https://developers.openai.com/api/docs/guides/image-prompting).
- Prepara dos PNG. El retrato cuadrado para el selector usa un encuadre de cabeza y hombros y debe leerse en miniatura. La textura frontal para el conductor usa fondo transparente, cabeza centrada, mirada al frente y luz pareja. Mide centro X, frente, mentón y medio ancho en los píxeles de la exportación final. Lleva el rasgo que define al piloto, como un tocado, una capa o un peinado, a la geometría 3D si debe distinguirse de lado o por detrás.
- Vincula el meme a un efecto de caja existente en la ficha. Por ejemplo, un objeto reconocible puede sugerir una trampa o un proyectil. Los ítems de caja son comunes a toda la plantilla. Agrega un ítem global solo si se pidió incorporarlo y revisa cómo cambia el reparto. Un poder exclusivo requiere reglas nuevas y verificación multijugador.
- Propón una línea breve interpretada con voz original o un efecto sonoro original. Si el chiste depende de una grabación pública, enlázala como referencia. Para el juego usa audio original o un clip que el usuario haya aportado con permiso. Para la selección, exporta la voz o el efecto de presentación como MP3 con el ID del piloto. Si el poder tiene un sonido al activarlo, trátalo como un efecto aparte y sigue la referencia de sonido. Si falta un archivo utilizable, entrega la ficha y los recursos terminados fuera de las rutas activas del juego, porque el registro actual siempre busca ese MP3.

## Integra y verifica cuando se pida un piloto jugable

Desde la raíz del repo, lee [extend-game](../../../.claude/skills/extend-game/SKILL.md) y sus referencias de personaje, poder y sonido según corresponda. Usa un ID libre para las rutas y comprueba la capacidad de la cuadrícula. Registra el retrato, la textura, el color y un `LOOKS` explícito. Revisa las coordenadas del rostro después del último recorte. Usa el visor 3D para ver frente, cara, lateral y espalda. Selecciona al piloto y pruébalo en carrera desde la cámara normal. Comprueba el selector en escritorio y móvil, la voz real y cualquier cambio de poder en local y con anfitrión e invitado. Sigue la verificación UI del proyecto si cambias la interfaz.

Aplica el versionado de scripts de `extend-game` cuando corresponda. Ejecuta `npm run check` y `npm test`. Para jugar localmente usa un puerto libre y poco común, por ejemplo `PORT=4637 npm start`. Al entregar, enlaza fuentes, ficha y archivos, e indica verificaciones ejecutadas y cualquier recurso pendiente. Consulta la [investigación de diseño](../../../docs/research/personajes-meme.md) si necesitas comparar enfoques visuales.
