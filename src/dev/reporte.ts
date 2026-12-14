// Herramienta de balance: se ve agregando #debug a la dirección (ej: localhost:5173/#debug)
import classesJson from "../data/classes.json";
import enemiesJson from "../data/enemies.json";
import type { ClassDef, EnemyDef } from "../core/types";
import { crearEnemigo, crearJugador, crearRng, simularCombate, vidaMaxima } from "../core/combat";
import { continuarExpedicion, crearAventura, iniciarExpedicion, perderExpedicion, protegerBotinConMercader, retirarseExpedicion, siguientePelea } from "../core/aventura";
import { bonosDeEquipo } from "../core/loot";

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

interface ResultadoPoliticaMercader {
  nombre: string;
  clase: ClassDef;
  oroAsegurado: number;
  itemsAsegurados: number;
  xpGanada: number;
  muertes: number;
  valorNeto: number;
  protecciones: number;
  expediciones: number;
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

function simularPoliticaMercader(clase: ClassDef, politica: "nunca" | "siempre" | "seguir"): ResultadoPoliticaMercader {
  let oroAsegurado = 0;
  let itemsAsegurados = 0;
  let xpGanada = 0;
  let muertes = 0;
  let valorNetoItems = 0;
  let protecciones = 0;
  const totalExpediciones = CAMPANIAS_POR_POLITICA * EXPEDICIONES_POR_CAMPANIA;

  for (let campania = 0; campania < CAMPANIAS_POR_POLITICA; campania++) {
    const av = crearAventura(clase);
    for (let indice = 0; indice < EXPEDICIONES_POR_CAMPANIA; indice++) {
      const semilla = semillaExpedicion(campania, indice);
      iniciarExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)), enemigos, semilla);
      let objetoProtegido: (typeof av.botinEnRiesgo)[number] | null = null;
      let expedicionTerminada = false;

      while (av.expedicionActiva && !expedicionTerminada && av.peleas < MAX_PELEAS) {
        const resultado = siguientePelea(av, enemigos, crearRng(av.semillaPelea));
        xpGanada += resultado.xpGanada;
        if (resultado.murio) {
          muertes++;
          perderExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)));
          if (objetoProtegido) {
            itemsAsegurados++;
            valorNetoItems += valorVenta(objetoProtegido);
          }
          expedicionTerminada = true;
          continue;
        }

        const maxVida = vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
        const debeRetirarse = av.vidaActual / maxVida <= 0.5 || av.etapa >= enemigos.length;
        const debeProteger = politica === "siempre" || (politica === "seguir" && !debeRetirarse);
        if (debeProteger && !av.mercaderUsado && av.salasMercader.includes(av.etapa) && av.botinEnRiesgo.length > 0) {
          const indiceMejor = av.botinEnRiesgo.reduce((mejor, item, actual, lista) =>
            valorVenta(item) > valorVenta(lista[mejor]) ? actual : mejor, 0);
          const compra = protegerBotinConMercader(av, indiceMejor);
          if (compra) {
            objetoProtegido = compra.item;
            protecciones++;
          }
        }

        if (debeRetirarse) {
          const valorBotin = av.botinEnRiesgo.reduce((total, item) => total + valorVenta(item), 0);
          const itemsEquipadosEnRiesgo = av.slotsEquipoEnRiesgo
            .map((slot) => av.heroe.equipo[slot])
            .filter((item) => item !== undefined);
          const valorEquipoEnRiesgo = itemsEquipadosEnRiesgo.reduce((total, item) => total + valorVenta(item), 0);
          const asegurado = retirarseExpedicion(av, maxVida);
          oroAsegurado += asegurado.oroAsegurado;
          itemsAsegurados += asegurado.objetosAsegurados + (objetoProtegido ? 1 : 0);
          valorNetoItems += valorBotin + valorEquipoEnRiesgo + (objetoProtegido ? valorVenta(objetoProtegido) : 0);
          expedicionTerminada = true;
        } else {
          continuarExpedicion(av, maxVida);
        }
      }
    }
  }

  return {
    nombre: politica === "nunca" ? "Nunca proteger"
      : politica === "siempre" ? "Proteger siempre el más valioso si hay oro"
      : "Proteger solo si seguirá avanzando",
    clase,
    oroAsegurado: oroAsegurado / totalExpediciones,
    itemsAsegurados: itemsAsegurados / totalExpediciones,
    xpGanada: xpGanada / totalExpediciones,
    muertes: muertes / totalExpediciones,
    valorNeto: (oroAsegurado + valorNetoItems) / totalExpediciones,
    protecciones: protecciones / totalExpediciones,
    expediciones: totalExpediciones,
  };
}

function construirReporteMercader(): string[] {
  const politicas = ["nunca", "siempre", "seguir"] as const;
  const resultados = clases.flatMap((clase) => politicas.map((politica) => simularPoliticaMercader(clase, politica)));
  const filas = [
    "",
    `=== MERCADER AMBULANTE (${CAMPANIAS_POR_POLITICA} campañas × ${EXPEDICIONES_POR_CAMPANIA} expediciones; mismas semillas) ===`,
    "Comparación aislada: las tres políticas usan retirada al 50% de vida, sin pociones; el objeto más valioso se intenta proteger cuando la política lo permite y hay oro suficiente.",
    "Valor neto: oro asegurado tras el pago + objetos asegurados a su precio de venta. Muertes: % expediciones. Protecciones: objetos protegidos por expedición.",
    "Clase".padEnd(10) + "Política".padEnd(45) + "Oro".padStart(9) + "Objetos".padStart(10) + "XP".padStart(10) + "Muertes".padStart(10) + "Protecc.".padStart(10) + "Valor neto".padStart(13),
  ];
  for (const clase of clases) {
    for (const resultado of resultados.filter((fila) => fila.clase.id === clase.id)) {
      filas.push(
        clase.nombre.padEnd(10) + resultado.nombre.padEnd(45)
          + resultado.oroAsegurado.toFixed(1).padStart(9)
          + resultado.itemsAsegurados.toFixed(2).padStart(10)
          + resultado.xpGanada.toFixed(1).padStart(10)
          + `${(resultado.muertes * 100).toFixed(1)}%`.padStart(10)
          + resultado.protecciones.toFixed(2).padStart(10)
          + resultado.valorNeto.toFixed(1).padStart(13),
      );
    }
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

  lineas.push(...construirReportePoliticas(), ...construirReporteMercader());
  return lineas.join("\n");
}
