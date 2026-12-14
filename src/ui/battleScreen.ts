import type { ClassDef, EnemyDef, Item, Stats } from "../core/types";
import { continuarExpedicion, crearAventura, iniciarExpedicion, perderExpedicion, protegerBotinConMercader, precioProteccionMercader, retirarseExpedicion, siguientePelea } from "../core/aventura";
import type { Aventura, ResultadoPelea } from "../core/aventura";
import { borrarPartida, guardarPartida } from "../core/guardado";
import { crearEnemigo, crearJugador, crearRng, vidaMaxima } from "../core/combat";
import { bonosDeEquipo, describirItem, slotsParaClase, SLOTS } from "../core/loot";
import { xpParaSubir } from "../core/progression";
import { ICONO_CLASE, ICONO_SLOT, NOMBRE_SLOT, NOMBRE_STAT, STATS, iconoEnemigo } from "./utils";

export interface OpcionesJuego {
  clase: ClassDef;
  enemigos: EnemyDef[]; // ordenados de menor a mayor dificultad
  alCambiarPersonaje: () => void;
    aventura?: Aventura; // si viene, se continúa una partida guardada
}

const PAUSA_GOLPE_MS = 450;
const MAX_LINEAS_LOG = 80;
const VELOCIDADES = [1, 2, 4, 8, 16];
const ARMAS_POR_CLASE: Record<ClassDef["id"], RegExp> = {
  guerrero: /^(Espada|Hacha)\b/i,
  tanque: /^(Maza|Martillo de guerra)\b/i,
  arquero: /^(Arco|Ballesta)\b/i,
  mago: /^(Bastón|Varita)\b/i,
};

const PLANTILLA = `
<div class="juego">
  <header class="barra-superior">
    <div class="etapa">
      <div id="etapa-texto" class="etapa-texto"></div>
      <div class="barra progreso"><div id="etapa-barra" class="relleno"></div><span id="etapa-victorias" class="texto"></span></div>
    </div>
    <div class="contadores"><span id="c-peleas"></span><span id="c-derrotas"></span><span id="c-riesgo"></span></div>
  </header>

  <section id="panel-decision" class="panel-decision" hidden aria-labelledby="decision-titulo">
    <div class="decision-cabecera">
      <div><h2 id="decision-titulo">Decisión de expedición</h2><p>Elige cuánto más quieres arriesgar antes de continuar.</p></div>
      <div class="decision-valor"><span>Valor estimado en riesgo</span><strong id="decision-valor-total"></strong></div>
    </div>
    <div class="decision-datos">
      <div><span>Sala actual</span><strong id="decision-sala"></strong></div>
      <div><span>Vida</span><strong id="decision-vida"></strong></div>
      <div><span>Pociones disponibles</span><strong id="decision-pociones"></strong></div>
    </div>
    <div class="decision-detalle">
      <div class="decision-botin">
        <h3>En riesgo</h3>
        <p id="decision-oro"></p>
        <ul id="decision-items"></ul>
      </div>
      <div class="decision-consecuencias">
        <h3>Consecuencias</h3>
        <p id="decision-muerte"></p>
        <p id="decision-retirada"></p>
      </div>
    </div>
    <div id="decision-mercader" class="decision-mercader" hidden></div>
  </section>

  <section id="panel-pueblo" class="panel-pueblo" hidden>
    <h2>🏕 Campamento</h2>
    <p>Tu equipo y tu mochila están a salvo. Prepara tu personaje y entra cuando quieras.</p>
    <p id="resumen-ultima-expedicion"></p>
    <div class="tienda-campamento"><div><b>🧪 Poción de vida</b><small>Úsala entre salas para recuperar el 35% de tu vida máxima.</small></div><button id="btn-comprar-pocion" type="button"></button></div>
  </section>

  <main class="campo">
    <section class="tarjeta heroe" id="tarjeta-heroe">
      <div class="cabecera">
        <span class="avatar" id="h-avatar"></span>
        <div><div class="nombre" id="h-nombre"></div><div class="sub" id="h-nivel"></div></div>
      </div>
      <div class="barra vida"><div id="h-vida" class="relleno"></div><span id="h-vida-texto" class="texto"></span></div>
      <div class="barra xp"><div id="h-xp" class="relleno"></div><span id="h-xp-texto" class="texto"></span></div>
      <ul class="stats-lista" id="h-stats"></ul>
      <div class="equipo" id="h-equipo"></div>
    </section>

    <div class="vs">VS</div>

    <section class="tarjeta enemigo" id="tarjeta-enemigo">
      <div class="cabecera">
        <span class="avatar" id="e-avatar"></span>
        <div><div class="nombre" id="e-nombre"></div><div class="sub" id="e-nivel"></div></div>
      </div>
      <div class="barra vida"><div id="e-vida" class="relleno"></div><span id="e-vida-texto" class="texto"></span></div>
      <ul class="stats-lista" id="e-stats"></ul>
    </section>
  </main>

  <section class="registro" id="registro"></section>

  <section class="gestion">
    <div class="gestion-cabecera"><strong>🏅 <span id="oro"></span> oro</strong><span id="puntos"></span></div>
    <div class="gestion-columnas"><div><h3>Atributos</h3><div id="reparto"></div><div id="acciones-puntos" class="acciones-puntos" hidden><span id="pendientes-texto"></span><button id="cancelar-puntos" type="button">Deshacer</button><button id="confirmar-puntos" type="button">Confirmar puntos</button></div></div></div>
  </section>

  <div id="inventario-modal" class="inventario-overlay" hidden>
    <section class="inventario-modal" role="dialog" aria-modal="true" aria-labelledby="inventario-titulo">
      <header><div><h2 id="inventario-titulo">Inventario del personaje</h2><p id="inventario-resumen"></p></div><button id="cerrar-inventario" type="button" aria-label="Cerrar inventario">✕</button></header>
      <h3>Equipo equipado</h3><div id="equipo-detalle" class="equipo-detalle"></div>
      <section id="seccion-riesgo"><h3>Botín de esta expedición · en riesgo</h3><div id="botin-riesgo" class="mochila-lista"></div></section>
      <h3>Mochila <span id="mochila-cupo"></span></h3><div id="mochila" class="mochila-lista"></div>
    </section>
  </div>

  <footer class="controles">
    <button id="btn-continuar" type="button">⚔ Entrar en la mazmorra</button>
    <button id="btn-retirarse" type="button" hidden>↩ Retirarse y asegurar botín</button>
    <button id="btn-pocion" type="button" hidden>🧪 Usar poción</button>
    <button id="btn-velocidad" type="button" title="Acelerar la animación del combate">Velocidad x1</button>
    <button id="btn-inventario" type="button">🎒 Inventario</button>
    <button id="btn-salir" type="button">↩ Cambiar personaje</button>
  </footer>
</div>`;

export function iniciarJuego(root: HTMLElement, opciones: OpcionesJuego): void {
  const { clase, enemigos, alCambiarPersonaje } = opciones;
  const continuada = opciones.aventura !== undefined;
  const av = opciones.aventura ?? crearAventura(clase);
  if (!continuada) guardarPartida(av);
  const puntosPendientes: Stats = { fuerza: 0, destreza: 0, inteligencia: 0, vitalidad: 0, suerte: 0 };

  const armaAnterior = av.heroe.equipo.arma;
  if (armaAnterior && !ARMAS_POR_CLASE[clase.id].test(armaAnterior.nombre)) {
    delete av.heroe.equipo.arma;
    av.heroe.inventario.unshift(armaAnterior);
    guardarPartida(av);
  }

  let activo = true;
  let iniciarSiguiente: (() => void) | null = null;
  let velocidad = VELOCIDADES[0];
  let mensajePueblo = "";

  root.innerHTML = PLANTILLA;
  const $ = <T extends HTMLElement = HTMLElement>(id: string): T => root.querySelector<T>(`#${id}`)!;

  // ---------- Utilidades de interfaz ----------
  const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms / velocidad));
  function esperarSiguiente(): Promise<void> { return new Promise((resolve) => { iniciarSiguiente = resolve; }); }

  function setBarra(relleno: HTMLElement, texto: HTMLElement, valor: number, max: number): void {
    const pct = max > 0 ? Math.max(0, Math.min(100, (valor / max) * 100)) : 0;
    relleno.style.width = `${pct}%`;
    texto.textContent = `${Math.max(0, Math.round(valor))} / ${max}`;
  }

  function flotar(tarjeta: HTMLElement, texto: string, tipo: "danio" | "critico" | "reflejo"): void {
    const span = document.createElement("span");
    span.className = `flota ${tipo}`;
    span.textContent = texto;
    tarjeta.appendChild(span);
    setTimeout(() => span.remove(), 900);
  }

  function sacudir(tarjeta: HTMLElement): void {
    tarjeta.classList.remove("golpeada");
    void tarjeta.offsetWidth; // reinicia la animación
    tarjeta.classList.add("golpeada");
  }

  function log(texto: string, clase = ""): HTMLElement {
    const linea = document.createElement("div");
    linea.className = `linea ${clase}`;
    linea.textContent = texto;
    const cont = $("registro");
    cont.appendChild(linea);
    while (cont.childElementCount > MAX_LINEAS_LOG) cont.firstElementChild?.remove();
    cont.scrollTop = cont.scrollHeight;
    return linea;
  }

  function logItem(item: Item, equipado: boolean): void {
    const linea = log("🎁 ", "l-botin");
    const nombre = document.createElement("span");
    nombre.className = `r-${item.rareza}`;
    nombre.textContent = describirItem(item);
    linea.appendChild(nombre);
    linea.appendChild(document.createTextNode(equipado ? " → ¡equipado!" : " → en riesgo hasta retirarte"));
    $("registro").scrollTop = $("registro").scrollHeight;
  }

  function itemsEnRiesgo(): Item[] {
    const equipoEnRiesgo = av.slotsEquipoEnRiesgo.flatMap((slot) => {
      const item = av.heroe.equipo[slot];
      return item ? [item] : [];
    });
    return [...av.botinEnRiesgo, ...equipoEnRiesgo];
  }

  function valorEstimadoItem(item: Item): number {
    return Math.max(1, item.nivelItem * 4);
  }

  function pintarDecision(): void {
    const panel = $("panel-decision");
    panel.hidden = !av.expedicionActiva || !av.decisionPendiente;
    if (panel.hidden) return;

    const maxVida = vidaMaxActual();
    const vidaVisible = Math.min(maxVida, av.vidaActual);
    const items = itemsEnRiesgo();
    const valorItems = items.reduce((total, item) => total + valorEstimadoItem(item), 0);
    const cantidadItems = items.length;
    $("decision-valor-total").textContent = `${av.oroEnRiesgo + valorItems} oro aprox.`;
    $("decision-sala").textContent = `${av.etapa} de ${enemigos.length}`;
    $("decision-vida").textContent = `${Math.round(vidaVisible)} / ${maxVida} (${Math.round((vidaVisible / maxVida) * 100)}%)`;
    $("decision-pociones").textContent = String(av.heroe.pociones);
    $("decision-oro").textContent = `Oro de la expedición: ${av.oroEnRiesgo} oro`;

    const lista = $("decision-items");
    lista.replaceChildren();
    if (items.length === 0) {
      const vacio = document.createElement("li");
      vacio.textContent = "Todavía no hay objetos en riesgo.";
      vacio.className = "decision-sin-items";
      lista.append(vacio);
    } else {
      for (const item of items) {
        const fila = document.createElement("li");
        fila.textContent = `${item.nombre} · venta estimada: ${valorEstimadoItem(item)} oro`;
        lista.append(fila);
      }
    }

    $("decision-muerte").textContent = `Si mueres, pierdes ${av.oroEnRiesgo} oro y ${cantidadItems} ${cantidadItems === 1 ? "objeto" : "objetos"} en riesgo. Conservas tu XP y el equipo protegido que llevabas al entrar.`;
    $("decision-retirada").textContent = `Si te retiras, aseguras el oro y los ${cantidadItems} ${cantidadItems === 1 ? "objeto" : "objetos"} de esta lista. La XP se conserva en ambos casos.`;
    $("btn-continuar").textContent = `Continuar a sala ${av.etapa + 1} · arriesgarlo todo`;
    $("btn-retirarse").textContent = "Retirarse · asegurar oro y objetos";
    const mercader = $("decision-mercader");
    mercader.replaceChildren();
    mercader.hidden = !av.salasMercader.includes(av.etapa) || av.mercaderUsado;
    if (!mercader.hidden) {
      const titulo = document.createElement("h3");
      titulo.textContent = "Mercader ambulante";
      mercader.append(titulo);
      const descripcion = document.createElement("p");
      descripcion.textContent = "Puedes proteger un objeto del botín de esta expedición. El precio es el 25% de su valor de venta; el oro pagado también se descuenta de lo que asegurarías al retirarte.";
      mercader.append(descripcion);
      if (av.botinEnRiesgo.length === 0) {
        const vacio = document.createElement("p");
        vacio.textContent = "No tienes objetos de botín disponibles para proteger.";
        mercader.append(vacio);
      } else {
        av.botinEnRiesgo.forEach((item, index) => {
          const precio = precioProteccionMercader(item);
          const boton = document.createElement("button");
          boton.type = "button";
          boton.dataset.mercader = String(index);
          boton.disabled = av.oroEnRiesgo < precio;
          boton.textContent = `Proteger ${item.nombre} · ${precio} oro (${valorEstimadoItem(item)} de venta)`;
          mercader.append(boton);
        });
        if (av.oroEnRiesgo === 0) {
          const sinOro = document.createElement("p");
          sinOro.textContent = "No hay oro de la expedición para pagar.";
          mercader.append(sinOro);
        }
      }
    }
  }

  // ---------- Pintar pantalla ----------
  function pintarEncabezado(): void {
    $("etapa-texto").textContent = av.expedicionActiva ? `Mazmorra · Sala ${av.etapa} de ${enemigos.length}` : "Campamento · expedición no iniciada";
    const salasCompletadas = av.expedicionActiva ? av.etapa - (av.decisionPendiente ? 0 : 1) : 0;
    $("etapa-barra").style.width = `${(salasCompletadas / enemigos.length) * 100}%`;
    $("etapa-victorias").textContent = av.expedicionActiva ? `${salasCompletadas}/${enemigos.length} salas superadas` : `Próxima expedición: sala ${av.salaDesbloqueada} de ${enemigos.length}`;
    $("c-peleas").textContent = `⚔ ${av.peleas} peleas`;
    $("c-derrotas").textContent = `☠ ${av.derrotas} derrotas`;
    $("c-riesgo").textContent = av.expedicionActiva ? `🪙 ${av.oroEnRiesgo} · 🎁 ${itemsEnRiesgo().length} en riesgo` : "";
    pintarDecision();
  }

  function vidaMaxActual(): number {
    const bonos = bonosDeEquipo(av.heroe.equipo);
    return vidaMaxima(crearJugador(clase, av.heroe.nivel, bonos, av.heroe.puntosAsignados));
  }

  function mostrarCampamento(): void {
    root.querySelector(".juego")?.classList.add("en-campamento");
    $("panel-pueblo").hidden = false;
    $("resumen-ultima-expedicion").textContent = [mensajePueblo, "Cada expedición comienza en la sala 1; al retirarte aseguras el botín y al morir lo pierdes."].filter(Boolean).join(" ");
    actualizarTienda();
    $("btn-continuar").textContent = "⚔ Entrar en la mazmorra";
    $<HTMLButtonElement>("btn-continuar").disabled = false;
    $<HTMLButtonElement>("btn-retirarse").hidden = true;
    $<HTMLButtonElement>("btn-pocion").hidden = true;
    $<HTMLButtonElement>("btn-salir").hidden = false;
  }

  function mostrarMazmorra(): void {
    root.querySelector(".juego")?.classList.remove("en-campamento");
    $("panel-pueblo").hidden = true;
    $("registro").hidden = false;
    $<HTMLButtonElement>("btn-salir").hidden = true;
    $<HTMLButtonElement>("btn-pocion").hidden = !av.decisionPendiente || av.heroe.pociones < 1;
  }

  function actualizarTienda(): void {
    const boton = $<HTMLButtonElement>("btn-comprar-pocion");
    boton.textContent = `Comprar · 35 oro (${av.heroe.pociones} disponibles)`;
    boton.disabled = av.heroe.oro < 35 || av.heroe.pociones >= 3 || av.expedicionActiva;
  }

  function mostrarFinExpedicion(titulo: string, detalle: string): void {
    const capa = document.createElement("div");
    capa.className = "final";
    capa.innerHTML = `<div class="final-caja"><h2>${titulo}</h2><p>${detalle}</p><p>${av.heroe.clase.nombre} · nivel ${av.heroe.nivel}</p><button id="btn-volver-pueblo" type="button">Volver al campamento</button></div>`;
    root.querySelector(".juego")!.appendChild(capa);
    capa.querySelector<HTMLButtonElement>("#btn-volver-pueblo")!.addEventListener("click", () => {
      capa.remove();
      mostrarCampamento();
      pintarHeroe(); pintarEncabezado();
    });
  }

  function pintarHeroe(): void {
    const bonos = bonosDeEquipo(av.heroe.equipo);
    const jugador = crearJugador(clase, av.heroe.nivel, bonos, av.heroe.puntosAsignados);
    const vidaMax = vidaMaxima(jugador);
    const xpMax = xpParaSubir(av.heroe.nivel);

    $("h-avatar").textContent = ICONO_CLASE[clase.id];
    $("h-nombre").textContent = clase.nombre;
    $("h-nivel").textContent = `Nivel ${av.heroe.nivel} · ${av.heroe.puntosDisponibles} puntos disponibles`;
    const vidaVisible = av.expedicionActiva ? Math.min(vidaMax, av.vidaActual) : vidaMax;
    setBarra($("h-vida"), $("h-vida-texto"), vidaVisible, vidaMax);
    setBarra($("h-xp"), $("h-xp-texto"), av.heroe.xp, xpMax);
    $("h-xp-texto").textContent = `XP ${av.heroe.xp} / ${xpMax}`;

    $("h-stats").innerHTML = STATS.map((s) => {
      const extra = bonos[s] > 0 ? ` <em>+${bonos[s]}</em>` : "";
      return `<li class="${s === clase.statPrincipal ? "principal" : ""}"><span>${NOMBRE_STAT[s]}</span><b>${jugador.stats[s]}${extra}</b></li>`;
    }).join("");

    $("h-equipo").innerHTML = slotsParaClase(clase.id).map((slot) => {
      const item = av.heroe.equipo[slot];
      if (!item) {
        return `<div class="slot vacio"><span class="slot-nombre">${ICONO_SLOT[slot]} ${NOMBRE_SLOT[slot]}</span><span class="slot-item">—</span></div>`;
      }
      const bonosTxt = STATS.filter((s) => item.bonos[s] > 0)
        .map((s) => `+${item.bonos[s]} ${NOMBRE_STAT[s]}`)
        .join(" · ");
      return `<div class="slot r-${item.rareza}"><span class="slot-nombre">${ICONO_SLOT[slot]} ${NOMBRE_SLOT[slot]}</span><span class="slot-item">${item.nombre}</span><span class="slot-bonos">${bonosTxt}</span></div>`;
    }).join("");
    pintarGestion();
    pintarDecision();
  }

  function pintarGestion(): void {
    $("oro").textContent = String(av.heroe.oro);
    actualizarTienda();
    const ayudaStat: Record<(typeof STATS)[number], string> = {
      fuerza: clase.statPrincipal === "fuerza" ? `Aumenta el daño de tu ${clase.nombre}.` : "Aumenta ligeramente el daño de todos tus ataques.",
      destreza: clase.statPrincipal === "destreza" ? `Aumenta el daño de tu ${clase.nombre}, los críticos y la posibilidad de actuar primero.` : "Aumenta los críticos y la posibilidad de actuar primero.",
      inteligencia: clase.statPrincipal === "inteligencia" ? `Aumenta el daño de tu ${clase.nombre} y tu defensa.` : "Aumenta tu defensa contra los ataques enemigos.",
      vitalidad: clase.statPrincipal === "vitalidad" ? `Aumenta el daño de tu ${clase.nombre}, te da +8 de vida máxima y +0,5 de defensa por punto.` : "Te da +8 de vida máxima y +0,5 de defensa por punto.",
      suerte: "+1% de probabilidad de crítico por punto y mejores probabilidades de encontrar objetos raros. El crítico tiene un máximo de 50%.",
    };
    const pendientesTotal = STATS.reduce((total, s) => total + puntosPendientes[s], 0);
    const disponibles = av.heroe.puntosDisponibles - pendientesTotal;
    $("puntos").textContent = `${disponibles} puntos disponibles · ${pendientesTotal} sin confirmar`;
    $("reparto").innerHTML = STATS.map((s) => `<div class="stat-accion"><div><span>${NOMBRE_STAT[s]} <b>${av.heroe.puntosAsignados[s]}</b>${puntosPendientes[s] ? ` <em>+${puntosPendientes[s]} por confirmar</em>` : ""}${s === clase.statPrincipal ? " <em>· Principal</em>" : ""}</span><small>${ayudaStat[s]}</small></div><button data-stat="${s}" ${disponibles < 1 ? "disabled" : ""} aria-label="Proponer un punto a ${NOMBRE_STAT[s]}">+</button></div>`).join("");
    $("acciones-puntos").hidden = pendientesTotal === 0;
    $("pendientes-texto").textContent = `${pendientesTotal} punto${pendientesTotal === 1 ? "" : "s"} por asignar`;
    $("inventario-resumen").textContent = `${clase.nombre} · Nivel ${av.heroe.nivel} · ${av.heroe.oro} oro`;
    $("mochila-cupo").textContent = `${av.heroe.inventario.length}/20 espacios`;
    $("equipo-detalle").innerHTML = slotsParaClase(clase.id).map((slot) => {
      const item = av.heroe.equipo[slot];
      const bonos = item ? STATS.filter((s) => item.bonos[s] > 0).map((s) => `+${item.bonos[s]} ${NOMBRE_STAT[s]}`).join(" · ") : "Sin objeto equipado";
      const enRiesgo = av.slotsEquipoEnRiesgo.includes(slot);
      const accionQuitar = !item ? "" : av.expedicionActiva
        ? enRiesgo && av.decisionPendiente ? `<button data-unequip-risk="${slot}">Devolver al botín</button>` : ""
        : `<button data-unequip="${slot}">Quitar</button>`;
      return `<article class="equipo-detalle-slot ${item ? `r-${item.rareza}` : "vacio"}"><div class="equipo-detalle-icono">${ICONO_SLOT[slot]}</div><div class="equipo-detalle-texto"><small>${NOMBRE_SLOT[slot]}${enRiesgo ? ' · <em class="etiqueta-riesgo">EN RIESGO</em>' : ""}</small><b>${item?.nombre ?? "Vacío"}</b><span>${item ? `Nivel ${item.nivelItem} · ${bonos}` : bonos}</span></div>${accionQuitar}</article>`;
    }).join("");
    $("seccion-riesgo").hidden = !av.expedicionActiva;
    $("botin-riesgo").innerHTML = av.botinEnRiesgo.length ? av.botinEnRiesgo.map((item, i) => {
      const bonos = STATS.filter((s) => item.bonos[s] > 0).map((s) => `+${item.bonos[s]} ${NOMBRE_STAT[s]}`).join(" · ");
      const actual = av.heroe.equipo[item.slot];
      const filas = STATS.filter((s) => item.bonos[s] > 0 || (actual?.bonos[s] ?? 0) > 0).map((s) => {
        const antes = actual?.bonos[s] ?? 0, despues = item.bonos[s], cambio = despues - antes;
        return `<tr><th>${NOMBRE_STAT[s]}</th><td>${antes}</td><td>${despues}</td><td class="${cambio > 0 ? "mejora" : cambio < 0 ? "baja" : "igual"}">${cambio > 0 ? `+${cambio}` : cambio}</td></tr>`;
      }).join("");
      const compatible = item.slot !== "arma" || ARMAS_POR_CLASE[clase.id].test(item.nombre);
      const puedeEquipar = av.decisionPendiente && compatible;
      return `<article class="mochila-item r-${item.rareza}"><div class="mochila-item-info"><b>${item.nombre}</b><small>Nivel ${item.nivelItem} · ${bonos}</small><details class="comparacion"><summary>Comparar con ${actual?.nombre ?? "espacio vacío"}</summary><div class="tabla-scroll"><table><thead><tr><th>Atributo</th><th>Ahora</th><th>Objeto</th><th>Cambio</th></tr></thead><tbody>${filas}</tbody></table></div></details></div>${av.expedicionActiva ? `<button data-equip-risk="${i}" ${puedeEquipar ? "" : "disabled"}>Equipar en riesgo</button>` : ""}</article>`;
    }).join("") : `<p class="vacio-texto">Todavía no has encontrado objetos en esta expedición.</p>`;
    $("mochila").innerHTML = av.heroe.inventario.length ? av.heroe.inventario.map((item, i) => {
      const bonos = STATS.filter((s) => item.bonos[s] > 0).map((s) => `+${item.bonos[s]} ${NOMBRE_STAT[s]}`).join(" · ");
      const actual = av.heroe.equipo[item.slot];
      const comparacion = STATS.filter((s) => item.bonos[s] > 0 || (actual?.bonos[s] ?? 0) > 0).map((s) => {
        const antes = actual?.bonos[s] ?? 0, despues = item.bonos[s], cambio = despues - antes;
        const cambioTexto = cambio > 0 ? `+${cambio}` : String(cambio);
        return `<tr><th>${NOMBRE_STAT[s]}</th><td>${antes}</td><td>${despues}</td><td class="${cambio > 0 ? "mejora" : cambio < 0 ? "baja" : "igual"}">${cambioTexto}</td></tr>`;
      }).join("");
      const actualTexto = actual ? actual.nombre : "Espacio vacío";
      const compatible = item.slot !== "arma" || ARMAS_POR_CLASE[clase.id].test(item.nombre);
      const etiquetaEquipar = av.expedicionActiva ? "Equipar · protegido" : "Equipar";
      const puedeEquipar = compatible && (!av.expedicionActiva || av.decisionPendiente);
      return `<article class="mochila-item r-${item.rareza}"><div class="mochila-item-info"><b>${item.nombre}</b><small>Nivel ${item.nivelItem} · ${bonos}${compatible ? av.expedicionActiva ? " · Quedará protegido" : "" : ` · No compatible con ${clase.nombre}`}</small><details class="comparacion"><summary>Comparar con ${actualTexto}</summary><div class="tabla-scroll"><table><thead><tr><th>Atributo</th><th>Ahora</th><th>Objeto</th><th>Cambio</th></tr></thead><tbody>${comparacion}</tbody></table></div></details></div><div><button data-equip="${i}" ${puedeEquipar ? "" : "disabled title='Disponible entre combates'"}>${etiquetaEquipar}</button><button data-sell="${i}" ${av.expedicionActiva ? "disabled title='Disponible en el campamento'" : ""}>Vender · ${Math.max(1, item.nivelItem * 4)} oro</button></div></article>`;
    }).join("") : `<p class="vacio-texto">Mochila vacía. El botín de las victorias aparecerá aquí.</p>`;
  }

  function pintarEnemigo(enemigo: EnemyDef): void {
    const c = crearEnemigo(enemigo);
    const vidaMax = vidaMaxima(c);
    $("e-avatar").textContent = iconoEnemigo(enemigo.id);
    $("e-nombre").textContent = enemigo.nombre;
    $("e-nivel").textContent = `Nivel ${enemigo.nivel}`;
    setBarra($("e-vida"), $("e-vida-texto"), vidaMax, vidaMax);
    $("e-stats").innerHTML = STATS.filter((s) => enemigo.stats[s] > 0)
      .map((s) => `<li><span>${NOMBRE_STAT[s]}</span><b>${enemigo.stats[s]}</b></li>`)
      .join("");
  }

  // ---------- Animación del combate ----------
  async function animarCombate(r: ResultadoPelea): Promise<void> {
    const { combate, enemigo } = r;
    const tHeroe = $("tarjeta-heroe");
    const tEnemigo = $("tarjeta-enemigo");
    setBarra($("h-vida"), $("h-vida-texto"), combate.vidaInicialJugador, combate.vidaMaxJugador);
    setBarra($("e-vida"), $("e-vida-texto"), combate.vidaMaxEnemigo, combate.vidaMaxEnemigo);

    for (const ev of combate.eventos) {
      await dormir(PAUSA_GOLPE_MS);
      if (!activo) return;

      const atacaJugador = ev.atacante === "jugador";
      const tDefensor = atacaJugador ? tEnemigo : tHeroe;
      const tAtacante = atacaJugador ? tHeroe : tEnemigo;

      setBarra($("h-vida"), $("h-vida-texto"), ev.vidaJugador, combate.vidaMaxJugador);
      setBarra($("e-vida"), $("e-vida-texto"), ev.vidaEnemigo, combate.vidaMaxEnemigo);
      sacudir(tDefensor);
      flotar(tDefensor, `-${ev.danio}`, ev.critico ? "critico" : "danio");

      const quien = atacaJugador ? clase.nombre : enemigo.nombre;
      const aQuien = atacaJugador ? enemigo.nombre : clase.nombre;
      log(
        `${quien} golpea a ${aQuien} por ${ev.danio}${ev.critico ? " (¡CRÍTICO!)" : ""}`,
        `${atacaJugador ? "l-golpe-heroe" : "l-golpe-enemigo"}${ev.critico ? " l-critico" : ""}`,
      );
      if (ev.reflejo > 0) {
        flotar(tAtacante, `-${ev.reflejo}`, "reflejo");
        log(`${aQuien} refleja ${ev.reflejo} de daño`, "l-reflejo");
      }
    }
  }

  function aplicarResultado(r: ResultadoPelea): void {
    const victoria = r.combate.ganador === "jugador";
    log(
      victoria ? `¡Victoria! +${r.xpGanada} XP` : `Derrota... +${r.xpGanada} XP de consuelo`,
      victoria ? "l-victoria" : "l-derrota",
    );
    if (r.nivelesSubidos > 0) log(`⬆ ¡Subes al nivel ${av.heroe.nivel}!`, "l-nivel");
    if (r.botin && r.botinGuardado) logItem(r.botin, false);
    else if (r.botin) log(`🎁 ${describirItem(r.botin)} · mochila llena, no se guardó.`, "l-derrota");
    if (victoria) log(`🪙 +${5 + r.enemigo.nivel * 3} oro en riesgo · vida al salir: ${av.vidaActual}`, "l-victoria");
    if (r.evento) log(`✨ ${r.evento}`, "l-etapa");
    pintarHeroe();
    pintarEncabezado();
    if (r.murio) {
      const salaFinal = av.etapa;
      const perdida = perderExpedicion(av, vidaMaxActual());
      mensajePueblo = `Caíste en la sala ${salaFinal}. Conservaste la experiencia; perdiste ${perdida.objetosAsegurados} objetos y ${perdida.oroAsegurado} de oro de la expedición. Tu equipo sigue intacto; la próxima expedición empieza en la sala 1.`;
      guardarPartida(av);
      pintarHeroe(); pintarEncabezado();
      mostrarFinExpedicion("☠ La expedición terminó", mensajePueblo);
      iniciarSiguiente?.();
      return;
    }

    if (av.etapa >= enemigos.length) {
      av.salaDesbloqueada = 1;
      const asegurado = retirarseExpedicion(av, vidaMaxActual());
      mensajePueblo = `¡Jefe final derrotado! Aseguraste ${asegurado.objetosAsegurados} objetos y ${asegurado.oroAsegurado} de oro.`;
      guardarPartida(av);
      pintarHeroe(); pintarEncabezado();
      mostrarFinExpedicion("🏆 ¡Mazmorra completada!", mensajePueblo);
      iniciarSiguiente?.();
      return;
    }

    guardarPartida(av);
    $("btn-continuar").textContent = `Continuar a sala ${av.etapa + 1} · arriesgarlo todo`;
    $<HTMLButtonElement>("btn-continuar").disabled = false;
    $<HTMLButtonElement>("btn-retirarse").hidden = false;
  }

  // ---------- Bucle principal ----------
  async function bucle(): Promise<void> {
    pintarHeroe();
    pintarEncabezado();
    if (continuada && av.expedicionActiva) log(`Expedición retomada en la sala ${av.etapa}.`, "l-etapa");
    if (!av.expedicionActiva) mostrarCampamento();
    while (activo) {
      if (!av.expedicionActiva) {
        mostrarCampamento();
        await esperarSiguiente();
        continue;
      }
      if (av.decisionPendiente) {
        mostrarMazmorra();
        $("btn-continuar").textContent = `Continuar a sala ${av.etapa + 1} · arriesgarlo todo`;
        $<HTMLButtonElement>("btn-continuar").disabled = false;
        $<HTMLButtonElement>("btn-retirarse").hidden = false;
        $<HTMLButtonElement>("btn-pocion").hidden = av.heroe.pociones < 1;
        await esperarSiguiente();
        continue;
      }

      mostrarMazmorra();
      const enemigoId = av.enemigosExpedicion[av.etapa - 1];
      const enemigo = enemigos.find((candidato) => candidato.id === enemigoId) ?? enemigos[av.etapa - 1];
      $("btn-continuar").textContent = "⚔ Combate en curso…";
      $<HTMLButtonElement>("btn-continuar").disabled = true;
      $<HTMLButtonElement>("btn-retirarse").hidden = true;
      $<HTMLButtonElement>("btn-pocion").hidden = true;
      guardarPartida(av); // semilla guardada antes de resolver: recargar no cambia el resultado
      const rngPelea = crearRng(av.semillaPelea);
      pintarEnemigo(enemigo);
      log(
        `— Sala ${av.etapa} · pelea #${av.peleas + 1}: ${clase.nombre} (nv ${av.heroe.nivel}) vs ${enemigo.nombre} (nv ${enemigo.nivel})`,
        "l-titulo",
      );
      const resultado = siguientePelea(av, enemigos, rngPelea);
      await animarCombate(resultado);
      if (!activo) return;
      aplicarResultado(resultado);
    }
  }

  // ---------- Controles ----------
  $("reparto").addEventListener("click", (event) => {
    const stat = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-stat]")?.dataset.stat as keyof typeof av.heroe.puntosAsignados | undefined;
    const pendientesTotal = STATS.reduce((total, s) => total + puntosPendientes[s], 0);
    if (!stat || av.heroe.puntosDisponibles - pendientesTotal < 1) return;
    puntosPendientes[stat]++;
    pintarGestion();
  });
  $("cancelar-puntos").addEventListener("click", () => {
    for (const stat of STATS) puntosPendientes[stat] = 0;
    pintarGestion();
  });
  $("confirmar-puntos").addEventListener("click", () => {
    for (const stat of STATS) {
      av.heroe.puntosDisponibles -= puntosPendientes[stat];
      av.heroe.puntosAsignados[stat] += puntosPendientes[stat];
      puntosPendientes[stat] = 0;
    }
    pintarHeroe(); guardarPartida(av);
    log("Puntos de atributo confirmados.", "l-etapa");
  });
  $("mochila").addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button"); if (!button) return;
    if (button.dataset.equip !== undefined) {
      if (av.expedicionActiva && !av.decisionPendiente) return;
      const index = Number(button.dataset.equip), item = av.heroe.inventario[index];
      if (!item) return;
      if (item.slot === "arma" && !ARMAS_POR_CLASE[clase.id].test(item.nombre)) return;
      const anterior = av.heroe.equipo[item.slot];
      const anteriorEnRiesgo = av.expedicionActiva && av.slotsEquipoEnRiesgo.includes(item.slot);
      if (anterior) {
        if (anteriorEnRiesgo) av.botinEnRiesgo.push(anterior);
        else av.heroe.inventario.push(anterior);
      }
      av.heroe.equipo[item.slot] = item;
      av.heroe.inventario.splice(index, 1);
      if (av.expedicionActiva) {
        av.equipoProtegido[item.slot] = item;
        av.slotsEquipoEnRiesgo = av.slotsEquipoEnRiesgo.filter((slot) => slot !== item.slot);
      }
      log(anterior ? `Equipaste ${item.nombre}; ${anterior.nombre} ${anteriorEnRiesgo ? "volvió al botín en riesgo" : "volvió a tu mochila"}.` : `Equipaste ${item.nombre}${av.expedicionActiva ? "; queda protegido" : ""}.`, "l-etapa");
    } else if (button.dataset.sell !== undefined) {
      if (av.expedicionActiva) return;
      const index = Number(button.dataset.sell), item = av.heroe.inventario[index]; if (!item) return;
      av.heroe.oro += Math.max(1, item.nivelItem * 4); av.heroe.inventario.splice(index, 1);
    }
    pintarHeroe(); guardarPartida(av);
  });
  $("botin-riesgo").addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-equip-risk]");
    if (!button || !av.expedicionActiva || !av.decisionPendiente) return;
    const index = Number(button.dataset.equipRisk);
    const nuevo = av.botinEnRiesgo[index];
    if (!nuevo || (nuevo.slot === "arma" && !ARMAS_POR_CLASE[clase.id].test(nuevo.nombre))) return;
    const anterior = av.heroe.equipo[nuevo.slot];
    if (anterior && av.slotsEquipoEnRiesgo.includes(nuevo.slot)) av.botinEnRiesgo.push(anterior);
    av.botinEnRiesgo.splice(index, 1);
    av.heroe.equipo[nuevo.slot] = nuevo;
    if (!av.slotsEquipoEnRiesgo.includes(nuevo.slot)) av.slotsEquipoEnRiesgo.push(nuevo.slot);
    log(`Equipaste ${nuevo.nombre}; queda en riesgo hasta que asegures la expedición.`, "l-etapa");
    pintarHeroe(); guardarPartida(av);
  });
  $("decision-mercader").addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-mercader]");
    if (!button || !av.decisionPendiente) return;
    const compra = protegerBotinConMercader(av, Number(button.dataset.mercader));
    if (!compra) return;
    log(`🤝 Protegiste ${compra.item.nombre} por ${compra.coste} de oro de la expedición.`, "l-etapa");
    guardarPartida(av);
    pintarHeroe(); pintarEncabezado();
  });
  $("equipo-detalle").addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-unequip], [data-unequip-risk]");
    const slot = (button?.dataset.unequipRisk ?? button?.dataset.unequip) as (typeof SLOTS)[number] | undefined;
    if (!slot) return;
    const item = av.heroe.equipo[slot];
    if (av.expedicionActiva) {
      if (!av.decisionPendiente || !av.slotsEquipoEnRiesgo.includes(slot) || !item) return;
      av.botinEnRiesgo.push(item);
      const protegido = av.equipoProtegido[slot];
      if (protegido) av.heroe.equipo[slot] = protegido;
      else delete av.heroe.equipo[slot];
      av.slotsEquipoEnRiesgo = av.slotsEquipoEnRiesgo.filter((s) => s !== slot);
    } else if (item) {
      av.heroe.inventario.push(item);
      delete av.heroe.equipo[slot];
    }
    pintarHeroe(); guardarPartida(av);
  });
  const modalInventario = $("inventario-modal");
  $<HTMLButtonElement>("btn-inventario").addEventListener("click", () => { modalInventario.hidden = false; });
  $<HTMLButtonElement>("cerrar-inventario").addEventListener("click", () => { modalInventario.hidden = true; });
  modalInventario.addEventListener("click", (event) => { if (event.target === modalInventario) modalInventario.hidden = true; });
  $<HTMLButtonElement>("btn-velocidad").addEventListener("click", (event) => {
    velocidad = VELOCIDADES[(VELOCIDADES.indexOf(velocidad) + 1) % VELOCIDADES.length];
    (event.currentTarget as HTMLButtonElement).textContent = `Velocidad x${velocidad}`;
  });
  $<HTMLButtonElement>("btn-continuar").addEventListener("click", () => {
    if (!av.expedicionActiva) {
      iniciarExpedicion(av, vidaMaxActual(), enemigos);
      mensajePueblo = "";
      guardarPartida(av);
      mostrarMazmorra();
      pintarHeroe(); pintarEncabezado();
      log("Entras a la mazmorra. El botín y el oro de cada sala estarán en riesgo hasta que te retires.", "l-etapa");
    } else if (av.decisionPendiente) {
      const vidaAnterior = av.vidaActual;
      continuarExpedicion(av, vidaMaxActual());
      const recuperada = av.vidaActual - vidaAnterior;
      guardarPartida(av);
      pintarHeroe(); pintarEncabezado();
      if (recuperada > 0) log(`Recuperación entre salas: +${recuperada} vida.`, "l-victoria");
      log(`Decides seguir hacia la sala ${av.etapa}.`, "l-etapa");
    } else return;
    const continuar = iniciarSiguiente; iniciarSiguiente = null; continuar?.();
  });
  $<HTMLButtonElement>("btn-retirarse").addEventListener("click", () => {
    if (!av.expedicionActiva || !av.decisionPendiente) return;
    const asegurado = retirarseExpedicion(av, vidaMaxActual());
      mensajePueblo = `Te retiraste a tiempo: aseguraste ${asegurado.objetosAsegurados} objetos y ${asegurado.oroAsegurado} de oro. Tu equipo y experiencia están a salvo; la próxima expedición empieza en la sala 1.`;
    guardarPartida(av); pintarHeroe(); pintarEncabezado();
    mostrarFinExpedicion("↩ Expedición asegurada", mensajePueblo);
    iniciarSiguiente?.();
  });

  $<HTMLButtonElement>("btn-comprar-pocion").addEventListener("click", () => {
    if (av.expedicionActiva || av.heroe.oro < 35 || av.heroe.pociones >= 3) return;
    av.heroe.oro -= 35;
    av.heroe.pociones++;
    mensajePueblo = `Compraste una poción. Tienes ${av.heroe.pociones}.`;
    guardarPartida(av);
    pintarHeroe();
  });

  $<HTMLButtonElement>("btn-pocion").addEventListener("click", () => {
    if (!av.expedicionActiva || !av.decisionPendiente || av.heroe.pociones < 1) return;
    const maximo = vidaMaxActual();
    const antes = av.vidaActual;
    av.vidaActual = Math.min(maximo, av.vidaActual + Math.ceil(maximo * 0.35));
    if (av.vidaActual === antes) return;
    av.heroe.pociones--;
    log(`Usaste una poción: recuperas ${av.vidaActual - antes} de vida.`, "l-victoria");
    guardarPartida(av);
    pintarHeroe(); pintarEncabezado();
    $<HTMLButtonElement>("btn-pocion").hidden = av.heroe.pociones < 1;
  });

  $<HTMLButtonElement>("btn-salir").addEventListener("click", () => {
    if (av.expedicionActiva) return;
    const confirmado = window.confirm("Cambiar de personaje borrará esta partida guardada. ¿Quieres continuar?");
    if (!confirmado) return;
    borrarPartida();
    activo = false;
    iniciarSiguiente?.();
    alCambiarPersonaje();
  });

  void bucle();
}
