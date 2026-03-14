export class CountryCard {
  constructor(country, x, y, size) {
    this.country = country;
    this.x = x;
    this.y = y;
    this.size = size;
    this.flagImage = null;
    this.polygon = this._makeRect();
    this.hover = false;
    this._loadingStarted = false;
  }

  _makeRect() {
    const { x, y, size } = this;
    return [
      { x, y },
      { x: x + size, y },
      { x: x + size, y: y + size },
      { x, y: y + size }
    ];
  }

  updatePosition(x, y, size) {
    this.x = x;
    this.y = y;
    this.size = size;
    this.polygon = this._makeRect();
  }

  /** Silueta del país en coordenadas de canvas */
  getCanvasShape() {
    const pad = 0.85; // qué parte del tamaño ocupa la silueta
    const s = this.size * pad;
    const cx = this.x + this.size / 2;
    const cy = this.y + this.size / 2;
    return this.country.shape.map(([nx, ny]) => ({
      x: cx + nx * s / 2,
      y: cy + ny * s / 2
    }));
  }

  contains(px, py) {
    return px >= this.x && px <= this.x + this.size &&
           py >= this.y && py <= this.y + this.size;
  }

  /** Dibuja la card. showGuide muestra la silueta azul del país. */
  draw(ctx, showGuide = false) {
    const poly = this.polygon;

    ctx.save();

    // Clip con el polígono actual
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.clip();

    // Fondo blanco
    ctx.fillStyle = '#f5f5f5';
    ctx.fill();

    // Bandera
    if (this.flagImage) {
      ctx.drawImage(this.flagImage, this.x, this.y, this.size, this.size);
    } else {
      // Placeholder
      ctx.fillStyle = '#ddd';
      ctx.fillRect(this.x, this.y, this.size, this.size);
      ctx.fillStyle = '#999';
      ctx.font = `${Math.max(10, this.size * 0.1)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.country.iso2.toUpperCase(), this.x + this.size / 2, this.y + this.size / 2);
    }

    ctx.restore();

    // Borde del polígono
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.strokeStyle = this.hover ? '#FFD700' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = this.hover ? 3 : 1.5;
    ctx.stroke();

    // Silueta guía del país
    if (showGuide) {
      const shape = this.getCanvasShape();
      if (shape.length > 1) {
        ctx.beginPath();
        ctx.moveTo(shape[0].x, shape[0].y);
        for (let i = 1; i < shape.length; i++) ctx.lineTo(shape[i].x, shape[i].y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(30, 120, 255, 0.15)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(80, 160, 255, 0.9)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Nombre del país (solo en grid)
    if (!showGuide && this.size >= 80) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(this.x, this.y + this.size - 22, this.size, 22);
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.min(11, this.size * 0.12)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxLen = Math.floor(this.size / 6);
      let name = this.country.name;
      if (name.length > maxLen) name = name.slice(0, maxLen - 1) + '…';
      ctx.fillText(name, this.x + this.size / 2, this.y + this.size - 11);
    }
  }

  /** Dibuja una pieza cortada (con polígono arbitrario) */
  drawPiece(ctx, poly, offsetX = 0, offsetY = 0) {
    if (!poly || poly.length < 3) return;

    ctx.save();
    ctx.translate(offsetX, offsetY);

    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();

    // Sombra
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 15;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 4;

    ctx.clip();

    if (this.flagImage) {
      ctx.drawImage(this.flagImage, this.x, this.y, this.size, this.size);
    } else {
      ctx.fillStyle = '#ddd';
      ctx.fill();
    }

    ctx.restore();

    // Borde de la pieza
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}
