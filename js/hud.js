// NEXO · paneles holográficos (se dibujan en canvas y se ven en 3D)
import * as THREE from 'three';

export const COL = {
  azul: '#3aa6ff', cian: '#7ae6ff', tinta: '#eaf6ff', tenue: 'rgba(175,218,255,0.7)', ambar: '#ffbb52',
  rojo: '#ff5b70', verde: '#5cf2b6', fondo: 'rgba(3,12,28,0.8)', fondo2: 'rgba(12,48,96,0.5)', linea: 'rgba(90,180,255,0.85)',
};
const UI = 'Rajdhani, "Segoe UI", Roboto, sans-serif';
const NUM = 'Orbitron, Rajdhani, sans-serif';

export async function cargarFuentes() {
  try {
    await Promise.all(['700 40px Rajdhani', '600 40px Rajdhani', '500 40px Rajdhani', '700 40px Orbitron', '500 40px Orbitron'].map((f) => document.fonts.load(f)));
  } catch (e) { /* usa las del sistema */ }
}

// ---------- dibujo ----------
function caminoCorte(g, x, y, w, h, c) {
  g.beginPath();
  g.moveTo(x + c, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - c); g.lineTo(x + w - c, y + h); g.lineTo(x, y + h); g.lineTo(x, y + c); g.closePath();
}
export function marco(g, x, y, w, h, o = {}) {
  const c = o.corte ?? 22, col = o.color || COL.azul;
  caminoCorte(g, x, y, w, h, c);
  g.fillStyle = o.fondo || COL.fondo; g.fill();
  if (o.brillo !== false) {
    const gr = g.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, 'rgba(70,160,255,0.16)'); gr.addColorStop(0.35, 'rgba(70,160,255,0.03)'); gr.addColorStop(1, 'rgba(70,160,255,0.09)');
    g.fillStyle = gr; g.fill();
  }
  g.save(); g.clip();
  g.fillStyle = 'rgba(120,200,255,0.045)';
  for (let yy = y; yy < y + h; yy += 6) g.fillRect(x, yy, w, 1);
  g.restore();
  caminoCorte(g, x, y, w, h, c);
  g.lineWidth = o.grosor || 2.5; g.strokeStyle = col; g.globalAlpha = 0.85; g.stroke(); g.globalAlpha = 1;
  // acentos en esquinas
  g.lineWidth = (o.grosor || 2.5) * 2.2; g.strokeStyle = o.acento || COL.cian; g.lineCap = 'square';
  const L = Math.min(60, w * 0.18);
  g.beginPath(); g.moveTo(x, y + c + L); g.lineTo(x, y + c); g.lineTo(x + c, y); g.lineTo(x + c + L, y); g.stroke();
  g.beginPath(); g.moveTo(x + w, y + h - c - L); g.lineTo(x + w, y + h - c); g.lineTo(x + w - c, y + h); g.lineTo(x + w - c - L, y + h); g.stroke();
}
export function texto(g, s, x, y, o = {}) {
  g.font = `${o.peso || 600} ${o.tam || 28}px ${o.num ? NUM : UI}`;
  g.fillStyle = o.color || COL.tinta;
  g.textAlign = o.alinear || 'left';
  g.textBaseline = o.base || 'alphabetic';
  if (o.espaciado) { try { g.letterSpacing = o.espaciado + 'px'; } catch (e) { /* sin soporte */ } }
  let t = String(s ?? '');
  if (o.max) { while (t.length > 1 && g.measureText(t).width > o.max) t = t.slice(0, -2) + '…'; }
  if (o.sombra) { g.shadowColor = o.sombra; g.shadowBlur = 14; }
  g.fillText(t, x, y);
  g.shadowBlur = 0;
  try { g.letterSpacing = '0px'; } catch (e) { /* nada */ }
  return g.measureText(t).width;
}
export function envolver(g, s, maxW, o = {}) {
  g.font = `${o.peso || 500} ${o.tam || 26}px ${o.num ? NUM : UI}`;
  const palabras = String(s ?? '').split(/\s+/).filter(Boolean);
  const lineas = []; let l = '';
  for (const p of palabras) {
    const prueba = l ? l + ' ' + p : p;
    if (g.measureText(prueba).width > maxW && l) { lineas.push(l); l = p; } else l = prueba;
  }
  if (l) lineas.push(l);
  return lineas;
}
function parrafo(g, s, x, y, maxW, o = {}) {
  const tam = o.tam || 26, int = o.interlineado || tam * 1.22;
  let lineas = envolver(g, s, maxW, o);
  if (o.maxLineas && lineas.length > o.maxLineas) { lineas = lineas.slice(0, o.maxLineas); lineas[lineas.length - 1] = lineas[lineas.length - 1].replace(/\s*\S*$/, '') + '…'; }
  for (const l of lineas) { texto(g, l, x, y, { ...o, tam }); y += int; }
  return y;
}
export function icono(g, tipo, cx, cy, s, color = COL.tinta) {
  g.save(); g.translate(cx, cy); g.fillStyle = color; g.strokeStyle = color; g.lineWidth = Math.max(2, s * 0.13); g.lineCap = 'round'; g.lineJoin = 'round';
  const h = s / 2;
  g.beginPath();
  switch (tipo) {
    case 'play': g.moveTo(-h * 0.6, -h); g.lineTo(h, 0); g.lineTo(-h * 0.6, h); g.closePath(); g.fill(); break;
    case 'pausa': g.fillRect(-h * 0.75, -h, h * 0.5, h * 2); g.fillRect(h * 0.25, -h, h * 0.5, h * 2); break;
    case 'sig': g.moveTo(-h, -h); g.lineTo(h * 0.3, 0); g.lineTo(-h, h); g.closePath(); g.fill(); g.fillRect(h * 0.45, -h, h * 0.35, h * 2); break;
    case 'menos': g.moveTo(-h, 0); g.lineTo(h, 0); g.stroke(); break;
    case 'mas': g.moveTo(-h, 0); g.lineTo(h, 0); g.moveTo(0, -h); g.lineTo(0, h); g.stroke(); break;
    case 'x': g.moveTo(-h * 0.8, -h * 0.8); g.lineTo(h * 0.8, h * 0.8); g.moveTo(h * 0.8, -h * 0.8); g.lineTo(-h * 0.8, h * 0.8); g.stroke(); break;
    case 'nota': g.arc(-h * 0.35, h * 0.55, h * 0.38, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(h * 0.02, h * 0.55); g.lineTo(h * 0.02, -h); g.lineTo(h * 0.8, -h * 0.65); g.stroke(); break;
    case 'mic': g.roundRect?.(-h * 0.35, -h, h * 0.7, h * 1.2, h * 0.35); g.fill(); g.beginPath(); g.arc(0, 0, h * 0.7, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(0, h * 0.7); g.lineTo(0, h); g.stroke(); break;
    case 'izq': g.moveTo(h * 0.5, -h); g.lineTo(-h * 0.5, 0); g.lineTo(h * 0.5, h); g.stroke(); break;
    case 'der': g.moveTo(-h * 0.5, -h); g.lineTo(h * 0.5, 0); g.lineTo(-h * 0.5, h); g.stroke(); break;
    case 'arr': g.moveTo(-h, h * 0.5); g.lineTo(0, -h * 0.5); g.lineTo(h, h * 0.5); g.stroke(); break;
    case 'aba': g.moveTo(-h, -h * 0.5); g.lineTo(0, h * 0.5); g.lineTo(h, -h * 0.5); g.stroke(); break;
    case 'cubo': g.moveTo(0, -h); g.lineTo(h, -h * 0.45); g.lineTo(h, h * 0.55); g.lineTo(0, h); g.lineTo(-h, h * 0.55); g.lineTo(-h, -h * 0.45); g.closePath(); g.moveTo(0, -h * 0.05 + 0.1); g.lineTo(0, h); g.moveTo(-h, -h * 0.45); g.lineTo(0, 0); g.lineTo(h, -h * 0.45); g.stroke(); break;
    default: break;
  }
  g.restore();
}

// ---------- panel base ----------
export class Panel {
  constructor(ancho, alto, px = 900, { interactivo = true, orden = 10 } = {}) {
    this.ancho = ancho; this.alto = alto;
    this.W = px; this.H = Math.round((px * alto) / ancho);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, depthTest: true, toneMapped: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto), this.mat);
    this.mesh.renderOrder = orden;
    this.mesh.userData.panel = this;
    this.grupo = new THREE.Group(); this.grupo.add(this.mesh);
    this.botones = []; this.hover = null; this.activos = new Set();
    this.interactivo = interactivo;
    this.alClic = null;
  }
  get visible() { return this.grupo.visible; }
  set visible(v) { this.grupo.visible = v; }
  redibujar() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    this.botones = [];
    this.pintar(g);
    this.tex.needsUpdate = true;
  }
  pintar() {}
  boton(g, id, x, y, w, h, etiqueta, o = {}) {
    this.botones.push({ id, x, y, w, h });
    const sobre = this.hover === id, activo = o.activo || this.activos.has(id);
    caminoCorte(g, x, y, w, h, Math.min(14, h * 0.28));
    g.fillStyle = activo ? 'rgba(60,170,255,0.42)' : sobre ? 'rgba(90,200,255,0.32)' : 'rgba(20,70,130,0.45)';
    g.fill();
    g.lineWidth = sobre ? 3.5 : 2; g.strokeStyle = o.color || (sobre ? COL.cian : COL.azul); g.stroke();
    if (o.icono) icono(g, o.icono, x + w / 2 + (etiqueta ? -w * 0.28 : 0), y + h / 2, Math.min(h * 0.46, 34), o.color || COL.tinta);
    if (etiqueta) texto(g, etiqueta, x + w / 2 + (o.icono ? w * 0.1 : 0), y + h / 2 + (o.tam || 24) * 0.36, { tam: o.tam || 24, peso: 700, alinear: 'center', color: o.color || COL.tinta, max: w - 14, espaciado: 1 });
  }
  botonEnUV(uv) {
    const x = uv.x * this.W, y = (1 - uv.y) * this.H;
    return this.botones.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
  }
  botonEnLocal(xl, yl) { return this.botonEnUV({ x: xl / this.ancho + 0.5, y: yl / this.alto + 0.5 }); }
  ponerHover(id) { if (this.hover !== id) { this.hover = id; this.redibujar(); return true; } return false; }
  liberar() { this.tex.dispose(); this.mat.dispose(); this.mesh.geometry.dispose(); }
}

// ---------- ficha de análisis ----------
export class Tarjeta extends Panel {
  constructor(ficha) { super(0.54, 0.35, 1120); this.ficha = ficha; this.t = 0; }
  pintar(g) {
    const f = this.ficha, W = this.W, H = this.H, d = f.datos || {};
    const err = f.estado === 'error', cargando = f.estado === 'escaneando' || f.estado === 'cargando';
    marco(g, 4, 4, W - 8, H - 8, { color: err ? COL.rojo : COL.azul, acento: err ? COL.rojo : COL.cian });
    // encabezado
    texto(g, (f.nombreIA || 'JARVIS').toUpperCase() + ' // ' + (f.modo === 'tomar' ? 'EN SU MANO' : f.modo === 'archivo' ? 'ARCHIVO' : f.modo === 'encuadre' ? 'ENCUADRE' : 'ANÁLISIS'), 38, 52, { tam: 24, num: true, peso: 700, color: COL.cian, espaciado: 3 });
    const est = err ? 'ERROR' : cargando ? 'ANALIZANDO' + '.'.repeat(1 + (Math.floor(this.t * 3) % 3)) : f.vista === 'pregunta' && f.pregunta?.estado === 'cargando' ? 'CONSULTANDO…' : 'EN LÍNEA';
    const colEst = err ? COL.rojo : cargando ? COL.ambar : COL.verde;
    g.fillStyle = colEst; g.beginPath(); g.arc(W - 250, 44, 8, 0, Math.PI * 2); g.fill();
    texto(g, est, W - 232, 52, { tam: 24, peso: 700, color: colEst, espaciado: 2 });
    g.fillStyle = COL.linea; g.fillRect(34, 68, W - 68, 2);

    const xIzq = 38, anchoIzq = W - 420;
    let y = 128;
    if (err) {
      texto(g, d.nombre || f.etiquetaLocal || 'Sin análisis', xIzq, y, { tam: 46, peso: 700, max: anchoIzq });
      y = parrafo(g, f.error || 'Algo falló.', xIzq, y + 50, anchoIzq, { tam: 30, color: COL.rojo, peso: 600, maxLineas: 5 });
    } else if (!d.nombre && cargando) {
      texto(g, f.etiquetaLocal ? f.etiquetaLocal.toUpperCase() : 'ESCANEANDO', xIzq, y + 6, { tam: 54, peso: 700, sombra: 'rgba(80,190,255,0.8)', max: anchoIzq });
      texto(g, f.etiquetaLocal ? 'Detector local · confirmando con IA…' : 'Leyendo la imagen…', xIzq, y + 52, { tam: 28, color: COL.tenue });
      // barra de progreso que va y viene
      const p = (Math.sin(this.t * 2.4) + 1) / 2;
      g.fillStyle = 'rgba(60,150,255,0.25)'; g.fillRect(xIzq, y + 84, anchoIzq, 8);
      g.fillStyle = COL.cian; g.fillRect(xIzq + p * (anchoIzq - 160), y + 84, 160, 8);
    } else if (f.vista === 'pregunta' && f.pregunta) {
      texto(g, d.nombre || '', xIzq, y - 18, { tam: 30, peso: 700, color: COL.tenue, max: anchoIzq });
      texto(g, f.pregunta.titulo, xIzq, y + 26, { tam: 36, peso: 700, color: COL.cian, max: anchoIzq, espaciado: 1 });
      const r = f.pregunta.estado === 'cargando' && !f.pregunta.respuesta ? 'Consultando…' : (f.pregunta.respuesta || '');
      parrafo(g, r, xIzq, y + 74, anchoIzq, { tam: 30, peso: 500, maxLineas: 9 });
    } else {
      y = 116;
      const lineasNombre = envolver(g, d.nombre || '—', anchoIzq, { tam: 50, peso: 700 }).slice(0, 2);
      for (const l of lineasNombre) { texto(g, l, xIzq, y, { tam: 50, peso: 700, sombra: 'rgba(80,190,255,0.55)' }); y += 50; }
      const sub = [d.tipo, d.medidas].filter(Boolean).join('  ·  ');
      if (sub) { texto(g, sub.toUpperCase(), xIzq, y + 2, { tam: 26, peso: 700, color: COL.cian, max: anchoIzq, espaciado: 1 }); y += 42; }
      for (const dato of (d.datos || []).slice(0, 4)) {
        g.fillStyle = COL.cian; g.beginPath(); g.moveTo(xIzq + 2, y - 18); g.lineTo(xIzq + 14, y - 11); g.lineTo(xIzq + 2, y - 4); g.fill();
        y = parrafo(g, dato, xIzq + 26, y, anchoIzq - 26, { tam: 26, peso: 500, maxLineas: 2, interlineado: 30 }) + 6;
        if (y > H - 190) break;
      }
      const caja = (etq, txt, col, yy) => {
        const lineas = envolver(g, txt, anchoIzq - 40, { tam: 24 }).slice(0, 2);
        const alto = 34 + lineas.length * 28;
        if (yy + alto > H - 110) return yy;
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(xIzq, yy, anchoIzq, alto);
        g.fillStyle = col; g.fillRect(xIzq, yy, 5, alto);
        texto(g, etq, xIzq + 18, yy + 26, { tam: 19, peso: 700, color: col, espaciado: 2 });
        let ly = yy + 54; for (const l of lineas) { texto(g, l, xIzq + 18, ly, { tam: 24, peso: 500 }); ly += 28; }
        return yy + alto + 10;
      };
      y += 4;
      if (d.cuidado) y = caja('PRECAUCIÓN', d.cuidado, COL.rojo, y);
      if (d.curioso) y = caja('DATO CURIOSO', d.curioso, COL.ambar, y);
    }
    // columna derecha: imagen y lecturas
    const xd = W - 356, yd = 96, lado = 318;
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(xd, yd, lado, lado * 0.86);
    if (f.imgMini?.complete && f.imgMini.naturalWidth) {
      g.save(); g.beginPath(); g.rect(xd, yd, lado, lado * 0.86); g.clip();
      g.drawImage(f.imgMini, xd, yd - lado * 0.07, lado, lado); g.restore();
    } else {
      texto(g, f.sinCamara ? 'SIN CÁMARA' : 'SIN IMAGEN', xd + lado / 2, yd + lado * 0.45, { tam: 26, peso: 700, alinear: 'center', color: COL.tenue });
    }
    g.strokeStyle = COL.cian; g.lineWidth = 3;
    const L = 34; const hh = lado * 0.86;
    for (const [cx, cy, sx, sy] of [[xd, yd, 1, 1], [xd + lado, yd, -1, 1], [xd, yd + hh, 1, -1], [xd + lado, yd + hh, -1, -1]]) {
      g.beginPath(); g.moveTo(cx + sx * L, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + sy * L); g.stroke();
    }
    if (cargando) { const ys = yd + ((this.t * 0.8) % 1) * hh; g.fillStyle = 'rgba(120,230,255,0.55)'; g.fillRect(xd, ys, lado, 3); }
    let yl = yd + hh + 40;
    const lectura = (a, b, col) => { texto(g, a, xd, yl, { tam: 20, peso: 700, color: COL.tenue, espaciado: 2 }); texto(g, b, xd + lado, yl, { tam: 22, peso: 700, alinear: 'right', color: col || COL.tinta, max: lado - 120 }); yl += 32; };
    if (f.etiquetaLocal) lectura('DETECTOR', f.etiquetaLocal.toUpperCase() + (f.scoreLocal ? ' ' + Math.round(f.scoreLocal * 100) + '%' : ''));
    if (f.etiquetaCuarto) lectura('HABITACIÓN', f.etiquetaCuarto.toUpperCase());
    if (f.dist) lectura('DISTANCIA', f.dist.toFixed(2) + ' m');
    lectura('MODELO 3D', d.modelo ? 'LISTO' : d.modeloPendiente || cargando ? 'CONSTRUYENDO' : f.estado === 'listo' ? 'N/D' : '—', d.modelo ? COL.verde : COL.ambar);

    // botones
    const bs = [['ficha', 'FICHA'], ['funciona', '¿CÓMO FUNCIONA?'], ['materiales', 'MATERIALES'], ['mas', 'MÁS DATOS'], ['modelo', 'MODELO 3D'], ['cerrar', '']];
    const yb = H - 86, hb = 60; let xb = 34; const anchoTotal = W - 68 - 70 - 10 * 5; const wb = anchoTotal / 5;
    for (const [id, et] of bs) {
      const w = id === 'cerrar' ? 70 : wb;
      this.boton(g, id, xb, yb, w, hb, et, { icono: id === 'cerrar' ? 'x' : id === 'modelo' ? 'cubo' : null, tam: 22, activo: (id === 'ficha' && f.vista !== 'pregunta') || (f.vista === 'pregunta' && f.pregunta?.id === id), color: id === 'modelo' && !d.modelo ? 'rgba(175,218,255,0.45)' : undefined });
      xb += w + 10;
    }
  }
}

// ---------- etiqueta flotante ----------
export class Etiqueta extends Panel {
  constructor() { super(0.27, 0.072, 540, { orden: 12 }); this.titulo = ''; this.sub = ''; this.color = COL.cian; }
  poner(titulo, sub, color = COL.cian) {
    if (titulo === this.titulo && sub === this.sub && color === this.color) return;
    this.titulo = titulo; this.sub = sub; this.color = color; this.redibujar();
  }
  pintar(g) {
    const W = this.W, H = this.H;
    caminoCorte(g, 3, 3, W - 6, H - 6, 16);
    g.fillStyle = 'rgba(3,14,32,0.82)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = this.hover ? COL.cian : this.color; g.stroke();
    g.fillStyle = this.color; g.fillRect(3, 3, 9, H - 6);
    texto(g, this.titulo.toUpperCase(), 30, 62, { tam: 46, peso: 700, max: W - 50, sombra: 'rgba(80,190,255,0.6)' });
    texto(g, this.sub, 30, 112, { tam: 28, peso: 600, color: COL.tenue, max: W - 50 });
    this.botones.push({ id: 'abrir', x: 0, y: 0, w: W, h: H });
  }
}

// ---------- paneles laterales ----------
function silueta(g, cx, top, alto, partes) {
  const s = alto / 300;
  const col = (k) => { const v = partes[k] ?? 1; return v > 0.8 ? COL.cian : v > 0.4 ? COL.ambar : COL.rojo; };
  g.lineWidth = 3; g.lineJoin = 'round';
  const forma = (k, fn) => { g.beginPath(); fn(); g.fillStyle = col(k) + '33'; g.fill(); g.strokeStyle = col(k); g.stroke(); };
  // casco
  forma('cabeza', () => { g.ellipse(cx, top + 30 * s, 24 * s, 30 * s, 0, 0, Math.PI * 2); });
  g.fillStyle = col('cabeza'); g.fillRect(cx - 14 * s, top + 26 * s, 28 * s, 5 * s);
  // torso
  forma('torso', () => { g.moveTo(cx - 50 * s, top + 68 * s); g.lineTo(cx + 50 * s, top + 68 * s); g.lineTo(cx + 38 * s, top + 160 * s); g.lineTo(cx - 38 * s, top + 160 * s); g.closePath(); });
  g.beginPath(); g.arc(cx, top + 100 * s, 11 * s, 0, Math.PI * 2); g.fillStyle = col('torso'); g.fill();
  // brazos
  forma('brazos', () => {
    g.moveTo(cx - 56 * s, top + 72 * s); g.lineTo(cx - 76 * s, top + 150 * s); g.lineTo(cx - 70 * s, top + 196 * s); g.lineTo(cx - 56 * s, top + 196 * s); g.lineTo(cx - 54 * s, top + 150 * s); g.lineTo(cx - 44 * s, top + 100 * s); g.closePath();
    g.moveTo(cx + 56 * s, top + 72 * s); g.lineTo(cx + 76 * s, top + 150 * s); g.lineTo(cx + 70 * s, top + 196 * s); g.lineTo(cx + 56 * s, top + 196 * s); g.lineTo(cx + 54 * s, top + 150 * s); g.lineTo(cx + 44 * s, top + 100 * s); g.closePath();
  });
  // piernas
  forma('piernas', () => {
    g.moveTo(cx - 36 * s, top + 166 * s); g.lineTo(cx - 4 * s, top + 166 * s); g.lineTo(cx - 8 * s, top + 294 * s); g.lineTo(cx - 34 * s, top + 294 * s); g.closePath();
    g.moveTo(cx + 36 * s, top + 166 * s); g.lineTo(cx + 4 * s, top + 166 * s); g.lineTo(cx + 8 * s, top + 294 * s); g.lineTo(cx + 34 * s, top + 294 * s); g.closePath();
  });
}

export class PanelSalud extends Panel {
  constructor(datos) { super(0.25, 0.36, 520, { interactivo: false, orden: 8 }); this.datos = datos; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, d = this.datos();
    marco(g, 4, 4, W - 8, H - 8, {});
    texto(g, 'ARMADURA', 30, 50, { tam: 26, num: true, peso: 700, color: COL.cian, espaciado: 3 });
    texto(g, 'INTEGRIDAD', W - 30, 50, { tam: 20, peso: 700, color: COL.tenue, alinear: 'right', espaciado: 2 });
    g.fillStyle = COL.linea; g.fillRect(26, 64, W - 52, 2);
    const pct = Math.round(d.salud * 100);
    const colPct = d.salud > 0.8 ? COL.cian : d.salud > 0.5 ? COL.ambar : COL.rojo;
    texto(g, pct + '%', 30, 150, { tam: 68, num: true, peso: 700, color: colPct, sombra: 'rgba(80,190,255,0.7)' });
    texto(g, d.salud > 0.8 ? 'SISTEMAS NOMINALES' : d.salud > 0.5 ? 'DAÑO PARCIAL' : 'DAÑO CRÍTICO', 32, 182, { tam: 20, peso: 700, color: COL.tenue, espaciado: 2 });
    silueta(g, W - 118, 92, 230, d.partes);
    let y = 360;
    for (const s of d.sistemas) {
      const col = s.ok > 0.8 ? COL.verde : s.ok > 0.4 ? COL.ambar : COL.rojo;
      g.fillStyle = col; g.beginPath(); g.arc(38, y - 8, 7, 0, Math.PI * 2); g.fill();
      texto(g, s.nombre, 56, y, { tam: 24, peso: 700, espaciado: 1 });
      texto(g, s.texto, W - 30, y, { tam: 21, peso: 600, color: col, alinear: 'right', max: W - 220 });
      g.fillStyle = 'rgba(70,160,255,0.22)'; g.fillRect(56, y + 9, W - 86, 3);
      g.fillStyle = col; g.fillRect(56, y + 9, (W - 86) * Math.max(0.04, s.ok), 3);
      y += 46;
    }
    // señal de voz (micrófono)
    const yb = H - 64;
    texto(g, 'SEÑAL DE VOZ', 30, yb - 18, { tam: 18, peso: 700, color: COL.tenue, espaciado: 2 });
    g.strokeStyle = d.oyendo ? COL.verde : COL.cian; g.lineWidth = 2.5; g.beginPath();
    const h = d.nivelHist || [];
    for (let i = 0; i < h.length; i++) {
      const x = 30 + (i / Math.max(1, h.length - 1)) * (W - 60);
      const a = Math.max(0, Math.min(1, (h[i] + 70) / 50));
      const yy = yb + 22 - a * 26 * Math.sin(i * 1.7 + this.t * 9);
      if (i === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }
}

export class PanelEnergia extends Panel {
  constructor(datos) { super(0.25, 0.36, 520, { interactivo: false, orden: 8 }); this.datos = datos; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, d = this.datos();
    marco(g, 4, 4, W - 8, H - 8, {});
    texto(g, 'ENERGÍA', 30, 50, { tam: 26, num: true, peso: 700, color: COL.cian, espaciado: 3 });
    texto(g, d.fuente, W - 30, 50, { tam: 20, peso: 700, color: COL.tenue, alinear: 'right', espaciado: 2 });
    g.fillStyle = COL.linea; g.fillRect(26, 64, W - 52, 2);
    // anillo
    const cx = W / 2, cy = 222, R = 118;
    const p = Math.max(0, Math.min(1, d.nivel));
    const col = p > 0.35 ? COL.cian : p > 0.15 ? COL.ambar : COL.rojo;
    g.lineWidth = 16; g.strokeStyle = 'rgba(70,160,255,0.18)'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 18;
    g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.stroke(); g.shadowBlur = 0;
    // marcas que giran
    g.lineWidth = 3; g.strokeStyle = 'rgba(122,230,255,0.55)';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + this.t * 0.4;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 30), cy + Math.sin(a) * (R - 30)); g.lineTo(cx + Math.cos(a) * (R - (i % 3 ? 38 : 46)), cy + Math.sin(a) * (R - (i % 3 ? 38 : 46))); g.stroke();
    }
    const gr = g.createRadialGradient(cx, cy, 4, cx, cy, R - 46);
    gr.addColorStop(0, 'rgba(160,235,255,0.95)'); gr.addColorStop(0.35, 'rgba(70,170,255,0.45)'); gr.addColorStop(1, 'rgba(20,60,120,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R - 46, 0, Math.PI * 2); g.fill();
    texto(g, Math.round(p * 100) + '%', cx, cy + 16, { tam: 50, num: true, peso: 700, alinear: 'center', sombra: 'rgba(0,30,60,0.9)' });
    texto(g, d.cargando ? 'CARGANDO' : 'BATERÍA', cx, cy + 50, { tam: 20, peso: 700, alinear: 'center', color: d.cargando ? COL.verde : COL.tenue, espaciado: 2 });
    let y = 400;
    const fila = (a, b, c) => { texto(g, a, 30, y, { tam: 21, peso: 700, color: COL.tenue, espaciado: 2 }); texto(g, b, W - 30, y, { tam: 24, peso: 700, alinear: 'right', color: c || COL.tinta, max: W - 200 }); y += 42; };
    fila('HORA', d.hora);
    fila('SESIÓN', d.sesion);
    fila('RENDIMIENTO', d.fps + ' FPS', d.fps >= 60 ? COL.verde : d.fps >= 45 ? COL.ambar : COL.rojo);
    fila('IA', d.ia);
    if (d.musica) fila('MÚSICA', d.musica, COL.cian);
  }
}

// ---------- subtítulos ----------
export class Subtitulo extends Panel {
  constructor() { super(0.66, 0.08, 1320, { interactivo: false, orden: 14 }); this.quien = ''; this.texto = ''; }
  poner(quien, t) { this.quien = quien; this.texto = t; this.redibujar(); }
  pintar(g) {
    if (!this.texto) return;
    const W = this.W, H = this.H;
    const lineas = envolver(g, this.texto, W - 300, { tam: 36, peso: 600 }).slice(-2);
    const alto = 30 + lineas.length * 44;
    const y0 = (H - alto) / 2;
    caminoCorte(g, 6, y0, W - 12, alto, 14);
    g.fillStyle = 'rgba(2,10,24,0.72)'; g.fill();
    g.strokeStyle = this.quien === 'tu' ? 'rgba(255,255,255,0.5)' : COL.azul; g.lineWidth = 2; g.stroke();
    texto(g, this.quien === 'tu' ? 'USTED' : this.quien === 'sistema' ? 'SISTEMA' : this.quien.toUpperCase(), 30, y0 + 50, { tam: 24, peso: 700, color: this.quien === 'tu' ? COL.tenue : COL.cian, espaciado: 2 });
    let y = y0 + 52;
    for (const l of lineas) { texto(g, l, 220, y, { tam: 36, peso: 600, color: this.quien === 'tu' ? COL.tinta : '#dff4ff' }); y += 44; }
  }
}

// ---------- menú de la muñeca ----------
export class Dock extends Panel {
  constructor(datos) { super(0.2, 0.13, 640, { orden: 16 }); this.datos = datos; }
  pintar(g) {
    const W = this.W, H = this.H, d = this.datos();
    marco(g, 4, 4, W - 8, H - 8, { corte: 16 });
    texto(g, d.nombre.toUpperCase(), 26, 46, { tam: 26, num: true, peso: 700, color: COL.cian, espaciado: 3 });
    texto(g, d.estado, W - 26, 46, { tam: 22, peso: 700, alinear: 'right', color: d.colorEstado || COL.tenue, max: W - 230 });
    const bs = [['hablar', 'HABLAR', 'mic'], ['archivo', 'ARCHIVO'], ['calibrar', 'CALIBRAR'], ['hud', d.hud ? 'HUD ✓' : 'HUD'], ['musica', 'MÚSICA', d.musica ? 'pausa' : 'play'], ['salir', 'SALIR']];
    const cols = 3, gap = 12, x0 = 22, y0 = 70, w = (W - x0 * 2 - gap * (cols - 1)) / cols, h = (H - y0 - 22 - gap) / 2;
    bs.forEach(([id, et, ic], i) => this.boton(g, id, x0 + (i % cols) * (w + gap), y0 + Math.floor(i / cols) * (h + gap), w, h, et, { icono: ic, tam: 24, color: id === 'salir' ? COL.rojo : undefined }));
  }
}

// ---------- archivo ----------
export class PanelArchivo extends Panel {
  constructor(lista) { super(0.8, 0.5, 1280); this.lista = lista; this.pagina = 0; this.imgs = new Map(); }
  img(it) {
    if (!it.mini) return null;
    let im = this.imgs.get(it.id);
    if (!im) { im = new Image(); im.onload = () => this.redibujar(); im.src = it.mini; this.imgs.set(it.id, im); }
    return im.complete ? im : null;
  }
  pintar(g) {
    const W = this.W, H = this.H, L = this.lista();
    marco(g, 4, 4, W - 8, H - 8, {});
    texto(g, 'ARCHIVO', 36, 58, { tam: 32, num: true, peso: 700, color: COL.cian, espaciado: 4 });
    texto(g, L.length + (L.length === 1 ? ' OBJETO' : ' OBJETOS'), 270, 58, { tam: 26, peso: 700, color: COL.tenue, espaciado: 2 });
    g.fillStyle = COL.linea; g.fillRect(32, 76, W - 64, 2);
    const porPag = 8, paginas = Math.max(1, Math.ceil(L.length / porPag));
    this.pagina = Math.min(this.pagina, paginas - 1);
    const cols = 4, gap = 18, x0 = 32, y0 = 96, w = (W - x0 * 2 - gap * (cols - 1)) / cols, h = (H - y0 - 110 - gap) / 2;
    if (!L.length) texto(g, 'Aún no analiza nada. Pellizque algo o tómelo con la mano.', W / 2, H / 2, { tam: 30, alinear: 'center', color: COL.tenue });
    L.slice(this.pagina * porPag, this.pagina * porPag + porPag).forEach((it, i) => {
      const x = x0 + (i % cols) * (w + gap), y = y0 + Math.floor(i / cols) * (h + gap);
      const id = 'item:' + it.id;
      this.botones.push({ id, x, y, w, h });
      caminoCorte(g, x, y, w, h, 14);
      g.fillStyle = this.hover === id ? 'rgba(60,160,255,0.3)' : 'rgba(10,40,80,0.5)'; g.fill();
      g.strokeStyle = this.hover === id ? COL.cian : COL.azul; g.lineWidth = 2; g.stroke();
      const im = this.img(it), lado = h - 76;
      if (im) { g.save(); caminoCorte(g, x + 10, y + 10, w - 20, lado, 10); g.clip(); const s = Math.max((w - 20) / im.width, lado / im.height); g.drawImage(im, x + 10 + (w - 20 - im.width * s) / 2, y + 10 + (lado - im.height * s) / 2, im.width * s, im.height * s); g.restore(); }
      else { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + 10, y + 10, w - 20, lado); icono(g, 'cubo', x + w / 2, y + 10 + lado / 2, 44, COL.tenue); }
      texto(g, it.nombre || '—', x + 12, y + h - 38, { tam: 26, peso: 700, max: w - 24 });
      texto(g, (it.tipo || '') + (it.modelo ? ' · 3D' : ''), x + 12, y + h - 12, { tam: 20, peso: 600, color: COL.tenue, max: w - 24 });
    });
    const yb = H - 92;
    this.boton(g, 'ant', 32, yb, 120, 64, '', { icono: 'izq' });
    texto(g, `${this.pagina + 1} / ${paginas}`, 222, yb + 42, { tam: 28, peso: 700, alinear: 'center' });
    this.boton(g, 'sig', 292, yb, 120, 64, '', { icono: 'der' });
    this.boton(g, 'cerrar', W - 200, yb, 168, 64, 'CERRAR', { icono: 'x' });
  }
}

// ---------- controles del modelo 3D ----------
export class ControlesModelo extends Panel {
  constructor(datos) { super(0.4, 0.105, 1000, { orden: 15 }); this.datos = datos; }
  pintar(g) {
    const W = this.W, H = this.H, d = this.datos();
    marco(g, 4, 4, W - 8, H - 8, { corte: 14 });
    texto(g, d.titulo, 26, 50, { tam: 30, peso: 700, max: W * 0.55 });
    texto(g, d.sub, W - 26, 50, { tam: 24, peso: 700, alinear: 'right', color: COL.cian, max: W * 0.42 });
    const bs = [['real', 'TAMAÑO REAL', d.esReal], ['ajustar', 'A LA MANO'], ['holo', d.holo ? 'COLOR' : 'HOLOGRAMA'], ['girar', 'GIRAR', d.girando], ['cerrar', '']];
    const y = 72, h = H - y - 20, gap = 10; let x = 20; const w = (W - 40 - 70 - gap * 4) / 4;
    for (const [id, et, act] of bs) { const ww = id === 'cerrar' ? 70 : w; this.boton(g, id, x, y, ww, h, et, { icono: id === 'cerrar' ? 'x' : null, activo: act, tam: 23 }); x += ww + gap; }
  }
}

// ---------- seguimiento del objeto encuadrado ----------
export class PanelSeguimiento extends Panel {
  constructor(datos) { super(0.24, 0.062, 720, { orden: 15 }); this.datos = datos; }
  pintar(g) {
    const W = this.W, H = this.H, d = this.datos();
    const col = d.estado === 'perdido' ? COL.ambar : d.estado === 'pausa' ? COL.tenue : COL.verde;
    marco(g, 4, 4, W - 8, H - 8, { corte: 12, color: col, acento: col });
    g.fillStyle = col; g.beginPath(); g.arc(30, 46, 9, 0, Math.PI * 2); g.fill();
    const est = { siguiendo: 'SIGUIENDO', pausa: 'EN PAUSA', perdido: 'LO PERDÍ DE VISTA', analizando: 'ANALIZANDO' }[d.estado] || '';
    texto(g, est, 48, 54, { tam: 24, peso: 700, color: col, espaciado: 2, max: W * 0.5 - 50 });
    texto(g, d.nombre || 'Objeto encuadrado', 22, 100, { tam: 26, peso: 700, max: W * 0.5 - 30 });
    const y = 22, h = H - 44, x0 = W * 0.52, gap = 10, w = (W - x0 - 20 - gap - 80);
    this.boton(g, 'seguir', x0, y, w, h, d.estado === 'pausa' ? 'SEGUIR' : 'PAUSAR', { icono: d.estado === 'pausa' ? 'play' : 'pausa', tam: 22 });
    this.boton(g, 'quitar', x0 + w + gap, y, 80, h, '', { icono: 'x', color: COL.rojo });
  }
}

// ---------- música ----------
export class PanelMusica extends Panel {
  constructor(datos) { super(0.3, 0.09, 900, { orden: 15 }); this.datos = datos; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, d = this.datos();
    marco(g, 4, 4, W - 8, H - 8, { corte: 14 });
    icono(g, 'nota', 44, 46, 34, COL.cian);
    texto(g, d.estado, 80, 40, { tam: 20, peso: 700, color: d.modo === 'error' ? COL.rojo : COL.tenue, espaciado: 2 });
    texto(g, d.titulo || '—', 80, 72, { tam: 30, peso: 700, max: W - 110 });
    // ecualizador
    if (d.modo === 'sonando') for (let i = 0; i < 6; i++) { const h = 8 + 20 * Math.abs(Math.sin(this.t * (3 + i) + i)); g.fillStyle = COL.cian; g.fillRect(W - 130 + i * 18, 40 - h / 2 + 4, 10, h); }
    const bs = [['alternar', d.modo === 'sonando' ? 'pausa' : 'play'], ['siguiente', 'sig'], ['bajar', 'menos'], ['subir', 'mas'], ['detener', 'x']];
    const y = 96, h = H - y - 18, gap = 12, w = (W - 40 - gap * 4) / 5;
    bs.forEach(([id, ic], i) => this.boton(g, id, 20 + i * (w + gap), y, w, h, '', { icono: ic }));
  }
}

// ---------- arranque ----------
export class PanelArranque extends Panel {
  constructor() { super(0.66, 0.42, 1320, { interactivo: false, orden: 18 }); this.lineas = []; this.t = 0; this.titulo = 'INICIANDO SISTEMAS'; this.progreso = 0; }
  pintar(g) {
    const W = this.W, H = this.H;
    marco(g, 4, 4, W - 8, H - 8, {});
    // anillo de carga
    const cx = 190, cy = H / 2 + 10, R = 120;
    g.lineWidth = 10; g.strokeStyle = 'rgba(70,160,255,0.2)'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = COL.cian; g.shadowColor = COL.cian; g.shadowBlur = 20;
    g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + this.progreso * Math.PI * 2); g.stroke(); g.shadowBlur = 0;
    g.lineWidth = 4; g.strokeStyle = 'rgba(122,230,255,0.6)';
    g.beginPath(); g.arc(cx, cy, R - 26, this.t * 2, this.t * 2 + 1.6); g.stroke();
    g.beginPath(); g.arc(cx, cy, R - 40, -this.t * 3, -this.t * 3 + 1.1); g.stroke();
    texto(g, Math.round(this.progreso * 100) + '%', cx, cy + 16, { tam: 44, num: true, peso: 700, alinear: 'center' });
    texto(g, this.titulo, 360, 92, { tam: 40, num: true, peso: 700, color: COL.cian, espaciado: 4, sombra: 'rgba(80,190,255,0.7)', max: W - 400 });
    g.fillStyle = COL.linea; g.fillRect(360, 112, W - 400, 2);
    let y = 168;
    for (const l of this.lineas) {
      const col = l.estado === 'ok' ? COL.verde : l.estado === 'falla' ? COL.rojo : l.estado === 'aviso' ? COL.ambar : COL.tenue;
      texto(g, l.texto, 360, y, { tam: 32, peso: 600, max: W - 640 });
      const etq = l.estado === 'ok' ? 'EN LÍNEA' : l.estado === 'falla' ? 'NO DISPONIBLE' : l.estado === 'aviso' ? l.aviso || 'LIMITADO' : '·'.repeat(1 + (Math.floor(this.t * 4) % 3));
      texto(g, etq, W - 46, y, { tam: 28, peso: 700, alinear: 'right', color: col, espaciado: 2 });
      y += 48;
    }
  }
}

// ---------- respuesta a una pregunta por voz ----------
export class PanelRespuesta extends Panel {
  constructor() { super(0.52, 0.22, 1040, { orden: 13 }); this.pregunta = ''; this.respuesta = ''; this.cargando = false; this.nombre = 'JARVIS'; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H;
    marco(g, 4, 4, W - 8, H - 8, {});
    texto(g, this.nombre.toUpperCase() + ' // RESPUESTA', 32, 50, { tam: 24, num: true, peso: 700, color: COL.cian, espaciado: 3 });
    g.fillStyle = COL.linea; g.fillRect(28, 64, W - 56, 2);
    let y = 108;
    y = parrafo(g, '«' + this.pregunta + '»', 32, y, W - 150, { tam: 26, peso: 600, color: COL.tenue, maxLineas: 2 });
    parrafo(g, this.cargando && !this.respuesta ? 'Pensando' + '.'.repeat(1 + (Math.floor(this.t * 3) % 3)) : this.respuesta, 32, y + 8, W - 64, { tam: 31, peso: 500, maxLineas: 6 });
    this.boton(g, 'cerrar', W - 100, 20, 70, 56, '', { icono: 'x' });
  }
}

// ---------- calibración ----------
export class PanelCalib extends Panel {
  constructor() { super(0.5, 0.15, 1000, { orden: 16 }); this.info = ''; }
  pintar(g) {
    const W = this.W, H = this.H;
    marco(g, 4, 4, W - 8, H - 8, { corte: 14 });
    texto(g, 'CALIBRAR LA MIRA', 26, 46, { tam: 26, num: true, peso: 700, color: COL.cian, espaciado: 2 });
    texto(g, this.info, W - 26, 46, { tam: 22, peso: 700, alinear: 'right', color: COL.tenue, max: W * 0.5 });
    texto(g, '1) Pellizque algo con detalle.  2) Mueva el círculo de la imagen hasta ese mismo punto.', 26, 86, { tam: 23, peso: 600, max: W - 52 });
    const bs = [['izq', '', 'izq'], ['arr', '', 'arr'], ['aba', '', 'aba'], ['der', '', 'der'], ['menos', '', 'menos'], ['mas', '', 'mas'], ['reset', 'RESET', null], ['listo', 'LISTO', null]];
    const y = 108, h = H - y - 18, gap = 10, w = (W - 40 - gap * 7) / 8;
    bs.forEach(([id, et, ic], i) => this.boton(g, id, 20 + i * (w + gap), y, w, h, et, { icono: ic, tam: 22, color: id === 'listo' ? COL.verde : undefined }));
  }
}
