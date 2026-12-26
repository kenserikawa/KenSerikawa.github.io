const { api: API, turnstile: TURNSTILE } = window.CUNADO;
const CLAVE_GUSTAN = 'cunado-de-la-noche:me-gusta';
const CLAVE_MARCOS = 'cunado-de-la-noche:marcos';
const CLAVE_VISITANTE = 'cunado-de-la-noche:visitante';
const CLAVE_REPORTADAS = 'cunado-de-la-noche:reportadas';
const POR_PAGINA = 24;
const CATEGORIAS = {
  'Comida': 'comida',
  'Vino y copas': 'vino',
  'Dinero y pisos': 'dinero',
  'Coche y carretera': 'coche',
  'Tecnología': 'tecnologia',
  'Familia': 'familia',
  'Lotería': 'loteria',
  'Salud': 'salud',
  'Política': 'politica',
  'Religión': 'religion',
  'Fútbol': 'futbol',
  'Trabajo': 'trabajo',
  'Viajes': 'viajes',
  'En mis tiempos': 'tiempos',
  'Otros temas': 'otros',
};

// De menor a mayor cuñadismo. «hasta» traduce el nivel inicial de cada cita (1 a 10) a un marco.
const MARCOS = [
  { id: 'madera', nombre: 'Madera', cuanto: 'apenas', hasta: 6 },
  { id: 'bronce', nombre: 'Bronce', cuanto: 'un poco', hasta: 7 },
  { id: 'plata', nombre: 'Plata', cuanto: 'bastante', hasta: 8 },
  { id: 'oro', nombre: 'Oro', cuanto: 'mucho', hasta: 9 },
  { id: 'gala', nombre: 'Gala', cuanto: 'cuñadísimo', hasta: 10 },
];
const VOTOS_DE_SALIDA = 1; // el nivel inicial cuenta como un voto más: así cada voto se nota
const MINIMOS = [1.5, 2.5, 3.5, 4.3]; // media necesaria para bronce, plata, oro y gala
const AUTORES = ['El cuñado', 'La cuñada', 'El tío', 'La tía', 'El suegro', 'La suegra', 'El abuelo', 'La abuela', 'El primo', 'La prima'];

/** Marco de una cita, del 1 (madera) al 5 (gala), según la media de los votos. */
function nivelDe(cita) {
  const [suma, n] = estado.niveles[cita.id] ?? [0, 0];
  const inicial = MARCOS.findIndex((m) => cita.nivel <= m.hasta) + 1;
  const media = (inicial * VOTOS_DE_SALIDA + suma) / (VOTOS_DE_SALIDA + n);
  return 1 + MINIMOS.filter((minimo) => media >= minimo).length;
}
const marcoDe = (cita) => MARCOS[nivelDe(cita) - 1];

const $ = (id) => document.getElementById(id);
const estado = {
  base: [], citas: [], delDia: null, destacada: null,
  categoria: null, busqueda: '', orden: '', visibles: POR_PAGINA,
  conectado: false, likes: {}, gustan: new Set(leer(CLAVE_GUSTAN, [])), enviando: new Set(),
  reportadas: new Set(leer(CLAVE_REPORTADAS, [])),
  niveles: {}, misMarcos: leer(CLAVE_MARCOS, {}), enviandoMarco: new Set(),
};

/* ---------- Navegador y servidor ---------- */

function leer(clave, siFalta) {
  try {
    return JSON.parse(localStorage.getItem(clave)) ?? siFalta;
  } catch {
    return siFalta;
  }
}

function guardar(clave, valor) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch { /* sin almacenamiento: vale para esta visita */ }
}

let visitante = leer(CLAVE_VISITANTE, null);
function idVisitante() {
  if (!visitante) guardar(CLAVE_VISITANTE, visitante = crypto.randomUUID());
  return visitante;
}

async function pedir(ruta, cuerpo) {
  const respuesta = await fetch(API + ruta, {
    signal: AbortSignal.timeout(10000),
    ...(cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }),
  });
  const datos = await respuesta.json();
  if (!respuesta.ok) throw Object.assign(new Error(datos.error), { deServidor: true, campo: datos.campo });
  return datos;
}

const explicar = (error) => (error.deServidor ? error.message : 'No hay conexión con el servidor. Prueba otra vez en un momento.');

async function conectar() {
  if (!API) return;
  try {
    const { frases, likes, niveles = {}, ocultas = [] } = await pedir('/api/frases');
    estado.likes = likes;
    estado.niveles = niveles;
    const fuera = new Set([...ocultas, ...estado.reportadas]);
    estado.citas = [...frases, ...estado.base].filter((c) => !fuera.has(c.id));
    estado.citas.forEach(indexar);
    estado.conectado = true;
  } catch (error) {
    console.warn('Sin servidor de likes:', error);
    return;
  }
  for (const id of ['palmares', 'colgar', 'ir-colgar', 'orden-caja', 'privacidad', 'votar-destacada', 'como-votar']) $(id).hidden = false;
  const pedida = Number(new URLSearchParams(location.search).get('cita'));
  const enviada = pedida > estado.base.length && estado.citas.find((c) => c.id === pedida);
  if (!estado.citas.includes(estado.delDia)) estado.delDia = citaDelDia(estado.citas.filter((c) => estado.base.includes(c)));
  if (enviada) destacar(enviada, 'Te han enviado esta cita');
  else destacar(estado.citas.includes(estado.destacada) ? estado.destacada : estado.delDia, $('destacada-titulo').textContent);
  pintarGaleria();
  pintarLikes();
}

/* ---------- Me gusta ---------- */

const CORAZON = 'M12 20.7 4.2 13a5 5 0 0 1 7.100-7.100l.7.7.7-.7a5 5 0 0 1 7.100 7.100z';

function fijarLike(id, gusta) {
  if (estado.gustan.has(id) === gusta) return;
  if (gusta) estado.gustan.add(id);
  else estado.gustan.delete(id);
  estado.likes[id] = Math.max(0, (estado.likes[id] ?? 0) + (gusta ? 1 : -1));
  guardar(CLAVE_GUSTAN, [...estado.gustan]);
  pintarLikes();
}

async function alternarLike(id) {
  const activo = !estado.gustan.has(id);
  fijarLike(id, activo);
  document.querySelectorAll(`[data-votar="${id}"]`).forEach((b) => animarCorazon(b, activo));
  if (activo) navigator.vibrate?.(12);

  // El corazón responde al instante; si se pulsa varias veces seguidas, solo se envía el estado final.
  if (estado.enviando.has(id)) return;
  estado.enviando.add(id);
  let confirmado = !activo;
  try {
    while (estado.gustan.has(id) !== confirmado) {
      const enviado = estado.gustan.has(id);
      const { n } = await pedir('/api/likes', { id, visitante: idVisitante(), activo: enviado });
      confirmado = enviado;
      if (estado.gustan.has(id) === enviado) {
        estado.likes[id] = n;
        pintarLikes();
      }
    }
  } catch (error) {
    fijarLike(id, confirmado);
    avisar(explicar(error));
  } finally {
    estado.enviando.delete(id);
  }
}

function pintarLikes() {
  pintarPodio();
  document.querySelectorAll('[data-votar]').forEach(pintarBotonLike);
}

function pintarBotonLike(boton) {
  const id = Number(boton.dataset.votar);
  const n = estado.likes[id] ?? 0;
  if (!boton.firstElementChild) {
    boton.innerHTML = `<span class="latido"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CORAZON}"/></svg></span><span class="cifra"></span>`;
  }
  boton.hidden = !estado.conectado;
  boton.querySelector('.cifra').textContent = n || '';
  boton.setAttribute('aria-pressed', String(estado.gustan.has(id)));
  boton.setAttribute('aria-label', `Me gusta (${n}): ${estado.citas.find((c) => c.id === id)?.texto}`);
}

/* ---------- Nivel de cuñadismo ---------- */

const citaDe = (id) => estado.citas.find((c) => c.id === id);

function fijarMarco(id, marco) {
  const antes = estado.misMarcos[id] ?? 0;
  const [suma, n] = estado.niveles[id] ?? [0, 0];
  estado.niveles[id] = [suma - antes + marco, n - (antes ? 1 : 0) + (marco ? 1 : 0)];
  if (marco) estado.misMarcos[id] = marco;
  else delete estado.misMarcos[id];
  guardar(CLAVE_MARCOS, estado.misMarcos);
  pintarNivel(id);
}

async function votarMarco(id, elegido) {
  const previo = estado.misMarcos[id] ?? 0;
  fijarMarco(id, elegido === previo ? 0 : elegido); // tocar el mismo marco retira el voto
  $('anuncio').textContent = segun(citaDe(id));
  navigator.vibrate?.(12);
  if (estado.enviandoMarco.has(id)) return;
  estado.enviandoMarco.add(id);
  let confirmado = previo;
  try {
    while ((estado.misMarcos[id] ?? 0) !== confirmado) {
      const marco = estado.misMarcos[id] ?? 0;
      const { suma, n } = await pedir('/api/niveles', { id, visitante: idVisitante(), marco });
      confirmado = marco;
      if ((estado.misMarcos[id] ?? 0) === marco) {
        estado.niveles[id] = [suma, n];
        pintarNivel(id);
      }
    }
  } catch (error) {
    fijarMarco(id, confirmado);
    avisar(explicar(error));
  } finally {
    estado.enviandoMarco.delete(id);
  }
}

/** Repinta los cuadros de una cita y, si ha cambiado de marco, lo celebra o lo lamenta. */
function pintarNivel(id) {
  const cita = citaDe(id);
  const nuevo = nivelDe(cita);
  document.querySelectorAll(`.marco[data-cita="${id}"]`).forEach((marco) => {
    const antes = MARCOS.findIndex((m) => m.id === marco.dataset.marco) + 1;
    if (antes === nuevo) return;
    marco.dataset.marco = MARCOS[nuevo - 1].id;
    marco.querySelector('.oculto').textContent = textoNivel(cita);
    animarMarco(marco, nuevo > antes);
  });
  document.querySelectorAll(`.abrir-nivel[data-nivel-de="${id}"]`).forEach((b) => pintarBotonNivel(b, cita));
  if (selector.cita === cita) pintarOpciones($('selector-opciones'), $('selector-segun'), cita);
}

const textoNivel = (cita) => `. Nivel de cuñadismo: ${nivelDe(cita)} de 5.`;

function segun(cita) {
  if (!estado.conectado) return '';
  const n = estado.niveles[cita.id]?.[1] ?? 0;
  const mio = MARCOS[(estado.misMarcos[cita.id] ?? 0) - 1];
  const quien = n ? `${marcoDe(cita).nombre}, según ${plural(n, 'cuñado')}.` : `${marcoDe(cita).nombre} de salida. Aún no ha votado nadie.`;
  return mio ? `${quien} Tu voto: ${mio.nombre.toLowerCase()}.` : quien;
}

function pintarBotonNivel(boton, cita) {
  boton.hidden = !estado.conectado || !HTMLElement.prototype.showPopover;
  boton.dataset.nivelDe = cita.id;
  boton.setAttribute('aria-label', `Votar el nivel de cuñadismo. ${segun(cita)}`);
}

function pintarOpciones(lista, pie, cita) {
  if (!lista.children.length) {
    lista.replaceChildren(...MARCOS.map((m, i) => {
      const li = crear('li', '', '');
      const boton = crear('button', 'opcion', '');
      boton.type = 'button';
      boton.dataset.elegir = i + 1;
      const muestra = crear('span', 'marco muestra', '');
      muestra.dataset.marco = m.id;
      muestra.append(crear('span', 'lienzo', ''));
      const nombre = crear('span', 'nombre', m.nombre);
      nombre.append(crear('span', 'rango', ''));
      boton.append(muestra, nombre);
      li.append(boton);
      return li;
    }));
  }
  lista.dataset.cita = cita.id;
  const mio = estado.misMarcos[cita.id] ?? 0;
  [...lista.children].forEach((li, i) => {
    const boton = li.firstElementChild;
    const actual = (mio || nivelDe(cita)) === i + 1; // lo que has votado o, si no has votado, cómo está
    boton.disabled = !estado.conectado;
    boton.classList.toggle('actual', actual);
    boton.setAttribute('aria-pressed', String(mio === i + 1));
    boton.querySelector('.rango').textContent = mio === i + 1 ? 'tu voto' : MARCOS[i].cuanto;
  });
  pie.textContent = segun(cita);
}

const selector = { cita: null };

function abrirSelector(boton) {
  selector.cita = citaDe(Number(boton.dataset.nivelDe));
  pintarOpciones($('selector-opciones'), $('selector-segun'), selector.cita);
  colocar($('selector'), boton);
  ($('selector-opciones').querySelector('[aria-pressed="true"]') ?? $('selector-opciones').querySelector('.opcion')).focus({ preventScroll: true });
}

/** Abre una ventanita junto a su botón, sin salirse de la pantalla. */
function colocar(caja, boton) {
  caja.showPopover();
  const b = boton.getBoundingClientRect();
  const c = { width: caja.offsetWidth, height: caja.offsetHeight }; // sin contar la animación de entrada
  const ancho = document.documentElement.clientWidth;
  const arriba = b.top - c.height - 10;
  caja.style.left = `${Math.max(12, Math.min(b.left + b.width / 2 - c.width / 2, ancho - c.width - 12))}px`;
  const abajo = b.bottom + 10;
  const cabeAbajo = abajo + c.height + 8 <= innerHeight;
  const enPortada = boton.parentElement.id === 'marco'; // ahí, por arriba taparía el título
  caja.style.top = `${arriba > 8 && !(enPortada && cabeAbajo) ? arriba : Math.min(abajo, innerHeight - c.height - 8)}px`;
}

/* ---------- Reportar ---------- */

function pintarBotonReportar(boton, cita) {
  boton.hidden = !estado.conectado || !HTMLElement.prototype.showPopover;
  boton.dataset.reportar = cita.id;
  boton.setAttribute('aria-label', `Reportar: ${cita.texto}`);
}

let porReportar = null;
function preguntarReporte(boton) {
  porReportar = Number(boton.dataset.reportar);
  colocar($('caja-reporte'), boton);
  $('reporte-no').focus({ preventScroll: true });
}

async function reportar() {
  const id = porReportar;
  $('reporte-si').disabled = true;
  try {
    await pedir('/api/reportes', { id, visitante: idVisitante() });
  } catch (error) {
    avisar(explicar(error));
    return;
  } finally {
    $('reporte-si').disabled = false;
    $('caja-reporte').hidePopover();
  }
  estado.reportadas.add(id);
  guardar(CLAVE_REPORTADAS, [...estado.reportadas]);
  const cita = citaDe(id);
  estado.citas = estado.citas.filter((c) => c !== cita);
  if (cita === estado.delDia) estado.delDia = citaDelDia(estado.citas.filter((c) => estado.base.includes(c)));
  if (cita === estado.destacada) destacar(estado.delDia);
  pintarGaleria();
  pintarLikes();
  avisar('Gracias. Ya no verás esa frase.');
}

function animarMarco(marco, sube) {
  if (sinMovimiento.matches || !marco.offsetParent) return;
  if (!sube) {
    // Baja de categoría: el cuadro se descuelga un poco.
    marco.animate([
      { transform: 'none' }, { transform: 'rotate(-3deg) translateY(6px)', offset: .25 }, { transform: 'rotate(1.8deg) translateY(3px)', offset: .5 },
      { transform: 'rotate(-.8deg)', offset: .75 }, { transform: 'none' },
    ], { duration: 700, easing: 'ease-out' });
    return;
  }
  marco.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1.035)', offset: .45 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
  const brillo = crear('span', 'brillo', '');
  brillo.setAttribute('aria-hidden', 'true');
  marco.append(brillo);
  pieza(brillo, 'rayo', [{ transform: 'translateX(-120%) skewX(-18deg)' }, { transform: 'translateX(320%) skewX(-18deg)' }], { duration: 850, easing: 'ease-in-out' });
  setTimeout(() => brillo.remove(), 900);
  if (marco.dataset.marco === 'gala') {
    // Las bombillas parpadean antes de quedarse encendidas.
    marco.querySelector('.lienzo').animate(
      [0, 1, .1, 1, .3, 1].map((opacity) => ({ opacity, easing: 'steps(1)' })),
      { duration: 900, pseudoElement: '::before' },
    );
  }
}

/* ---------- Animaciones del corazón ---------- */

const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

function soltarDestello(marco, parteHorizontal) {
  const destello = crear('span', 'destello', '');
  destello.setAttribute('aria-hidden', 'true');
  // Un punto al azar del contorno, repartido según lo que mide cada lado
  const largo = `${4 + Math.random() * 92}%`;
  const orilla = `calc(${Math.random() < .5 ? '0%' : '100% - var(--g)'} + var(--g) * ${(.2 + Math.random() * .6).toFixed(2)})`;
  const horizontal = Math.random() < parteHorizontal;
  destello.style.left = horizontal ? largo : orilla;
  destello.style.top = horizontal ? orilla : largo;
  marco.append(destello);
  const talla = .55 + Math.random() * .75;
  destello.animate([
    { transform: 'scale(0) rotate(0)', opacity: 0 },
    { transform: `scale(${talla}) rotate(35deg)`, opacity: 1, offset: .4 },
    { transform: 'scale(0) rotate(80deg)', opacity: 0 },
  ], { duration: 800 + Math.random() * 500, delay: Math.random() * 300, fill: 'both', easing: 'ease-in-out' }).finished.catch(() => {}).then(() => destello.remove());
}

/** Destellos continuos en la moldura de los cuadros de gala que se ven en pantalla. */
function destellar() {
  if (document.hidden || sinMovimiento.matches) return;
  document.querySelectorAll('.marco[data-marco="gala"]:not(.muestra)').forEach((marco) => {
    const { top, bottom, width, height } = marco.getBoundingClientRect();
    if (bottom < 0 || top > innerHeight || !width) return;
    // Los cuadros grandes sueltan más de uno a la vez
    for (let quedan = Math.ceil((width + height) / 800); quedan > 0; quedan -= 1) soltarDestello(marco, width / (width + height));
  });
}
setInterval(destellar, 340);

/** Añade una pieza decorativa, la anima y la retira al terminar. */
function pieza(padre, clase, fotogramas, opciones, html = '') {
  const el = crear('span', clase, '');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = html;
  padre.append(el);
  el.animate(fotogramas, { fill: 'both', ...opciones }).finished.finally(() => el.remove());
  return el;
}

function animarCorazon(boton, activo) {
  if (sinMovimiento.matches || !boton.offsetParent) return;
  const latido = boton.querySelector('.latido');
  const svg = latido.querySelector('svg');
  svg.getAnimations().forEach((a) => a.cancel());
  latido.querySelectorAll('.mitad, .onda, .chispa').forEach((el) => el.remove());
  boton.querySelector('.cifra').animate(
    [{ transform: `translateY(${activo ? 90 : -90}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 260, easing: 'cubic-bezier(.2, .9, .3, 1)' },
  );

  if (!activo) {
    // Se parte en dos y cae; debajo queda el contorno.
    const mitad = `<svg viewBox="0 0 24 24"><path d="${CORAZON}"/></svg>`;
    for (const lado of [-1, 1]) {
      pieza(latido, `mitad ${lado < 0 ? 'izquierda' : 'derecha'}`, [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${lado * 3}px, -3px) rotate(${lado * 10}deg)`, opacity: 1, offset: .3, easing: 'ease-in' },
        { transform: `translate(${lado * 11}px, 24px) rotate(${lado * 50}deg)`, opacity: 0 },
      ], { duration: 400, easing: 'ease-out' }, mitad);
    }
    svg.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.06)', offset: .6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
    return;
  }

  svg.animate([
    { transform: 'scale(.2)' },
    { transform: 'scale(1.38)', offset: .38 },
    { transform: 'scale(.88)', offset: .62 },
    { transform: 'scale(1.08)', offset: .82 },
    { transform: 'none' },
  ], { duration: 560, easing: 'ease-out' });
  pieza(latido, 'onda', [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.9)', opacity: 0 }], { duration: 480, easing: 'ease-out' });
  for (let i = 0; i < 10; i++) {
    const angulo = (i / 10) * 2 * Math.PI + .3;
    const lejos = i % 2 ? 23 : 32;
    const donde = (r) => `translate(${(Math.cos(angulo) * r).toFixed(1)}px, ${(Math.sin(angulo) * r).toFixed(1)}px)`;
    pieza(latido, `chispa chispa-${i % 3}`, [
      { transform: `${donde(8)} scale(0)`, opacity: 1 },
      { transform: `${donde(lejos * .85)} scale(1)`, opacity: 1, offset: .5 },
      { transform: `${donde(lejos)} scale(0)`, opacity: 0 },
    ], { duration: 620, delay: 90, easing: 'cubic-bezier(.1, .7, .3, 1)' });
  }
}

function corazonGrande(x, y) {
  if (sinMovimiento.matches) return;
  const giro = Math.random() * 24 - 12;
  const el = pieza(document.body, 'corazon-grande', [
    { transform: `rotate(${giro}deg) scale(0)`, opacity: 0 },
    { transform: `rotate(${giro}deg) scale(1.2)`, opacity: 1, offset: .18 },
    { transform: `rotate(${giro}deg) scale(.94)`, opacity: 1, offset: .3 },
    { transform: `rotate(${giro}deg) scale(1)`, opacity: 1, offset: .62, easing: 'ease-in' },
    { transform: `translateY(-90px) rotate(${giro / 2}deg) scale(1.15)`, opacity: 0 },
  ], { duration: 950, easing: 'ease-out' }, `<svg viewBox="0 0 24 24"><path d="${CORAZON}"/></svg>`);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

/** Dos toques seguidos en un cuadro dan «Me gusta»; nunca lo quitan. */
let toque = { marco: null, hora: 0 };
// Un toque en un cuadro abre la votación; dos seguidos dan corazón
let esperaToque;
let selectorAbierto = false; // si el toque sirve para cerrar la votación, no la vuelve a abrir
function tocarMarco(e, marco) {
  clearTimeout(esperaToque);
  const abrir = marco.querySelector('.abrir-nivel:not([hidden])');
  if (abrir && e.detail === 0) { abrirSelector(abrir); return; } // teclado o lector de pantalla
  const seguido = toque.marco === marco && e.timeStamp - toque.hora < 350;
  toque = seguido ? { marco: null, hora: 0 } : { marco, hora: e.timeStamp };
  if (!seguido) {
    if (abrir && !selectorAbierto) esperaToque = setTimeout(() => { if (abrir.isConnected) abrirSelector(abrir); }, 350);
    return;
  }
  const boton = marco.id === 'marco' ? $('votar-destacada') : marco.closest('.cuadro')?.querySelector('[data-votar]');
  if (!boton || boton.hidden) return;
  getSelection().removeAllRanges(); // el doble clic selecciona una palabra
  corazonGrande(e.clientX, e.clientY);
  const id = Number(boton.dataset.votar);
  if (!estado.gustan.has(id)) alternarLike(id);
}

const porLikes = (a, b) => (estado.likes[b.id] ?? 0) - (estado.likes[a.id] ?? 0) || nivelDe(b) - nivelDe(a);

function pintarPodio() {
  const ganadoras = estado.citas.filter((c) => estado.likes[c.id] > 0).sort(porLikes).slice(0, 3);
  // Si no cambia el orden no se rehace, para no cortar la animación.
  const orden = ganadoras.map((c) => c.id).join();
  if (orden === $('podio').dataset.orden) return;
  $('podio').dataset.orden = orden;
  const enfocado = $('podio').contains(document.activeElement) && document.activeElement.dataset.votar;
  $('podio').replaceChildren(...ganadoras.map((cita, i) => {
    const li = document.createElement('li');
    const cuadro = crearCuadro(cita);
    if (i === 0) cuadro.querySelector('.marco').append(crearEscarapela());
    li.append(cuadro);
    return li;
  }));
  $('podio').dataset.total = ganadoras.length;
  $('podio').hidden = !ganadoras.length;
  $('podio-vacio').hidden = ganadoras.length > 0;
  if (enfocado) ($('podio').querySelector(`[data-votar="${enfocado}"]`) ?? $('palmares-titulo')).focus({ preventScroll: true });
}

function crearEscarapela() {
  const molde = document.createElement('template');
  const puntas = Array.from({ length: 32 }, (_, i) => {
    const r = i % 2 ? 41 : 47;
    const a = (i * Math.PI) / 16;
    return `${(50 + r * Math.sin(a)).toFixed(1)},${(50 - r * Math.cos(a)).toFixed(1)}`;
  }).join(' ');
  molde.innerHTML = `<svg class="escarapela" viewBox="0 0 100 140" aria-hidden="true">
    <path class="cinta-sombra" d="M34 80 20 134l15-8 11 13 10-52z"/><path class="cinta" d="M66 80l14 54-15-8-11 13-10-52z"/>
    <polygon class="plisado" points="${puntas}"/><circle class="disco" cx="50" cy="50" r="31"/>
    <text x="50" y="65" text-anchor="middle">1</text></svg>`;
  return molde.content.firstElementChild;
}

/* ---------- Cita destacada ---------- */

function citaDelDia(citas = estado.base) {
  const hoy = new Date();
  const dia = Math.floor(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) / 86400000);
  // 37 es primo: mientras el total no sea múltiplo de 37, recorre todas las citas sin repetir y salta de categoría cada día.
  return citas[(dia * 37) % citas.length];
}

function destacar(cita, titulo) {
  estado.destacada = cita;
  const esDelDia = cita === estado.delDia;
  $('destacada-titulo').textContent = esDelDia ? 'La cita del día' : titulo;
  $('destacada-texto').textContent = `«${cita.texto}»`;
  $('marco').dataset.cat = CATEGORIAS[cita.categoria];
  $('marco').dataset.marco = marcoDe(cita).id;
  $('marco').dataset.cita = cita.id;
  firmar($('destacada-firma'), cita);
  pintarBotonNivel($('marco').querySelector('.abrir-nivel'), cita);
  $('votar-destacada').dataset.votar = cita.id;
  pintarBotonLike($('votar-destacada'));
  pintarBotonReportar($('reportar-destacada'), cita);
  $('volver').hidden = esDelDia;
}

function firmar(firma, cita) {
  firma.textContent = cita.autor;
  firma.append(crear('span', 'oculto', textoNivel(cita)));
}

// Giro que deja de frente cada cara del dado (la primera es el 1)
const CARAS = [[0, 0], [0, -90], [-90, 0], [90, 0], [0, 90], [0, 180]];
const dado = { cara: 0, vueltas: 0 };

function tirarDado() {
  dado.cara = (dado.cara + 1 + Math.floor(Math.random() * 5)) % 6; // nunca repite cara
  dado.vueltas += 360;
  const [x, y] = CARAS[dado.cara];
  $('cubo').style.transform = `rotateX(${x + dado.vueltas}deg) rotateY(${y + dado.vueltas}deg)`;
}

function sacarAlAzar() {
  tirarDado();
  const resto = estado.citas.filter((c) => c !== estado.destacada && c !== estado.delDia);
  const cita = resto[Math.floor(Math.random() * resto.length)];
  destacar(cita, 'Una cita al azar');
  $('anuncio').textContent = `${cita.texto} ${cita.autor}. Nivel ${nivelDe(cita)} de 5.`;
  const marco = $('marco');
  marco.classList.remove('oscila');
  void marco.offsetWidth; // reinicia la animación
  marco.classList.add('oscila');
}

async function compartir() {
  const url = new URL(location.pathname, location.href);
  url.searchParams.set('cita', estado.destacada.id);
  const datos = { title: 'El Cuñado de la Noche', text: `«${estado.destacada.texto}» (${estado.destacada.autor})`, url: url.href };
  try {
    if (navigator.share) {
      await navigator.share(datos);
    } else {
      await navigator.clipboard.writeText(`${datos.text} ${datos.url}`);
      avisar('Frase y enlace copiados.');
    }
  } catch (error) {
    if (error.name !== 'AbortError') avisar(`No se ha podido compartir. Copia este enlace: ${datos.url}`);
  }
}

/* ---------- Galería ---------- */

const normalizar = (t) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const indexar = (c) => { c.indice = normalizar(`${c.texto} ${c.autor} ${c.categoria}`); };

function filtrar() {
  const palabras = normalizar(estado.busqueda).split(/\s+/).filter(Boolean);
  const lista = estado.citas.filter((c) =>
    (!estado.categoria || c.categoria === estado.categoria) && palabras.every((p) => c.indice.includes(p)));
  return estado.orden === 'gustan' ? lista.sort(porLikes) : lista;
}

function crearCuadro(cita) {
  const cuadro = $('plantilla-cuadro').content.cloneNode(true).firstElementChild;
  cuadro.dataset.cat = CATEGORIAS[cita.categoria];
  cuadro.querySelector('.marco').dataset.marco = marcoDe(cita).id;
  cuadro.querySelector('.marco').dataset.cita = cita.id;
  cuadro.classList.toggle('corta', cita.texto.length < 62);
  cuadro.querySelector('.lienzo p').textContent = `«${cita.texto}»`;
  firmar(cuadro.querySelector('.firma'), cita);
  cuadro.querySelector('.ficha').textContent = cita.categoria;
  const boton = cuadro.querySelector('.votar');
  boton.dataset.votar = cita.id;
  pintarBotonLike(boton);
  pintarBotonNivel(cuadro.querySelector('.abrir-nivel'), cita);
  pintarBotonReportar(cuadro.querySelector('.reportar'), cita);
  return cuadro;
}

/** Columnas que caben en la sala; las medidas son las de `.sala` en styles.css. */
function columnas() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Math.max(1, Math.floor(($('sala').clientWidth + 2.75 * rem) / (21.75 * rem)));
}

/**
 * Reparte las citas en filas completas: las de gala ocupan dos columnas solo si caben, para no dejar huecos.
 * Devuelve el ancho (1 o 2) de cada cuadro que se cuelga; son al menos `minimo`, más los que cierren la última fila.
 */
function repartir(citas, cols, minimo) {
  const anchos = [];
  let hueco = cols;
  let inicioFila = 0;
  let anterior = false; // la fila de arriba empezaba con un cuadro doble
  for (let i = 0; i < citas.length && (i < minimo || hueco < cols); i++) {
    const gala = (n) => citas[n] && nivelDe(citas[n]) === 5;
    let doble = cols > 1 && hueco > 1 && gala(i);
    if (doble && cols === 3 && hueco === 3 && anterior && gala(i + 1)) doble = false; // alterna el lado
    anchos.push(doble ? 2 : 1);
    hueco -= doble ? 2 : 1;
    if (!hueco) {
      anterior = anchos[inicioFila] === 2;
      hueco = cols;
      inicioFila = i + 1;
    }
  }
  // Fin de la colección con la fila a medias: se ensanchan los últimos.
  if (hueco < cols) {
    for (let i = anchos.length - 1; i >= inicioFila && hueco; i--) if (anchos[i] === 1) { anchos[i] = 2; hueco--; }
  }
  return anchos;
}

let columnasPintadas = 0;
function pintarGaleria() {
  const resultado = filtrar();
  columnasPintadas = columnas();
  const anchos = repartir(resultado, columnasPintadas, estado.visibles);
  $('sala').replaceChildren(...anchos.map((ancho, i) => {
    const cuadro = crearCuadro(resultado[i]);
    cuadro.classList.toggle('doble', ancho === 2);
    cuadro.classList.toggle('grande', ancho === 2 || (columnasPintadas === 1 && nivelDe(resultado[i]) === 5));
    return cuadro;
  }));
  $('recuento').textContent = resultado.length
    ? plural(resultado.length, 'cita')
    : 'Ninguna cita coincide. Prueba con otra palabra.';
  const quedan = resultado.length - anchos.length;
  $('ver-mas').hidden = quedan <= 0;
  $('ver-mas').textContent = `Ver más citas (quedan ${quedan})`;
  $('limpiar').hidden = !estado.categoria && !estado.busqueda.trim();
  for (const b of $('filtros').children) b.setAttribute('aria-pressed', String((b.dataset.categoria || null) === estado.categoria));
}

function aplicarFiltros(cambios) {
  Object.assign(estado, cambios, { visibles: POR_PAGINA });
  const url = new URL(location.href);
  const poner = (clave, valor) => (valor ? url.searchParams.set(clave, valor) : url.searchParams.delete(clave));
  poner('categoria', estado.categoria && CATEGORIAS[estado.categoria]);
  poner('buscar', estado.busqueda.trim());
  history.replaceState(null, '', url);
  pintarGaleria();
}

function leerUrl() {
  const p = new URLSearchParams(location.search);
  estado.categoria = Object.keys(CATEGORIAS).find((c) => CATEGORIAS[c] === p.get('categoria')) ?? null;
  estado.busqueda = p.get('buscar') ?? '';
  $('buscador').value = estado.busqueda;
  return estado.citas.find((c) => c.id === Number(p.get('cita')));
}

function pintarFiltros() {
  $('filtros').replaceChildren(...[null, ...Object.keys(CATEGORIAS)].map((categoria) => {
    const boton = crear('button', 'filtro', categoria ?? 'Todas');
    boton.type = 'button';
    boton.dataset.categoria = categoria ?? '';
    boton.addEventListener('click', () => aplicarFiltros({ categoria }));
    return boton;
  }));
}

/* ---------- Colgar una frase ---------- */

const captcha = { id: null, token: '', cargando: false };

function cargarCaptcha() {
  if (captcha.cargando) return;
  captcha.cargando = true;
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onload = () => {
    captcha.id = window.turnstile.render('#turnstile', {
      sitekey: TURNSTILE,
      action: 'frase',
      language: 'es',
      theme: 'light',
      size: 'flexible',
      callback: (token) => { captcha.token = token; },
      'expired-callback': () => { captcha.token = ''; },
    });
  };
  script.onerror = () => {
    captcha.cargando = false;
    script.remove();
    mostrarError('', 'No se ha podido cargar el filtro antibots. Si usas un bloqueador, permite challenges.cloudflare.com.');
  };
  document.head.append(script);
}

function mostrarError(campo, texto) {
  const enFrase = campo === 'texto';
  $('f-texto-error').hidden = !enFrase;
  $('f-error').hidden = enFrase || !texto;
  $(enFrase ? 'f-texto-error' : 'f-error').textContent = texto;
  $('f-texto').setAttribute('aria-invalid', String(enFrase));
  if (enFrase) $('f-texto').focus();
}

const leerFormulario = () => ({
  texto: $('f-texto').value.replace(/\s+/g, ' ').trim(),
  autor: $('f-autor').value,
  categoria: $('f-categoria').value,
});

function ensayar() {
  const frase = leerFormulario();
  const quedan = 140 - $('f-texto').value.length;
  $('f-cuenta').textContent = `Quedan ${plural(quedan, 'letra')}.`;
  const cuadro = crearCuadro({ ...frase, id: 0, nivel: 7, texto: frase.texto || 'Aquí se verá tu frase' });
  cuadro.querySelector('.pie-cuadro').remove();
  $('ensayo').replaceChildren(cuadro);
}

async function enviarFrase(e) {
  e.preventDefault();
  const frase = leerFormulario();
  if (frase.texto.length < 8) return mostrarError('texto', 'Escribe una frase de al menos 8 letras.');
  if (!captcha.token) {
    cargarCaptcha();
    return mostrarError('', 'Falta comprobar que no eres un robot. Espera a que termine y vuelve a enviarla.');
  }
  mostrarError('', '');
  $('f-exito').textContent = '';
  $('enviar').disabled = true;
  $('enviar').textContent = 'Enviando…';
  try {
    await pedir('/api/frases', { ...frase, turnstile: captcha.token });
    $('f-texto').value = '';
    ensayar();
    $('f-exito').textContent = 'Frase recibida. Aparecerá en la galería cuando la revisemos.';
  } catch (error) {
    mostrarError(error.campo, explicar(error));
  } finally {
    $('enviar').disabled = false;
    $('enviar').textContent = 'Enviar la frase';
    captcha.token = '';
    window.turnstile.reset(captcha.id); // cada comprobación sirve para un solo envío
  }
}

function prepararFormulario() {
  $('f-autor').replaceChildren(...AUTORES.map((a) => new Option(a, a)));
  $('f-categoria').replaceChildren(...Object.keys(CATEGORIAS).map((c) => new Option(c, c)));
  $('formulario').addEventListener('focusin', cargarCaptcha, { once: true });
  $('formulario').addEventListener('input', ensayar);
  $('f-texto').addEventListener('input', () => {
    $('f-exito').textContent = '';
    if (!$('f-texto-error').hidden) mostrarError('', '');
  });
  $('formulario').addEventListener('submit', enviarFrase);
  ensayar();
}

/* ---------- Utilidades ---------- */

function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  el.className = clase;
  el.textContent = texto;
  return el;
}

const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;

let temporizador;
function avisar(texto) {
  $('aviso-texto').textContent = texto;
  $('aviso').classList.add('visible');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => $('aviso').classList.remove('visible'), 6000);
}

function pintarLuces() {
  const ancho = document.documentElement.clientWidth;
  const tramos = Math.max(2, Math.round(ancho / 260));
  const paso = ancho / tramos;
  let cable = 'M0 6';
  let bombillas = '';
  for (let i = 0; i < tramos; i++) {
    cable += ` Q${(i + .5) * paso} 78 ${(i + 1) * paso} 6`;
    for (const t of [.12, .31, .5, .69, .88]) {
      const y = 6 * (1 - t) ** 2 + 2 * 78 * t * (1 - t) + 6 * t ** 2;
      bombillas += `<circle cx="${(i + t) * paso}" cy="${y + 6}" r="5"/>`;
    }
  }
  $('luces').innerHTML = `<path d="${cable}"/>${bombillas}`;
}

/* ---------- Arranque ---------- */

async function iniciar() {
  pintarLuces();
  addEventListener('resize', () => {
    pintarLuces();
    if (estado.citas.length && columnas() !== columnasPintadas) pintarGaleria();
  });
  try {
    const respuesta = await fetch('citas.json');
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    estado.base = await respuesta.json();
  } catch (error) {
    console.error(error);
    $('destacada-texto').textContent = 'No se han podido cargar las citas.';
    $('destacada-firma').textContent = location.protocol === 'file:'
      ? 'Abre la página desde un servidor local: python3 -m http.server'
      : 'Comprueba la conexión y recarga la página.';
    return;
  }
  estado.citas = estado.base;
  estado.citas.forEach(indexar);

  estado.delDia = citaDelDia();
  destacar(leerUrl() ?? estado.delDia, 'Te han enviado esta cita');
  pintarFiltros();
  pintarGaleria();
  document.fonts.ready.then(() => { // en el móvil los filtros van en una tira: que se vea el elegido
    const elegido = $('filtros').querySelector('[aria-pressed="true"]');
    $('filtros').scrollLeft = elegido.offsetLeft - $('filtros').offsetLeft - 20;
  });
  prepararFormulario();
  conectar();

  $('aleatoria').disabled = false;
  $('votar-destacada').disabled = false;
  $('compartir').disabled = false;
  $('compartir').addEventListener('click', compartir);
  $('aleatoria').addEventListener('click', sacarAlAzar);
  $('volver').addEventListener('click', () => { destacar(estado.delDia); $('aleatoria').focus(); });
  $('buscador').addEventListener('input', (e) => aplicarFiltros({ busqueda: e.target.value }));
  $('limpiar').addEventListener('click', () => {
    $('buscador').value = '';
    aplicarFiltros({ categoria: null, busqueda: '' });
    $('buscador').focus({ preventScroll: true });
  });
  addEventListener('pointerdown', () => { selectorAbierto = !!HTMLElement.prototype.showPopover && [$('selector'), $('caja-reporte')].some((c) => c.matches(':popover-open')); }, true);
  if (HTMLElement.prototype.showPopover) addEventListener('scroll', () => { $('selector').hidePopover(); $('caja-reporte').hidePopover(); }, { passive: true });
  else $('selector').hidden = $('caja-reporte').hidden = true;
  $('reporte-si').addEventListener('click', reportar);
  $('reporte-no').addEventListener('click', () => $('caja-reporte').hidePopover());
  $('selector').addEventListener('toggle', (e) => { if (e.newState === 'closed') selector.cita = null; });
  $('orden').addEventListener('change', (e) => aplicarFiltros({ orden: e.target.value }));
  $('ver-mas').addEventListener('click', () => {
    const antes = $('sala').children.length;
    estado.visibles = antes + POR_PAGINA;
    pintarGaleria();
    $('sala').children[antes]?.querySelector('button').focus({ preventScroll: true });
  });
  document.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-votar]');
    if (boton) alternarLike(Number(boton.dataset.votar));
    const bandera = e.target.closest('[data-reportar]');
    if (bandera) preguntarReporte(bandera);
    const opcion = e.target.closest('[data-elegir]');
    if (opcion) {
      if (!sinMovimiento.matches) opcion.querySelector('.marco').animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.3)', offset: .5 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      votarMarco(Number(opcion.closest('.opciones').dataset.cita), Number(opcion.dataset.elegir));
    }
    const marco = e.target.closest('.marco:not(.muestra)');
    if (marco) tocarMarco(e, marco);
  });
}

iniciar();
