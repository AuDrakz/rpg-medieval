import classesJson from "./data/classes.json";
import enemiesJson from "./data/enemies.json";
import type { ClassDef, EnemyDef } from "./core/types";
import { crearRng } from "./core/combat";
import { crearAventura, siguientePelea } from "./core/aventura";
import { describirItem, SLOTS } from "./core/loot";

const clases = classesJson as unknown as ClassDef[];
const enemigos = (enemiesJson as unknown as EnemyDef[])
  .slice()
  .sort((a, b) => a.nivel - b.nivel);

const MAX_PELEAS = 2000;
const lineas: string[] = [];

// 1) Aventura narrada de una clase (cambia el id por "guerrero", "tanque", "arquero" o "mago")
const CLASE_DEMO = "arquero";
const claseDemo = clases.find((c) => c.id === CLASE_DEMO)!;
const aventura = crearAventura(claseDemo);
const rng = crearRng(Date.now());

lineas.push(`=== AVENTURA DE UN ${claseDemo.nombre.toUpperCase()} ===`);
while (!aventura.completada && aventura.peleas < MAX_PELEAS) {
  const r = siguientePelea(aventura, enemigos, rng);
  const victoria = r.combate.ganador === "jugador";
  let linea = `#${String(aventura.peleas).padStart(2, "0")} nv${r.nivelHeroe} vs ${r.enemigo.nombre} (nv${r.enemigo.nivel}) → ${victoria ? "Victoria" : "DERROTA "} +${r.xpGanada} XP`;
  if (r.nivelesSubidos > 0) linea += `  ⬆ ¡Nivel ${aventura.heroe.nivel}!`;
  if (r.avanzoEtapa) linea += `  ➜ Avanza a etapa ${aventura.etapa}`;
  if (r.retrocedioEtapa) linea += `  ⬅ Retrocede a etapa ${aventura.etapa}`;
  lineas.push(linea);
  if (r.botin) {
    lineas.push(`      🎁 ${describirItem(r.botin)} → ${r.equipado ? "¡equipado!" : "descartado (ya tienes uno mejor)"}`);
  }
}
lineas.push(
  aventura.completada
    ? `¡Aventura completada en ${aventura.peleas} peleas (${aventura.derrotas} derrotas), nivel ${aventura.heroe.nivel}!`
    : `No se completó en ${MAX_PELEAS} peleas.`,
  "",
  "Equipo final:",
  ...SLOTS.map((slot) => {
    const item = aventura.heroe.equipo[slot];
    return `  ${slot.padEnd(10)} ${item ? describirItem(item) : "(vacío)"}`;
  }),
  "",
);

// 2) Resumen por clase: promedio de 200 aventuras completas
const AVENTURAS = 200;
lineas.push(`=== RESUMEN (${AVENTURAS} aventuras por clase) ===`);
lineas.push("Clase".padEnd(10) + "Peleas".padEnd(9) + "Derrotas".padEnd(10) + "Nivel final");

for (const clase of clases) {
  let peleas = 0;
  let derrotas = 0;
  let nivel = 0;
  for (let i = 1; i <= AVENTURAS; i++) {
    const av = crearAventura(clase);
    const rngSim = crearRng(i * 101);
    while (!av.completada && av.peleas < MAX_PELEAS) siguientePelea(av, enemigos, rngSim);
    peleas += av.peleas;
    derrotas += av.derrotas;
    nivel += av.heroe.nivel;
  }
  lineas.push(
    clase.nombre.padEnd(10) +
      (peleas / AVENTURAS).toFixed(1).padEnd(9) +
      (derrotas / AVENTURAS).toFixed(1).padEnd(10) +
      (nivel / AVENTURAS).toFixed(1),
  );
}

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `<pre style="text-align:left">${lineas.join("\n")}</pre>`;