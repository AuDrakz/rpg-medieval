import classesJson from "./data/classes.json";
import enemiesJson from "./data/enemies.json";
import type { ClassDef, EnemyDef } from "./core/types";
import {
  crearEnemigo,
  crearJugador,
  crearRng,
  simularCombate,
} from "./core/combat";

const clases = classesJson as unknown as ClassDef[];
const enemigos = enemiesJson as unknown as EnemyDef[];

const lineas: string[] = [];

// 1) Una pelea de ejemplo con su log
const claseDemo = clases.find((c) => c.id === "mago")!;
const enemigoDemo = enemigos.find((e) => e.id === "goblin")!;
const demo = simularCombate(
  crearJugador(claseDemo, enemigoDemo.nivel),
  crearEnemigo(enemigoDemo),
  crearRng(Date.now()),
);
lineas.push("=== PELEA DE EJEMPLO ===", ...demo.log, "");

// 2) Tabla de balance: % de victorias (jugador con el mismo nivel que el enemigo)
const SIMULACIONES = 500;
lineas.push(`=== BALANCE (% victorias, ${SIMULACIONES} peleas c/u) ===`);
lineas.push(
  "Enemigo".padEnd(18) + clases.map((c) => c.nombre.padEnd(10)).join(""),
);

for (const enemigo of enemigos) {
  let fila = `${enemigo.nombre} (nv${enemigo.nivel})`.padEnd(18);
  for (const clase of clases) {
    let victorias = 0;
    for (let i = 0; i < SIMULACIONES; i++) {
      const r = simularCombate(
        crearJugador(clase, enemigo.nivel),
        crearEnemigo(enemigo),
        crearRng(i + 1),
      );
      if (r.ganador === "jugador") victorias++;
    }
    fila += `${Math.round((victorias / SIMULACIONES) * 100)}%`.padEnd(10);
  }
  lineas.push(fila);
}

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `<pre style="text-align:left">${lineas.join("\n")}</pre>`;