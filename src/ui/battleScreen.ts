import type { ClassDef, EnemyDef, Item } from "../core/types";
import { crearAventura, siguientePelea } from "../core/aventura";
import type { Aventura, ResultadoPelea } from "../core/aventura";
import { borrarPartida, guardarPartida } from "../core/guardado";
import { crearEnemigo, crearJugador, crearRng, vidaMaxima } from "../core/combat";
import { bonosDeEquipo, describirItem, SLOTS } from "../core/loot";
import { VICTORIAS_POR_ETAPA, xpParaSubir } from "../core/progression";
import { ICONO_CLASE, ICONO_SLOT, NOMBRE_SLOT, NOMBRE_STAT, STATS, iconoEnemigo } from "./utils";

export interface OpcionesJuego {
  clase: ClassDef;
  enemigos: EnemyDef[]; // ordenados de menor a mayor dificultad
  alSalir: () => void;
    aventura?: Aventura; // si viene, se continúa una partida guardada
}

const VELOCIDADES = [1, 2, 4, 8];
const PAUSA_GOLPE_MS = 450;
const PAUSA_ENTRE_PELEAS_MS = 900;
const MAX_LINEAS_LOG = 80;

const PLANTILLA = `
<div class="juego">
  <header class="barra-superior">
    <div class="etapa">
      <div id="etapa-texto" class="etapa-texto"></div>
      <div class="barra progreso"><div id="etapa-barra" class="relleno"></div><span id="etapa-victorias" class="texto"></span></div>
    </div>
    <div class="contadores"><span id="c-peleas"></span><span id="c-derrotas"></span></div>
  </header>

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

  <footer class="controles">
    <button id="btn-pausa" type="button">⏸ Pausar</button>
    <button id="btn-vel" type="button">Velocidad x1</button>
    <button id="btn-salir" type="button">↩ Cambiar de clase</button>
  </footer>
</div>`;

export function iniciarJuego(root: HTMLElement, opciones: OpcionesJuego): void {
  const { clase, enemigos, alSalir } = opciones;
  const continuada = opciones.aventura !== undefined;
  const av = opciones.aventura ?? crearAventura(clase);
  const rng = crearRng(Date.now());

  let velocidad = VELOCIDADES[0];
  let pausado = false;
  let activo = true;

  root.innerHTML = PLANTILLA;
  const $ = <T extends HTMLElement = HTMLElement>(id: string): T => root.querySelector<T>(`#${id}`)!;

  // ---------- Utilidades de interfaz ----------
  const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms / velocidad));

  async function esperarPausa(): Promise<void> {
    while (pausado && activo) await new Promise<void>((r) => setTimeout(r, 100));
  }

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
    linea.appendChild(document.createTextNode(equipado ? " → ¡equipado!" : " → descartado"));
    $("registro").scrollTop = $("registro").scrollHeight;
  }

  // ---------- Pintar pantalla ----------
  function pintarEncabezado(): void {
    const enemigo = enemigos[av.etapa - 1];
    $("etapa-texto").textContent = `Etapa ${av.etapa} de ${enemigos.length} · ${enemigo.nombre}`;
    $("etapa-barra").style.width = `${(av.victoriasEnEtapa / VICTORIAS_POR_ETAPA) * 100}%`;
    $("etapa-victorias").textContent = `${av.victoriasEnEtapa}/${VICTORIAS_POR_ETAPA} victorias`;
    $("c-peleas").textContent = `⚔ ${av.peleas} peleas`;
    $("c-derrotas").textContent = `☠ ${av.derrotas} derrotas`;
  }

  function pintarHeroe(): void {
    const bonos = bonosDeEquipo(av.heroe.equipo);
    const jugador = crearJugador(clase, av.heroe.nivel, bonos);
    const vidaMax = vidaMaxima(jugador);
    const xpMax = xpParaSubir(av.heroe.nivel);

    $("h-avatar").textContent = ICONO_CLASE[clase.id];
    $("h-nombre").textContent = clase.nombre;
    $("h-nivel").textContent = `Nivel ${av.heroe.nivel}`;
    setBarra($("h-vida"), $("h-vida-texto"), vidaMax, vidaMax);
    setBarra($("h-xp"), $("h-xp-texto"), av.heroe.xp, xpMax);
    $("h-xp-texto").textContent = `XP ${av.heroe.xp} / ${xpMax}`;

    $("h-stats").innerHTML = STATS.map((s) => {
      const extra = bonos[s] > 0 ? ` <em>+${bonos[s]}</em>` : "";
      return `<li class="${s === clase.statPrincipal ? "principal" : ""}"><span>${NOMBRE_STAT[s]}</span><b>${jugador.stats[s]}${extra}</b></li>`;
    }).join("");

    $("h-equipo").innerHTML = SLOTS.map((slot) => {
      const item = av.heroe.equipo[slot];
      if (!item) {
        return `<div class="slot vacio"><span class="slot-nombre">${ICONO_SLOT[slot]} ${NOMBRE_SLOT[slot]}</span><span class="slot-item">—</span></div>`;
      }
      const bonosTxt = STATS.filter((s) => item.bonos[s] > 0)
        .map((s) => `+${item.bonos[s]} ${NOMBRE_STAT[s]}`)
        .join(" · ");
      return `<div class="slot r-${item.rareza}"><span class="slot-nombre">${ICONO_SLOT[slot]} ${NOMBRE_SLOT[slot]}</span><span class="slot-item">${item.nombre}</span><span class="slot-bonos">${bonosTxt}</span></div>`;
    }).join("");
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
    setBarra($("h-vida"), $("h-vida-texto"), combate.vidaMaxJugador, combate.vidaMaxJugador);
    setBarra($("e-vida"), $("e-vida-texto"), combate.vidaMaxEnemigo, combate.vidaMaxEnemigo);

    for (const ev of combate.eventos) {
      await esperarPausa();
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
    if (r.botin) logItem(r.botin, r.equipado);
    if (r.avanzoEtapa) log(`➜ Avanzas a la etapa ${av.etapa}: ${enemigos[av.etapa - 1].nombre}`, "l-etapa");
    if (r.retrocedioEtapa) log(`⬅ Retrocedes a la etapa ${av.etapa}`, "l-etapa");
    pintarHeroe();
    pintarEncabezado();
    if (av.completada) borrarPartida();
    else guardarPartida(av); // se guarda al terminar cada pelea
  }

  function mostrarFinal(): void {
    const capa = document.createElement("div");
    capa.className = "final";
    capa.innerHTML = `
      <div class="final-caja">
        <h2>🏆 ¡Aventura completada!</h2>
        <p>${clase.nombre} nivel ${av.heroe.nivel}</p>
        <p>${av.peleas} peleas · ${av.derrotas} derrotas</p>
        <button id="btn-otra" type="button">Jugar otra vez</button>
      </div>`;
    root.querySelector(".juego")!.appendChild(capa);
    capa.querySelector<HTMLButtonElement>("#btn-otra")!.addEventListener("click", () => {
      activo = false;
      alSalir();
    });
  }

  // ---------- Bucle principal ----------
  async function bucle(): Promise<void> {
    pintarHeroe();
    pintarEncabezado();
    if (continuada) log(`Partida cargada: ${clase.nombre} nivel ${av.heroe.nivel}, etapa ${av.etapa}.`, "l-etapa");
    while (activo && !av.completada) {
      await esperarPausa();
      if (!activo) return;

      const enemigo = enemigos[av.etapa - 1];
      pintarEnemigo(enemigo);
      log(
        `— Pelea #${av.peleas + 1}: ${clase.nombre} (nv ${av.heroe.nivel}) vs ${enemigo.nombre} (nv ${enemigo.nivel})`,
        "l-titulo",
      );
      const resultado = siguientePelea(av, enemigos, rng); // el resultado ya está decidido...
      await animarCombate(resultado); // ...y la pantalla lo va mostrando golpe a golpe
      if (!activo) return;
      aplicarResultado(resultado);
      await dormir(PAUSA_ENTRE_PELEAS_MS);
    }
    if (activo && av.completada) mostrarFinal();
  }

  // ---------- Controles ----------
  const btnPausa = $<HTMLButtonElement>("btn-pausa");
  btnPausa.addEventListener("click", () => {
    pausado = !pausado;
    btnPausa.textContent = pausado ? "▶ Reanudar" : "⏸ Pausar";
  });

  const btnVel = $<HTMLButtonElement>("btn-vel");
  btnVel.addEventListener("click", () => {
    velocidad = VELOCIDADES[(VELOCIDADES.indexOf(velocidad) + 1) % VELOCIDADES.length];
    btnVel.textContent = `Velocidad x${velocidad}`;
  });

  $<HTMLButtonElement>("btn-salir").addEventListener("click", () => {
    activo = false;
    alSalir();
  });

  void bucle();
}