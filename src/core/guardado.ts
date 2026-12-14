import type { ClassDef, Item, Rareza, Slot, StatName } from "./types";
import { crearAventura, generarSalasMercader } from "./aventura";
import type { Aventura } from "./aventura";
import { SLOTS } from "./loot";
import { xpParaSubir } from "./progression";

const CLAVE = "aventura-medieval:partida";
const VERSION = 8;

const STATS: StatName[] = ["fuerza", "destreza", "inteligencia", "vitalidad", "suerte"];
const RAREZAS: Rareza[] = ["comun", "poco_comun", "raro", "epico", "legendario"];

// Lo que se guarda en el navegador (solo datos, sin funciones)
interface Partida {
  version: number;
  claseId: string;
  nivel: number;
  xp: number;
  equipo: Partial<Record<Slot, Item>>;
  inventario: Item[];
  oro: number;
  pociones?: number;
  puntosDisponibles: number;
  puntosAsignados: Record<StatName, number>;
  etapa: number;
  salaDesbloqueada: number;
  expedicionActiva: boolean;
  decisionPendiente: boolean;
  vidaActual: number;
  oroEnRiesgo: number;
  botinEnRiesgo: Item[];
  semillaPelea: number;
  enemigosExpedicion: string[];
  salasMercader: number[];
  mercaderUsado: boolean;
  equipoProtegido: Partial<Record<Slot, Item>>;
  slotsEquipoEnRiesgo: Slot[];
  peleas: number;
  derrotas: number;
}

export function serializar(av: Aventura): string {
  const datos: Partida = {
    version: VERSION,
    claseId: av.heroe.clase.id,
    nivel: av.heroe.nivel,
    xp: av.heroe.xp,
    equipo: av.heroe.equipo,
    inventario: av.heroe.inventario,
    oro: av.heroe.oro,
    pociones: av.heroe.pociones,
    puntosDisponibles: av.heroe.puntosDisponibles,
    puntosAsignados: av.heroe.puntosAsignados,
    etapa: av.etapa,
    salaDesbloqueada: av.salaDesbloqueada,
    expedicionActiva: av.expedicionActiva,
    decisionPendiente: av.decisionPendiente,
    vidaActual: av.vidaActual,
    oroEnRiesgo: av.oroEnRiesgo,
    botinEnRiesgo: av.botinEnRiesgo,
    semillaPelea: av.semillaPelea,
    enemigosExpedicion: av.enemigosExpedicion,
    salasMercader: av.salasMercader,
    mercaderUsado: av.mercaderUsado,
    equipoProtegido: av.equipoProtegido,
    slotsEquipoEnRiesgo: av.slotsEquipoEnRiesgo,
    peleas: av.peleas,
    derrotas: av.derrotas,
  };
  return JSON.stringify(datos);
}

// ---------- Validación: nunca confiamos en lo que viene del navegador ----------
function esEntero(x: unknown, min: number): x is number {
  return typeof x === "number" && Number.isInteger(x) && x >= min;
}

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null;
}

function leerItem(x: unknown, slot: Slot): Item | null {
  if (!esObjeto(x) || typeof x.nombre !== "string") return null;
  if (x.slot !== slot || !RAREZAS.includes(x.rareza as Rareza)) return null;
  if (!esEntero(x.nivelItem, 1) || !esObjeto(x.bonos)) return null;
  const bonos = { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 };
  for (const stat of STATS) {
    const valor = x.bonos[stat];
    if (!esEntero(valor, 0)) return null;
    bonos[stat] = valor;
  }
  return { nombre: x.nombre, slot, rareza: x.rareza as Rareza, nivelItem: x.nivelItem, bonos };
}

// Devuelve la aventura reconstruida, o null si los datos son inválidos o de otra versión.
export function deserializar(texto: string, clases: ClassDef[], totalEtapas: number): Aventura | null {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!esObjeto(datos) || (datos.version !== 2 && datos.version !== 3 && datos.version !== 4 && datos.version !== 5 && datos.version !== 6 && datos.version !== 7 && datos.version !== VERSION)) return null;

  const clase = clases.find((c) => c.id === datos.claseId);
  if (!clase) return null;
  if (!esEntero(datos.nivel, 1) || !esEntero(datos.xp, 0) || datos.xp >= xpParaSubir(datos.nivel)) return null;
  if (!esEntero(datos.etapa, 1) || datos.etapa > totalEtapas) return null;
  const secuenciaCruda = datos.version >= 7 && Array.isArray(datos.enemigosExpedicion) ? datos.enemigosExpedicion : [];
  if (secuenciaCruda.some((id) => typeof id !== "string" || id.length === 0)
    || (datos.version >= 7 && datos.expedicionActiva === true && secuenciaCruda.length !== 0 && secuenciaCruda.length !== totalEtapas)) return null;
  if (!esEntero(datos.peleas, 0) || !esEntero(datos.derrotas, 0)) return null;

  const equipo: Partial<Record<Slot, Item>> = {};
  const equipoCrudo = esObjeto(datos.equipo) ? datos.equipo : {};
  for (const slot of SLOTS) {
    if (equipoCrudo[slot] === undefined) continue;
    const item = leerItem(equipoCrudo[slot], slot);
    if (!item) return null;
    equipo[slot] = item;
  }

  const inventarioCrudo = Array.isArray(datos.inventario) ? datos.inventario : [];
  const inventario: Item[] = [];
  for (const entrada of inventarioCrudo) {
    if (!esObjeto(entrada) || !SLOTS.includes(entrada.slot as Slot)) return null;
    const item = leerItem(entrada, entrada.slot as Slot);
    if (!item) return null;
    inventario.push(item);
  }
  const activa = datos.version !== 2 && datos.expedicionActiva === true;
  const salasMercaderCrudas = datos.version === VERSION && Array.isArray(datos.salasMercader) ? datos.salasMercader : [];
  if (datos.version === VERSION && (!Array.isArray(datos.salasMercader) || typeof datos.mercaderUsado !== "boolean")) return null;
  const salasMercader: number[] = [];
  for (const sala of salasMercaderCrudas) {
    if (!esEntero(sala, 1) || sala >= totalEtapas || salasMercader.includes(sala)) return null;
    salasMercader.push(sala);
  }
  if (salasMercader.some((sala, indice) => indice > 0 && sala <= salasMercader[indice - 1])) return null;
  if (activa && datos.version === VERSION && salasMercader.length !== Math.min(2, Math.max(0, totalEtapas - 1))) return null;
  const botinCrudo = activa && Array.isArray(datos.botinEnRiesgo) ? datos.botinEnRiesgo : [];
  const botinEnRiesgo: Item[] = [];
  for (const entrada of botinCrudo) {
    if (!esObjeto(entrada) || !SLOTS.includes(entrada.slot as Slot)) return null;
    const item = leerItem(entrada, entrada.slot as Slot);
    if (!item) return null;
    botinEnRiesgo.push(item);
  }
  const equipoProtegido: Partial<Record<Slot, Item>> = {};
  const protegidoCrudo = activa && (datos.version === 4 || datos.version === 5 || datos.version === 7 || datos.version === VERSION) && esObjeto(datos.equipoProtegido)
    ? datos.equipoProtegido
    : activa ? equipo : {};
  for (const slot of SLOTS) {
    if (protegidoCrudo[slot] === undefined) continue;
    const item = leerItem(protegidoCrudo[slot], slot);
    if (!item) return null;
    equipoProtegido[slot] = item;
  }
  const slotsRiesgoCrudo = activa && (datos.version === 4 || datos.version === 5 || datos.version === 7 || datos.version === VERSION) && Array.isArray(datos.slotsEquipoEnRiesgo)
    ? datos.slotsEquipoEnRiesgo
    : [];
  const slotsEquipoEnRiesgo: Slot[] = [];
  for (const slot of slotsRiesgoCrudo) {
    if (!SLOTS.includes(slot as Slot) || slotsEquipoEnRiesgo.includes(slot as Slot)) return null;
    slotsEquipoEnRiesgo.push(slot as Slot);
  }
  const puntosAsignados = { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 };
  const asignadosCrudos = esObjeto(datos.puntosAsignados) ? datos.puntosAsignados : {};
  for (const stat of STATS) {
    const valor = asignadosCrudos[stat] ?? 0;
    if (!esEntero(valor, 0)) return null;
    puntosAsignados[stat] = valor;
  }
  const oro = datos.oro ?? 0;
  const pociones = datos.pociones ?? 0;
  const puntosDisponibles = datos.puntosDisponibles ?? 0;
  if (!esEntero(oro, 0) || !esEntero(pociones, 0) || !esEntero(puntosDisponibles, 0)) return null;
  const oroEnRiesgo = activa ? datos.oroEnRiesgo : 0;
  const vidaActual = activa ? datos.vidaActual : 0;
  const semillaPelea = activa ? datos.semillaPelea : 0;
  const decisionPendiente = activa && datos.decisionPendiente === true;
  if (activa && (!esEntero(oroEnRiesgo, 0) || typeof vidaActual !== "number" || !Number.isFinite(vidaActual) || vidaActual < 1 || !esEntero(semillaPelea, 0) || typeof datos.decisionPendiente !== "boolean")) return null;

  const av = crearAventura(clase);
  av.heroe.nivel = datos.nivel;
  av.heroe.xp = datos.xp;
  av.heroe.equipo = equipo;
  av.heroe.inventario = inventario;
  av.heroe.oro = oro;
  av.heroe.pociones = pociones;
  av.heroe.puntosDisponibles = puntosDisponibles;
  av.heroe.puntosAsignados = puntosAsignados;
  av.etapa = activa ? datos.etapa as number : 1;
  av.salaDesbloqueada = 1;
  av.peleas = datos.peleas as number;
  av.derrotas = datos.derrotas as number;
  av.expedicionActiva = activa;
  av.decisionPendiente = decisionPendiente;
  av.vidaActual = vidaActual as number;
  av.oroEnRiesgo = oroEnRiesgo as number;
  av.botinEnRiesgo = botinEnRiesgo;
  av.semillaPelea = semillaPelea as number;
  av.enemigosExpedicion = secuenciaCruda as string[];
  const avancesSemilla = Math.max(0, (Number(datos.etapa) || 1) - 1);
  const semillaInicial = ((semillaPelea as number) - Math.imul(avancesSemilla, 0x9e3779b9)) >>> 0;
  av.salasMercader = activa
    ? datos.version === VERSION ? salasMercader : generarSalasMercader(totalEtapas, semillaInicial)
    : [];
  av.mercaderUsado = activa && datos.version === VERSION && datos.mercaderUsado === true;
  av.equipoProtegido = equipoProtegido;
  av.slotsEquipoEnRiesgo = slotsEquipoEnRiesgo;
  return av;
}

// ---------- Acceso al navegador (puede fallar en modo privado: nunca debe romper el juego) ----------
export function guardarPartida(av: Aventura): void {
  try {
    localStorage.setItem(CLAVE, serializar(av));
  } catch {
    /* sin almacenamiento: el juego sigue, solo que sin guardar */
  }
}

export function cargarPartida(clases: ClassDef[], totalEtapas: number): Aventura | null {
  try {
    const texto = localStorage.getItem(CLAVE);
    return texto ? deserializar(texto, clases, totalEtapas) : null;
  } catch {
    return null;
  }
}

export function borrarPartida(): void {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* nada que hacer */
  }
}
