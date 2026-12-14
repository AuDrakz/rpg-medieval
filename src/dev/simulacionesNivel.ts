import classesJson from "../data/classes.json";
import enemiesJson from "../data/enemies.json";
import type { ClassDef, EnemyDef, Item, Stats } from "../core/types";
import { crearJugador, crearRng, vidaMaxima } from "../core/combat";
import { bonosDeEquipo, generarItem, puntaje, slotsParaClase } from "../core/loot";
import type { Equipo } from "../core/loot";
import { continuarExpedicion, crearAventura, iniciarExpedicion, perderExpedicion, protegerBotinConMercader, retirarseExpedicion, siguientePelea } from "../core/aventura";

const CLASES = classesJson as unknown as ClassDef[];
const ENEMIGOS = (enemiesJson as unknown as EnemyDef[]).slice().sort((a, b) => a.nivel - b.nivel);
const NIVELES = [1, 3, 5, 8] as const;
const UMBRALES = [20, 30, 40, 50, 60, 70] as const;
const CAMPAÑAS = 100;
const EXPEDICIONES_POR_CAMPAÑA = 10;
const POCION_PRECIO = 35;
const CURA_BASE = 0.35;
const MAX_PELEAS = 2000;

type ModoEquipo = "sin equipo" | "típico";
type VentanaMercader = { retirada: number; hasta: number };

interface Politica {
  umbralRetirada: number;
  usarPociones: boolean;
  mercader?: VentanaMercader;
  precioPocion?: number;
  curaPocion?: number;
}

interface MetricaCampaña {
  neto: number;
  bruto: number;
  muertes: number;
  salasAlcanzadas: number;
  salasGanadas: number;
  nivelesGanados: number;
  pocionesCompradas: number;
  pocionesUsadas: number;
  visitasCampamento: number;
  campamentosConOroParaPocion: number;
  pocionesQuePodriaCostear: number;
  objetosProtegidos: number;
}

interface ResultadoSimulacion {
  clase: ClassDef;
  nivelInicial: number;
  equipo: ModoEquipo;
  politica: Politica;
  campañas: MetricaCampaña[];
  salasPorCampaña: number[][];
  progresionPorCampaña: ResumenExpedicion[][];
}

interface ResumenExpedicion {
  nivelInicio: number;
  nivelFinal: number;
  murio: boolean;
  sala: number;
}

interface EstadisticaSala {
  perdidas: number[];
  oroVictoria: number[];
  valorBotinVictoria: number[];
  alcanzadas: number;
  muertes: number;
}

const equipoTipicoCache = new Map<string, Equipo>();

function oroVenta(item: Item): number {
  return Math.max(1, item.nivelItem * 4);
}

function semillaExpedicion(campania: number, indice: number): number {
  return (Math.imul(campania + 1, 0x9e3779b1) ^ Math.imul(indice + 1, 0x85ebca77)) >>> 0;
}

function semillaTexto(texto: string): number {
  let hash = 0x811c9dc5;
  for (const char of texto) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return hash >>> 0;
}

function añadirTrioBuild(puntos: Stats, clase: ClassDef): void {
  if (clase.statPrincipal === "vitalidad") {
    puntos.vitalidad += 2;
    puntos.fuerza++;
  } else {
    puntos[clase.statPrincipal] += 2;
    puntos.vitalidad++;
  }
}

function buildRecomendada(clase: ClassDef, nivel: number): Stats {
  const puntos: Stats = { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 };
  for (let nivelGanado = 1; nivelGanado < nivel; nivelGanado++) añadirTrioBuild(puntos, clase);
  return puntos;
}

function aplicarBuildPendiente(av: ReturnType<typeof crearAventura>): number {
  const trios = Math.floor(av.heroe.puntosDisponibles / 3);
  for (let i = 0; i < trios; i++) añadirTrioBuild(av.heroe.puntosAsignados, av.heroe.clase);
  av.heroe.puntosDisponibles -= trios * 3;
  return trios;
}

function crearEquipoTipico(clase: ClassDef, nivel: number): Equipo {
  const cacheKey = `${clase.id}:${nivel}`;
  const cached = equipoTipicoCache.get(cacheKey);
  if (cached) return { ...cached };

  const puntosBuild = buildRecomendada(clase, nivel);
  const suerte = crearJugador(clase, nivel, undefined, puntosBuild).stats.suerte;
  const equipo: Equipo = {};
  for (const slot of slotsParaClase(clase.id)) {
    const rng = crearRng(semillaTexto(`equipo-tipico:${clase.id}:${nivel}:${slot}`));
    const candidatos: Item[] = [];
    while (candidatos.length < 300) {
      const item = generarItem(nivel, suerte, clase.statPrincipal, rng, clase.id);
      if (item.slot === slot) candidatos.push(item);
    }
    candidatos.sort((a, b) => puntaje(a, clase) - puntaje(b, clase));
    equipo[slot] = candidatos[Math.floor(candidatos.length / 2)];
  }
  equipoTipicoCache.set(cacheKey, { ...equipo });
  return equipo;
}

function prepararHeroe(av: ReturnType<typeof crearAventura>, nivel: number, equipo: ModoEquipo): void {
  av.heroe.nivel = nivel;
  av.heroe.xp = 0;
  av.heroe.puntosDisponibles = 0;
  av.heroe.puntosAsignados = buildRecomendada(av.heroe.clase, nivel);
  av.heroe.equipo = equipo === "típico" ? crearEquipoTipico(av.heroe.clase, nivel) : {};
  av.heroe.inventario = [];
  av.heroe.oro = 0;
  av.heroe.pociones = 0;
}

function media(valores: number[]): number {
  return valores.length ? valores.reduce((suma, valor) => suma + valor, 0) / valores.length : 0;
}

function intervalo95(valores: number[]): { media: number; se: number; bajo: number; alto: number } {
  const promedio = media(valores);
  if (valores.length < 2) return { media: promedio, se: 0, bajo: promedio, alto: promedio };
  const varianza = valores.reduce((suma, valor) => suma + (valor - promedio) ** 2, 0) / (valores.length - 1);
  const se = Math.sqrt(varianza / valores.length);
  return { media: promedio, se, bajo: promedio - 1.96 * se, alto: promedio + 1.96 * se };
}

function compararCampañas(a: ResultadoSimulacion, b: ResultadoSimulacion, metrica: keyof MetricaCampaña): number[] {
  return a.campañas.map((campania, indice) => campania[metrica] - b.campañas[indice][metrica]);
}

function etiquetaIC(valores: number[], escala = 1, decimales = 1): string {
  const ci = intervalo95(valores);
  const factor = 10 ** decimales;
  const bajo = Math.round(ci.bajo * escala * factor) / factor;
  const alto = Math.round(ci.alto * escala * factor) / factor;
  const estado = bajo <= 0 && alto >= 0 ? "ns" : bajo > 0 ? "+" : "−";
  return `[${bajo.toFixed(decimales)},${alto.toFixed(decimales)}]${estado}`;
}

function etiquetaMedia(valores: number[], escala = 1, decimales = 1): string {
  return (media(valores) * escala).toFixed(decimales);
}

function porcentajeMuerte(resultado: ResultadoSimulacion): number[] {
  return resultado.campañas.map((campania) => campania.muertes / EXPEDICIONES_POR_CAMPAÑA);
}

function valorNeto(resultado: ResultadoSimulacion): number[] {
  return resultado.campañas.map((campania) => campania.neto / EXPEDICIONES_POR_CAMPAÑA);
}

function salasMedias(resultado: ResultadoSimulacion): number[] {
  return resultado.campañas.map((campania) => campania.salasAlcanzadas / EXPEDICIONES_POR_CAMPAÑA);
}

function nivelesMedios(resultado: ResultadoSimulacion): number[] {
  return resultado.campañas.map((campania) => campania.nivelesGanados / EXPEDICIONES_POR_CAMPAÑA);
}

function percentil(valores: number[], proporcion: number): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados.length ? ordenados[Math.min(ordenados.length - 1, Math.ceil(proporcion * ordenados.length) - 1)] : 0;
}

function salasDeExpediciones(resultado: ResultadoSimulacion): number[] {
  return resultado.salasPorCampaña.flat();
}

function nuevoAcumulador(): MetricaCampaña {
  return { neto: 0, bruto: 0, muertes: 0, salasAlcanzadas: 0, salasGanadas: 0, nivelesGanados: 0, pocionesCompradas: 0, pocionesUsadas: 0, visitasCampamento: 0, campamentosConOroParaPocion: 0, pocionesQuePodriaCostear: 0, objetosProtegidos: 0 };
}

function simularExpediciones(clase: ClassDef, nivelInicial: number, equipo: ModoEquipo, politica: Politica): ResultadoSimulacion {
  const campañas: MetricaCampaña[] = [];
  const salasPorCampaña: number[][] = [];
  const progresionPorCampaña: ResumenExpedicion[][] = [];
  const precio = politica.precioPocion ?? POCION_PRECIO;
  const cura = politica.curaPocion ?? CURA_BASE;

  for (let campania = 0; campania < CAMPAÑAS; campania++) {
    const av = crearAventura(clase);
    prepararHeroe(av, nivelInicial, equipo);
    const metricas = nuevoAcumulador();
    const salasIndividuales: number[] = [];
    const progresionIndividual: ResumenExpedicion[] = [];

    for (let indice = 0; indice < EXPEDICIONES_POR_CAMPAÑA; indice++) {
      const nivelInicioExpedicion = av.heroe.nivel;
      metricas.visitasCampamento++;
      if (av.heroe.oro >= precio) metricas.campamentosConOroParaPocion++;
      metricas.pocionesQuePodriaCostear += Math.min(3 - av.heroe.pociones, Math.floor(av.heroe.oro / precio));
      let costeCompra = 0;
      if (politica.usarPociones) {
        while (av.heroe.oro >= precio && av.heroe.pociones < 3) {
          av.heroe.oro -= precio;
          av.heroe.pociones++;
          costeCompra += precio;
          metricas.pocionesCompradas++;
        }
      }

      const vidaMaxInicio = vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
      iniciarExpedicion(av, vidaMaxInicio, ENEMIGOS, semillaExpedicion(campania, indice));
      let finalizada = false;
      let murioExpedicion = false;
      let salaUltima = 0;
      let salasGanadas = 0;
      let botinAsegurado = 0;
      let objetosAsegurados = 0;
      let oroAsegurado = 0;

      while (av.expedicionActiva && !finalizada && av.peleas < MAX_PELEAS) {
        const resultado = siguientePelea(av, ENEMIGOS, crearRng(av.semillaPelea));
        salaUltima = av.etapa;
        aplicarBuildPendiente(av);

        if (resultado.murio) {
          metricas.muertes++;
          murioExpedicion = true;
          perderExpedicion(av, vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)));
          finalizada = true;
          continue;
        }

        salasGanadas++;
        const maxVida = vidaMaxima(crearJugador(clase, av.heroe.nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
        if (politica.usarPociones && av.heroe.pociones > 0 && av.vidaActual / maxVida < 0.4) {
          const anterior = av.vidaActual;
          av.vidaActual = Math.min(maxVida, av.vidaActual + Math.ceil(maxVida * cura));
          if (av.vidaActual > anterior) {
            av.heroe.pociones--;
            metricas.pocionesUsadas++;
          }
        }

        const vidaPct = av.vidaActual / maxVida * 100;
        const seRetira = vidaPct < politica.umbralRetirada;
        if (!seRetira && av.etapa < ENEMIGOS.length && politica.mercader
          && vidaPct >= politica.mercader.retirada && vidaPct <= politica.mercader.hasta
          && !av.mercaderUsado && av.salasMercader.includes(av.etapa) && av.botinEnRiesgo.length > 0) {
          const indiceMejor = av.botinEnRiesgo.reduce((mejor, item, actual, lista) => oroVenta(item) > oroVenta(lista[mejor]) ? actual : mejor, 0);
          const compra = protegerBotinConMercader(av, indiceMejor);
          if (compra) {
            botinAsegurado += oroVenta(compra.item);
            objetosAsegurados++;
            metricas.objetosProtegidos++;
          }
        }

        if (seRetira || av.etapa >= ENEMIGOS.length) {
          botinAsegurado += av.botinEnRiesgo.reduce((suma, item) => suma + oroVenta(item), 0);
          const equipoEnRiesgo = av.slotsEquipoEnRiesgo.flatMap((slot) => av.heroe.equipo[slot] ? [av.heroe.equipo[slot]!] : []);
          botinAsegurado += equipoEnRiesgo.reduce((suma, item) => suma + oroVenta(item), 0);
          const asegurado = retirarseExpedicion(av, maxVida);
          oroAsegurado += asegurado.oroAsegurado;
          objetosAsegurados += asegurado.objetosAsegurados;
          finalizada = true;
        } else {
          continuarExpedicion(av, maxVida);
        }
      }

      const bruto = oroAsegurado + botinAsegurado;
      metricas.bruto += bruto;
      metricas.neto += bruto - costeCompra;
      metricas.salasAlcanzadas += salaUltima;
      metricas.salasGanadas += salasGanadas;
      metricas.nivelesGanados += av.heroe.nivel - nivelInicioExpedicion;
      salasIndividuales.push(salaUltima);
      progresionIndividual.push({ nivelInicio: nivelInicioExpedicion, nivelFinal: av.heroe.nivel, murio: murioExpedicion, sala: salaUltima });
    }
    campañas.push(metricas);
    salasPorCampaña.push(salasIndividuales);
    progresionPorCampaña.push(progresionIndividual);
  }

  return { clase, nivelInicial, equipo, politica, campañas, salasPorCampaña, progresionPorCampaña };
}

function simularNivelFijo(clase: ClassDef, nivel: number, equipo: ModoEquipo): { salas: EstadisticaSala[]; total: number } {
  const total = CAMPAÑAS * EXPEDICIONES_POR_CAMPAÑA;
  const salas = Array.from({ length: ENEMIGOS.length }, (): EstadisticaSala => ({ perdidas: [], oroVictoria: [], valorBotinVictoria: [], alcanzadas: 0, muertes: 0 }));
  for (let campania = 0; campania < CAMPAÑAS; campania++) {
    for (let indice = 0; indice < EXPEDICIONES_POR_CAMPAÑA; indice++) {
      const av = crearAventura(clase);
      prepararHeroe(av, nivel, equipo);
      iniciarExpedicion(av, vidaMaxima(crearJugador(clase, nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)), ENEMIGOS, semillaExpedicion(campania, indice));
      let finalizada = false;
      while (av.expedicionActiva && !finalizada && av.peleas < MAX_PELEAS) {
        const indiceSala = av.etapa - 1;
        const resultado = siguientePelea(av, ENEMIGOS, crearRng(av.semillaPelea));
        const estadistica = salas[indiceSala];
        estadistica.alcanzadas++;
        estadistica.perdidas.push(Math.max(0, (resultado.combate.vidaInicialJugador - resultado.combate.vidaRestanteJugador) / resultado.combate.vidaMaxJugador * 100));
        if (resultado.murio) {
          estadistica.muertes++;
          perderExpedicion(av, vidaMaxima(crearJugador(clase, nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados)));
          finalizada = true;
          continue;
        }
        const oroSala = 5 + resultado.enemigo.nivel * 3 + (av.etapa === 6 ? 20 + resultado.enemigo.nivel * 4 : 0);
        estadistica.oroVictoria.push(oroSala);
        estadistica.valorBotinVictoria.push(resultado.botinGuardado && resultado.botin ? oroVenta(resultado.botin) : 0);
        // La progresión se neutraliza después de cada pelea para mantener el nivel de perfil fijo.
        av.heroe.nivel = nivel;
        av.heroe.xp = 0;
        av.heroe.puntosDisponibles = 0;
        av.heroe.puntosAsignados = buildRecomendada(clase, nivel);
        const maxVida = vidaMaxima(crearJugador(clase, nivel, bonosDeEquipo(av.heroe.equipo), av.heroe.puntosAsignados));
        if (av.vidaActual / maxVida * 100 < 40 || av.etapa >= ENEMIGOS.length) {
          retirarseExpedicion(av, maxVida);
          finalizada = true;
        } else continuarExpedicion(av, maxVida);
      }
    }
  }
  return { salas, total };
}

function rangoBinomial(eventos: number, n: number): string {
  if (!n) return "—";
  const p = eventos / n;
  const margen = 1.96 * Math.sqrt(p * (1 - p) / n);
  return `${(p * 100).toFixed(1)}±${(margen * 100).toFixed(1)}%`;
}

function rangoMedia(valores: number[]): string {
  const ci = intervalo95(valores);
  return `${ci.media.toFixed(1)}±${(1.96 * ci.se).toFixed(1)}%`;
}

function rangoMediaNumero(valores: number[]): string {
  const ci = intervalo95(valores);
  return `${ci.media.toFixed(1)}±${(1.96 * ci.se).toFixed(1)}`;
}

function estadisticasFijas(): string[] {
  const filas = [
    "",
    `=== DAÑO POR SALA, NIVEL FIJO (${CAMPAÑAS * EXPEDICIONES_POR_CAMPAÑA} expediciones por clase/perfil; retirada <40%, sin pociones) ===`,
    "Build recomendada: por cada nivel ganado, 2 puntos al atributo principal y 1 a vitalidad; para Tanque, 2 a vitalidad y 1 a fuerza. Equipo típico: cinco objetos legales de nivel inicial, generados con el loot actual; por espacio se usa el objeto mediano por puntuación de clase. El equipo queda fijo durante la expedición.",
    "Celda de sala = vida perdida media por combate ± IC95 / expediciones que llegan a intentar la sala ± IC95 / muertes entre quienes llegan ± IC95.",
    "Clase  Nivel  Equipo".padEnd(28) + ENEMIGOS.map((e) => `Sala ${e.nivel}`.padStart(24)).join(""),
  ];
  for (const nivel of NIVELES) {
    for (const clase of CLASES) {
      for (const equipo of ["sin equipo", "típico"] as const) {
        const { salas, total } = simularNivelFijo(clase, nivel, equipo);
        const identidad = `${clase.nombre.padEnd(9)} nv${String(nivel).padEnd(4)} ${equipo.padEnd(10)}`;
        const celdas = salas.map((sala) => {
          const perdida = sala.perdidas.length ? rangoMedia(sala.perdidas) : "—";
          const llegada = rangoBinomial(sala.alcanzadas, total);
          const muerte = rangoBinomial(sala.muertes, sala.alcanzadas);
          return `${perdida}/${llegada}/${muerte}`.padStart(24);
        });
        filas.push(identidad + celdas.join(" | "));
      }
    }
  }
  return filas;
}

function botinMedioPorSala(): string[] {
  const filas = ["", "=== BOTÍN MEDIO POR SALA, NIVEL FIJO 5 ===", "Equipo típico; por cada intento que gana: oro en riesgo y valor de venta de objetos guardados. Promedio condicionado a ganar esa pelea, semillas fijas."];
  for (const clase of CLASES) {
    const { salas } = simularNivelFijo(clase, 5, "típico");
    filas.push(`${clase.nombre}: ` + salas.map((sala, indice) => sala.oroVictoria.length
      ? `S${indice + 1} ${rangoMediaNumero(sala.oroVictoria)} oro + ${rangoMediaNumero(sala.valorBotinVictoria)} valor ítem`
      : `S${indice + 1} — (sin victorias)`).join(" | "));
  }
  return filas;
}

function mitigacionEstimada(clase: ClassDef, nivel: number, equipo: ModoEquipo): number {
  const jugador = crearJugador(clase, nivel, equipo === "típico" ? bonosDeEquipo(crearEquipoTipico(clase, nivel)) : undefined, buildRecomendada(clase, nivel));
  const defensaFisica = (jugador.stats.vitalidad + jugador.stats.inteligencia) * 0.5;
  return defensaFisica / (50 + defensaFisica) * 100;
}

function tablaPocionesYMitigacion(): string[] {
  const filas = [
    "",
    `=== COSTE/CURA DE POCIÓN Y MITIGACIÓN (${NIVELES.join(", ")}; build recomendada) ===`,
    `Poción: precio actual ${POCION_PRECIO} oro; cura ${CURA_BASE * 100}% de vida máxima, redondeado hacia arriba. El roster actual tiene solo ataques físicos; mitigación física calculada con la fórmula de defensa del combate.`,
    "Clase".padEnd(10) + "Nivel".padStart(7) + "Equipo".padStart(12) + "Vida máx.".padStart(12) + "Cura HP".padStart(10) + "Cura %".padStart(10) + "Mitigación".padStart(13),
  ];
  for (const nivel of NIVELES) {
    for (const clase of CLASES) {
      for (const equipo of ["sin equipo", "típico"] as const) {
        const stats = crearJugador(clase, nivel, equipo === "típico" ? bonosDeEquipo(crearEquipoTipico(clase, nivel)) : undefined, buildRecomendada(clase, nivel));
        const vida = vidaMaxima(stats);
        const cura = Math.ceil(vida * CURA_BASE);
        filas.push(`${clase.nombre.padEnd(10)}${String(nivel).padStart(7)}${equipo.padStart(12)}${String(vida).padStart(12)}${String(cura).padStart(10)}${`${(cura / vida * 100).toFixed(2)}%`.padStart(10)}${`${mitigacionEstimada(clase, nivel, equipo).toFixed(2)}%`.padStart(13)}`);
      }
    }
  }
  return filas;
}

function simularBarrido(): Map<string, ResultadoSimulacion> {
  const resultados = new Map<string, ResultadoSimulacion>();
  for (const nivel of NIVELES) {
    for (const clase of CLASES) {
      for (const umbral of UMBRALES) {
        for (const usarPociones of [false, true]) {
          const id = `${clase.id}:${nivel}:${umbral}:${usarPociones}`;
          resultados.set(id, simularExpediciones(clase, nivel, "típico", { umbralRetirada: umbral, usarPociones }));
        }
      }
      for (const usarPociones of [false, true]) {
        const id = `${clase.id}:${nivel}:0:${usarPociones}`;
        resultados.set(id, simularExpediciones(clase, nivel, "típico", { umbralRetirada: 0, usarPociones }));
      }
    }
  }
  return resultados;
}

function claveBarrido(clase: ClassDef, nivel: number, umbral: number, usaPocion: boolean): string {
  return `${clase.id}:${nivel}:${umbral}:${usaPocion}`;
}

function mejorResultado(opciones: ResultadoSimulacion[]): ResultadoSimulacion {
  return opciones.reduce((mejor, actual) => media(valorNeto(actual)) > media(valorNeto(mejor)) ? actual : mejor);
}

function reporteBarrido(resultados: Map<string, ResultadoSimulacion>): string[] {
  const filas = [
    "",
    `=== UMBRALES DE RETIRADA POR NIVEL INICIAL (${CAMPAÑAS} campañas × ${EXPEDICIONES_POR_CAMPAÑA} expediciones) ===`,
    "Cada campaña empieza al nivel indicado, con build recomendada y equipo típico de ese nivel. La XP y los niveles ganados durante una campaña se conservan entre sus expediciones; no se equipa botín nuevo. Con pociones se compra hasta 3 al precio actual y se usa una bajo 40% de vida.",
    "Por fila: muerte sin/con; valor neto sin/con (oro + objetos a venta − pociones); sala media alcanzada sin/con; niveles ganados por expedición sin/con; IC95 de diferencia con−sin para neto/muertes/salas.",
    "Clase".padEnd(10) + "Nv ini".padStart(8) + "R".padStart(6) + "Muertes −/+".padStart(15) + "Neto −/+".padStart(15) + "Sala −/+".padStart(12) + "Niveles −/+".padStart(14) + "Δ neto IC95".padStart(20) + "Δ muertes IC95".padStart(22) + "Δ salas IC95".padStart(20),
  ];
  for (const nivel of NIVELES) {
    for (const clase of CLASES) {
      for (const umbral of UMBRALES) {
        const sin = resultados.get(claveBarrido(clase, nivel, umbral, false))!;
        const con = resultados.get(claveBarrido(clase, nivel, umbral, true))!;
        filas.push(
          clase.nombre.padEnd(10) + String(nivel).padStart(8) + `${umbral}%`.padStart(6)
            + `${etiquetaMedia(porcentajeMuerte(sin), 100)} / ${etiquetaMedia(porcentajeMuerte(con), 100)}%`.padStart(15)
            + `${etiquetaMedia(valorNeto(sin))} / ${etiquetaMedia(valorNeto(con))}`.padStart(15)
            + `${etiquetaMedia(salasMedias(sin))} / ${etiquetaMedia(salasMedias(con))}`.padStart(12)
            + `${etiquetaMedia(nivelesMedios(sin), 1, 2)} / ${etiquetaMedia(nivelesMedios(con), 1, 2)}`.padStart(14)
            + `${etiquetaMedia(compararCampañas(con, sin, "neto"), 1 / EXPEDICIONES_POR_CAMPAÑA)} ${etiquetaIC(compararCampañas(con, sin, "neto"), 1 / EXPEDICIONES_POR_CAMPAÑA)}`.padStart(20)
            + `${etiquetaMedia(compararCampañas(con, sin, "muertes"), 100 / EXPEDICIONES_POR_CAMPAÑA)} ${etiquetaIC(compararCampañas(con, sin, "muertes"), 100 / EXPEDICIONES_POR_CAMPAÑA)}`.padStart(22)
            + `${etiquetaMedia(compararCampañas(con, sin, "salasAlcanzadas"), 1 / EXPEDICIONES_POR_CAMPAÑA)} ${etiquetaIC(compararCampañas(con, sin, "salasAlcanzadas"), 1 / EXPEDICIONES_POR_CAMPAÑA)}`.padStart(20),
        );
      }
    }
  }

  filas.push("", "=== MEJOR POLÍTICA POR CLASE Y NIVEL INICIAL (equipo típico) ===");
  for (const nivel of NIVELES) {
    for (const clase of CLASES) {
      const mejores = [false, true].map((usaPocion) => mejorResultado([
        resultados.get(claveBarrido(clase, nivel, 0, usaPocion))!,
        ...UMBRalesAResultados(resultados, clase, nivel, usaPocion),
      ]));
      const sin = mejores[0];
      const con = mejores[1];
      const deltas = compararCampañas(con, sin, "neto").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
      const deltaMuertes = compararCampañas(con, sin, "muertes").map((valor) => valor * 100 / EXPEDICIONES_POR_CAMPAÑA);
      const deltaSalas = compararCampañas(con, sin, "salasAlcanzadas").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
      const etiquetaRetirada = (r: ResultadoSimulacion) => r.politica.umbralRetirada === 0 ? "siempre avanza" : `<${r.politica.umbralRetirada}%`;
      const avanzar = resultados.get(claveBarrido(clase, nivel, 0, false))!;
      filas.push(`${clase.nombre.padEnd(10)} inicio nv${String(nivel).padEnd(2)} sin=${media(valorNeto(sin)).toFixed(1)} oro/salida (${etiquetaRetirada(sin)}, muertes ${etiquetaMedia(porcentajeMuerte(sin), 100)}%, salas media/med/P90 ${etiquetaMedia(salasMedias(sin))}/${percentil(salasDeExpediciones(sin), 0.5)}/${percentil(salasDeExpediciones(sin), 0.9)}, ${media(nivelesMedios(sin)).toFixed(2)} niv/salida) | con=${media(valorNeto(con)).toFixed(1)} oro/salida (${etiquetaRetirada(con)}, muertes ${etiquetaMedia(porcentajeMuerte(con), 100)}%, salas media/med/P90 ${etiquetaMedia(salasMedias(con))}/${percentil(salasDeExpediciones(con), 0.5)}/${percentil(salasDeExpediciones(con), 0.9)}, ${media(nivelesMedios(con)).toFixed(2)} niv/salida) | siempre avanzar sin pociones=${etiquetaMedia(porcentajeMuerte(avanzar), 100)}% muertes, ${etiquetaMedia(salasMedias(avanzar))} salas | Δ neto=${intervalo95(deltas).media.toFixed(1)} IC95 ${etiquetaIC(deltas)}; Δ muertes=${intervalo95(deltaMuertes).media.toFixed(1)} pp IC95 ${etiquetaIC(deltaMuertes)}; Δ salas=${intervalo95(deltaSalas).media.toFixed(2)} IC95 ${etiquetaIC(deltaSalas)}`);
    }
  }

  filas.push("", "=== MERCADER: NO PROTEGER VS PROTEGER EN PELIGRO ===");
  filas.push("Equipo típico; el héroe inicia al nivel indicado y progresa por XP. Protección: objeto con mayor valor de venta, si visita al mercader y el oro en riesgo alcanza el precio proporcional vigente (25%). Retirada bajo R%; protege solo entre R% y P% si sigue.");
  for (const nivel of NIVELES) for (const clase of CLASES) for (const retirada of [20, 30, 40]) for (const margen of [10, 20]) {
    const base = simularExpediciones(clase, nivel, "típico", { umbralRetirada: retirada, usarPociones: true });
    const mercader = simularExpediciones(clase, nivel, "típico", { umbralRetirada: retirada, usarPociones: true, mercader: { retirada, hasta: retirada + margen } });
    const delta = compararCampañas(mercader, base, "neto").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
    const deltaMuertes = compararCampañas(mercader, base, "muertes").map((valor) => valor * 100 / EXPEDICIONES_POR_CAMPAÑA);
    const deltaSalas = compararCampañas(mercader, base, "salasAlcanzadas").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
    filas.push(`${clase.nombre.padEnd(10)} inicio nv${nivel} R${retirada}/P${retirada + margen}: nunca=${media(valorNeto(base)).toFixed(1)} oro/salida; mercader=${media(valorNeto(mercader)).toFixed(1)}; Δ neto=${intervalo95(delta).media.toFixed(1)} IC95 ${etiquetaIC(delta)}; Δ muertes=${intervalo95(deltaMuertes).media.toFixed(1)} pp IC95 ${etiquetaIC(deltaMuertes)}; Δ salas=${intervalo95(deltaSalas).media.toFixed(2)} IC95 ${etiquetaIC(deltaSalas)}; niveles ganados/salida=${media(nivelesMedios(mercader)).toFixed(2)}`);
  }
  return filas;
}

function reporteProgresionCampania(resultados: Map<string, ResultadoSimulacion>): string[] {
  const filas = [
    "",
    `=== PROGRESIÓN POR NÚMERO DE EXPEDICIÓN (${CAMPAÑAS} campañas de ${EXPEDICIONES_POR_CAMPAÑA}) ===`,
    "Para aislar XP: mejor retirada por oro neto entre umbrales 20–70% y siempre avanzar, SIN pociones ni mercader. Equipo típico y build recomendada; el equipo se fija al inicio de cada campaña. Cada celda muestra nivel medio inicio→fin, % que muere y sala media alcanzada en esa expedición numerada.",
    "Clase/nivel inicio/política".padEnd(33) + Array.from({ length: EXPEDICIONES_POR_CAMPAÑA }, (_, i) => `Exp ${i + 1}`.padStart(30)).join(" | "),
  ];
  for (const nivel of NIVELES) for (const clase of CLASES) {
    const candidatos = [
      resultados.get(claveBarrido(clase, nivel, 0, false))!,
      ...UMBRalesAResultados(resultados, clase, nivel, false),
    ];
    const mejor = mejorResultado(candidatos);
    const celdas = Array.from({ length: EXPEDICIONES_POR_CAMPAÑA }, (_, indice) => {
      const expediciones = mejor.progresionPorCampaña.map((campania) => campania[indice]);
      const nivelInicioMedio = media(expediciones.map((e) => e.nivelInicio));
      const nivelFinalMedio = media(expediciones.map((e) => e.nivelFinal));
      const muertes = media(expediciones.map((e) => Number(e.murio))) * 100;
      const salaMedia = media(expediciones.map((e) => e.sala));
      return `nv ${nivelInicioMedio.toFixed(1)}→${nivelFinalMedio.toFixed(1)} / ${muertes.toFixed(1)}% / S${salaMedia.toFixed(1)}`;
    });
    const etiquetaPolitica = mejor.politica.umbralRetirada === 0 ? "siempre avanza" : `retira <${mejor.politica.umbralRetirada}%`;
    filas.push(`${clase.nombre.padEnd(10)} nv${String(nivel).padEnd(2)} ${etiquetaPolitica.padEnd(16)}` + celdas.map((celda) => celda.padEnd(30)).join(" | "));
  }
  return filas;
}

function informeRentabilidadPocion(resultados: Map<string, ResultadoSimulacion>): string[] {
  const filas = ["", "=== ECONOMÍA DE POCIONES: CAPACIDAD Y PUNTO DE EQUILIBRIO ===", "El coste se descuenta solo cuando se compra; el inventario se limita a 3. Precio y cura de equilibrio son estimaciones lineales basadas en las compras/usos observados, no un barrido dinámico; no modifican precios del juego. IC95 por campaña; ns = intervalo incluye cero."];
  for (const nivel of NIVELES) for (const clase of CLASES) {
    const con = resultados.get(claveBarrido(clase, nivel, 40, true))!;
    const sin = resultados.get(claveBarrido(clase, nivel, 40, false))!;
    const visitas = con.campañas.reduce((s, c) => s + c.visitasCampamento, 0);
    const posibles = con.campañas.reduce((s, c) => s + c.pocionesQuePodriaCostear, 0) / visitas;
    const porcentajesAsequibles = con.campañas.map((c) => c.visitasCampamento ? c.campamentosConOroParaPocion / c.visitasCampamento : 0);
    const pocionesPorVisita = con.campañas.map((c) => c.visitasCampamento ? c.pocionesQuePodriaCostear / c.visitasCampamento : 0);
    const dNeto = compararCampañas(con, sin, "neto").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
    const dMuerte = compararCampañas(con, sin, "muertes").map((valor) => valor * 100 / EXPEDICIONES_POR_CAMPAÑA);
    const dSalas = compararCampañas(con, sin, "salasAlcanzadas").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
    const compras = con.campañas.reduce((s, c) => s + c.pocionesCompradas, 0) / CAMPAÑAS / EXPEDICIONES_POR_CAMPAÑA;
    const usos = con.campañas.reduce((s, c) => s + c.pocionesUsadas, 0) / CAMPAÑAS / EXPEDICIONES_POR_CAMPAÑA;
    // Aproxima el punto de equilibrio manteniendo constante la cantidad de compras observada.
    // El valor se deriva de la comparación emparejada; no se extrapola una cura fuera del rango probado.
    const gastoActual = compras * POCION_PRECIO;
    const beneficioAntesDelPrecio = media(dNeto) + gastoActual;
    const precioEquilibrio = compras > 0 ? Math.max(0, beneficioAntesDelPrecio / compras) : 0;
    const curaEquilibrio = usos > 0 && beneficioAntesDelPrecio > 0
      ? CURA_BASE * gastoActual / beneficioAntesDelPrecio
      : Infinity;
    const curaNecesaria = !Number.isFinite(curaEquilibrio) ? "no estimable" : curaEquilibrio > 1 ? ">100% (no alcanza)" : `${(curaEquilibrio * 100).toFixed(1)}%`;
    filas.push(`${clase.nombre} inicio nv${nivel}, equipo típico, retirada <40%, niveles ganados/salida=${media(nivelesMedios(con)).toFixed(2)}: coste ${POCION_PRECIO}; cura 35% máx.; campamentos con ≥35 oro ${etiquetaMedia(porcentajesAsequibles, 100)}% IC95 ${etiquetaIC(porcentajesAsequibles, 100)}; pociones adicionales costeables ${posibles.toFixed(2)} por visita IC95 ${etiquetaIC(pocionesPorVisita)}; Δ neto con−sin ${intervalo95(dNeto).media.toFixed(1)} IC95 ${etiquetaIC(dNeto)}; Δ muertes ${intervalo95(dMuerte).media.toFixed(1)} pp ${etiquetaIC(dMuerte)}; Δ salas ${intervalo95(dSalas).media.toFixed(2)} ${etiquetaIC(dSalas)}; precio equilibrio≈${Math.max(0, precioEquilibrio).toFixed(1)}; cura equilibrio≈${curaNecesaria}.`);
  }
  filas.push("Mejor contra mejor (cada grupo barre retirada 20–70%; con pociones compra si puede y usa bajo 40%). IC95 de la diferencia emparejada por campaña; ns = intervalo incluye cero.");
  for (const nivel of NIVELES) for (const clase of CLASES) {
    const sin = mejorResultado(UMBRalesAResultados(resultados, clase, nivel, false));
    const con = mejorResultado(UMBRalesAResultados(resultados, clase, nivel, true));
    const delta = compararCampañas(con, sin, "neto").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
    const deltaMuertes = compararCampañas(con, sin, "muertes").map((valor) => valor * 100 / EXPEDICIONES_POR_CAMPAÑA);
    const deltaSalas = compararCampañas(con, sin, "salasAlcanzadas").map((valor) => valor / EXPEDICIONES_POR_CAMPAÑA);
    filas.push(`${clase.nombre} inicio nv${nivel}: mejor sin=${media(valorNeto(sin)).toFixed(1)} oro/salida (<${sin.politica.umbralRetirada}%), con=${media(valorNeto(con)).toFixed(1)} (<${con.politica.umbralRetirada}%); Δ neto=${intervalo95(delta).media.toFixed(1)} IC95 ${etiquetaIC(delta)}; Δ muertes=${intervalo95(deltaMuertes).media.toFixed(1)} pp IC95 ${etiquetaIC(deltaMuertes)}; Δ salas=${intervalo95(deltaSalas).media.toFixed(2)} IC95 ${etiquetaIC(deltaSalas)}; niveles/salida sin ${media(nivelesMedios(sin)).toFixed(2)}, con ${media(nivelesMedios(con)).toFixed(2)}.`);
  }
  return filas;
}

function UMBRalesAResultados(resultados: Map<string, ResultadoSimulacion>, clase: ClassDef, nivel: number, pociones: boolean): ResultadoSimulacion[] {
  return UMBRALES.map((umbral) => resultados.get(claveBarrido(clase, nivel, umbral, pociones))!);
}

export function construirReporteNiveles(): string {
  if (reporteNivelesCache) return reporteNivelesCache;
  const barrido = simularBarrido();
  reporteNivelesCache = [
    "=== SIMULACIONES POR NIVEL, SEMILLAS FIJAS ===",
    "Las simulaciones de este reporte parten de héroes con los niveles/equipos indicados. El reporte anterior solo simulaba campañas desde nivel 1, sin asignar puntos de atributo y sin equipar objetos; por tanto sus resultados no representan builds recomendadas ni niveles iniciales 3/5/8.",
    ...estadisticasFijas(),
    ...botinMedioPorSala(),
    ...tablaPocionesYMitigacion(),
    ...reporteBarrido(barrido),
    ...reporteProgresionCampania(barrido),
    ...informeRentabilidadPocion(barrido),
  ].join("\n");
  return reporteNivelesCache;
}

let reporteNivelesCache = "";
