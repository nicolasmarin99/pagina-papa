/**
 * gen-map.mjs
 * Descarga el GeoJSON de comunas de Chile, filtra la RM,
 * proyecta las coordenadas y genera los <path> SVG listos para copiar.
 */
import https from 'https';

const URL  = 'https://raw.githubusercontent.com/fcortes/Chile-GeoJSON/master/comunas.geojson';
const W    = 520;   // viewBox width
const H    = 560;   // viewBox height
const PAD  = 12;    // inner padding px

// Comunas con atención directa
const AVAILABLE = new Set([
  'Quilicura','Huechuraba','Conchalí','Recoleta','Renca','Santiago'
]);

function fetch(url) {
  return new Promise((res, rej) => {
    https.get(url, r => {
      let d = '';
      r.on('data', c => d += c);
      r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

// Aplana todos los anillos de un polígono o multipolígono a array de rings
function getRings(geom) {
  if (geom.type === 'Polygon')      return geom.coordinates;
  if (geom.type === 'MultiPolygon') return geom.coordinates.flat(1);
  return [];
}

// Normaliza el nombre para usarlo como data-id
function toId(name) {
  return name.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/\s+/g,'-');
}

const data = await fetch(URL);

// Filtrar solo Provincia de Santiago (dentro de la RM)
const rm = data.features.filter(f =>
  String(f.properties.codregion) === '13' &&
  String(f.properties.Provincia || f.properties.NOM_PROV || '').toLowerCase().includes('santiago')
);

if (!rm.length) { console.error('No RM features found'); process.exit(1); }

// Calcular bounding box de todas las comunas RM
let minLon=Infinity, maxLon=-Infinity, minLat=Infinity, maxLat=-Infinity;
rm.forEach(f => {
  getRings(f.geometry).forEach(ring => {
    ring.forEach(([lon,lat]) => {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    });
  });
});

const scaleX = (W - PAD*2) / (maxLon - minLon);
const scaleY = (H - PAD*2) / (maxLat - minLat);
const scale  = Math.min(scaleX, scaleY);

const project = ([lon, lat]) => [
  PAD + (lon - minLon) * scale,
  H - PAD - (lat - minLat) * scale,   // invertir Y
];

// Simplificar un ring: mantener solo puntos separados > threshold px
function simplify(ring, threshold = 1.2) {
  const pts = ring.map(project);
  const out  = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = out[out.length - 1];
    const [cx, cy] = pts[i];
    if (Math.hypot(cx-px, cy-py) >= threshold) out.push(pts[i]);
  }
  return out;
}

// Convertir un ring a string "M x,y L x,y … Z"
function ringToD(ring) {
  const pts = simplify(ring);
  if (pts.length < 3) return '';
  return 'M' + pts.map(([x,y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z';
}

console.log(`<!-- Mapa Santiago – ${rm.length} comunas – viewBox="0 0 ${W} ${H}" -->`);
console.log(`<g class="comunas">`);

rm.forEach(f => {
  const nombre = f.properties.Comuna || f.properties.NOM_COM || f.properties.COMUNA || 'desconocida';
  const id     = toId(nombre);
  const avail  = AVAILABLE.has(nombre);
  const cls    = avail ? 'c-avail' : 'c-cons';

  const d = getRings(f.geometry)
    .map(ringToD)
    .filter(Boolean)
    .join(' ');

  if (!d) return;
  console.log(`  <path data-id="${id}" class="${cls}" d="${d}"/>`);
  // Log name→id mapping to stderr for debugging
  process.stderr.write(`  ${nombre} → ${id}\n`);
});

console.log(`</g>`);
console.error(`\nBounds: lon [${minLon.toFixed(4)}, ${maxLon.toFixed(4)}] lat [${minLat.toFixed(4)}, ${maxLat.toFixed(4)}]`);
