import { describe, expect, it } from "vitest";
import clasesJson from "../../src/data/classes.json";
import enemigosJson from "../../src/data/enemies.json";
import { crearAventura, generarSecuenciaEnemigos, iniciarExpedicion, perderExpedicion, retirarseExpedicion } from "../../src/core/aventura";
import { crearEnemigo, crearJugador, crearRng, simularCombate, vidaMaxima } from "../../src/core/combat";
import { deserializar, serializar } from "../../src/core/guardado";
import type { ClassDef, EnemyDef, Item, Stats } from "../../src/core/types";
import { construirReporte } from "../../src/dev/reporte";

const clases = clasesJson as unknown as ClassDef[];
const enemigos = (enemigosJson as unknown as EnemyDef[]).slice().sort((a, b) => a.nivel - b.nivel);
const statsCero: Stats = { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 };

function crearItem(slot: Item["slot"], nombre: string): Item {
  return {
    nombre,
    slot,
    rareza: "raro",
    nivelItem: 3,
    bonos: { fuerza: 2, destreza: 1, inteligencia: 0, vitalidad: 3, suerte: 1 },
  };
}

function crearAventuraActiva(semilla = 24680) {
  const clase = clases.find((def) => def.id === "guerrero")!;
  const av = crearAventura(clase);
  iniciarExpedicion(av, vidaMaxima(crearJugador(clase, 1)), enemigos, semilla);
  return av;
}

describe("determinismo", () => {
  it("la misma semilla produce el mismo resultado de combate", () => {
    const clase = clases.find((def) => def.id === "arquero")!;
    const enemigo = enemigos.find((def) => def.id === "orco")!;
    const jugador = crearJugador(clase, enemigo.nivel);

    const primero = simularCombate(jugador, crearEnemigo(enemigo), crearRng(987654));
    const segundo = simularCombate(jugador, crearEnemigo(enemigo), crearRng(987654));

    expect(segundo).toEqual(primero);
  });

  it("la misma semilla genera la misma secuencia en dos expediciones", () => {
    const primera = crearAventuraActiva(13579);
    const segunda = crearAventuraActiva(13579);

    expect(segunda.enemigosExpedicion).toEqual(primera.enemigosExpedicion);
    expect(primera.enemigosExpedicion).toHaveLength(enemigos.length);
    expect(generarSecuenciaEnemigos(enemigos, 13579)).toEqual(primera.enemigosExpedicion);
  });
});

describe("guardado", () => {
  it("serializar y deserializar conserva todos los datos de la partida", () => {
    const av = crearAventuraActiva(314159);
    const arma = crearItem("arma", "Espada de prueba");
    const amuleto = crearItem("accesorio", "Amuleto de prueba");
    const botin = crearItem("casco", "Casco en riesgo");

    av.heroe.nivel = 4;
    av.heroe.xp = 17;
    av.heroe.equipo = { arma };
    av.heroe.inventario = [amuleto];
    av.heroe.oro = 83;
    av.heroe.pociones = 2;
    av.heroe.puntosDisponibles = 5;
    av.heroe.puntosAsignados = { fuerza: 2, destreza: 1, inteligencia: 0, vitalidad: 2, suerte: 1 };
    av.etapa = 4;
    av.decisionPendiente = true;
    av.vidaActual = 91;
    av.oroEnRiesgo = 47;
    av.botinEnRiesgo = [botin];
    av.semillaPelea = 112233;
    av.equipoProtegido = { arma };
    av.slotsEquipoEnRiesgo = ["casco"];
    av.peleas = 8;
    av.derrotas = 2;

    const guardada = serializar(av);
    const cargada = deserializar(guardada, clases, enemigos.length);

    expect(cargada).not.toBeNull();
    expect(JSON.parse(serializar(cargada!))).toEqual(JSON.parse(guardada));
  });

  it.each([
    ["nivel negativo", (datos: Record<string, unknown>) => { datos.nivel = -1; }],
    ["clase inexistente", (datos: Record<string, unknown>) => { datos.claseId = "hechicero_inexistente"; }],
    ["ítem inválido", (datos: Record<string, unknown>) => {
      datos.inventario = [{ ...crearItem("arma", "Objeto manipulado"), bonos: { ...statsCero, fuerza: -1 } }];
    }],
    ["versión desconocida", (datos: Record<string, unknown>) => { datos.version = 999; }],
  ])("rechaza datos manipulados: %s", (_caso, manipular) => {
    const datos = JSON.parse(serializar(crearAventuraActiva())) as Record<string, unknown>;
    manipular(datos);

    expect(deserializar(JSON.stringify(datos), clases, enemigos.length)).toBeNull();
  });

  it("migra una partida activa de la versión 6 y la deja continuar sin cambiar su sala", () => {
    const av = crearAventuraActiva(7654321);
    av.etapa = 3;
    av.decisionPendiente = true;
    av.vidaActual = 120;
    av.oroEnRiesgo = 29;
    av.heroe.oro = 11;
    const datos = JSON.parse(serializar(av)) as Record<string, unknown>;
    datos.version = 6;
    delete datos.enemigosExpedicion;

    const migrada = deserializar(JSON.stringify(datos), clases, enemigos.length);

    expect(migrada).not.toBeNull();
    expect(migrada?.expedicionActiva).toBe(true);
    expect(migrada?.etapa).toBe(3);
    expect(migrada?.vidaActual).toBe(120);
    expect(migrada?.oroEnRiesgo).toBe(29);
    expect(migrada?.heroe.oro).toBe(11);
    expect(migrada?.enemigosExpedicion).toEqual([]);
  });
});

describe("reglas de expedición", () => {
  it("al retirarse asegura el botín y el oro", () => {
    const av = crearAventuraActiva();
    const botin = crearItem("casco", "Casco encontrado");
    av.heroe.oro = 20;
    av.oroEnRiesgo = 35;
    av.botinEnRiesgo = [botin];

    const resultado = retirarseExpedicion(av, 150);

    expect(resultado).toEqual({ objetosAsegurados: 1, oroAsegurado: 35 });
    expect(av.heroe.inventario).toContainEqual(botin);
    expect(av.heroe.oro).toBe(55);
    expect(av.expedicionActiva).toBe(false);
    expect(av.oroEnRiesgo).toBe(0);
    expect(av.botinEnRiesgo).toEqual([]);
  });

  it("al morir pierde botín y oro de riesgo, conserva XP y restaura el equipo protegido", () => {
    const av = crearAventuraActiva();
    const equipoAsegurado = crearItem("arma", "Espada protegida");
    const equipoEnRiesgo = crearItem("arma", "Hacha en riesgo");
    const botin = crearItem("casco", "Casco en riesgo");
    av.heroe.xp = 19;
    av.heroe.oro = 42;
    av.heroe.equipo = { arma: equipoEnRiesgo };
    av.equipoProtegido = { arma: equipoAsegurado };
    av.slotsEquipoEnRiesgo = ["arma"];
    av.botinEnRiesgo = [botin];
    av.oroEnRiesgo = 61;
    const xpAntes = av.heroe.xp;

    const resultado = perderExpedicion(av, 160);

    expect(resultado).toEqual({ objetosAsegurados: 2, oroAsegurado: 61 });
    expect(av.heroe.xp).toBe(xpAntes);
    expect(av.heroe.oro).toBe(42);
    expect(av.heroe.equipo).toEqual({ arma: equipoAsegurado });
    expect(av.heroe.inventario).not.toContainEqual(botin);
    expect(av.heroe.equipo.arma).not.toEqual(equipoEnRiesgo);
    expect(av.oroEnRiesgo).toBe(0);
    expect(av.botinEnRiesgo).toEqual([]);
  });
});

describe("regresión de balance", () => {
  it("el reporte es repetible y ninguna combinación clase/enemigo da 0% o 100%", () => {
    const primerReporte = construirReporte();
    const segundoReporte = construirReporte();
    const tablaBalance = primerReporte.split("\n\n===")[0];

    expect(segundoReporte).toBe(primerReporte);
    expect(tablaBalance).not.toMatch(/\b(?:0|100)%/);
  }, 30_000);
});
