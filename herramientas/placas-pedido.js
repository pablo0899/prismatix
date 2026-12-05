// Placas para imprimir de un pedido con nombres, para descargarlas desde la hoja del pedido en Pedidos
// (2026-12-04, pedido del usuario). Arma los mismos 3MF que la pestaña Nombres: Winter Wishes al 100 %,
// el nombre acomodado con mapaLibre() y las placas por lote con acomodarEnPlacas(). Si se cambia cómo
// Nombres arma las placas, cambiarlo también aquí.
import opentype from './vendor/opentype.module.js';
import { zipSync } from './vendor/fflate.module.js';
import { mallaNombre, mapaLibre, leerFigura, acomodarEnPlacas, archivos3MF } from './nombres.js?v=20261204';

const LETRA = 'fuentes-licencia/WinterWishes-Regular.ttf';
const V_FIGURAS = '20261130';   // la misma fecha que nombres.html usa para los .bin.gz

// clipper.js y earcut son scripts normales (no módulos): se cargan una vez como <script> del mismo sitio
const scripts = new Map();
function script(src) {
  if (!scripts.has(src)) scripts.set(src, new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => mal(new Error('No se pudo cargar ' + src));
    document.head.append(s);
  }));
  return scripts.get(src);
}

let figuras = null;
const listaFiguras = () => (figuras ||= fetch('figuras/figuras.json')
  .then((r) => { if (!r.ok) throw new Error('No se pudieron cargar las figuras.'); return r.json(); })
  .then((j) => j.figuras));
let fuente = null;
const letra = () => (fuente ||= fetch(LETRA)
  .then((r) => { if (!r.ok) throw new Error('No se encontró la letra Winter Wishes.'); return r.arrayBuffer(); })
  .then((b) => opentype.parse(b)));
const datos = new Map();
function datosDe(f) {
  if (!datos.has(f.id)) datos.set(f.id, fetch(`figuras/${f.id}.bin.gz?v=${V_FIGURAS}`)
    .then((r) => { if (!r.ok) throw new Error(`No se pudo cargar la figura ${f.nombre}.`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); })
    .then((b) => { const d = leerFigura(f, b); return { d, mapa: mapaLibre(f, d) }; }));
  return datos.get(f.id);
}

const slug = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

// Placas de cada lote, como en Nombres al elegir ese lote: [{ titulo, placas: [[{ nombre, figura, x, y }]] }]
export async function placasDePedido(pedido) {
  const figs = await listaFiguras();
  const porId = (id) => figs.find((f) => f.id === id);
  const lotes = (pedido.items || []).flatMap((i) => i.lotes || []);
  return lotes.map((l, k) => {
    const filas = l.nombres.map((n) => ({ nombre: n.nombre, figura: porId(n.figura) || porId(l.figura) || porId('christmas-tree') }));
    const placas = filas.length ? acomodarEnPlacas(filas.map((r) => ({ w: r.figura.tamano[0], h: r.figura.tamano[1] }))) : [];
    return {
      titulo: l.titulo || `Lote ${k + 1}`,
      archivo: slug(l.titulo) || `lote-${k + 1}`,
      placas: placas.map((p) => p.map((pos) => ({ ...filas[pos.i], x: pos.x, y: pos.y }))),
    };
  });
}

// Bytes del 3MF de una placa y los avisos de sus nombres (letras de menos de 6 mm o que no caben)
export async function armarPlaca(pedido, lote, i) {
  await script('vendor/clipper.js');
  await script('vendor/earcut.min.js');
  const f = await letra();
  const avisos = [];
  const items = [];
  for (const r of lote.placas[i]) {
    const { d, mapa } = await datosDe(r.figura);
    const m = mallaNombre(f, r.figura, r.nombre, 1, mapa);
    if (!m) avisos.push(`${r.nombre}: sin letras para dibujar`);
    else if (m.seSale) avisos.push(`${r.nombre} (${r.figura.nombre}): no cabe sin salirse`);
    else if (m.alto < 6) avisos.push(`${r.nombre} (${r.figura.nombre}): letras de ${m.alto.toFixed(1)} mm`);
    items.push({ titulo: `${r.nombre} · ${r.figura.nombre}`, figura: r.figura, datos: d, nombre: m, x: r.x, y: r.y });
  }
  const titulo = `Pedido #${pedido.folio} · ${pedido.cliente} · ${lote.titulo} · placa ${i + 1}`;
  return { bytes: zipSync(archivos3MF(items, titulo), { level: 6 }), nombre: `pedido-${pedido.folio}-${lote.archivo}-placa-${i + 1}.3mf`, avisos };
}

// Todas las placas del pedido en un .zip (un 3MF por placa)
export async function armarTodas(pedido, lotes) {
  const archivos = {};
  const avisos = [];
  for (const l of lotes) {
    for (let i = 0; i < l.placas.length; i++) {
      const p = await armarPlaca(pedido, l, i);
      archivos[p.nombre] = p.bytes;
      avisos.push(...p.avisos);
      await new Promise((ok) => setTimeout(ok, 0));   // deja respirar a la página entre placas
    }
  }
  return { bytes: zipSync(archivos, { level: 0 }), nombre: `pedido-${pedido.folio}-placas.zip`, avisos };
}

export function bajar(bytes, nombre, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
