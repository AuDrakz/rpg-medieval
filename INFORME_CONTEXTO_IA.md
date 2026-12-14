# Informe de contexto: RPG Medieval

Documento para entregar a otra IA y continuar el diseño y desarrollo con el contexto actual del proyecto.

## Resumen del proyecto

RPG Medieval es un prototipo de RPG para navegador con combate automático y expediciones de riesgo. El jugador crea una clase, desarrolla sus atributos y equipo, y entra a una mazmorra de diez salas. Tras cada victoria decide si continuar arriesgando el oro y los objetos de la expedición o retirarse para asegurarlos. La intención de diseño que el usuario confirmó es que el juego sea **estratégico**.

El usuario aclaró que no quiere saber de antemano qué enemigo viene. La mazmorra puede ser aleatoria; por eso se acaba de implementar una secuencia de encuentros aleatoria, guardada al comenzar cada expedición. El enemigo actual se revela cuando comienza el combate, pero la interfaz no muestra el nombre del siguiente enemigo mientras el jugador decide si continúa.

La colaboración debe ser iterativa: discutir cómo mejorar el juego para el futuro y avanzar sobre cambios concretos acordados. No convertirlo unilateralmente en un juego de acción ni añadir muchos sistemas antes de considerar su efecto en la estrategia.

## Estado de la implementación

- Aplicación web en TypeScript, Vite y CSS, sin framework de interfaz.
- Combate por turnos simulado de forma instantánea y luego animado en la interfaz.
- Cuatro clases: Guerrero, Tanque, Arquero y Mago.
- Diez enemigos con nivel 1–10 en `src/data/enemies.json`.
- Progresión por experiencia; cada nivel concede tres puntos de atributo.
- Equipo con rarezas, estadísticas, mochila, comparación, venta y botín.
- Expedición de diez salas con oro y botín en riesgo. Retirarse asegura el botín; morir lo pierde y restaura el equipo protegido.
- Curación parcial entre salas, fogata en la sala 3, alijo de oro en la sala 6 y pociones comprables en el campamento.
- Guardado local en `localStorage`, con validación de datos y versiones anteriores.
- Aleatoriedad nueva: cada expedición genera una secuencia de enemigos determinista a partir de su semilla, la guarda y la reutiliza al recargar.
- Generador actual: intenta escoger enemigos en una banda de un nivel alrededor del número de sala, evita repetirlos mientras queden opciones distintas y reserva la última sala para uno de los tres enemigos de mayor nivel. El roster es reducido, así que la repetición puede ocurrir cuando se agotan las opciones.
- La secuencia se almacena por IDs (`enemigosExpedicion`) y la versión de guardado es 7. Partidas antiguas sin secuencia conservan el comportamiento anterior por posición de sala; una nueva expedición ya usa la generación aleatoria.
- El reporte de balance está disponible con `#debug`. Tiene simulaciones de combate por clase/enemigo y simulaciones de expediciones; su semilla para generación de encuentros se fija por simulación para que el reporte sea repetible.

## Estructura del código

- `src/main.ts`: carga datos, recupera partida y selecciona pantalla inicial.
- `src/core/types.ts`: tipos compartidos para héroes, clases, enemigos, objetos y eventos de combate.
- `src/core/combat.ts`: estadísticas de combate, RNG con semilla, cálculo de daño, críticos, defensa, reflejo y simulación.
- `src/core/progression.ts`: héroe, experiencia y subida de nivel.
- `src/core/loot.ts`: generación de objetos, rarezas, estadísticas, espacios de equipo y puntuación.
- `src/core/aventura.ts`: estado de expedición, generación de secuencia aleatoria, decisiones de continuar/retirarse, resultados, oro y botín.
- `src/core/guardado.ts`: serialización, validación, migración de datos antiguos y acceso a `localStorage`.
- `src/ui/classSelect.ts`: selección de clase y continuidad de partida.
- `src/ui/battleScreen.ts`: pantalla principal, campamento, combate animado, inventario y controles. Es grande y concentra bastantes responsabilidades; conviene modularizarla cuando se trabaje en nuevas funciones de UI.
- `src/ui/utils.ts`: nombres e iconos para clases, estadísticas, enemigos y espacios.
- `src/dev/reporte.ts`: herramienta de balance de desarrollo.
- `src/data/classes.json`, `src/data/enemies.json`: datos del juego.
- `src/style.css`: estilos responsivos.

## Diseño acordado hasta ahora

1. La experiencia debe ser estratégica.
2. El jugador no debe conocer el próximo enemigo.
3. La mazmorra puede variar aleatoriamente de una expedición a otra.
4. Se conserva el combate automático y la decisión de riesgo/retirada como base actual.
5. Una propuesta discutida, pero todavía **no implementada ni confirmada**, es añadir decisiones o eventos entre salas (por ejemplo descansar o buscar un cofre). La idea es que el jugador decida usando su vida, pociones y botín en riesgo sin revelar el enemigo siguiente.

Para que el azar sea estratégico y no arbitrario, se recomienda mantener una curva de dificultad, comunicar señales parciales si se añaden, y dar al jugador opciones con costos y consecuencias comprensibles. No revelar el enemigo exacto antes de entrar al combate.

## Próximas áreas recomendadas para discutir

1. Revisar si la aleatoriedad actual produce suficiente variedad sin generar picos injustos. El generador usa la diferencia entre número de sala y nivel del enemigo como aproximación sencilla de dificultad.
2. Diseñar una sola decisión/evento entre salas como prueba vertical: opciones, coste, efecto, interacción con retirada y guardado.
3. Hacer más visible el riesgo acumulado y qué se pierde al morir, de forma que continuar o retirarse sea una decisión informada.
4. Mejorar la variedad estratégica de clases, equipo y enemigos; actualmente el combate no tiene habilidades activas ni patrones especiales por enemigo.
5. Modularizar `battleScreen.ts` gradualmente, sin reescritura total previa a una necesidad concreta.
6. Revisar balance con el reporte existente y jugar la experiencia completa tras cambios de reglas.

## Límites y deuda técnica observables

- La progresión de salas y dificultad es lineal y depende de niveles de enemigos contiguos; el generador aleatorio no usa todavía presupuestos de amenaza formales.
- Los enemigos son datos de estadísticas; no tienen habilidades o comportamientos diferenciados.
- El jugador toma decisiones principalmente al repartir estadísticas, equipar, usar pociones, avanzar o retirarse. El combate en sí es automático.
- El guardado es local al navegador/dispositivo; no hay cuenta, servidor ni sincronización.
- La interfaz principal es un archivo TypeScript extenso que mezcla estado, renderizado y eventos.
- No hay una suite de pruebas automatizadas configurada en `package.json`; los scripts visibles son `dev`, `build` y `preview`.
- No se ejecutó compilación ni suite de pruebas durante esta ronda de implementación. `git diff --check` sí se ejecutó y no reportó errores de whitespace.
- El árbol de trabajo ya contiene numerosos cambios sin commit en archivos de código, además de documentación no rastreada. Antes de limpiar, restablecer o reordenar cambios, preservar el trabajo actual del usuario.

## Cómo ejecutar

Desde `rpg-medieval/`:

```bash
npm install
npm run dev
```

El script `npm run build` ejecuta TypeScript y Vite. El informe de balance está en la ruta de la app con `#debug` (por ejemplo, `http://localhost:5173/#debug`).

## Instrucción sugerida para la IA que reciba este informe

Lee el estado del código antes de proponer cambios y confirma las mecánicas contra la implementación actual. Ayuda al usuario a avanzar hacia un RPG estratégico de expediciones aleatorias e información incompleta. Propón pasos pequeños con impacto en decisiones reales, explica qué cambia para el jugador y cómo afecta el balance/guardado, y conserva la secuencia aleatoria al cargar. No borres ni reviertas cambios locales existentes. Si vas a implementar una función, modifica el proyecto directamente y comunica qué archivos cambiaste y qué verificaste.
