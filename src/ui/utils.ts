import type { ClassId, Slot, StatName } from "../core/types";

export const STATS: StatName[] = ["fuerza", "destreza", "inteligencia", "vitalidad", "suerte"];

export const NOMBRE_STAT: Record<StatName, string> = {
  fuerza: "Fuerza",
  destreza: "Destreza",
  inteligencia: "Inteligencia",
  vitalidad: "Vitalidad",
  suerte: "Suerte",
};

export const ICONO_CLASE: Record<ClassId, string> = {
  guerrero: "⚔️",
  tanque: "🛡️",
  arquero: "🏹",
  mago: "🔮",
};

export const ICONO_SLOT: Record<Slot, string> = {
  arma: "🗡️",
  armadura: "🥋",
  casco: "🪖",
  accesorio: "📿",
  escudo: "🛡️",
  carcaj: "🏹",
  grimorio: "📖",
};

export const NOMBRE_SLOT: Record<Slot, string> = {
  arma: "Arma",
  armadura: "Armadura",
  casco: "Casco",
  accesorio: "Accesorio",
  escudo: "Mano secundaria",
  carcaj: "Carcaj",
  grimorio: "Grimorio",
};

const ICONO_ENEMIGO: Record<string, string> = {
  rata_gigante: "🐀",
  goblin: "👺",
  esqueleto: "💀",
  lobo: "🐺",
  orco: "👹",
  bandido: "🥷",
  troll: "🧌",
  caballero_oscuro: "🤺",
  ogro: "🧟",
  dragon_joven: "🐉",
};

export function iconoEnemigo(id: string): string {
  return ICONO_ENEMIGO[id] ?? "👾";
}
