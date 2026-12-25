const CLAVE_VOTOS = 'cunado-de-la-noche:votos';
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
const marcoDe = (nivel) => MARCOS.find((m) => nivel <= m.hasta).id;

const $ = (id) => document.getElementById(id);
const estado = { citas: [], delDia: null, destacada: null, categoria: null, busqueda: '', visibles: POR_PAGINA, votos: leerVotos() };

/* ---------- Votos ---------- */

function leerVotos() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE_VOTOS)) ?? {};
    return Object.fromEntries(Object.entries(datos).filter(([, n]) => Number.isInteger(n) && n > 0));
  } catch {
    return {};
  }
}

function guardarVotos() {
  try {
    localStorage.setItem(CLAVE_VOTOS, JSON.stringify(estado.votos));
    return true;
  } catch {
    return false;
  }
}

function cambiarVoto(id, cantidad) {
  const antes = { ...estado.votos };
  const total = (estado.votos[id] ?? 0) + cantidad;
  if (total > 0) estado.votos[id] = total;
  else delete estado.votos[id];
  const guardado = guardarVotos();
  pintarVotos();
  if (!guardado) avisar('Voto contado, pero este navegador no permite guardarlo.');
  else avisar(cantidad > 0 ? `Voto guardado. Esta frase lleva ${plural(total, 'voto')}.` : 'Voto quitado.', antes);
}

function deshacer(votos) {
  estado.votos = votos;
  guardarVotos();
  pintarVotos();
  avisar('Hecho: los votos están como antes.');
}

function pintarVotos() {
  document.querySelectorAll('[data-votar]').forEach(pintarBotonVoto);
  pintarPodio();
}

function pintarBotonVoto(boton) {
  const cita = estado.citas.find((c) => c.id === Number(boton.dataset.votar));
  const n = estado.votos[cita.id] ?? 0;
  boton.textContent = n ? `Votar (${n})` : 'Votar';
  boton.classList.toggle('votado', n > 0);
  boton.setAttribute('aria-label', `${boton.textContent}: ${cita.texto}`);
}

function pintarPodio() {
  const ganadoras = estado.citas
    .filter((c) => estado.votos[c.id])
    .sort((a, b) => estado.votos[b.id] - estado.votos[a.id] || b.nivel - a.nivel)
    .slice(0, 3);

  $('podio').replaceChildren(...ganadoras.map((cita, i) => {
    const li = document.createElement('li');
    const cuadro = crearCuadro(cita);
    const votos = plural(estado.votos[cita.id], 'voto');
    cuadro.classList.remove('grande');
    cuadro.querySelector('.ficha').textContent = votos;
    if (i === 0) cuadro.querySelector('.marco').append(crearEscarapela());
    const quitar = crear('button', 'boton', 'Quitar un voto');
    quitar.type = 'button';
    quitar.setAttribute('aria-label', `Quitar un voto: ${cita.texto}`);
    quitar.addEventListener('click', () => {
      cambiarVoto(cita.id, -1);
      $('palmares-titulo').focus({ preventScroll: true });
    });
    cuadro.querySelector('.votar').replaceWith(quitar);
    li.append(cuadro);
    return li;
  }));
  $('podio').dataset.total = ganadoras.length;
  $('podio').hidden = !ganadoras.length;
  $('podio-vacio').hidden = ganadoras.length > 0;
  $('reiniciar').hidden = !ganadoras.length;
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
  return estado.citas[(dia * 37) % estado.citas.length];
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
  pintarBotonVoto($('votar-destacada'));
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

function filtrar() {
  const palabras = normalizar(estado.busqueda).split(/\s+/).filter(Boolean);
  return estado.citas.filter((c) =>
    (!estado.categoria || c.categoria === estado.categoria) && palabras.every((p) => c.indice.includes(p)));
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
  pintarBotonVoto(boton);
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

/* ---------- Utilidades ---------- */

function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  el.className = clase;
  el.textContent = texto;
  return el;
}

const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;

let temporizador;
function avisar(texto, votosAnteriores) {
  const aviso = $('aviso');
  $('aviso-texto').textContent = texto;
  $('deshacer').hidden = !votosAnteriores;
  $('deshacer').onclick = () => deshacer(votosAnteriores);
  aviso.classList.add('visible');
  const cerrar = () => {
    // No se cierra mientras alguien lo está usando.
    if (aviso.matches(':hover, :focus-within')) temporizador = setTimeout(cerrar, 1000);
    else aviso.classList.remove('visible');
  };
  clearTimeout(temporizador);
  temporizador = setTimeout(cerrar, 5000);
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
    estado.citas = await respuesta.json();
  } catch (error) {
    console.error(error);
    $('destacada-texto').textContent = 'No se han podido cargar las citas.';
    $('destacada-firma').textContent = location.protocol === 'file:'
      ? 'Abre la página desde un servidor local: python3 -m http.server'
      : 'Comprueba la conexión y recarga la página.';
    return;
  }
  estado.citas.forEach((c) => { c.indice = normalizar(`${c.texto} ${c.autor} ${c.categoria}`); });

  pintarLeyenda();
  estado.delDia = citaDelDia();
  destacar(leerUrl() ?? estado.delDia, 'Te han enviado esta cita');
  pintarFiltros();
  pintarGaleria();
  pintarPodio();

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
  $('ver-mas').addEventListener('click', () => {
    const antes = estado.visibles;
    estado.visibles += POR_PAGINA;
    pintarGaleria();
    $('sala').children[antes]?.querySelector('button').focus({ preventScroll: true });
  });
  $('reiniciar').addEventListener('click', () => {
    const antes = estado.votos;
    estado.votos = {};
    guardarVotos();
    pintarVotos();
    avisar('Votos borrados.', antes);
    $('palmares-titulo').focus({ preventScroll: true });
  });
  document.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-votar]');
    if (boton) cambiarVoto(Number(boton.dataset.votar), 1);
  });
}

iniciar();
