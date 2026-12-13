import type { ClassDef } from "../core/types";
import { ICONO_CLASE, NOMBRE_STAT, STATS } from "./utils";

export function mostrarSeleccionClase(
  root: HTMLElement,
  clases: ClassDef[],
  alElegir: (clase: ClassDef) => void,
): void {
  const cartas = clases
    .map((c) => {
      const stats = STATS.map(
        (s) =>
          `<li class="${s === c.statPrincipal ? "principal" : ""}"><span>${NOMBRE_STAT[s]}</span><b>${c.statsBase[s]}</b></li>`,
      ).join("");
      return `
        <button class="carta-clase" data-id="${c.id}">
          <span class="icono">${ICONO_CLASE[c.id]}</span>
          <span class="nombre">${c.nombre}</span>
          <span class="descripcion">${c.descripcion}</span>
          <ul class="stats-lista">${stats}</ul>
          <span class="elegir">Elegir</span>
        </button>`;
    })
    .join("");

  root.innerHTML = `
    <div class="seleccion">
      <h1>⚔️ Aventura Medieval</h1>
      <p class="subtitulo">Elige tu clase. Tu héroe pelea solo: tú ves cómo crece.</p>
      <div class="cartas">${cartas}</div>
    </div>`;

  root.querySelectorAll<HTMLButtonElement>(".carta-clase").forEach((boton) => {
    boton.addEventListener("click", () => {
      const clase = clases.find((c) => c.id === boton.dataset.id);
      if (clase) alElegir(clase);
    });
  });
}