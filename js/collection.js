/**
 * collection.js
 * Gestiona la colección de recortes guardados en localStorage.
 * Cada pieza almacena el polígono normalizado [-1,1] relativo al centro de la card.
 */

const STORAGE_KEY = 'countrybuilder_collection';

export class Collection {
  constructor() {
    this.pieces = this._load();
  }

  /** Guarda una pieza cortada en la colección */
  save(country, polygon, cardX, cardY, cardSize) {
    // Normalizar el polígono al espacio [-1,1] relativo al centro de la card
    const cx = cardX + cardSize / 2;
    const cy = cardY + cardSize / 2;
    const half = cardSize / 2;
    const normPoly = polygon.map(p => ({
      x: (p.x - cx) / half,
      y: (p.y - cy) / half
    }));

    const piece = {
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      country: { iso2: country.iso2, name: country.name },
      polygon: normPoly,
      savedAt: Date.now()
    };

    this.pieces.push(piece);
    this._persist();
    return piece;
  }

  /** Elimina una pieza por id */
  remove(id) {
    this.pieces = this.pieces.filter(p => p.id !== id);
    this._persist();
  }

  /** Desnormaliza el polígono al tamaño display dado */
  toCanvasPolygon(piece, cx, cy, size) {
    const half = size / 2;
    return piece.polygon.map(p => ({
      x: cx + p.x * half,
      y: cy + p.y * half
    }));
  }

  get count() { return this.pieces.length; }

  _load() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch { return []; }
  }

  _persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.pieces));
  }
}
