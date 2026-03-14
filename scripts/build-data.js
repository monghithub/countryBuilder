#!/usr/bin/env node
/**
 * build-data.js
 * Descarga el GeoJSON de Natural Earth y genera data/countries.json
 * con las siluetas de países normalizadas a [-1, 1].
 * Uso: node scripts/build-data.js
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const GEOJSON_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson';

const OUTPUT = path.join(__dirname, '../data/countries.json');

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      let data = '';
      res.on('data', c => (data += c));
      res.on('end', () => resolve(data));
      res.on('error', reject);
    }).on('error', reject);
  });
}

function polygonArea(coords) {
  let area = 0;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    area += coords[j][0] * coords[i][1];
    area -= coords[i][0] * coords[j][1];
  }
  return Math.abs(area / 2);
}

function getLargestRing(geometry) {
  if (geometry.type === 'Polygon') {
    return geometry.coordinates[0];
  }
  if (geometry.type === 'MultiPolygon') {
    let best = null, bestArea = 0;
    for (const poly of geometry.coordinates) {
      const area = polygonArea(poly[0]);
      if (area > bestArea) { bestArea = area; best = poly[0]; }
    }
    return best;
  }
  return null;
}

// Ramer-Douglas-Peucker
function rdp(points, eps) {
  if (points.length <= 2) return points;
  const [sx, sy] = points[0];
  const [ex, ey] = points[points.length - 1];
  const dx = ex - sx, dy = ey - sy;
  const len = Math.hypot(dx, dy);
  let maxDist = 0, maxIdx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const dist = len === 0
      ? Math.hypot(points[i][0] - sx, points[i][1] - sy)
      : Math.abs(dy * points[i][0] - dx * points[i][1] + ex * sy - ey * sx) / len;
    if (dist > maxDist) { maxDist = dist; maxIdx = i; }
  }
  if (maxDist > eps) {
    const l = rdp(points.slice(0, maxIdx + 1), eps);
    const r = rdp(points.slice(maxIdx), eps);
    return [...l.slice(0, -1), ...r];
  }
  return [points[0], points[points.length - 1]];
}

function normalizeShape(coords) {
  const lons = coords.map(c => c[0]);
  const lats = coords.map(c => c[1]);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const w = (maxLon - minLon) || 1;
  const h = (maxLat - minLat) || 1;
  const scale = Math.max(w, h);
  const cx = (minLon + maxLon) / 2;
  const cy = (minLat + maxLat) / 2;
  return coords.map(([lon, lat]) => [
    (lon - cx) / (scale / 2),
    -(lat - cy) / (scale / 2)   // invertir Y (lat crece hacia arriba)
  ]);
}

async function main() {
  console.log('Descargando GeoJSON de Natural Earth...');
  const text = await fetchText(GEOJSON_URL);
  const geojson = JSON.parse(text);
  console.log(`Features encontradas: ${geojson.features.length}`);

  const countries = [];

  for (const feature of geojson.features) {
    const p = feature.properties;
    const iso2 = (p.ISO_A2 || '').toLowerCase();
    const name = p.NAME || p.ADMIN || '';

    if (!iso2 || iso2 === '-99' || !name) continue;

    const ring = getLargestRing(feature.geometry);
    if (!ring || ring.length < 3) continue;

    // Simplificar con RDP (epsilon en grados)
    const simplified = rdp(ring, 0.5);

    // Normalizar a [-1, 1]
    const shape = normalizeShape(simplified);

    // Cerrar polígono si no está cerrado
    if (shape[0][0] !== shape[shape.length - 1][0] ||
        shape[0][1] !== shape[shape.length - 1][1]) {
      shape.push(shape[0]);
    }

    countries.push({ iso2, name, shape });
  }

  // Ordenar por nombre
  countries.sort((a, b) => a.name.localeCompare(b.name));

  console.log(`Países procesados: ${countries.length}`);

  if (!fs.existsSync(path.dirname(OUTPUT))) {
    fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  }
  fs.writeFileSync(OUTPUT, JSON.stringify(countries));
  console.log(`Guardado en: ${OUTPUT}`);
}

main().catch(err => { console.error(err); process.exit(1); });
