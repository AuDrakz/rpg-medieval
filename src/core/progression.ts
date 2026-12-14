import type { ClassDef, EnemyDef } from "./types";
import type { Equipo } from "./loot";
import type { Item, Stats } from "./types";

// ---------- Constantes de progresión ----------
export const VICTORIAS_POR_ETAPA = 3;
const FRACCION_XP_DERROTA = 0.25; // consuelo: perder igual enseña algo

export interface Heroe {
  clase: ClassDef;
  nivel: number;
  xp: number;
  equipo: Equipo;
  inventario: Item[];
  oro: number;
  pociones: number;
  puntosDisponibles: number;
  puntosAsignados: Stats;
}

export function crearHeroe(clase: ClassDef): Heroe {
  return { clase, nivel: 1, xp: 0, equipo: {}, inventario: [], oro: 0, pociones: 0, puntosDisponibles: 0, puntosAsignados: { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 } };
}

export function xpParaSubir(nivel: number): number {
  return Math.round(30 * nivel ** 1.4);
}

export function xpPorVictoria(enemigo: EnemyDef): number {
  // La primera victoria da el nivel necesario para afrontar la segunda sala.
  return 20 + enemigo.nivel * 12;
}

export function xpPorDerrota(enemigo: EnemyDef): number {
  return Math.round(xpPorVictoria(enemigo) * FRACCION_XP_DERROTA);
}

// Suma XP y sube de nivel las veces que haga falta. Devuelve cuántos niveles subió.
export function ganarXp(heroe: Heroe, xp: number): number {
  heroe.xp += xp;
  let subidos = 0;
  while (heroe.xp >= xpParaSubir(heroe.nivel)) {
    heroe.xp -= xpParaSubir(heroe.nivel);
    heroe.nivel++;
    heroe.puntosDisponibles += 3;
    subidos++;
  }
  return subidos;
}
