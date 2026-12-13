import type { ClassDef, EnemyDef } from "./types";
import type { Equipo } from "./loot";

// ---------- Constantes de progresión ----------
export const VICTORIAS_POR_ETAPA = 3;
const FRACCION_XP_DERROTA = 0.25; // consuelo: perder igual enseña algo

export interface Heroe {
  clase: ClassDef;
  nivel: number;
  xp: number;
  equipo: Equipo;
}

export function crearHeroe(clase: ClassDef): Heroe {
  return { clase, nivel: 1, xp: 0, equipo: {} };
}

export function xpParaSubir(nivel: number): number {
  return Math.round(30 * nivel ** 1.4);
}

export function xpPorVictoria(enemigo: EnemyDef): number {
  return 12 + enemigo.nivel * 8;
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
    subidos++;
  }
  return subidos;
}