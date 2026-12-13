import type { ClassDef, EnemyDef, Item, Rareza, Slot, StatName, Stats, TipoArma } from "./types";
import type { Rng } from "./combat";

// ---------- Constantes de loot ----------
export const PROBABILIDAD_BOTIN = 0.4; // chance de que una victoria suelte un ítem
const PUNTOS_POR_NIVEL_ITEM = 0.4;
const SESGO_HACIA_CLASE = 0.6; // chance de que el ítem venga orientado al stat principal del héroe

const NOMBRES_STATS: StatName[] = ["fuerza", "destreza", "inteligencia", "vitalidad", "suerte"];
export const SLOTS: Slot[] = ["arma", "armadura", "casco", "accesorio"];

interface ConfigRareza {
  id: Rareza;
  nombre: string;
  icono: string;
  peso: number; // probabilidad relativa de salir
  multiplicador: number; // cuántos puntos de stat reparte respecto a un ítem común
  material: string;
}

export const RAREZAS: ConfigRareza[] = [
  { id: "comun", nombre: "Común", icono: "⚪", peso: 60, multiplicador: 1.0, material: "de bronce" },
  { id: "poco_comun", nombre: "Poco común", icono: "🟢", peso: 24, multiplicador: 1.3, material: "de hierro" },
  { id: "raro", nombre: "Raro", icono: "🔵", peso: 11, multiplicador: 1.7, material: "de acero" },
  { id: "epico", nombre: "Épico", icono: "🟣", peso: 4, multiplicador: 2.2, material: "de mithril" },
  { id: "legendario", nombre: "Legendario", icono: "🟠", peso: 1, multiplicador: 3.0, material: "del dragón" },
];

const ARMAS: Record<TipoArma, { nombre: string; stat: StatName }> = {
  espada: { nombre: "Espada", stat: "fuerza" },
  arco: { nombre: "Arco", stat: "destreza" },
  baston: { nombre: "Bastón", stat: "inteligencia" },
  maza: { nombre: "Maza", stat: "vitalidad" },
};
const TIPOS_ARMA = Object.keys(ARMAS) as TipoArma[];
const STATS_OFENSIVOS: StatName[] = ["fuerza", "destreza", "inteligencia"];

const BASE_NOMBRE: Record<Exclude<Slot, "arma">, string> = {
  armadura: "Armadura",
  casco: "Casco",
  accesorio: "Amuleto",
};

// ---------- Utilidades ----------
function elegir<T>(lista: T[], rng: Rng): T {
  return lista[Math.floor(rng() * lista.length)];
}

function statsVacios(): Stats {
  return { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 };
}

// Reparte `puntos` enteros según pesos; la suma siempre da exactamente `puntos`.
function repartir(puntos: number, pesos: Partial<Record<StatName, number>>): Stats {
  const resultado = statsVacios();
  const entradas = Object.entries(pesos) as [StatName, number][];
  const total = entradas.reduce((acc, [, p]) => acc + p, 0);
  let asignados = 0;
  for (const [stat, peso] of entradas) {
    const parte = Math.floor((puntos * peso) / total);
    resultado[stat] += parte;
    asignados += parte;
  }
  resultado[entradas[0][0]] += puntos - asignados; // el resto va al stat principal del ítem
  return resultado;
}

function sortearRareza(suerte: number, rng: Rng): ConfigRareza {
  // La suerte mejora un poco las rarezas altas (no la común)
  const pesos = RAREZAS.map((r) => (r.id === "comun" ? r.peso : r.peso * (1 + suerte / 100)));
  let tirada = rng() * pesos.reduce((a, b) => a + b, 0);
  for (let i = 0; i < RAREZAS.length; i++) {
    tirada -= pesos[i];
    if (tirada < 0) return RAREZAS[i];
  }
  return RAREZAS[0];
}

// ---------- Generación ----------
export function generarItem(
  nivelItem: number,
  suerte: number,
  statPreferido: StatName,
  rng: Rng,
): Item {
  const rareza = sortearRareza(suerte, rng);
  const slot = elegir(SLOTS, rng);
  const puntos = Math.max(2, Math.round(nivelItem * PUNTOS_POR_NIVEL_ITEM * rareza.multiplicador));
  const sesgado = rng() < SESGO_HACIA_CLASE;
  const statSecundario =
    sesgado && STATS_OFENSIVOS.includes(statPreferido) ? statPreferido : elegir(STATS_OFENSIVOS, rng);

  let base: string;
  let bonos: Stats;
  if (slot === "arma") {
    const tiposPreferidos = TIPOS_ARMA.filter((t) => ARMAS[t].stat === statPreferido);
    const tipo = sesgado && tiposPreferidos.length > 0 ? elegir(tiposPreferidos, rng) : elegir(TIPOS_ARMA, rng);
    base = ARMAS[tipo].nombre;
    bonos = repartir(puntos, { [ARMAS[tipo].stat]: 0.75, suerte: 0.25 });
  } else if (slot === "armadura") {
    base = BASE_NOMBRE.armadura;
    bonos = repartir(puntos, { vitalidad: 0.6, [statSecundario]: 0.4 });
  } else if (slot === "casco") {
    base = BASE_NOMBRE.casco;
    bonos = repartir(puntos, { vitalidad: 0.4, [statSecundario]: 0.4, suerte: 0.2 });
  } else {
    base = BASE_NOMBRE.accesorio;
    bonos = repartir(puntos, { [statSecundario]: 0.5, suerte: 0.3, vitalidad: 0.2 });
  }

  return { nombre: `${base} ${rareza.material}`, slot, rareza: rareza.id, nivelItem, bonos };
}

// Tira el dado del botín tras una victoria. Devuelve null si no suelta nada.
export function tirarBotin(
  enemigo: EnemyDef,
  suerteHeroe: number,
  statPreferido: StatName,
  rng: Rng,
): Item | null {
  if (rng() >= PROBABILIDAD_BOTIN) return null;
  return generarItem(enemigo.nivel, suerteHeroe, statPreferido, rng);
}

// ---------- Equipo ----------
export type Equipo = Partial<Record<Slot, Item>>;

export function bonosDeEquipo(equipo: Equipo): Stats {
  const total = statsVacios();
  for (const item of Object.values(equipo)) {
    if (!item) continue;
    for (const stat of NOMBRES_STATS) total[stat] += item.bonos[stat];
  }
  return total;
}

// Qué tan bueno es un ítem para una clase: su stat principal pesa más
export function puntaje(item: Item, clase: ClassDef): number {
  let total = 0;
  for (const stat of NOMBRES_STATS) {
    const peso = stat === clase.statPrincipal ? 3 : stat === "vitalidad" ? 1.5 : stat === "suerte" ? 1 : 0.2;
    total += item.bonos[stat] * peso;
  }
  return total;
}

// Equipa el ítem si es mejor que el actual del mismo slot. Devuelve true si lo equipó.
export function equiparSiMejor(equipo: Equipo, item: Item, clase: ClassDef): boolean {
  const actual = equipo[item.slot];
  if (actual && puntaje(actual, clase) >= puntaje(item, clase)) return false;
  equipo[item.slot] = item;
  return true;
}

export function describirItem(item: Item): string {
  const rareza = RAREZAS.find((r) => r.id === item.rareza)!;
  const bonos = NOMBRES_STATS.filter((s) => item.bonos[s] > 0).map((s) => `+${item.bonos[s]} ${s}`);
  return `${rareza.icono} ${item.nombre} (${bonos.join(", ")})`;
}