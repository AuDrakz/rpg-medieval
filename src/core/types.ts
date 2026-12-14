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

// Un golpe del combate, pensado para que la interfaz lo anime
export interface EventoCombate {
  atacante: "jugador" | "enemigo";
  danio: number;
  critico: boolean;
  reflejo: number; // daño devuelto al atacante (0 si no hubo)
  vidaJugador: number; // vida de cada uno después de este golpe
  vidaEnemigo: number;
}

export interface CombatResult {
  ganador: "jugador" | "enemigo";
  turnos: number;
  log: string[];
  vidaRestanteJugador: number;
  vidaInicialJugador: number;
  vidaMaxJugador: number;
  vidaMaxEnemigo: number;
  eventos: EventoCombate[];
}

// ---------- Loot ----------
export type Slot = "arma" | "armadura" | "casco" | "accesorio" | "escudo" | "carcaj" | "grimorio";
export type Rareza = "comun" | "poco_comun" | "raro" | "epico" | "legendario";
export type TipoArma = "espada" | "hacha" | "maza" | "martillo" | "arco" | "ballesta" | "baston" | "varita";

export interface Item {
  nombre: string;
  slot: Slot;
  rareza: Rareza;
  nivelItem: number;
  bonos: Stats;
}
