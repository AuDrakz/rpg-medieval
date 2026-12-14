// Herramienta de balance: se ve agregando #debug a la dirección (ej: localhost:5173/#debug)
import classesJson from "../data/classes.json";
import enemiesJson from "../data/enemies.json";
import type { ClassDef, EnemyDef } from "../core/types";
import { crearEnemigo, crearJugador, crearRng, simularCombate, vidaMaxima } from "../core/combat";
import { continuarExpedicion, crearAventura, iniciarExpedicion, perderExpedicion, retirarseExpedicion, siguientePelea } from "../core/aventura";
import { bonosDeEquipo } from "../core/loot";

const clases = classesJson as unknown as ClassDef[];
const enemigos = (enemiesJson as unknown as EnemyDef[]).slice().sort((a, b) => a.nivel - b.nivel);

const MAX_PELEAS = 2000;

export function construirReporte(): string {
  const lineas: string[] = [];

  // 1) Tabla de balance: % de victorias (jugador con el mismo nivel que el enemigo, sin equipo)
  const SIMULACIONES = 500;
  lineas.push(`=== BALANCE (% victorias, ${SIMULACIONES} peleas c/u, sin equipo) ===`);
  lineas.push("Enemigo".padEnd(24) + clases.map((c) => c.nombre.padEnd(10)).join(""));
  for (const enemigo of enemigos) {
    let fila = `${enemigo.nombre} (nv${enemigo.nivel})`.padEnd(24);
    for (const clase of clases) {
      let victorias = 0;
      for (let i = 0; i < SIMULACIONES; i++) {
        const r = simularCombate(crearJugador(clase, enemigo.nivel), crearEnemigo(enemigo), crearRng(i + 1));
        if (r.ganador === "jugador") victorias++;
      }
      fila += `${Math.round((victorias / SIMULACIONES) * 100)}%`.padEnd(10);
    }
    lineas.push(fila);
  }

  // 2) Resumen de aventuras completas (con loot)
  const AVENTURAS = 200;
  lineas.push("", `=== AVENTURAS (${AVENTURAS} por clase, con loot) ===`);
  lineas.push("Clase".padEnd(10) + "Peleas".padEnd(9) + "Derrotas".padEnd(10) + "Nivel final");
  for (const clase of clases) {
    let peleas = 0;
    let derrotas = 0;
    let nivel = 0;
    for (let i = 1; i <= AVENTURAS; i++) {
      const av = crearAventura(clase);
      const rng = crearRng(i * 101);
      const maxVida = () => vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
      iniciarExpedicion(av, maxVida(), enemigos, i * 101);
      while (av.expedicionActiva && av.peleas < MAX_PELEAS) {
        const resultado = siguientePelea(av, enemigos, rng);
        if (resultado.murio) perderExpedicion(av, maxVida());
        else if (av.etapa >= enemigos.length) retirarseExpedicion(av, maxVida());
        else continuarExpedicion(av, maxVida());
      }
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

  return lineas.join("\n");
}
