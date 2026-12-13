export type StatName =
  | "fuerza"
  | "destreza"
  | "inteligencia"
  | "vitalidad"
  | "suerte";

export type Stats = Record<StatName, number>;

export type DamageType = "fisico" | "magico";

export type ClassId = "guerrero" | "tanque" | "arquero" | "mago";

export interface ClassDef {
  id: ClassId;
  nombre: string;
  descripcion: string;
  statPrincipal: StatName;
  tipoDanio: DamageType;
  multiplicadorDanio: number;
  reflejo?: number; // fracción del daño recibido que se devuelve al atacante
  statsBase: Stats;
  crecimientoPorNivel: Stats;
}

export interface EnemyDef {
  id: string;
  nombre: string;
  nivel: number;
  statPrincipal: StatName;
  tipoDanio: DamageType;
  stats: Stats;
}

// Cualquiera que pueda pelear: jugador o enemigo
export interface Combatant {
  nombre: string;
  nivel: number;
  stats: Stats;
  statPrincipal: StatName;
  tipoDanio: DamageType;
  multiplicadorDanio: number;
  reflejo: number;
}

export interface CombatResult {
  ganador: "jugador" | "enemigo";
  turnos: number;
  log: string[];
  vidaRestanteJugador: number;
}