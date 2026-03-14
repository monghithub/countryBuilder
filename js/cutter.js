/** Intersección de dos segmentos. Devuelve el punto o null. */
function segIntersect(p1, p2, p3, p4) {
  const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
  const cross = d1x * d2y - d1y * d2x;
  if (Math.abs(cross) < 1e-9) return null;

  const dx = p3.x - p1.x, dy = p3.y - p1.y;
  const t = (dx * d2y - dy * d2x) / cross;
  const u = (dx * d1y - dy * d1x) / cross;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: p1.x + t * d1x, y: p1.y + t * d1y };
  }
  return null;
}

/** Ramer-Douglas-Peucker */
function rdp(pts, eps) {
  if (pts.length <= 2) return pts;
  const s = pts[0], e = pts[pts.length - 1];
  const dx = e.x - s.x, dy = e.y - s.y;
  const len = Math.hypot(dx, dy);
  let maxD = 0, maxI = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = len === 0
      ? Math.hypot(pts[i].x - s.x, pts[i].y - s.y)
      : Math.abs(dy * pts[i].x - dx * pts[i].y + e.x * s.y - e.y * s.x) / len;
    if (d > maxD) { maxD = d; maxI = i; }
  }
  if (maxD > eps) {
    const l = rdp(pts.slice(0, maxI + 1), eps);
    const r = rdp(pts.slice(maxI), eps);
    return [...l.slice(0, -1), ...r];
  }
  return [s, e];
}

/**
 * Divide un polígono con una polilínea de corte.
 * Devuelve [polyA, polyB] o null si el corte no es válido.
 */
function splitPolygon(polygon, cutPath) {
  // Encontrar intersecciones del cutPath con el borde del polígono
  const hits = [];
  const n = polygon.length;

  for (let ci = 0; ci < cutPath.length - 1; ci++) {
    const c1 = cutPath[ci], c2 = cutPath[ci + 1];
    for (let pi = 0; pi < n; pi++) {
      const pj = (pi + 1) % n;
      const pt = segIntersect(c1, c2, polygon[pi], polygon[pj]);
      if (pt) {
        // Calcular posición relativa en el borde del polígono (para ordenar)
        const edgeFrac = pi + Math.hypot(pt.x - polygon[pi].x, pt.y - polygon[pi].y) /
          (Math.hypot(polygon[pj].x - polygon[pi].x, polygon[pj].y - polygon[pi].y) || 1);
        // Evitar duplicados
        const dup = hits.some(h => Math.abs(h.x - pt.x) < 0.5 && Math.abs(h.y - pt.y) < 0.5);
        if (!dup) hits.push({ x: pt.x, y: pt.y, edgeIdx: pi, edgeFrac, cutIdx: ci });
      }
    }
  }

  if (hits.length < 2) return null;

  // Ordenar por posición en el borde del polígono
  hits.sort((a, b) => a.edgeFrac - b.edgeFrac);

  const h1 = hits[0], h2 = hits[1];

  // Extraer segmento del cutPath entre h1 y h2
  // Puntos del cutPath que están "entre" los dos cortes
  const cutBetween = [];
  let inRange = false;
  for (let i = 0; i < cutPath.length; i++) {
    if (i === h1.cutIdx || i === h1.cutIdx + 1) inRange = true;
    if (inRange) cutBetween.push(cutPath[i]);
    if (i === h2.cutIdx + 1) break;
  }

  // Polígono A: desde h1 → recorrer borde hacia adelante hasta h2 → corte invertido → h1
  const polyA = [{ x: h1.x, y: h1.y }];
  for (let i = h1.edgeIdx + 1; i <= h2.edgeIdx; i++) {
    polyA.push({ ...polygon[i] });
  }
  polyA.push({ x: h2.x, y: h2.y });
  // Segmento de corte de h2 → h1 (invertido)
  for (let i = cutBetween.length - 1; i >= 0; i--) {
    polyA.push({ ...cutBetween[i] });
  }

  // Polígono B: desde h2 → recorrer borde hacia adelante (wrapando) hasta h1 → corte → h2
  const polyB = [{ x: h2.x, y: h2.y }];
  for (let i = h2.edgeIdx + 1; i !== h1.edgeIdx + 1; i = (i + 1) % n) {
    polyB.push({ ...polygon[i] });
    if (polyB.length > n + 5) break; // safety
  }
  polyB.push({ x: h1.x, y: h1.y });
  // Segmento de corte de h1 → h2
  for (const p of cutBetween) polyB.push({ ...p });

  if (polyA.length < 3 || polyB.length < 3) return null;

  return [polyA, polyB];
}

/** Rasteriza un polígono en una grilla NxN. Devuelve Uint8Array. */
function rasterize(polygon, N, minX, minY, w, h) {
  const mask = new Uint8Array(N * N);
  for (let row = 0; row < N; row++) {
    const testY = minY + (row + 0.5) / N * h;
    for (let col = 0; col < N; col++) {
      const testX = minX + (col + 0.5) / N * w;
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x, yi = polygon[i].y;
        const xj = polygon[j].x, yj = polygon[j].y;
        if ((yi > testY) !== (yj > testY) &&
            testX < ((xj - xi) * (testY - yi) / (yj - yi) + xi)) {
          inside = !inside;
        }
      }
      if (inside) mask[row * N + col] = 1;
    }
  }
  return mask;
}

/** Jaccard Index entre dos polígonos en el mismo espacio de coordenadas */
export function evaluateScore(polyA, polyB) {
  const allPts = [...polyA, ...polyB];
  const xs = allPts.map(p => p.x), ys = allPts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = (maxX - minX) || 1, h = (maxY - minY) || 1;
  const N = 80;

  const maskA = rasterize(polyA, N, minX, minY, w, h);
  const maskB = rasterize(polyB, N, minX, minY, w, h);

  let inter = 0, union = 0;
  for (let i = 0; i < N * N; i++) {
    if (maskA[i] && maskB[i]) inter++;
    if (maskA[i] || maskB[i]) union++;
  }
  return union > 0 ? inter / union : 0;
}

export class Cutter {
  constructor(card) {
    this.card = card;
    this.isDrawing = false;
    this.path = [];
    this._minDist = 4; // px mínimos entre puntos
  }

  startCut(pt) {
    this.isDrawing = true;
    this.path = [pt];
  }

  addPoint(pt) {
    if (!this.isDrawing || !this.path.length) return;
    const last = this.path[this.path.length - 1];
    if (Math.hypot(pt.x - last.x, pt.y - last.y) >= this._minDist) {
      this.path.push(pt);
    }
  }

  /** Devuelve [polyA, polyB] o null */
  finishCut() {
    this.isDrawing = false;
    if (this.path.length < 2) { this.path = []; return null; }

    const simplified = rdp(this.path, 2);
    this.path = [];

    return splitPolygon(this.card.polygon, simplified);
  }

  drawPath(ctx) {
    if (!this.path.length) return;
    ctx.save();
    ctx.strokeStyle = '#FF3333';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([8, 5]);
    ctx.shadowColor = '#FF3333';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(this.path[0].x, this.path[0].y);
    for (let i = 1; i < this.path.length; i++) ctx.lineTo(this.path[i].x, this.path[i].y);
    ctx.stroke();
    ctx.restore();
  }
}
