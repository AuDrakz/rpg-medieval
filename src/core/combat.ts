import type { ClassDef, CombatResult, Combatant, EnemyDef, EventoCombate, StatName, Stats } from "./types";

const NOMBRES_STATS: StatName[] = ["fuerza", "destreza", "inteligencia", "vitalidad", "suerte"];
const MAX_TURNOS = 100;

// ---------- Constantes de balance (todas en un solo lugar) ----------
const VIDA_BASE = 100;
const VIDA_POR_VITALIDAD = 8;
const DEFENSA_POR_VITALIDAD = 0.5;
const DEFENSA_POR_INTELIGENCIA = 0.5;
const ATAQUE_SECUNDARIO_POR_FUERZA = 0.5;
const MAGIA_IGNORA_DEFENSA = 0.5; // el daño mágico ignora esta fracción de la defensa

export type Rng = () => number;

export function crearRng(semilla: number): Rng {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function statsEnNivel(base: Stats, crecimiento: Stats, nivel: number): Stats {
  const resultado = { ...base };
  for (const nombre of NOMBRES_STATS) {
    resultado[nombre] = base[nombre] + crecimiento[nombre] * (nivel - 1);
  }
  return resultado;
}

export function crearJugador(clase: ClassDef, nivel: number, bonos?: Stats, asignados?: Stats): Combatant {
  const stats = statsEnNivel(clase.statsBase, clase.crecimientoPorNivel, nivel);
  if (asignados) for (const nombre of NOMBRES_STATS) stats[nombre] += asignados[nombre];
  if (bonos) {
    for (const nombre of NOMBRES_STATS) stats[nombre] += bonos[nombre];
  }
  return {
    nombre: clase.nombre,
    nivel,
    stats,
    statPrincipal: clase.statPrincipal,
    tipoDanio: clase.tipoDanio,
    multiplicadorDanio: clase.multiplicadorDanio,
    reflejo: clase.reflejo ?? 0,
  };
}

export function crearEnemigo(def: EnemyDef): Combatant {
  return {
    nombre: def.nombre,
    nivel: def.nivel,
    stats: { ...def.stats },
    statPrincipal: def.statPrincipal,
    tipoDanio: def.tipoDanio,
    multiplicadorDanio: 1,
    reflejo: 0,
  };
}

export function vidaMaxima(c: Combatant): number {
  return VIDA_BASE + c.stats.vitalidad * VIDA_POR_VITALIDAD;
}

function calcularGolpe(atacante: Combatant, defensor: Combatant, rng: Rng) {
  const ataquePrincipal = atacante.stats[atacante.statPrincipal] * 2;
  const ataqueSecundario = atacante.statPrincipal === "fuerza" ? 0 : atacante.stats.fuerza * ATAQUE_SECUNDARIO_POR_FUERZA;
  const ataque = (ataquePrincipal + ataqueSecundario) * atacante.multiplicadorDanio;

  let defensa = defensor.stats.vitalidad * DEFENSA_POR_VITALIDAD + defensor.stats.inteligencia * DEFENSA_POR_INTELIGENCIA;
  if (atacante.tipoDanio === "magico") defensa *= MAGIA_IGNORA_DEFENSA;
  const reduccion = 50 / (50 + defensa);

  const variacion = 0.85 + rng() * 0.3;
  const probCritico = Math.min(0.5, 0.05 + atacante.stats.suerte * 0.01 + atacante.stats.destreza * 0.005);
  const critico = rng() < probCritico;

  const danio = Math.max(1, Math.round(ataque * reduccion * variacion * (critico ? 1.5 : 1)));
  return { danio, critico };
}

interface Participante { c: Combatant; vida: number; vidaMax: number; }

export function simularCombate(jugador: Combatant, enemigo: Combatant, rng: Rng, vidaInicialJugador = vidaMaxima(jugador)): CombatResult {
  const maxVidaJugador = vidaMaxima(jugador);
  const vidaInicio = Math.max(1, Math.min(maxVidaJugador, vidaInicialJugador));
  const j: Participante = { c: jugador, vida: vidaInicio, vidaMax: maxVidaJugador };
  const e: Participante = { c: enemigo, vida: vidaMaxima(enemigo), vidaMax: vidaMaxima(enemigo) };

  const orden = e.c.stats.destreza > j.c.stats.destreza ? [e, j] : [j, e];
  const log: string[] = [`${j.c.nombre} (nv ${j.c.nivel}, ${j.vida} vida) vs ${e.c.nombre} (nv ${e.c.nivel}, ${e.vida} vida)`];

  const eventos: EventoCombate[] = [];
  let turno = 0;
  while (turno < MAX_TURNOS && j.vida > 0 && e.vida > 0) {
    turno++;
    for (const atacante of orden) {
      const defensor = atacante === j ? e : j;
      if (atacante.vida <= 0 || defensor.vida <= 0) break;
      const golpe = calcularGolpe(atacante.c, defensor.c, rng);
      defensor.vida -= golpe.danio;
      log.push(`T${turno}: ${atacante.c.nombre} golpea a ${defensor.c.nombre} por ${golpe.danio}${golpe.critico ? " (¡CRÍTICO!)" : ""} → ${Math.max(0, defensor.vida)}/${defensor.vidaMax}`);
      let reflejado = 0;
      if (defensor.c.reflejo > 0 && defensor.vida > 0) {
        reflejado = Math.max(1, Math.round(golpe.danio * defensor.c.reflejo));
        atacante.vida -= reflejado;
        log.push(`   ${defensor.c.nombre} refleja ${reflejado} → ${Math.max(0, atacante.vida)}/${atacante.vidaMax}`);
      }
      eventos.push({
        atacante: atacante === j ? "jugador" : "enemigo",
        danio: golpe.danio,
        critico: golpe.critico,
        reflejo: reflejado,
        vidaJugador: Math.max(0, j.vida),
        vidaEnemigo: Math.max(0, e.vida),
      });
    }
  }

  const ganador: "jugador" | "enemigo" =
    j.vida <= 0 ? "enemigo" : e.vida <= 0 ? "jugador" : j.vida / j.vidaMax >= e.vida / e.vidaMax ? "jugador" : "enemigo";
  log.push(ganador === "jugador" ? `¡Gana ${j.c.nombre}!` : `Gana ${e.c.nombre}...`);
  return {
    ganador,
    turnos: turno,
    log,
    vidaRestanteJugador: Math.max(0, j.vida),
    vidaInicialJugador: vidaInicio,
    vidaMaxJugador: j.vidaMax,
    vidaMaxEnemigo: e.vida === undefined ? 0 : e.vidaMax,
    eventos,
  };
}
