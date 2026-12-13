import "./style.css";
import classesJson from "./data/classes.json";
import enemiesJson from "./data/enemies.json";
import type { ClassDef, EnemyDef } from "./core/types";
import { mostrarSeleccionClase } from "./ui/classSelect";
import { iniciarJuego } from "./ui/battleScreen";
import { construirReporte } from "./dev/reporte";

const clases = classesJson as unknown as ClassDef[];
const enemigos = (enemiesJson as unknown as EnemyDef[]).slice().sort((a, b) => a.nivel - b.nivel);

const root = document.querySelector<HTMLDivElement>("#app")!;

function pantallaSeleccion(): void {
  mostrarSeleccionClase(root, clases, pantallaJuego);
}

function pantallaJuego(clase: ClassDef): void {
  iniciarJuego(root, { clase, enemigos, alSalir: pantallaSeleccion });
}

if (location.hash === "#debug") {
  root.innerHTML = `<pre class="reporte">${construirReporte()}</pre>`;
} else {
  pantallaSeleccion();
}