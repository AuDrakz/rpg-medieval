# RPG Medieval

Prototipo de RPG de combate automático con expediciones de riesgo.

## Ejecutar

1. Instala Node.js compatible con Vite 8.
2. En esta carpeta, ejecuta `npm install`.
3. Ejecuta `npm run dev` y abre la dirección local que muestre Vite.

## Cómo se juega

- Cada nivel entrega 3 puntos de atributo; se proponen con «+» y se aplican al confirmar.
- El inventario permite equipar y comparar objetos. Las armas y el espacio secundario dependen de la clase.
- La rareza da un mínimo de puntos de estadísticas distinto, incluso en objetos de nivel bajo.
- En el campamento, empieza una expedición de 10 salas con encuentros aleatorios dentro de una curva de dificultad; la sala final usa uno de los enemigos más fuertes.
- La secuencia de enemigos se genera al entrar y queda guardada durante toda la expedición. No se revela el nombre del siguiente enemigo antes de avanzar.
- Tras ganar una sala, elige entre seguir o retirarte y asegurar el botín y el oro reunidos.
- Cada expedición empieza desde la sala 1. Retirarte asegura el botín; morir lo pierde y reinicia la mazmorra.
- Puedes comparar y equipar el botín encontrado entre salas; el objeto equipado durante la expedición sigue en riesgo.
- La vida se arrastra entre salas y recupera un 20% al avanzar. La fogata de la sala 3 cura adicionalmente.
- La sala 6 esconde un alijo de oro adicional que también queda en riesgo.
- Compra pociones en el campamento por 35 de oro (máximo 3); cada una cura 35% de vida entre salas.
- Si mueres, conservas experiencia y equipo asegurado; pierdes el botín y el oro de la expedición.
- La pelea queda guardada antes de animarse; al recargar, conserva el mismo resultado.
- Al terminar o retirarte vuelves al campamento con el mismo personaje. Cambiar de personaje pide confirmación y borra la partida actual.
- La mochila admite 20 objetos entre el inventario seguro y el botín en riesgo.

