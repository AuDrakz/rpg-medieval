import type { ClassDef, CombatResult, EnemyDef, Item, Slot } from "./types";
import { crearEnemigo, crearJugador, crearRng, simularCombate } from "./combat";
import type { Rng } from "./combat";
import { crearHeroe, ganarXp, xpPorDerrota, xpPorVictoria } from "./progression";
import type { Heroe } from "./progression";
import { bonosDeEquipo, tirarBotin } from "./loot";
import type { Equipo } from "./loot";

const CAPACIDAD_BOLSA = 20;
const CURACION_ENTRE_SALAS = 0.2;

export interface Aventura {
  heroe: Heroe;
  etapa: number; // sala actual de la mazmorra
  salaDesbloqueada: number; // legado de guardados antiguos; siempre vuelve a 1
  peleas: number;
  derrotas: number;
  expedicionActiva: boolean;
  decisionPendiente: boolean;
  vidaActual: number;
  oroEnRiesgo: number;
  botinEnRiesgo: Item[];
  semillaPelea: number;
  enemigosExpedicion: string[];
  salasMercader: number[];
  mercaderUsado: boolean;
  equipoProtegido: Equipo;
  slotsEquipoEnRiesgo: Slot[];
}

export interface ResultadoPelea {
  enemigo: EnemyDef;
  combate: CombatResult;
  nivelHeroe: number;
  xpGanada: number;
  nivelesSubidos: number;
  botin: Item | null;
  botinGuardado: boolean;
  evento: string | null;
  murio: boolean;
}

export interface ResultadoRetiro {
  objetosAsegurados: number;
  oroAsegurado: number;
}

export function crearAventura(clase: ClassDef): Aventura {
  return {
    heroe: crearHeroe(clase),
    etapa: 1,
    salaDesbloqueada: 1,
    peleas: 0,
    derrotas: 0,
    expedicionActiva: false,
    decisionPendiente: false,
    vidaActual: 0,
    oroEnRiesgo: 0,
    botinEnRiesgo: [],
    semillaPelea: 0,
    enemigosExpedicion: [],
    salasMercader: [],
    mercaderUsado: false,
    equipoProtegido: {},
    slotsEquipoEnRiesgo: [],
  };
}

export function iniciarExpedicion(av: Aventura, vidaMax: number, enemigos: EnemyDef[], semilla?: number): void {
  av.expedicionActiva = true;
  av.decisionPendiente = false;
  av.etapa = 1;
  av.salaDesbloqueada = 1;
  av.vidaActual = vidaMax;
  av.oroEnRiesgo = 0;
  av.botinEnRiesgo = [];
  av.semillaPelea = semilla === undefined
    ? (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
    : semilla >>> 0;
  av.enemigosExpedicion = generarSecuenciaEnemigos(enemigos, av.semillaPelea);
  av.salasMercader = generarSalasMercader(enemigos.length, av.semillaPelea);
  av.mercaderUsado = false;
  av.equipoProtegido = { ...av.heroe.equipo };
  av.slotsEquipoEnRiesgo = [];
}

export function continuarExpedicion(av: Aventura, vidaMax: number): void {
  av.etapa++;
  av.vidaActual = Math.min(vidaMax, av.vidaActual + Math.max(1, Math.ceil(vidaMax * CURACION_ENTRE_SALAS)));
  av.decisionPendiente = false;
  av.semillaPelea = (av.semillaPelea + 0x9e3779b9) >>> 0;
}

export function retirarseExpedicion(av: Aventura, vidaMax: number): ResultadoRetiro {
  const equipoDesplazado = av.slotsEquipoEnRiesgo.flatMap((slot) => av.equipoProtegido[slot] ? [av.equipoProtegido[slot]!] : []);
  const resultado = { objetosAsegurados: av.botinEnRiesgo.length + av.slotsEquipoEnRiesgo.length, oroAsegurado: av.oroEnRiesgo };
  av.heroe.inventario.push(...equipoDesplazado);
  av.heroe.inventario.push(...av.botinEnRiesgo);
  av.heroe.oro += av.oroEnRiesgo;
  limpiarExpedicion(av, vidaMax);
  return resultado;
}

export function perderExpedicion(av: Aventura, vidaMax: number): ResultadoRetiro {
  const resultado = { objetosAsegurados: av.botinEnRiesgo.length + av.slotsEquipoEnRiesgo.length, oroAsegurado: av.oroEnRiesgo };
  av.heroe.equipo = { ...av.equipoProtegido };
  limpiarExpedicion(av, vidaMax);
  return resultado;
}

function limpiarExpedicion(av: Aventura, vidaMax: number): void {
  av.expedicionActiva = false;
  av.decisionPendiente = false;
  av.etapa = 1;
  av.salaDesbloqueada = 1;
  av.vidaActual = vidaMax;
  av.oroEnRiesgo = 0;
  av.botinEnRiesgo = [];
  av.semillaPelea = 0;
  av.enemigosExpedicion = [];
  av.salasMercader = [];
  av.mercaderUsado = false;
  av.equipoProtegido = {};
  av.slotsEquipoEnRiesgo = [];
}

// El mercader aparece en dos salas elegidas al azar, distintas y reproducibles por expedición.
export function generarSalasMercader(totalEtapas: number, semilla: number): number[] {
  const candidatas = Array.from({ length: Math.max(0, totalEtapas - 1) }, (_, indice) => indice + 1);
  const rng = crearRng((semilla ^ 0x6d2b79f5) >>> 0);
  for (let i = candidatas.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidatas[i], candidatas[j]] = [candidatas[j], candidatas[i]];
  }
  return candidatas.slice(0, Math.min(2, candidatas.length)).sort((a, b) => a - b);
}

export function precioProteccionMercader(item: Item): number {
  return Math.max(1, Math.ceil((Math.max(1, item.nivelItem * 4) * 0.25)));
}

export function protegerBotinConMercader(av: Aventura, indiceBotin: number): { item: Item; coste: number } | null {
  if (!av.expedicionActiva || !av.decisionPendiente || av.mercaderUsado || !av.salasMercader.includes(av.etapa)) return null;
  const item = av.botinEnRiesgo[indiceBotin];
  if (!item) return null;
  const coste = precioProteccionMercader(item);
  if (av.oroEnRiesgo < coste) return null;
  av.oroEnRiesgo -= coste;
  av.botinEnRiesgo.splice(indiceBotin, 1);
  av.heroe.inventario.push(item);
  av.mercaderUsado = true;
  return { item, coste };
}

export function siguientePelea(av: Aventura, enemigos: EnemyDef[], rng: Rng): ResultadoPelea {
  const enemigoId = av.enemigosExpedicion[av.etapa - 1];
  const enemigo = enemigos.find((candidato) => candidato.id === enemigoId) ?? enemigos[av.etapa - 1];
  const nivelHeroe = av.heroe.nivel;
  const jugador = crearJugador(av.heroe.clase, nivelHeroe, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados);
  const combate = simularCombate(jugador, crearEnemigo(enemigo), rng, av.vidaActual);
  av.peleas++;

  const victoria = combate.ganador === "jugador";
  const xpGanada = victoria ? xpPorVictoria(enemigo) : xpPorDerrota(enemigo);
  let botin: Item | null = null;
  let botinGuardado = false;
  let evento: string | null = null;

  if (victoria) {
    av.salaDesbloqueada = 1;
    av.vidaActual = combate.vidaRestanteJugador;
    if (av.etapa === 3) {
      const curacion = Math.ceil(combate.vidaMaxJugador * 0.25);
      av.vidaActual = Math.min(combate.vidaMaxJugador, av.vidaActual + curacion);
      evento = `Fogata abandonada: recuperas ${av.vidaActual - combate.vidaRestanteJugador} de vida.`;
    }
    botin = tirarBotin(enemigo, jugador.stats.suerte, av.heroe.clase.statPrincipal, rng, av.heroe.clase.id);
    const espaciosReservados = av.slotsEquipoEnRiesgo.filter((slot) => av.equipoProtegido[slot]).length;
    if (botin && av.heroe.inventario.length + av.botinEnRiesgo.length + espaciosReservados < CAPACIDAD_BOLSA) {
      av.botinEnRiesgo.push(botin);
      botinGuardado = true;
    }
    av.oroEnRiesgo += 5 + enemigo.nivel * 3;
    if (av.etapa === 6) {
      const oroExtra = 20 + enemigo.nivel * 4;
      av.oroEnRiesgo += oroExtra;
      evento = `Alijo del bandido: encuentras ${oroExtra} de oro adicional (en riesgo).`;
    }
    av.decisionPendiente = true;
  } else {
    av.derrotas++;
    av.vidaActual = 0;
  }

  const nivelesSubidos = ganarXp(av.heroe, xpGanada);
  return { enemigo, combate, nivelHeroe, xpGanada, nivelesSubidos, botin, botinGuardado, evento, murio: !victoria };
}

// Elige encuentros impredecibles dentro de una banda de un nivel alrededor de la sala.
// Cada enemigo aparece una vez siempre que la banda todavía tenga opciones nuevas.
export function generarSecuenciaEnemigos(enemigos: EnemyDef[], semilla: number): string[] {
  const ordenados = [...enemigos].sort((a, b) => a.nivel - b.nivel);
  const rng = crearRng(semilla);
  const usados = new Set<string>();
  return ordenados.map((_, indice) => {
    const sala = indice + 1;
    const esFinal = sala === ordenados.length;
    const candidatos = esFinal
      ? ordenados.slice(-Math.min(3, ordenados.length))
      : ordenados.filter((enemigo) => enemigo.nivel >= Math.max(ordenados[0].nivel, sala - 1)
        && enemigo.nivel <= Math.min(ordenados[ordenados.length - 1].nivel, sala + 1));
    const sinRepetir = candidatos.filter((enemigo) => !usados.has(enemigo.id));
    const opciones = sinRepetir.length ? sinRepetir : candidatos;
    const elegido = opciones[Math.floor(rng() * opciones.length)];
    usados.add(elegido.id);
    return elegido.id;
  });
}
