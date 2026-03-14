import { CountryStore } from './countries.js';
import { CountryCard } from './card.js';
import { Cutter, evaluateScore } from './cutter.js';
import { Collection } from './collection.js';

const State = { LOADING: 0, MENU: 1, GRID: 2, CUTTING: 3, RESULT: 4, COLLECTION: 5, PUZZLE: 6 };

const CARD_SIZE = 130;
const CARD_GAP = 10;
const HEADER_H = 56;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.store = new CountryStore();
    this.collection = new Collection();

    this.state = State.LOADING;
    this.cards = [];
    this.cols = 6;
    this.cardSize = CARD_SIZE;

    // Scroll (grid)
    this.scrollY = 0;
    this.targetScrollY = 0;
    this.maxScrollY = 0;

    // Cutting state
    this.cuttingCard = null;
    this.cutter = null;
    this.sourceCard = null;

    // Result state
    this.polyA = null;
    this.polyB = null;
    this.score = 0;
    this.animT = 0;
    this._savedThisCut = false;

    // Collection scroll
    this.collScrollY = 0;
    this.collTargetScrollY = 0;

    // Puzzle state
    this.puzzlePieces = [];   // { piece, x, y, size, dragging }
    this.puzzleDrag = null;   // { pieceIdx, offX, offY }
    this.puzzleImages = new Map(); // iso2 → HTMLImageElement

    this.lastTs = 0;
    this._bindEvents();
    this._onResize();
  }

  /* ── Layout ─────────────────────────────────────────────────────── */

  _onResize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.cols = Math.max(3, Math.floor((this.canvas.width - 20) / (this.cardSize + CARD_GAP)));
    this._layoutGrid();
  }

  _layoutGrid() {
    const totalW = this.cols * (this.cardSize + CARD_GAP) - CARD_GAP;
    const startX = (this.canvas.width - totalW) / 2;
    this.cards.forEach((card, i) => {
      const col = i % this.cols;
      const row = Math.floor(i / this.cols);
      card.updatePosition(
        startX + col * (this.cardSize + CARD_GAP),
        HEADER_H + 8 + row * (this.cardSize + CARD_GAP),
        this.cardSize
      );
    });
    const rows = Math.ceil(this.cards.length / this.cols);
    this.maxScrollY = Math.max(0, rows * (this.cardSize + CARD_GAP) + HEADER_H + 8 - this.canvas.height);
  }

  _makeCuttingCard(source) {
    const display = Math.min(this.canvas.width * 0.65, this.canvas.height * 0.65);
    const cx = (this.canvas.width - display) / 2;
    const cy = (this.canvas.height - display) / 2;
    const card = new CountryCard(source.country, cx, cy, display);
    card.flagImage = source.flagImage;
    return card;
  }

  /* ── Events ─────────────────────────────────────────────────────── */

  _bindEvents() {
    window.addEventListener('resize', () => this._onResize());

    this.canvas.addEventListener('wheel', e => {
      if (this.state === State.GRID) {
        this.targetScrollY = Math.max(0, Math.min(this.maxScrollY, this.targetScrollY + e.deltaY));
        e.preventDefault();
      }
      if (this.state === State.COLLECTION) {
        this.collTargetScrollY = Math.max(0, this.collTargetScrollY + e.deltaY);
        e.preventDefault();
      }
    }, { passive: false });

    this.canvas.addEventListener('mousedown', e => this._onDown(e));
    this.canvas.addEventListener('mousemove', e => this._onMove(e));
    this.canvas.addEventListener('mouseup',   e => { this._onUp(e); e.preventDefault(); });
    this.canvas.addEventListener('click',     e => this._onClick(e));
    // Bloquear el click auto-generado tras mouseup en CUTTING
    this.canvas.addEventListener('mouseup', () => { this._blockNextClick = true; }, true);
  }

  _screenPt(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _onDown(e) {
    const pt = this._screenPt(e);
    if (this.state === State.CUTTING) {
      this.cutter.startCut(pt);
    }
    if (this.state === State.PUZZLE) {
      this._puzzlePickup(pt);
    }
  }

  _onMove(e) {
    const pt = this._screenPt(e);
    if (this.state === State.GRID) {
      const worldY = pt.y + this.scrollY;
      this.cards.forEach(c => { c.hover = c.contains(pt.x, worldY); });
    }
    if (this.state === State.CUTTING) {
      this.cutter.addPoint(pt);
    }
    if (this.state === State.PUZZLE && this.puzzleDrag !== null) {
      this._puzzleDrag(pt);
    }
  }

  _onUp(e) {
    const pt = this._screenPt(e);
    if (this.state === State.CUTTING) {
      const result = this.cutter.finishCut();
      if (!result) return;
      const [pA, pB] = result;
      const shape = this.cuttingCard.getCanvasShape();
      const sA = evaluateScore(pA, shape);
      const sB = evaluateScore(pB, shape);
      this.polyA = pA;
      this.polyB = pB;
      this.score = Math.max(sA, sB);
      this.animT = 0;
      this._savedThisCut = false;
      this._setState(State.RESULT);
    }
    if (this.state === State.PUZZLE) {
      this._puzzleDrop();
    }
  }

  _onClick(e) {
    if (this._blockNextClick) { this._blockNextClick = false; return; }
    const pt = this._screenPt(e);

    if (this.state === State.MENU) {
      // Botón Jugar
      const btnX = this.canvas.width / 2 - 100;
      const btnY = this.canvas.height / 2 + 60;
      if (pt.x >= btnX && pt.x <= btnX + 200 && pt.y >= btnY && pt.y <= btnY + 55) {
        this._setState(State.GRID);
      }
      return;
    }

    if (this.state === State.GRID) {
      // Botón colección (esquina superior derecha)
      if (pt.x > this.canvas.width - 160 && pt.y < HEADER_H) {
        this._setState(State.COLLECTION);
        return;
      }
      const worldY = pt.y + this.scrollY;
      for (const card of this.cards) {
        if (card.contains(pt.x, worldY)) {
          this.sourceCard = card;
          this._setState(State.CUTTING);
          return;
        }
      }
      return;
    }

    if (this.state === State.RESULT) {
      const cy = this.canvas.height;
      // Botón Guardar recorte
      const saveY = cy - 160;
      if (pt.y > saveY - 25 && pt.y < saveY + 25 && !this._savedThisCut) {
        this._saveCurrentCut();
        return;
      }
      // Botones inferiores
      if (pt.y > cy - 100 && pt.y < cy - 20) {
        if (pt.x < this.canvas.width / 2) {
          this._setState(State.CUTTING); // Reintentar
        } else {
          this._setState(State.GRID);   // Siguiente
        }
      }
      return;
    }

    if (this.state === State.CUTTING) {
      if (pt.x < 120 && pt.y < 56) this._setState(State.GRID);
      return;
    }

    if (this.state === State.COLLECTION) {
      // Botón Volver
      if (pt.x < 120 && pt.y < 56) { this._setState(State.GRID); return; }
      // Botón Abrir Puzzle
      const pw = 200, px = this.canvas.width / 2 - pw / 2;
      if (pt.x >= px && pt.x <= px + pw && pt.y >= 12 && pt.y <= 46) {
        this._setState(State.PUZZLE);
        return;
      }
      // Click en una pieza de la colección para eliminarla
      this._collectionClickPiece(pt);
      return;
    }

    if (this.state === State.PUZZLE) {
      if (pt.x < 120 && pt.y < 56) { this._setState(State.COLLECTION); return; }
      // Click en botón borrar pieza individual (X) lo maneja drawPuzzle
    }
  }

  /* ── State machine ───────────────────────────────────────────────── */

  _setState(s) {
    this.state = s;
    if (s === State.CUTTING) {
      this.canvas.classList.add('cutting');
      this.cuttingCard = this._makeCuttingCard(this.sourceCard);
      this.cutter = new Cutter(this.cuttingCard);
    } else {
      this.canvas.classList.remove('cutting');
      if (s === State.GRID) {
        this.cuttingCard = null;
        this.cutter = null;
        this.polyA = null;
        this.polyB = null;
      }
      if (s === State.PUZZLE) {
        this._buildPuzzlePieces();
      }
    }
  }

  /* ── Collection logic ───────────────────────────────────────────── */

  _saveCurrentCut() {
    if (!this.cuttingCard || !this.polyA) return;
    // Guardar la pieza con más similitud (la "mejor")
    const shape = this.cuttingCard.getCanvasShape();
    const sA = evaluateScore(this.polyA, shape);
    const sB = evaluateScore(this.polyB, shape);
    const bestPoly = sA >= sB ? this.polyA : this.polyB;
    this.collection.save(
      this.cuttingCard.country,
      bestPoly,
      this.cuttingCard.x,
      this.cuttingCard.y,
      this.cuttingCard.size
    );
    this._savedThisCut = true;
  }

  _collectionClickPiece(pt) {
    const pieces = this.collection.pieces;
    if (!pieces.length) return;
    const THUMB = 120;
    const GAP = 14;
    const cols = Math.max(2, Math.floor((this.canvas.width - 40) / (THUMB + GAP)));
    const startX = (this.canvas.width - cols * (THUMB + GAP) + GAP) / 2;

    pieces.forEach((piece, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = startX + col * (THUMB + GAP);
      const y = HEADER_H + 10 + row * (THUMB + GAP + 24) - this.collScrollY;
      // Botón X (esquina superior derecha de la pieza)
      const bx = x + THUMB - 14, by = y - 10;
      if (pt.x >= bx && pt.x <= bx + 20 && pt.y >= by && pt.y <= by + 20) {
        this.collection.remove(piece.id);
      }
    });
  }

  /* ── Puzzle logic ───────────────────────────────────────────────── */

  _buildPuzzlePieces() {
    const PIECE_SIZE = 160;
    const pieces = this.collection.pieces;
    this.puzzlePieces = pieces.map((piece, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 20 + col * (PIECE_SIZE + 20);
      const y = HEADER_H + 20 + row * (PIECE_SIZE + 20);
      // Pre-cargar imagen si no está
      if (!this.puzzleImages.has(piece.country.iso2)) {
        this.store.loadFlagImage(piece.country.iso2).then(img => {
          this.puzzleImages.set(piece.country.iso2, img);
        });
      }
      return { piece, x, y, size: PIECE_SIZE, dragging: false };
    });
    this.puzzleDrag = null;
  }

  _puzzlePickup(pt) {
    // Buscar pieza bajo el cursor (en orden inverso para priorizar la de arriba)
    for (let i = this.puzzlePieces.length - 1; i >= 0; i--) {
      const pp = this.puzzlePieces[i];
      const poly = this.collection.toCanvasPolygon(
        pp.piece, pp.x + pp.size / 2, pp.y + pp.size / 2, pp.size
      );
      if (this._pointInPolygon(pt, poly)) {
        this.puzzleDrag = { idx: i, offX: pt.x - pp.x, offY: pt.y - pp.y };
        // Mover al final (encima de los demás)
        this.puzzlePieces.push(this.puzzlePieces.splice(i, 1)[0]);
        this.puzzleDrag.idx = this.puzzlePieces.length - 1;
        break;
      }
    }
  }

  _puzzleDrag(pt) {
    if (this.puzzleDrag === null) return;
    const pp = this.puzzlePieces[this.puzzleDrag.idx];
    pp.x = pt.x - this.puzzleDrag.offX;
    pp.y = pt.y - this.puzzleDrag.offY;
  }

  _puzzleDrop() {
    this.puzzleDrag = null;
  }

  _pointInPolygon(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if ((yi > pt.y) !== (yj > pt.y) &&
          pt.x < ((xj - xi) * (pt.y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  /* ── Init ────────────────────────────────────────────────────────── */

  async init() {
    const countries = await this.store.load();
    this.cards = countries.map(c => new CountryCard(c, 0, 0, this.cardSize));
    this._layoutGrid();
    this._preloadVisible();
    this._setState(State.MENU);
    requestAnimationFrame(ts => this._loop(ts));
  }

  _preloadVisible() {
    const visible = Math.ceil(this.canvas.height / (this.cardSize + CARD_GAP) + 2) * this.cols;
    for (let i = 0; i < Math.min(visible, this.cards.length); i++) {
      this._loadFlag(this.cards[i]);
    }
  }

  _loadFlag(card) {
    if (card._loadingStarted) return;
    card._loadingStarted = true;
    this.store.loadFlagImage(card.country.iso2).then(img => { card.flagImage = img; });
  }

  /* ── Loop ────────────────────────────────────────────────────────── */

  _loop(ts) {
    const dt = Math.min((ts - this.lastTs) / 1000, 0.05);
    this.lastTs = ts;
    this.scrollY += (this.targetScrollY - this.scrollY) * 0.14;
    this.collScrollY += (this.collTargetScrollY - this.collScrollY) * 0.14;
    if (this.state === State.RESULT) this.animT = Math.min(1, this.animT + dt * 0.6);
    this._render();
    requestAnimationFrame(ts2 => this._loop(ts2));
  }

  /* ── Render ──────────────────────────────────────────────────────── */

  _render() {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#1a1a2e');
    g.addColorStop(1, '#0f3460');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    switch (this.state) {
      case State.LOADING:    this._drawLoading();    break;
      case State.MENU:       this._drawMenu();       break;
      case State.GRID:       this._drawGrid();       break;
      case State.CUTTING:    this._drawCutting();    break;
      case State.RESULT:     this._drawResult();     break;
      case State.COLLECTION: this._drawCollection(); break;
      case State.PUZZLE:     this._drawPuzzle();     break;
    }
  }

  _drawLoading() {
    const { ctx, canvas } = this;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Cargando países del mundo…', canvas.width / 2, canvas.height / 2);
  }

  _drawMenu() {
    const { ctx, canvas } = this;
    const cx = canvas.width / 2, cy = canvas.height / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText('🌍 CountryBuilder', cx, cy - 90);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '22px sans-serif';
    ctx.fillText('Recorta la cartulina para darle la forma del país', cx, cy - 30);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '18px sans-serif';
    ctx.fillText('Arrastra el ratón sobre la cartulina para cortar', cx, cy + 10);
    this._drawBtn(cx - 100, cy + 60, 200, 55, '#27ae60', '#fff', 'Jugar →', 24);
  }

  _drawGrid() {
    const { ctx, canvas } = this;
    const scrollY = this.scrollY;
    const top = scrollY - this.cardSize, bot = scrollY + canvas.height + this.cardSize;

    ctx.fillStyle = 'rgba(26,26,46,0.95)';
    ctx.fillRect(0, 0, canvas.width, HEADER_H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Elige un país para recortar', canvas.width / 2, HEADER_H / 2);

    // Botón colección
    const hasItems = this.collection.count > 0;
    this._drawBtn(canvas.width - 165, 10, 155, 36,
      hasItems ? '#8e44ad' : 'rgba(255,255,255,0.15)',
      '#fff',
      `✂ Colección (${this.collection.count})`, 14);

    ctx.save();
    ctx.translate(0, -scrollY);
    for (const card of this.cards) {
      if (card.y < top || card.y > bot) continue;
      if (!card._loadingStarted) this._loadFlag(card);
      card.draw(ctx, false);
    }
    ctx.restore();

    // Scrollbar
    const totalH = Math.ceil(this.cards.length / this.cols) * (this.cardSize + CARD_GAP) + HEADER_H + 8;
    if (totalH > canvas.height) {
      const ratio = canvas.height / totalH;
      const barH = ratio * canvas.height;
      const barY = (this.scrollY / totalH) * canvas.height;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      this._roundRect(ctx, canvas.width - 7, barY + 2, 5, barH - 4, 3);
      ctx.fill();
    }
  }

  _drawCutting() {
    const { ctx, canvas } = this;
    if (!this.cuttingCard) return;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.cuttingCard.draw(ctx, true);
    if (this.cutter) this.cutter.drawPath(ctx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(this.cuttingCard.country.name, canvas.width / 2, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '16px sans-serif';
    ctx.fillText('Arrastra el ratón para cortar · La silueta azul es la forma del país', canvas.width / 2, canvas.height - 28);
    this._drawBtn(12, 12, 100, 34, 'rgba(255,255,255,0.15)', '#fff', '← Volver', 15);
  }

  _drawResult() {
    const { ctx, canvas } = this;
    if (!this.cuttingCard || !this.polyA) return;
    const sep = this.animT * 80;
    this.cuttingCard.drawPiece(ctx, this.polyA, -sep, 0);
    this.cuttingCard.drawPiece(ctx, this.polyB, sep, 0);

    const pct = Math.round(this.score * 100);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`Precisión: ${pct}%`, canvas.width / 2, 50);

    const stars = pct >= 75 ? 3 : pct >= 45 ? 2 : 1;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < stars ? '#FFD700' : '#555';
      ctx.font = '44px sans-serif';
      ctx.fillText(i < stars ? '★' : '☆', canvas.width / 2 - 55 + i * 55, 105);
    }

    // Botón guardar recorte
    if (!this._savedThisCut) {
      this._drawBtn(canvas.width / 2 - 110, canvas.height - 185, 220, 45, '#8e44ad', '#fff', '✂ Guardar recorte', 17);
    } else {
      ctx.fillStyle = '#2ecc71';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText('✓ Guardado en la colección', canvas.width / 2, canvas.height - 163);
    }

    const by = canvas.height - 70;
    this._drawBtn(canvas.width / 2 - 230, by - 25, 210, 50, '#c0392b', '#fff', '↺ Reintentar', 18);
    this._drawBtn(canvas.width / 2 + 20,  by - 25, 210, 50, '#27ae60', '#fff', 'Siguiente →',  18);
  }

  _drawCollection() {
    const { ctx, canvas } = this;
    const THUMB = 120, GAP = 14;
    const pieces = this.collection.pieces;
    const cols = Math.max(2, Math.floor((canvas.width - 40) / (THUMB + GAP)));
    const startX = (canvas.width - cols * (THUMB + GAP) + GAP) / 2;

    // Header
    ctx.fillStyle = 'rgba(26,26,46,0.95)';
    ctx.fillRect(0, 0, canvas.width, HEADER_H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Mi Colección · ${pieces.length} recorte${pieces.length !== 1 ? 's' : ''}`, canvas.width / 2, HEADER_H / 2);
    this._drawBtn(12, 12, 100, 34, 'rgba(255,255,255,0.15)', '#fff', '← Volver', 15);

    if (pieces.length > 0) {
      this._drawBtn(canvas.width / 2 - 100, 10, 200, 36, '#2980b9', '#fff', '🧩 Abrir Puzzle', 15);
    }

    // Maxscroll colección
    const rows = Math.ceil(pieces.length / cols);
    const totalH = rows * (THUMB + GAP + 24) + HEADER_H + 30;
    this.collTargetScrollY = Math.min(this.collTargetScrollY, Math.max(0, totalH - canvas.height));

    if (pieces.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('No hay recortes guardados.', canvas.width / 2, canvas.height / 2);
      ctx.font = '18px sans-serif';
      ctx.fillText('Recorta países y guarda las piezas.', canvas.width / 2, canvas.height / 2 + 36);
      return;
    }

    pieces.forEach((piece, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = startX + col * (THUMB + GAP);
      const y = HEADER_H + 10 + row * (THUMB + GAP + 24) - this.collScrollY;

      if (y + THUMB + 24 < HEADER_H || y > canvas.height) return; // fuera del viewport

      const cx2 = x + THUMB / 2, cy2 = y + THUMB / 2;
      const poly = this.collection.toCanvasPolygon(piece, cx2, cy2, THUMB);

      // Obtener imagen
      const img = this.puzzleImages.get(piece.country.iso2) ||
        (() => {
          if (!this.puzzleImages.has(piece.country.iso2 + '_loading')) {
            this.puzzleImages.set(piece.country.iso2 + '_loading', true);
            this.store.loadFlagImage(piece.country.iso2).then(i => {
              this.puzzleImages.set(piece.country.iso2, i);
            });
          }
          return null;
        })();

      // Sombra del thumbnail
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
      ctx.closePath();
      ctx.clip();
      if (img) {
        ctx.drawImage(img, x, y, THUMB, THUMB);
      } else {
        ctx.fillStyle = '#334';
        ctx.fillRect(x, y, THUMB, THUMB);
      }
      ctx.restore();

      // Borde
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Nombre
      ctx.fillStyle = '#fff';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(piece.country.name, cx2, y + THUMB + 4);

      // Botón X
      this._drawBtn(x + THUMB - 18, y - 12, 22, 22, '#c0392b', '#fff', '×', 14);
    });
  }

  _drawPuzzle() {
    const { ctx, canvas } = this;

    // Header
    ctx.fillStyle = 'rgba(26,26,46,0.95)';
    ctx.fillRect(0, 0, canvas.width, HEADER_H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧩 Mesa de Puzzle · Arrastra las piezas para ensamblar', canvas.width / 2, HEADER_H / 2);
    this._drawBtn(12, 12, 120, 34, 'rgba(255,255,255,0.15)', '#fff', '← Colección', 14);

    // Área de trabajo (cuadrícula guía sutil)
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, HEADER_H); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = HEADER_H; y < canvas.height; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    if (this.puzzlePieces.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Guarda recortes en tu colección para ensamblarlos aquí.', canvas.width / 2, canvas.height / 2);
      return;
    }

    this.puzzlePieces.forEach((pp, i) => {
      const { piece, x, y, size } = pp;
      const cx2 = x + size / 2, cy2 = y + size / 2;
      const poly = this.collection.toCanvasPolygon(piece, cx2, cy2, size);
      const img = this.puzzleImages.get(piece.country.iso2) || null;
      const isDragging = this.puzzleDrag && this.puzzleDrag.idx === i;

      ctx.save();
      if (isDragging) {
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 25;
        ctx.shadowOffsetX = 8;
        ctx.shadowOffsetY = 8;
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 3;
      }

      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
      ctx.closePath();
      ctx.clip();

      if (img) {
        ctx.drawImage(img, x, y, size, size);
      } else {
        ctx.fillStyle = '#445';
        ctx.fill();
      }
      ctx.restore();

      // Borde
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
      ctx.closePath();
      ctx.strokeStyle = isDragging ? '#FFD700' : 'rgba(255,255,255,0.6)';
      ctx.lineWidth = isDragging ? 3 : 1.5;
      ctx.stroke();

      // Etiqueta del país
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(x, y + size - 20, size, 20);
      ctx.fillStyle = '#fff';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(piece.country.name, x + size / 2, y + size - 10);
    });
  }

  /* ── Helpers ─────────────────────────────────────────────────────── */

  _drawBtn(x, y, w, h, bg, fg, label, fontSize) {
    const { ctx } = this;
    ctx.fillStyle = bg;
    ctx.beginPath();
    this._roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2);
  }

  _roundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r);
      ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h);
      ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    }
  }
}
