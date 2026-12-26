const { api: API, turnstile: TURNSTILE } = window.CUNADO;
const CLAVE_GUSTAN = 'cunado-de-la-noche:me-gusta';
const CLAVE_VISITANTE = 'cunado-de-la-noche:visitante';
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
};

// De menor a mayor cuñadismo; cada marco llega hasta el nivel indicado.
const MARCOS = [
  { id: 'madera', nombre: 'Madera', hasta: 6, rango: 'hasta 6' },
  { id: 'bronce', nombre: 'Bronce', hasta: 7, rango: 'nivel 7' },
  { id: 'plata', nombre: 'Plata', hasta: 8, rango: 'nivel 8' },
  { id: 'oro', nombre: 'Oro', hasta: 9, rango: 'nivel 9' },
  { id: 'gala', nombre: 'Gala', hasta: 10, rango: 'nivel 10' },
];
const AUTORES = ['El cuñado', 'La cuñada', 'El tío', 'La tía', 'El suegro', 'La suegra', 'El abuelo', 'La abuela', 'El primo', 'La prima'];
const marcoDe = (nivel) => MARCOS.find((m) => nivel <= m.hasta).id;

const $ = (id) => document.getElementById(id);
const estado = {
  base: [], citas: [], delDia: null, destacada: null,
  categoria: null, busqueda: '', orden: '', visibles: POR_PAGINA,
  conectado: false, likes: {}, gustan: new Set(leer(CLAVE_GUSTAN, [])), enviando: new Set(),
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
    const { frases, likes } = await pedir('/api/frases');
    estado.likes = likes;
    estado.citas = [...frases, ...estado.base];
    estado.citas.forEach(indexar);
    estado.conectado = true;
  } catch (error) {
    console.warn('Sin servidor de likes:', error);
    return;
  }
  for (const id of ['palmares', 'colgar', 'ir-colgar', 'orden-caja', 'privacidad', 'votar-destacada']) $(id).hidden = false;
  const pedida = Number(new URLSearchParams(location.search).get('cita'));
  const enviada = pedida > 100 && estado.citas.find((c) => c.id === pedida);
  if (enviada) destacar(enviada, 'Te han enviado esta cita');
  pintarGaleria();
  pintarLikes();
}

/* ---------- Me gusta ---------- */

async function alternarLike(id) {
  if (estado.enviando.has(id)) return;
  const activo = !estado.gustan.has(id);
  const antes = estado.likes[id] ?? 0;
  const marcar = (gusta, n) => {
    if (gusta) estado.gustan.add(id);
    else estado.gustan.delete(id);
    estado.likes[id] = n;
    guardar(CLAVE_GUSTAN, [...estado.gustan]);
    pintarLikes();
  };
  estado.enviando.add(id);
  marcar(activo, Math.max(0, antes + (activo ? 1 : -1)));
  try {
    const { n } = await pedir('/api/likes', { id, visitante: idVisitante(), activo });
    marcar(activo, n);
  } catch (error) {
    marcar(!activo, antes);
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
  boton.hidden = !estado.conectado;
  boton.textContent = n ? `Me gusta (${n})` : 'Me gusta';
  boton.classList.toggle('votado', estado.gustan.has(id));
  boton.setAttribute('aria-pressed', String(estado.gustan.has(id)));
  boton.setAttribute('aria-label', `${boton.textContent}: ${estado.citas.find((c) => c.id === id)?.texto}`);
}

const porLikes = (a, b) => (estado.likes[b.id] ?? 0) - (estado.likes[a.id] ?? 0) || b.nivel - a.nivel;

function pintarPodio() {
  const ganadoras = estado.citas.filter((c) => estado.likes[c.id] > 0).sort(porLikes).slice(0, 3);
  const enfocado = $('podio').contains(document.activeElement) && document.activeElement.dataset.votar;
  $('podio').replaceChildren(...ganadoras.map((cita, i) => {
    const li = document.createElement('li');
    const cuadro = crearCuadro(cita);
    cuadro.classList.remove('grande');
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

function citaDelDia() {
  const hoy = new Date();
  const dia = Math.floor(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) / 86400000);
  // 37 es coprimo con 100: recorre las cien citas sin repetir y salta de categoría cada día.
  return estado.base[(dia * 37) % estado.base.length];
}

function destacar(cita, titulo) {
  estado.destacada = cita;
  const esDelDia = cita === estado.delDia;
  $('destacada-titulo').textContent = esDelDia ? 'La cita del día' : titulo;
  $('destacada-texto').textContent = `«${cita.texto}»`;
  $('marco').dataset.cat = CATEGORIAS[cita.categoria];
  $('marco').dataset.marco = marcoDe(cita.nivel);
  firmar($('destacada-firma'), cita);
  for (const li of $('leyenda').children) {
    if (li.dataset.nivel === marcoDe(cita.nivel)) li.setAttribute('aria-current', 'true');
    else li.removeAttribute('aria-current');
  }
  $('votar-destacada').dataset.votar = cita.id;
  pintarBotonLike($('votar-destacada'));
  $('volver').hidden = esDelDia;
}

function firmar(firma, cita) {
  firma.textContent = cita.autor;
  firma.append(crear('span', 'oculto', `. Nivel de cuñadismo: ${cita.nivel} de 10.`));
}

function pintarLeyenda() {
  $('leyenda').replaceChildren(...MARCOS.map((m) => {
    const li = crear('li', '', '');
    li.dataset.nivel = m.id;
    const muestra = crear('span', 'marco muestra', '');
    muestra.dataset.marco = m.id;
    muestra.append(crear('span', 'lienzo', ''));
    const nombre = crear('span', 'nombre', m.nombre);
    nombre.append(crear('span', 'rango', ` ${m.rango}`));
    li.append(muestra, nombre);
    return li;
  }));
}

function sacarAlAzar() {
  const resto = estado.citas.filter((c) => c !== estado.destacada && c !== estado.delDia);
  const cita = resto[Math.floor(Math.random() * resto.length)];
  destacar(cita, 'Una cita al azar');
  $('anuncio').textContent = `${cita.texto} ${cita.autor}. Nivel ${cita.nivel} de 10.`;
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
  cuadro.classList.toggle('grande', cita.nivel === 10);
  cuadro.querySelector('.marco').dataset.marco = marcoDe(cita.nivel);
  cuadro.classList.toggle('corta', cita.texto.length < 62);
  cuadro.querySelector('.lienzo p').textContent = `«${cita.texto}»`;
  firmar(cuadro.querySelector('.firma'), cita);
  cuadro.querySelector('.ficha').textContent = cita.categoria;
  const boton = cuadro.querySelector('.votar');
  boton.dataset.votar = cita.id;
  pintarBotonLike(boton);
  return cuadro;
}

function pintarGaleria() {
  const resultado = filtrar();
  $('sala').replaceChildren(...resultado.slice(0, estado.visibles).map(crearCuadro));
  $('recuento').textContent = resultado.length
    ? plural(resultado.length, 'cita')
    : 'Ninguna cita coincide. Prueba con otra palabra.';
  const quedan = resultado.length - estado.visibles;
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
  nivel: Number($('f-nivel').value),
});

function ensayar() {
  const frase = leerFormulario();
  const quedan = 140 - $('f-texto').value.length;
  $('f-cuenta').textContent = `Quedan ${plural(quedan, 'letra')}.`;
  const marco = MARCOS.find((m) => m.id === marcoDe(frase.nivel));
  $('f-nivel-texto').textContent = `Nivel ${frase.nivel}, marco de ${marco.nombre.toLowerCase()}`;
  const cuadro = crearCuadro({ ...frase, id: 0, texto: frase.texto || 'Aquí se verá tu frase' });
  cuadro.classList.remove('grande');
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
  $('enviar').disabled = true;
  $('enviar').textContent = 'Enviando…';
  try {
    await pedir('/api/frases', { ...frase, turnstile: captcha.token });
    $('f-texto').value = '';
    ensayar();
    avisar('Frase recibida. Aparecerá en la galería cuando la revisemos.');
    $('colgar-titulo').focus({ preventScroll: true });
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
  $('f-texto').addEventListener('input', () => { if (!$('f-texto-error').hidden) mostrarError('', ''); });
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
  addEventListener('resize', pintarLuces);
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

  pintarLeyenda();
  estado.delDia = citaDelDia();
  destacar(leerUrl() ?? estado.delDia, 'Te han enviado esta cita');
  pintarFiltros();
  pintarGaleria();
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
  $('orden').addEventListener('change', (e) => aplicarFiltros({ orden: e.target.value }));
  $('ver-mas').addEventListener('click', () => {
    const antes = estado.visibles;
    estado.visibles += POR_PAGINA;
    pintarGaleria();
    $('sala').children[antes]?.querySelector('button').focus({ preventScroll: true });
  });
  document.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-votar]');
    if (boton) alternarLike(Number(boton.dataset.votar));
  });
}

iniciar();
