import type { ClassDef, CombatResult, EnemyDef, Item } from "./types";
import { crearEnemigo, crearJugador, simularCombate } from "./combat";
import type { Rng } from "./combat";
import {
  VICTORIAS_POR_ETAPA,
  crearHeroe,
  ganarXp,
  xpPorDerrota,
  xpPorVictoria,
} from "./progression";
import type { Heroe } from "./progression";
import { bonosDeEquipo, equiparSiMejor, tirarBotin } from "./loot";

export interface Aventura {
  heroe: Heroe;
  etapa: number; // 1 = primer enemigo de la lista
  victoriasEnEtapa: number;
  peleas: number;
  derrotas: number;
  completada: boolean;
}

export interface ResultadoPelea {
  enemigo: EnemyDef;
  combate: CombatResult;
  nivelHeroe: number; // nivel con el que peleó
  xpGanada: number;
  nivelesSubidos: number;
  botin: Item | null; // ítem que soltó el enemigo (si soltó)
  equipado: boolean; // true si el héroe se lo puso
  avanzoEtapa: boolean;
  retrocedioEtapa: boolean;
}

export function crearAventura(clase: ClassDef): Aventura {
  return {
    heroe: crearHeroe(clase),
    etapa: 1,
    victoriasEnEtapa: 0,
    peleas: 0,
    derrotas: 0,
    completada: false,
  };
}

// Una pelea de la aventura. `enemigos` debe estar ordenada de menor a mayor dificultad.
export function siguientePelea(
  av: Aventura,
  enemigos: EnemyDef[],
  rng: Rng,
): ResultadoPelea {
  const enemigo = enemigos[av.etapa - 1];
  const nivelHeroe = av.heroe.nivel;
  const jugador = crearJugador(av.heroe.clase, nivelHeroe, bonosDeEquipo(av.heroe.equipo));
  const combate = simularCombate(jugador, crearEnemigo(enemigo), rng);
  av.peleas++;

  let avanzoEtapa = false;
  let retrocedioEtapa = false;
  let xpGanada: number;

  let botin: Item | null = null;
  let equipado = false;

  if (combate.ganador === "jugador") {
    xpGanada = xpPorVictoria(enemigo);
    botin = tirarBotin(enemigo, jugador.stats.suerte, av.heroe.clase.statPrincipal, rng);
    if (botin) equipado = equiparSiMejor(av.heroe.equipo, botin, av.heroe.clase);
    av.victoriasEnEtapa++;
    if (av.victoriasEnEtapa >= VICTORIAS_POR_ETAPA) {
      if (av.etapa >= enemigos.length) {
        av.completada = true;
      } else {
        av.etapa++;
        av.victoriasEnEtapa = 0;
        avanzoEtapa = true;
      }
    }
  } else {
    xpGanada = xpPorDerrota(enemigo);
    av.derrotas++;
    av.victoriasEnEtapa = 0;
    if (av.etapa > 1) {
      av.etapa--;
      retrocedioEtapa = true;
    }
  }

  const nivelesSubidos = ganarXp(av.heroe, xpGanada);
  return { enemigo, combate, nivelHeroe, xpGanada, nivelesSubidos, botin, equipado, avanzoEtapa, retrocedioEtapa };
}