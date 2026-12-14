// Herramienta de balance: se ve agregando #debug a la dirección (ej: localhost:5173/#debug)
import classesJson from "../data/classes.json";
import enemiesJson from "../data/enemies.json";
import type { ClassDef, EnemyDef } from "../core/types";
import { crearEnemigo, crearJugador, crearRng, simularCombate, vidaMaxima } from "../core/combat";
import { continuarExpedicion, crearAventura, iniciarExpedicion, perderExpedicion, protegerBotinConMercader, retirarseExpedicion, siguientePelea } from "../core/aventura";
import { bonosDeEquipo } from "../core/loot";
import { construirReporteNiveles } from "./simulacionesNivel";

const clases = classesJson as unknown as ClassDef[];
const enemigos = (enemiesJson as unknown as EnemyDef[]).slice().sort((a, b) => a.nivel - b.nivel);

const MAX_PELEAS = 2000;
const CAMPANIAS_POR_POLITICA = 100;
const EXPEDICIONES_POR_CAMPANIA = 10;

interface PoliticaExpedicion {
  id: string;
  nombre: string;
  retiradaVidaPct: number | null;
  retiradaTrasSala: number | null;
  usarPocionesBajoPct: number | null;
  usarFogata: boolean;
  usarAlijo: boolean;
}

interface ResultadoPolitica {
  politica: PoliticaExpedicion;
  clase: ClassDef;
  oroAsegurado: number;
  itemsAsegurados: number;
  xpGanada: number;
  muertes: number;
  gastoPociones: number;
  fogatasVistas: number;
  alijosVistos: number;
  expediciones: number;
  valorNeto: number;
}

interface PoliticaSimulada {
  id: string;
  nombre: string;
  retiradaPct: number | null;
  usarPociones: boolean;
  proteccion?: { desdePct: number; hastaPct: number };
}

interface ResultadoExpedicionSimulada {
  politica: PoliticaSimulada;
  clase: ClassDef;
  oroAsegurado: number;
  itemsAsegurados: number;
  xpGanada: number;
  muertes: number;
  valorNeto: number;
  protecciones: number;
  expediciones: number;
  salasAlcanzadas: number[];
  salasSobrevividas: number;
  desgastePorSala: Array<{ totalPct: number; peleas: number }>;
}

const POLITICAS_EXPEDICION: PoliticaExpedicion[] = [
  { id: "avanzar", nombre: "Avanzar siempre · sin pociones", retiradaVidaPct: null, retiradaTrasSala: null, usarPocionesBajoPct: null, usarFogata: true, usarAlijo: true },
  ...[30, 50, 70, 90].map((umbral) => ({
    id: `vida-${umbral}`,
    nombre: `Retirarse con vida ≤ ${umbral}%`,
    retiradaVidaPct: umbral,
    retiradaTrasSala: null,
    usarPocionesBajoPct: null,
    usarFogata: true,
    usarAlijo: true,
  })),
  ...[3, 5, 7, 9].map((sala) => ({
    id: `sala-${sala}`,
    nombre: `Retirarse tras sala ${sala}`,
    retiradaVidaPct: null,
    retiradaTrasSala: sala,
    usarPocionesBajoPct: null,
    usarFogata: true,
    usarAlijo: true,
  })),
  ...[30, 50, 70].map((umbral) => ({
    id: `pocion-${umbral}`,
    nombre: `Retirada vida ≤ 50% · poción ≤ ${umbral}%`,
    retiradaVidaPct: 50,
    retiradaTrasSala: null,
    usarPocionesBajoPct: umbral,
    usarFogata: true,
    usarAlijo: true,
  })),
  { id: "eventos-ninguno", nombre: "Retirada vida ≤ 50% · ignorar eventos", retiradaVidaPct: 50, retiradaTrasSala: null, usarPocionesBajoPct: null, usarFogata: false, usarAlijo: false },
  { id: "evento-fogata", nombre: "Retirada vida ≤ 50% · solo fogata", retiradaVidaPct: 50, retiradaTrasSala: null, usarPocionesBajoPct: null, usarFogata: true, usarAlijo: false },
  { id: "evento-alijo", nombre: "Retirada vida ≤ 50% · solo alijo", retiradaVidaPct: 50, retiradaTrasSala: null, usarPocionesBajoPct: null, usarFogata: false, usarAlijo: true },
];

function valorVenta(item: { nivelItem: number }): number {
  return Math.max(1, item.nivelItem * 4);
}

function semillaExpedicion(campania: number, indiceExpedicion: number): number {
  return (Math.imul(campania + 1, 0x9e3779b1) ^ Math.imul(indiceExpedicion + 1, 0x85ebca77)) >>> 0;
}

function simularPolitica(clase: ClassDef, politica: PoliticaExpedicion): ResultadoPolitica {
  let oroAsegurado = 0;
  let itemsAsegurados = 0;
  let xpGanada = 0;
  let muertes = 0;
  let gastoPociones = 0;
  let fogatasVistas = 0;
  let alijosVistos = 0;
  let valorNetoItems = 0;
  const totalExpediciones = CAMPANIAS_POR_POLITICA * EXPEDICIONES_POR_CAMPANIA;

  for (let campania = 0; campania < CAMPANIAS_POR_POLITICA; campania++) {
    const av = crearAventura(clase);
    for (let indice = 0; indice < EXPEDICIONES_POR_CAMPANIA; indice++) {
      if (politica.usarPocionesBajoPct !== null) {
        while (av.heroe.oro >= 35 && av.heroe.pociones < 3) {
          av.heroe.oro -= 35;
          av.heroe.pociones++;
          gastoPociones += 35;
        }
      }

      const semilla = semillaExpedicion(campania, indice);
      iniciarExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)), enemigos, semilla);
      let expedicionTerminada = false;

      while (av.expedicionActiva && !expedicionTerminada && av.peleas < MAX_PELEAS) {
        const resultado = siguientePelea(av, enemigos, crearRng(av.semillaPelea));
        xpGanada += resultado.xpGanada;

        if (resultado.murio) {
          muertes++;
          perderExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)));
          expedicionTerminada = true;
          continue;
        }

        if (!politica.usarFogata && av.etapa === 3) av.vidaActual = resultado.combate.vidaRestanteJugador;
        if (!politica.usarAlijo && av.etapa === 6) av.oroEnRiesgo -= 20 + resultado.enemigo.nivel * 4;
        if (av.etapa === 3) fogatasVistas++;
        if (av.etapa === 6) alijosVistos++;

        const maxVida = vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
        if (politica.usarPocionesBajoPct !== null) {
          while (av.heroe.pociones > 0 && av.vidaActual / maxVida <= politica.usarPocionesBajoPct / 100) {
            const vidaAnterior = av.vidaActual;
            av.vidaActual = Math.min(maxVida, av.vidaActual + Math.ceil(maxVida * 0.35));
            if (av.vidaActual === vidaAnterior) break;
            av.heroe.pociones--;
          }
        }

        const vidaPct = (av.vidaActual / maxVida) * 100;
        const debeRetirarse = (politica.retiradaVidaPct !== null && vidaPct <= politica.retiradaVidaPct)
          || (politica.retiradaTrasSala !== null && av.etapa >= politica.retiradaTrasSala);
        if (debeRetirarse || av.etapa >= enemigos.length) {
          const valorBotin = av.botinEnRiesgo.reduce((total, item) => total + valorVenta(item), 0);
          const itemsEquipadosEnRiesgo = av.slotsEquipoEnRiesgo
            .map((slot) => av.heroe.equipo[slot])
            .filter((item) => item !== undefined);
          const valorEquipoEnRiesgo = itemsEquipadosEnRiesgo.reduce((total, item) => total + valorVenta(item), 0);
          const asegurado = retirarseExpedicion(av, maxVida);
          oroAsegurado += asegurado.oroAsegurado;
          itemsAsegurados += asegurado.objetosAsegurados;
          // Los objetos valen su precio de venta; el equipo protegido ya era del héroe antes de esta expedición.
          valorNetoItems += valorBotin + valorEquipoEnRiesgo;
          expedicionTerminada = true;
        } else {
          continuarExpedicion(av, maxVida);
        }
      }
    }
  }

  const valorNeto = oroAsegurado + valorNetoItems - gastoPociones;
  return {
    politica,
    clase,
    oroAsegurado: oroAsegurado / totalExpediciones,
    itemsAsegurados: itemsAsegurados / totalExpediciones,
    xpGanada: xpGanada / totalExpediciones,
    muertes: muertes / totalExpediciones,
    gastoPociones: gastoPociones / totalExpediciones,
    fogatasVistas: fogatasVistas / totalExpediciones,
    alijosVistos: alijosVistos / totalExpediciones,
    expediciones: totalExpediciones,
    valorNeto: valorNeto / totalExpediciones,
  };
}

function simularExpediciones(clase: ClassDef, politica: PoliticaSimulada): ResultadoExpedicionSimulada {
  let oroAsegurado = 0;
  let valorItemsAsegurados = 0;
  let itemsAsegurados = 0;
  let xpGanada = 0;
  let muertes = 0;
  let gastoPociones = 0;
  let protecciones = 0;
  let salasSobrevividas = 0;
  const salasAlcanzadas: number[] = [];
  const desgastePorSala = Array.from({ length: enemigos.length }, () => ({ totalPct: 0, peleas: 0 }));
  const totalExpediciones = CAMPANIAS_POR_POLITICA * EXPEDICIONES_POR_CAMPANIA;

  for (let campania = 0; campania < CAMPANIAS_POR_POLITICA; campania++) {
    const av = crearAventura(clase);
    for (let indice = 0; indice < EXPEDICIONES_POR_CAMPANIA; indice++) {
      if (politica.usarPociones) {
        while (av.heroe.oro >= 35 && av.heroe.pociones < 3) {
          av.heroe.oro -= 35;
          av.heroe.pociones++;
          gastoPociones += 35;
        }
      }
      iniciarExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)), enemigos, semillaExpedicion(campania, indice));
      let expedicionTerminada = false;
      let ultimaSalaAlcanzada = 0;
      let salasGanadas = 0;
      let objetoProtegido: (typeof av.botinEnRiesgo)[number] | null = null;

      while (av.expedicionActiva && !expedicionTerminada && av.peleas < MAX_PELEAS) {
        const resultado = siguientePelea(av, enemigos, crearRng(av.semillaPelea));
        const numeroSala = av.etapa;
        ultimaSalaAlcanzada = numeroSala;
        xpGanada += resultado.xpGanada;
        const desgaste = desgastePorSala[numeroSala - 1];
        desgaste.totalPct += Math.max(0, (resultado.combate.vidaInicialJugador - resultado.combate.vidaRestanteJugador) / resultado.combate.vidaMaxJugador * 100);
        desgaste.peleas++;

        if (resultado.murio) {
          muertes++;
          perderExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)));
          if (objetoProtegido) {
            itemsAsegurados++;
            valorItemsAsegurados += valorVenta(objetoProtegido);
          }
          expedicionTerminada = true;
          continue;
        }

        salasGanadas++;
        const maxVida = vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
        if (politica.usarPociones && av.heroe.pociones > 0 && av.vidaActual / maxVida < 0.4) {
          av.vidaActual = Math.min(maxVida, av.vidaActual + Math.ceil(maxVida * 0.35));
          av.heroe.pociones--;
        }

        const vidaPct = av.vidaActual / maxVida * 100;
        const debeRetirarse = politica.retiradaPct !== null && vidaPct < politica.retiradaPct;
        if (!debeRetirarse && numeroSala < enemigos.length && politica.proteccion
          && vidaPct >= politica.proteccion.desdePct && vidaPct <= politica.proteccion.hastaPct
          && !av.mercaderUsado && av.salasMercader.includes(numeroSala) && av.botinEnRiesgo.length > 0) {
          const indiceMejor = av.botinEnRiesgo.reduce((mejor, item, actual, lista) =>
            valorVenta(item) > valorVenta(lista[mejor]) ? actual : mejor, 0);
          const compra = protegerBotinConMercader(av, indiceMejor);
          if (compra) {
            objetoProtegido = compra.item;
            protecciones++;
          }
        }

        if (debeRetirarse || numeroSala >= enemigos.length) {
          const valorBotin = av.botinEnRiesgo.reduce((total, item) => total + valorVenta(item), 0);
          const itemsEquipoEnRiesgo = av.slotsEquipoEnRiesgo
            .map((slot) => av.heroe.equipo[slot])
            .filter((item) => item !== undefined);
          const valorEquipo = itemsEquipoEnRiesgo.reduce((total, item) => total + valorVenta(item), 0);
          const asegurado = retirarseExpedicion(av, maxVida);
          oroAsegurado += asegurado.oroAsegurado;
          itemsAsegurados += asegurado.objetosAsegurados + (objetoProtegido ? 1 : 0);
          valorItemsAsegurados += valorBotin + valorEquipo + (objetoProtegido ? valorVenta(objetoProtegido) : 0);
          expedicionTerminada = true;
        } else {
          continuarExpedicion(av, maxVida);
        }
      }

      salasAlcanzadas.push(ultimaSalaAlcanzada);
      salasSobrevividas += salasGanadas;
    }
  }

  return {
    politica,
    clase,
    oroAsegurado: oroAsegurado / totalExpediciones,
    itemsAsegurados: itemsAsegurados / totalExpediciones,
    xpGanada: xpGanada / totalExpediciones,
    muertes: muertes / totalExpediciones,
    valorNeto: (oroAsegurado + valorItemsAsegurados - gastoPociones) / totalExpediciones,
    protecciones: protecciones / totalExpediciones,
    expediciones: totalExpediciones,
    salasAlcanzadas,
    salasSobrevividas: salasSobrevividas / totalExpediciones,
    desgastePorSala,
  };
}

function simulacionesBarridoRetirada(): ResultadoExpedicionSimulada[] {
  return clases.flatMap((clase) => [20, 30, 40, 50, 60, 70].flatMap((umbral) => [false, true].map((usarPociones) =>
    simularExpediciones(clase, {
      id: `retirada-${umbral}-${usarPociones ? "pociones" : "sin-pociones"}`,
      nombre: `Retirarse bajo ${umbral}%${usarPociones ? " con poción bajo 40%" : " sin pociones"}`,
      retiradaPct: umbral,
      usarPociones,
    }),
  )));
}

function construirReporteBarridoRetirada(resultados: ResultadoExpedicionSimulada[]): string[] {
  const filas = [
    "",
    `=== BARRIDO DE RETIRADA (${CAMPANIAS_POR_POLITICA} campañas × ${EXPEDICIONES_POR_CAMPANIA} expediciones; mismas semillas) ===`,
    "Retirada cuando vida < umbral. Con pociones: compra hasta 3 si hay oro y usa una sola al quedar bajo 40% después de una victoria. Sala alcanzada incluye la sala del combate perdido.",
    "Clase".padEnd(10) + "Umbral".padStart(8) + "Muertes sin/con".padStart(18) + "Neto sin/con".padStart(18) + "Sala media sin/con".padStart(21),
  ];
  for (const clase of clases) {
    for (const umbral of [20, 30, 40, 50, 60, 70]) {
      const sinPocion = resultados.find((r) => r.clase.id === clase.id && r.politica.id === `retirada-${umbral}-sin-pociones`)!;
      const conPocion = resultados.find((r) => r.clase.id === clase.id && r.politica.id === `retirada-${umbral}-pociones`)!;
      const salaMedia = (r: ResultadoExpedicionSimulada) => r.salasAlcanzadas.reduce((sum, sala) => sum + sala, 0) / r.salasAlcanzadas.length;
      filas.push(
        clase.nombre.padEnd(10) + `${umbral}%`.padStart(8)
          + `${(sinPocion.muertes * 100).toFixed(1)}/${(conPocion.muertes * 100).toFixed(1)}%`.padStart(18)
          + `${sinPocion.valorNeto.toFixed(1)}/${conPocion.valorNeto.toFixed(1)}`.padStart(18)
          + `${salaMedia(sinPocion).toFixed(1)}/${salaMedia(conPocion).toFixed(1)}`.padStart(21),
      );
    }
  }

  filas.push("", "=== MEJOR POLÍTICA DE RETIRADA POR CLASE ===");
  for (const clase of clases) {
    const opciones = resultados.filter((r) => r.clase.id === clase.id);
    const mejor = opciones.reduce((a, b) => b.valorNeto > a.valorNeto ? b : a);
    filas.push(`Mejor retirada: ${clase.nombre} | ${mejor.politica.nombre} | valor neto medio: ${mejor.valorNeto.toFixed(1)} oro`);
  }
  return filas;
}

function construirReporteMercaderRP(): string[] {
  const filas = [
    "",
    `=== MERCADER POR VENTANA DE VIDA (${CAMPANIAS_POR_POLITICA} campañas × ${EXPEDICIONES_POR_CAMPANIA} expediciones; pares con las mismas semillas) ===`,
    "En ambas políticas se compran hasta 3 pociones y se usa una al bajar de 40%. Se retira con vida < R; si sigue y la vida está entre R y P (incluidos), intenta proteger el objeto de mayor venta en una sala con mercader y oro suficiente.",
    "Clase".padEnd(10) + "R/P".padStart(8) + "Muertes nunca/prot.".padStart(21) + "Neto nunca/prot.".padStart(20) + "Delta neto".padStart(12) + "Protecciones/exp.".padStart(19),
  ];
  for (const clase of clases) {
    for (const retirada of [20, 30, 40]) {
      for (const hasta of [retirada + 10, retirada + 20]) {
        const base = simularExpediciones(clase, {
          id: `mercader-base-${retirada}-${hasta}`,
          nombre: `No proteger; retirada < ${retirada}%`,
          retiradaPct: retirada,
          usarPociones: true,
        });
        const protegida = simularExpediciones(clase, {
          id: `mercader-${retirada}-${hasta}`,
          nombre: `Proteger en ${retirada}-${hasta}%`,
          retiradaPct: retirada,
          usarPociones: true,
          proteccion: { desdePct: retirada, hastaPct: hasta },
        });
        filas.push(
          clase.nombre.padEnd(10) + `${retirada}/${hasta}%`.padStart(8)
            + `${(base.muertes * 100).toFixed(1)}/${(protegida.muertes * 100).toFixed(1)}%`.padStart(21)
            + `${base.valorNeto.toFixed(1)}/${protegida.valorNeto.toFixed(1)}`.padStart(20)
            + `${(protegida.valorNeto - base.valorNeto).toFixed(1)}`.padStart(12)
            + protegida.protecciones.toFixed(2).padStart(19),
        );
      }
    }
  }
  return filas;
}

function construirReporteDesgaste(resultados: ResultadoExpedicionSimulada[]): string[] {
  const filas = [
    "",
    "=== DESGASTE Y SALAS SOBREVIVIDAS CON LA MEJOR RETIRADA POR CLASE ===",
    "Desgaste = vida perdida durante el combate / vida máxima, promediada por pelea en cada sala. Sala alcanzada es la última sala intentada; mediana y p90 usan expediciones completas.",
    "Clase".padEnd(10) + "Mejor política".padEnd(42) + "Pérdida media".padStart(14) + "Sala mediana".padStart(14) + "Sala p90".padStart(10) + "Salas ganadas/exp.".padStart(19),
  ];
  const mejores: ResultadoExpedicionSimulada[] = [];
  for (const clase of clases) {
    const opciones = resultados.filter((r) => r.clase.id === clase.id);
    const mejor = opciones.reduce((a, b) => b.valorNeto > a.valorNeto ? b : a);
    mejores.push(mejor);
    const salas = [...mejor.salasAlcanzadas].sort((a, b) => a - b);
    const mediana = salas.length % 2 === 0
      ? (salas[salas.length / 2 - 1] + salas[salas.length / 2]) / 2
      : salas[Math.floor(salas.length / 2)];
    const p90 = salas[Math.ceil(salas.length * 0.9) - 1];
    const peleas = mejor.desgastePorSala.reduce((sum, sala) => sum + sala.peleas, 0);
    const perdida = mejor.desgastePorSala.reduce((sum, sala) => sum + sala.totalPct, 0) / Math.max(1, peleas);
    filas.push(`${clase.nombre.padEnd(10)}${mejor.politica.nombre.padEnd(42)}${`${perdida.toFixed(1)}%`.padStart(14)}${mediana.toFixed(1).padStart(14)}${p90.toFixed(1).padStart(10)}${mejor.salasSobrevividas.toFixed(2).padStart(19)}`);
  }

  filas.push("", "Desgaste medio por sala con esa misma política (% de vida máxima perdido en cada combate):");
  filas.push("Clase".padEnd(10) + enemigos.map((enemigo) => `Sala ${enemigo.nivel}`.padStart(9)).join(""));
  for (const mejor of mejores) {
    filas.push(mejor.clase.nombre.padEnd(10) + mejor.desgastePorSala.map((sala) => `${sala.peleas ? `${(sala.totalPct / sala.peleas).toFixed(1)}%` : "—"}`.padStart(9)).join(""));
  }
  return filas;
}

function construirReportePoliticas(): string[] {
  const resultados = clases.flatMap((clase) => POLITICAS_EXPEDICION.map((politica) => simularPolitica(clase, politica)));
  const filas = [
    "",
    `=== POLÍTICAS DE EXPEDICIÓN (${CAMPANIAS_POR_POLITICA} campañas × ${EXPEDICIONES_POR_CAMPANIA} expediciones; mismas semillas para todas) ===`,
    "Métrica por expedición: oro asegurado bruto; objetos asegurados; XP ganado; muertes sobre expediciones; gasto en pociones; % de expediciones que vencen en sala 3/6; valor neto = oro + precio de venta de objetos asegurados − gasto en pociones.",
    "Las políticas de pociones reponen hasta 3 en el campamento si pueden pagarlas y las usan antes de evaluar la retirada; pociones y eventos se comparan con una retirada base al 50% de vida.",
    "Clase".padEnd(10) + "Política".padEnd(44) + "Oro".padStart(9) + "Objetos".padStart(10) + "XP".padStart(10) + "Muertes".padStart(10) + "Pociones".padStart(10) + "Fogata".padStart(9) + "Alijo".padStart(8) + "Valor neto".padStart(13),
  ];

  for (const clase of clases) {
    for (const resultado of resultados.filter((fila) => fila.clase.id === clase.id)) {
      filas.push(
        clase.nombre.padEnd(10)
          + resultado.politica.nombre.padEnd(44)
          + resultado.oroAsegurado.toFixed(1).padStart(9)
          + resultado.itemsAsegurados.toFixed(2).padStart(10)
          + resultado.xpGanada.toFixed(1).padStart(10)
          + `${(resultado.muertes * 100).toFixed(1)}%`.padStart(10)
          + resultado.gastoPociones.toFixed(1).padStart(10)
          + `${(resultado.fogatasVistas * 100).toFixed(1)}%`.padStart(9)
          + `${(resultado.alijosVistos * 100).toFixed(1)}%`.padStart(8)
          + resultado.valorNeto.toFixed(1).padStart(13),
      );
    }
  }

  const metricas: Array<{ nombre: string; valor: (fila: ResultadoPolitica) => number; menorEsMejor?: boolean }> = [
    { nombre: "oro", valor: (fila) => fila.oroAsegurado },
    { nombre: "objetos", valor: (fila) => fila.itemsAsegurados },
    { nombre: "XP", valor: (fila) => fila.xpGanada },
    { nombre: "supervivencia", valor: (fila) => fila.muertes, menorEsMejor: true },
    { nombre: "valor neto", valor: (fila) => fila.valorNeto },
  ];
  const politicasLideresGlobales = new Set(POLITICAS_EXPEDICION.map((politica) => politica.id));
  filas.push("", "Líderes por clase y métrica (sirve para ver los intercambios entre estrategias):");
  for (const clase of clases) {
    const deClase = resultados.filter((fila) => fila.clase.id === clase.id);
    const lideresTexto: string[] = [];
    for (const metrica of metricas) {
      const valores = deClase.map(metrica.valor);
      const mejor = metrica.menorEsMejor ? Math.min(...valores) : Math.max(...valores);
      const lideres = deClase.filter((fila) => Math.abs(metrica.valor(fila) - mejor) < 1e-9);
      for (const politica of POLITICAS_EXPEDICION) {
        if (!lideres.some((fila) => fila.politica.id === politica.id)) politicasLideresGlobales.delete(politica.id);
      }
      lideresTexto.push(`${metrica.nombre}: ${lideres.map((fila) => fila.politica.nombre).join(" / ")}`);
    }
    filas.push(`${clase.nombre}: ${lideresTexto.join(" · ")}`);
  }

  filas.push(
    "",
    politicasLideresGlobales.size > 0
      ? `Posible dominancia global (líder en las cinco métricas para todas las clases): ${POLITICAS_EXPEDICION.filter((politica) => politicasLideresGlobales.has(politica.id)).map((politica) => politica.nombre).join(" / ")}`
      : "No hay una misma política que lidere las cinco métricas en todas las clases; revisa los líderes por métrica para ver los intercambios.",
  );
  return filas;
}

export function construirReporte(): string {
  const lineas: string[] = [];

  // 1) Tabla de balance: % de victorias (jugador con el mismo nivel que el enemigo, sin equipo)
  const SIMULACIONES = 500;
  lineas.push(`=== BALANCE (% victorias, ${SIMULACIONES} peleas c/u, sin equipo) ===`);
  lineas.push("Enemigo".padEnd(24) + clases.map((c) => c.nombre.padEnd(10)).join(""));
  for (const enemigo of enemigos) {
    let fila = `${enemigo.nombre} (nv${enemigo.nivel})`.padEnd(24);
    for (const clase of clases) {
      let victorias = 0;
      for (let i = 0; i < SIMULACIONES; i++) {
        const r = simularCombate(crearJugador(clase, enemigo.nivel), crearEnemigo(enemigo), crearRng(i + 1));
        if (r.ganador === "jugador") victorias++;
      }
      fila += `${Math.round((victorias / SIMULACIONES) * 100)}%`.padEnd(10);
    }
    lineas.push(fila);
  }

  // 2) Resumen de aventuras completas (con loot)
  const AVENTURAS = 200;
  lineas.push("", `=== AVENTURAS (${AVENTURAS} por clase, con loot) ===`);
  lineas.push("Clase".padEnd(10) + "Peleas".padEnd(9) + "Derrotas".padEnd(10) + "Nivel final");
  for (const clase of clases) {
    let peleas = 0;
    let derrotas = 0;
    let nivel = 0;
    for (let i = 1; i <= AVENTURAS; i++) {
      const av = crearAventura(clase);
      const rng = crearRng(i * 101);
      const maxVida = () => vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
      iniciarExpedicion(av, maxVida(), enemigos, i * 101);
      while (av.expedicionActiva && av.peleas < MAX_PELEAS) {
        const resultado = siguientePelea(av, enemigos, rng);
        if (resultado.murio) perderExpedicion(av, maxVida());
        else if (av.etapa >= enemigos.length) retirarseExpedicion(av, maxVida());
        else continuarExpedicion(av, maxVida());
      }
      peleas += av.peleas;
      derrotas += av.derrotas;
      nivel += av.heroe.nivel;
    }
    lineas.push(
      clase.nombre.padEnd(10) +
        (peleas / AVENTURAS).toFixed(1).padEnd(9) +
        (derrotas / AVENTURAS).toFixed(1).padEnd(10) +
        (nivel / AVENTURAS).toFixed(1),
    );
  }

  const barridoRetirada = simulacionesBarridoRetirada();
  lineas.push(
    ...construirReportePoliticas(),
    ...construirReporteBarridoRetirada(barridoRetirada),
    ...construirReporteMercaderRP(),
    ...construirReporteDesgaste(barridoRetirada),
    ...construirReporteNiveles().split("\n"),
  );
  return lineas.join("\n");
}
