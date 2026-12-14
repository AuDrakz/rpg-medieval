import "./style.css";
import classesJson from "./data/classes.json";
import enemiesJson from "./data/enemies.json";
import type { ClassDef, EnemyDef } from "./core/types";
import { mostrarSeleccionClase } from "./ui/classSelect";
import { iniciarJuego } from "./ui/battleScreen";
import { construirReporte } from "./dev/reporte";
import { cargarPartida } from "./core/guardado";

const clases = classesJson as unknown as ClassDef[];
const enemigos = (enemiesJson as unknown as EnemyDef[]).slice().sort((a, b) => a.nivel - b.nivel);
const root = document.querySelector<HTMLDivElement>("#app")!;

function pantallaSeleccion(): void {
  const guardada = cargarPartida(clases, enemigos.length);
  if (guardada) {
    iniciarJuego(root, {
      clase: guardada.heroe.clase,
      enemigos,
      aventura: guardada,
      alCambiarPersonaje: pantallaSeleccion,
    });
    return;
  }

  mostrarSeleccionClase(root, clases, (clase) => {
    iniciarJuego(root, { clase, enemigos, alCambiarPersonaje: pantallaSeleccion });
  });
}

if (location.hash === "#debug") {
  root.innerHTML = `<pre class="reporte">${construirReporte()}</pre>`;
} else {
  pantallaSeleccion();
}
