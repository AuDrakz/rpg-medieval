import type { ClassDef, Item, Rareza, Slot, StatName } from "./types";
import { crearAventura } from "./aventura";
import type { Aventura } from "./aventura";
import { SLOTS } from "./loot";
import { xpParaSubir } from "./progression";

const CLAVE = "aventura-medieval:partida";
const VERSION = 1;

const STATS: StatName[] = ["fuerza", "destreza", "inteligencia", "vitalidad", "suerte"];
const RAREZAS: Rareza[] = ["comun", "poco_comun", "raro", "epico", "legendario"];

// Lo que se guarda en el navegador (solo datos, sin funciones)
interface Partida {
  version: number;
  claseId: string;
  nivel: number;
  xp: number;
  equipo: Partial<Record<Slot, Item>>;
  etapa: number;
  victoriasEnEtapa: number;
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
    etapa: av.etapa,
    victoriasEnEtapa: av.victoriasEnEtapa,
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
  if (!esObjeto(datos) || datos.version !== VERSION) return null;

  const clase = clases.find((c) => c.id === datos.claseId);
  if (!clase) return null;
  if (!esEntero(datos.nivel, 1) || !esEntero(datos.xp, 0) || datos.xp >= xpParaSubir(datos.nivel)) return null;
  if (!esEntero(datos.etapa, 1) || datos.etapa > totalEtapas) return null;
  if (!esEntero(datos.victoriasEnEtapa, 0) || !esEntero(datos.peleas, 0) || !esEntero(datos.derrotas, 0)) return null;

  const equipo: Partial<Record<Slot, Item>> = {};
  const equipoCrudo = esObjeto(datos.equipo) ? datos.equipo : {};
  for (const slot of SLOTS) {
    if (equipoCrudo[slot] === undefined) continue;
    const item = leerItem(equipoCrudo[slot], slot);
    if (!item) return null;
    equipo[slot] = item;
  }

  const av = crearAventura(clase);
  av.heroe.nivel = datos.nivel;
  av.heroe.xp = datos.xp;
  av.heroe.equipo = equipo;
  av.etapa = datos.etapa;
  av.victoriasEnEtapa = datos.victoriasEnEtapa;
  av.peleas = datos.peleas;
  av.derrotas = datos.derrotas;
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