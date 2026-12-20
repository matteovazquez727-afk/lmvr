// NEXO · hologramas
// Se dibujan en canvas y se ven como luz proyectada: el texto y las líneas brillan, el fondo es vidrio
// ahumado, cada panel se «imprime» con una línea de barrido al aparecer y un marco de difracción flota
// unos milímetros detrás (en el visor se ve la profundidad).
// Los tamaños se dan en dmm (milímetros vistos a 1 m): así el texto mide lo mismo en todos los paneles.
import * as THREE from 'three';

export const COL = {
  luz: '#9de9ff', blanco: '#eefbff', azul: '#3b8fff', violeta: '#9c8cff',
  tenue: 'rgba(164,214,255,0.64)', tenue2: 'rgba(164,214,255,0.36)',
  verde: '#6bf0c6', ambar: '#ffb54a', rojo: '#ff5c6e',
  // nombres que usa el resto de la app
  cian: '#9de9ff', tinta: '#eefbff', linea: 'rgba(120,200,255,0.42)', fondo: 'rgba(3,14,30,0.58)',
};
const SANS = '"Saira Semi Condensed", Saira, Rajdhani, "Segoe UI", sans-serif';
const NUM = 'Saira, "Saira Semi Condensed", Rajdhani, sans-serif';

const todos = new Set(); // paneles vivos: se redibujan cuando terminan de cargar las fuentes
let enPantalla = false;
// en el visor el marco flota detrás (profundidad); en una pantalla plana se pega al borde del vidrio
export function modoPantalla(v) { enPantalla = !!v; for (const p of todos) p._ajustarAura(); }
export async function cargarFuentes() {
  try {
    await Promise.all(['400 32px "Saira Semi Condensed"', '500 32px "Saira Semi Condensed"', '600 32px "Saira Semi Condensed"',
      '200 64px Saira', '300 64px Saira', '400 32px Saira'].map((f) => document.fonts.load(f)));
  } catch (e) { /* usa las del sistema */ }
  for (const p of todos) p.redibujar();
}

// ---------- material de luz ----------
export const reloj = { value: 0 }; // la app lo avanza cada cuadro
export const cuadro = { n: 0 }; // la app los cuenta: así la aparición no depende de cuántos cuadros por segundo haya
const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FRAG_PANEL = `
uniform sampler2D map; uniform float uTiempo; uniform float uAparicion; uniform float uOpacidad; uniform float uLineas; uniform float uVisible;
varying vec2 vUv;
void main() {
  float y = 1.0 - vUv.y;
  float frente = uAparicion * 1.08 * uVisible;
  if (y > frente || y > uVisible) discard;
  vec4 t = texture2D(map, vUv);
  float lum = max(t.r, max(t.g, t.b));
  float vidrio = 1.0 - smoothstep(0.05, 0.25, lum);          // solo el vidrio lleva interferencia; el texto queda limpio
  float lineas = 1.0 + vidrio * 0.08 * sin(vUv.y * uLineas + uTiempo * 1.2);
  float banda = vidrio * exp(-pow((fract(uTiempo * 0.09) * 1.6 - 0.3 - y) / 0.035, 2.0));
  vec3 luz = t.rgb * lineas + vec3(0.25, 0.55, 0.85) * banda * 0.1;
  float borde = (1.0 - smoothstep(0.0, 0.03, frente - y)) * (1.0 - step(1.0, uAparicion));
  if (t.a < 0.002 && borde < 0.002) discard; // donde no hay nada no tapa lo de atrás
  vec3 rgb = luz * t.a + vec3(0.62, 0.92, 1.0) * borde * 0.9;
  float alfa = t.a * (1.0 - 0.35 * smoothstep(0.5, 0.92, lum)); // lo brillante es luz: casi no tapa
  gl_FragColor = vec4(rgb, alfa) * uOpacidad;
}`;
const FRAG_AURA = `
uniform float uTiempo; uniform float uAparicion; uniform float uOpacidad; uniform vec2 uTam;
varying vec2 vUv;
void main() {
  vec2 p = vUv * uTam;
  vec2 e = min(p, uTam - p);
  float d = min(e.x, e.y);
  float aa = fwidth(d) * 1.3;
  float linea = 1.0 - smoothstep(0.00035, 0.00035 + aa, abs(d - 0.002));
  float L = min(uTam.x, uTam.y) * 0.14;
  float esquina = 1.0 - smoothstep(L * 0.9, L, max(e.x, e.y));
  float halo = step(0.002, d) * exp(-(d - 0.002) / 0.006) * 0.05;
  float k = clamp(vUv.x * 0.55 + (1.0 - vUv.y) * 0.45 + 0.1 * sin(uTiempo * 0.45 + vUv.y * 5.0), 0.0, 1.0);
  vec3 col = mix(vec3(0.62, 0.91, 1.0), vec3(0.56, 0.6, 1.0), 0.65 * smoothstep(0.3, 1.0, k));
  float a = (linea * (0.2 + 0.62 * esquina) + halo) * uOpacidad * uAparicion;
  gl_FragColor = vec4(col * a, 0.0);
}`;
const MEZCLA = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const sinRayo = () => {};

// ---------- dibujo ----------
let _lienzoVidrio = null;
function lienzoVidrio(w, h) { // uno compartido: se usa y se suelta en el mismo redibujo
  if (!_lienzoVidrio) _lienzoVidrio = document.createElement('canvas');
  if (_lienzoVidrio.width !== w || _lienzoVidrio.height !== h) { _lienzoVidrio.width = w; _lienzoVidrio.height = h; }
  return _lienzoVidrio;
}
function cortado(g, x, y, w, h, c) { // vidrio con la esquina superior izquierda cortada (firma de NEXO)
  g.beginPath(); g.moveTo(x + c, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.lineTo(x, y + c); g.closePath();
}
function pastilla(g, x, y, w, h) {
  const r = Math.min(h / 2, w / 2);
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
  g.lineTo(x + r, y + h); g.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); g.closePath();
}
function redondeado(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const conAlfa = (col, a) => {
  if (col.startsWith('#')) { const n = parseInt(col.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
  return col.replace(/rgba?\(([^)]+)\)/, (m, c) => { const p = c.split(',').slice(0, 3).join(','); return `rgba(${p},${a})`; });
};

export function icono(g, tipo, cx, cy, s, color = COL.blanco, grosor = 0) {
  g.save(); g.translate(cx, cy); g.fillStyle = color; g.strokeStyle = color; g.lineWidth = grosor || Math.max(1.4, s * 0.1); g.lineCap = 'round'; g.lineJoin = 'round';
  const h = s / 2;
  g.beginPath();
  switch (tipo) {
    case 'play': g.moveTo(-h * 0.5, -h * 0.8); g.lineTo(h * 0.8, 0); g.lineTo(-h * 0.5, h * 0.8); g.closePath(); g.fill(); break;
    case 'pausa': g.fillRect(-h * 0.6, -h * 0.8, h * 0.38, h * 1.6); g.fillRect(h * 0.22, -h * 0.8, h * 0.38, h * 1.6); break;
    case 'sig': g.moveTo(-h * 0.8, -h * 0.75); g.lineTo(h * 0.3, 0); g.lineTo(-h * 0.8, h * 0.75); g.closePath(); g.fill(); g.fillRect(h * 0.45, -h * 0.75, h * 0.3, h * 1.5); break;
    case 'menos': g.moveTo(-h * 0.8, 0); g.lineTo(h * 0.8, 0); g.stroke(); break;
    case 'mas': g.moveTo(-h * 0.8, 0); g.lineTo(h * 0.8, 0); g.moveTo(0, -h * 0.8); g.lineTo(0, h * 0.8); g.stroke(); break;
    case 'x': g.moveTo(-h * 0.62, -h * 0.62); g.lineTo(h * 0.62, h * 0.62); g.moveTo(h * 0.62, -h * 0.62); g.lineTo(-h * 0.62, h * 0.62); g.stroke(); break;
    case 'nota': g.arc(-h * 0.32, h * 0.5, h * 0.34, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(h * 0.02, h * 0.5); g.lineTo(h * 0.02, -h * 0.9); g.lineTo(h * 0.72, -h * 0.62); g.stroke(); break;
    case 'mic': redondeado(g, -h * 0.3, -h * 0.95, h * 0.6, h * 1.15, h * 0.3); g.stroke(); g.beginPath(); g.arc(0, -h * 0.05, h * 0.62, 0.12 * Math.PI, 0.88 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(0, h * 0.57); g.lineTo(0, h * 0.92); g.stroke(); break;
    case 'archivo': redondeado(g, -h * 0.85, -h * 0.55, h * 1.7, h * 1.35, h * 0.15); g.stroke(); g.beginPath(); g.moveTo(-h * 0.85, -h * 0.55); g.lineTo(-h * 0.85, -h * 0.85); g.lineTo(-h * 0.15, -h * 0.85); g.lineTo(0, -h * 0.55); g.stroke(); break;
    case 'mira': g.arc(0, 0, h * 0.62, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(0, -h); g.lineTo(0, -h * 0.35); g.moveTo(0, h * 0.35); g.lineTo(0, h); g.moveTo(-h, 0); g.lineTo(-h * 0.35, 0); g.moveTo(h * 0.35, 0); g.lineTo(h, 0); g.stroke(); break;
    case 'capas': g.moveTo(0, -h * 0.85); g.lineTo(h * 0.9, -h * 0.35); g.lineTo(0, h * 0.15); g.lineTo(-h * 0.9, -h * 0.35); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-h * 0.9, h * 0.15); g.lineTo(0, h * 0.65); g.lineTo(h * 0.9, h * 0.15); g.stroke(); break;
    case 'salir': g.arc(0, h * 0.08, h * 0.72, -0.32 * Math.PI, 1.32 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(0, -h * 0.95); g.lineTo(0, -h * 0.1); g.stroke(); break;
    case 'izq': g.moveTo(h * 0.35, -h * 0.75); g.lineTo(-h * 0.4, 0); g.lineTo(h * 0.35, h * 0.75); g.stroke(); break;
    case 'der': g.moveTo(-h * 0.35, -h * 0.75); g.lineTo(h * 0.4, 0); g.lineTo(-h * 0.35, h * 0.75); g.stroke(); break;
    case 'arr': g.moveTo(-h * 0.75, h * 0.35); g.lineTo(0, -h * 0.4); g.lineTo(h * 0.75, h * 0.35); g.stroke(); break;
    case 'aba': g.moveTo(-h * 0.75, -h * 0.35); g.lineTo(0, h * 0.4); g.lineTo(h * 0.75, -h * 0.35); g.stroke(); break;
    case 'cubo': g.moveTo(0, -h * 0.9); g.lineTo(h * 0.82, -h * 0.45); g.lineTo(h * 0.82, h * 0.5); g.lineTo(0, h * 0.95); g.lineTo(-h * 0.82, h * 0.5); g.lineTo(-h * 0.82, -h * 0.45); g.closePath(); g.moveTo(0, 0); g.lineTo(0, h * 0.95); g.moveTo(-h * 0.82, -h * 0.45); g.lineTo(0, 0); g.lineTo(h * 0.82, -h * 0.45); g.stroke(); break;
    default: break;
  }
  g.restore();
}

// ---------- panel base ----------
// ancho y alto en metros; px = ancho del canvas; vista = distancia por unidad de escala (para el tamaño en dmm)
export class Panel {
  constructor(ancho, alto, px = 900, { interactivo = true, orden = 10, vista = 1, profundidad = true, solido = profundidad } = {}) {
    this.ancho = ancho; this.alto = alto; this.vista = vista;
    this.W = px; this.H = Math.round((px * alto) / ancho);
    this.k = (this.W * vista) / (1000 * ancho); // píxeles del canvas por dmm
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace; this.tex.anisotropy = 8; // los colores del canvas pasan tal cual
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex }, uTiempo: reloj, uAparicion: { value: 1 }, uOpacidad: { value: 1 }, uVisible: { value: 1 }, uLineas: { value: ((1000 * alto) / vista / 2.6) * Math.PI * 2 } },
      vertexShader: VERT, fragmentShader: FRAG_PANEL, transparent: true, depthWrite: solido, depthTest: true, side: THREE.DoubleSide, ...MEZCLA,
    }); // los paneles grandes tapan lo que queda detrás (etiquetas, rayos); las etiquetas y subtítulos no
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto), this.mat);
    this.mesh.renderOrder = orden;
    this.mesh.userData.panel = this;
    this._f = 1; this._fObj = 1; this._tf = 0; // fracción del alto que se ve (desde arriba): la actual y a la que va
    const rayo = this.mesh.raycast.bind(this.mesh);
    this.mesh.raycast = (r, out) => { const n = out.length; rayo(r, out); if (this._f < 1) for (let i = out.length - 1; i >= n; i--) if (out[i].uv && out[i].uv.y < 1 - this._f) out.splice(i, 1); };
    this.grupo = new THREE.Group(); this.grupo.add(this.mesh);
    if (profundidad) {
      const aw = ancho * 1.035 + 0.008, ah = alto * 1.035 + 0.008;
      const m = new THREE.ShaderMaterial({ uniforms: { uTiempo: reloj, uAparicion: { value: 1 }, uOpacidad: { value: 1 }, uTam: { value: new THREE.Vector2(aw, ah) } },
        vertexShader: VERT, fragmentShader: FRAG_AURA, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, ...MEZCLA });
      this.aura = new THREE.Mesh(new THREE.PlaneGeometry(aw, ah), m);
      this.aura.renderOrder = orden - 1; this.aura.raycast = sinRayo; this.aura.userData.tam = [aw, ah];
      this.grupo.add(this.aura);
      this._ajustarAura();
    }
    // aparece «imprimiéndose» cada vez que vuelve a verse: solo si dejó de dibujarse más de un cuadro
    // y más de 250 ms (con pocos cuadros por segundo no se reinicia sin fin, y un parpadeo no la repite)
    this._ult = -1e9; this._n = -1e9; this._desde = 0;
    const aparecer = () => {
      const ahora = performance.now(), n = cuadro.n;
      if (n !== this._n) {
        if (n - this._n > 1 && ahora - this._ult > 250) { this._desde = ahora; if (this._f !== this._fObj) this._ponerF(this._fObj); }
        else if (this._f !== this._fObj) { // cambia de alto con suavidad (crece hacia abajo como si se desplegara)
          const k = 1 - Math.exp(-Math.min(0.1, (ahora - this._tf) / 1000) * 14);
          let f = this._f + (this._fObj - this._f) * k;
          if (Math.abs(f - this._fObj) < 0.002) f = this._fObj;
          this._ponerF(f);
        }
        this._n = n; this._ult = ahora; this._tf = ahora;
      }
      const k = Math.min(1, (ahora - this._desde) / 340), e = 1 - (1 - k) ** 3;
      this.mat.uniforms.uAparicion.value = e;
      if (this.aura) this.aura.material.uniforms.uAparicion.value = e;
    };
    this.mesh.onBeforeRender = aparecer;
    if (this.aura) this.aura.onBeforeRender = aparecer; // el marco se dibuja antes que el vidrio: así no va un cuadro atrás
    this.botones = []; this.hover = null; this.activos = new Set();
    this.interactivo = interactivo;
    this.alClic = null;
    todos.add(this);
  }
  _ajustarAura() {
    if (!this.aura) return;
    const [aw, ah] = this.aura.userData.tam, hv = this.alto * this._f;
    // en el visor flota 9 mm detrás y un poco más grande; en pantalla va pegado al borde del vidrio
    const w = enPantalla ? this.ancho + 0.004 : aw, h = enPantalla ? hv + 0.004 : hv * 1.035 + 0.008;
    this.aura.scale.set(w / aw, h / ah, 1);
    this.aura.position.set(0, (this.alto - hv) / 2, enPantalla ? -0.0005 : -0.009);
    this.aura.material.uniforms.uTam.value.set(w, h);
  }
  // los paneles que se miden muestran solo el vidrio que ocupa su contenido
  get altoVisible() { return this._f; }
  set altoVisible(f) { this._fObj = Math.min(1, Math.max(0.15, f)); }
  _ponerF(f) { this._f = f; this.mat.uniforms.uVisible.value = f; this._ajustarAura(); }
  get visible() { return this.grupo.visible; }
  set visible(v) { this.grupo.visible = v; }
  set opacidad(v) { this.mat.uniforms.uOpacidad.value = v; if (this.aura) this.aura.material.uniforms.uOpacidad.value = v; }
  redibujar() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    this.botones = [];
    this.pintar(g);
    this.tex.needsUpdate = true;
  }
  pintar() {}

  // ---- tipografía (tamaños en dmm) ----
  fuente(g, tam, peso = 400, num = false) { g.font = `${peso} ${(tam * this.k).toFixed(1)}px ${num ? NUM : SANS}`; }
  medir(g, s, o = {}) { this.fuente(g, o.tam || 8, o.peso || 400, o.num); this._esp(g, o); const w = g.measureText(String(s ?? '')).width; this._esp(g, {}); return w; }
  _esp(g, o) { try { g.letterSpacing = o.esp ? (o.esp * (o.tam || 8) * this.k).toFixed(2) + 'px' : '0px'; } catch (e) { /* sin soporte */ } }
  txt(g, s, x, y, o = {}) {
    const tam = o.tam || 8;
    this.fuente(g, tam, o.peso || 400, o.num); this._esp(g, o);
    g.textAlign = o.alinear || 'left'; g.textBaseline = o.base || 'alphabetic';
    let t = String(s ?? '');
    if (o.max) { while (t.length > 1 && g.measureText(t).width > o.max) t = t.slice(0, -2).trimEnd() + '…'; }
    if (o.halo) { // halo oscuro para que se lea sobre el cuarto
      g.shadowColor = 'rgba(0,6,16,0.9)'; g.shadowBlur = 1.8 * this.k; g.fillStyle = 'rgba(0,6,16,0.55)';
      g.fillText(t, x, y); g.fillText(t, x, y);
    }
    if (o.brillo) { g.shadowColor = o.brillo; g.shadowBlur = 2.4 * this.k; }
    g.fillStyle = o.color || COL.blanco;
    g.fillText(t, x, y);
    g.shadowBlur = 0; g.shadowColor = 'transparent';
    const w = g.measureText(t).width;
    this._esp(g, {});
    return w;
  }
  lineas(g, s, maxW, o = {}) {
    this.fuente(g, o.tam || 8, o.peso || 400, o.num);
    const palabras = String(s ?? '').split(/\s+/).filter(Boolean);
    const out = []; let l = '';
    for (const p of palabras) {
      const prueba = l ? l + ' ' + p : p;
      if (g.measureText(prueba).width > maxW && l) { out.push(l); l = p; } else l = prueba;
    }
    if (l) out.push(l);
    return out;
  }
  parrafo(g, s, x, y, maxW, o = {}) { // y = línea base de la primera línea; devuelve la base de la siguiente
    const tam = o.tam || 8, paso = tam * this.k * (o.interlinea || 1.34);
    let ls = this.lineas(g, s, maxW, o);
    if (o.maxLineas && ls.length > o.maxLineas) { ls = ls.slice(0, o.maxLineas); ls[ls.length - 1] = ls[ls.length - 1].replace(/\s*\S*$/, '') + '…'; }
    for (const l of ls) { this.txt(g, l, x, y, { ...o, tam, max: undefined }); y += paso; }
    return y;
  }

  // ---- piezas ----
  // el vidrio debajo de lo ya dibujado (para paneles que se miden mientras se escriben)
  vidrioDetras(g, h, o = {}) {
    const c = lienzoVidrio(this.W, this.H), v = c.getContext('2d');
    v.setTransform(1, 0, 0, 1, 0, 0); v.clearRect(0, 0, this.W, this.H);
    this.vidrio(v, 0, 0, this.W, h, o);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(c, 0, 0); g.restore();
  }
  vidrio(g, x, y, w, h, o = {}) {
    const u = this.k, c = (o.corte ?? 4) * u;
    cortado(g, x, y, w, h, c);
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, 'rgba(9,32,62,0.84)'); gr.addColorStop(0.4, 'rgba(4,16,34,0.79)'); gr.addColorStop(1, 'rgba(3,12,28,0.74)');
    g.fillStyle = gr; g.fill();
    // el vidrio se desvanece en los costados
    g.save(); g.globalCompositeOperation = 'destination-out';
    for (const [x0, x1] of [[x, x + w * 0.07], [x + w, x + w * 0.93]]) {
      const fx = g.createLinearGradient(x0, 0, x1, 0); fx.addColorStop(0, 'rgba(0,0,0,0.3)'); fx.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fx; g.fillRect(Math.min(x0, x1), y, Math.abs(x1 - x0), h);
    }
    g.restore();
    // brillo del canto superior y marcas de esquina
    const lw = Math.max(1.2, 0.32 * u);
    g.strokeStyle = conAlfa(o.acento || COL.luz, 0.34); g.lineWidth = lw;
    g.beginPath(); g.moveTo(x + c + lw, y + lw); g.lineTo(x + w - lw, y + lw); g.stroke();
    this.esquinas(g, x + lw, y + lw, w - lw * 2, h - lw * 2, { color: o.acento || COL.luz, corte: c });
  }
  esquinas(g, x, y, w, h, o = {}) {
    const u = this.k, L = (o.largo || 5) * u, c = o.corte || 0;
    g.strokeStyle = o.color || COL.luz; g.lineWidth = Math.max(1.6, (o.grosor || 0.55) * u); g.lineCap = 'square';
    g.beginPath();
    if (c) { g.moveTo(x, y + c + L); g.lineTo(x, y + c); g.lineTo(x + c, y); g.lineTo(x + c + L, y); }
    else { g.moveTo(x, y + L); g.lineTo(x, y); g.lineTo(x + L, y); }
    g.moveTo(x + w - L, y); g.lineTo(x + w, y); g.lineTo(x + w, y + L);
    g.moveTo(x + w, y + h - L); g.lineTo(x + w, y + h); g.lineTo(x + w - L, y + h);
    g.moveTo(x + L, y + h); g.lineTo(x, y + h); g.lineTo(x, y + h - L);
    g.stroke(); g.lineCap = 'butt';
  }
  divisor(g, x, y, w, color = COL.luz, a = 0.4) {
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, conAlfa(color, 0)); gr.addColorStop(0.12, conAlfa(color, a)); gr.addColorStop(0.88, conAlfa(color, a)); gr.addColorStop(1, conAlfa(color, 0));
    g.fillStyle = gr; g.fillRect(x, y, w, Math.max(1, 0.28 * this.k));
  }
  punto(g, x, y, r, color, a = 1) {
    g.save(); g.globalAlpha = a;
    g.shadowColor = color; g.shadowBlur = r * 2.2; g.fillStyle = color;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  partes(g, texto, x, y, maxW, o = {}) { // «A · B · C» con divisores finos en lugar de puntos
    const fin = x + maxW;
    String(texto || '').split(/\s+·\s+/).filter(Boolean).forEach((p, i) => {
      if (x > fin - 6 * this.k) return;
      if (i) { g.fillStyle = COL.tenue2; g.fillRect(x + 1.8 * this.k, y - (o.tam || 6.6) * this.k * 0.68, Math.max(1, 0.26 * this.k), (o.tam || 6.6) * this.k * 0.78); x += 3.8 * this.k; }
      x += this.txt(g, p, x, y, { tam: o.tam || 6.6, peso: i === 0 && o.primero ? 500 : 400, color: i === 0 && o.primero ? COL.luz : COL.tenue, max: fin - x, num: o.num });
    });
    return x;
  }
  lectura(g, clave, valor, x, y, w, o = {}) { // clave tenue a la izquierda, valor claro a la derecha
    this.txt(g, clave, x, y, { tam: o.tamClave || 6.6, peso: 400, color: COL.tenue });
    this.txt(g, valor, x + w, y, { tam: o.tam || 7.2, peso: 500, color: o.color || COL.blanco, alinear: 'right', max: w * 0.66, num: o.num });
  }
  // botón: pastilla fina; el área que se puede tocar es más grande que el dibujo
  boton(g, id, x, y, w, h, etiqueta, o = {}) {
    const u = this.k, toque = (o.toque ?? 1.6) * u;
    this.botones.push({ id, x: x - toque, y: y - toque, w: w + toque * 2, h: h + toque * 2 });
    const sobre = this.hover === id, activo = o.activo || this.activos.has(id), apagado = !!o.apagado;
    const col = o.color || COL.luz;
    if (o.redondo) { g.beginPath(); g.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); } else pastilla(g, x, y, w, h);
    g.fillStyle = activo ? conAlfa(col, 0.22) : sobre ? conAlfa(col, 0.17) : 'rgba(40,120,220,0.08)';
    g.fill();
    g.lineWidth = Math.max(1.2, (sobre || activo ? 0.42 : 0.3) * u);
    g.strokeStyle = conAlfa(col, apagado ? 0.25 : sobre || activo ? 0.95 : 0.55); g.stroke();
    const colTxt = apagado ? COL.tenue2 : sobre || activo ? COL.blanco : conAlfa(o.color || COL.blanco, 0.9);
    const tamIc = (o.tamIcono || 4.4) * u;
    if (etiqueta) {
      const tam = o.tam || 7;
      const wt = this.medir(g, etiqueta, { tam, peso: 500 });
      const total = wt + (o.icono ? tamIc + 1.8 * u : 0);
      let xx = x + (w - total) / 2;
      if (o.icono) { icono(g, o.icono, xx + tamIc / 2, y + h / 2, tamIc, colTxt, Math.max(1.4, 0.42 * u)); xx += tamIc + 1.8 * u; }
      this.txt(g, etiqueta, xx, y + h / 2 + tam * u * 0.36, { tam, peso: 500, color: colTxt, max: w - 3 * u });
    } else if (o.icono) icono(g, o.icono, x + w / 2, y + h / 2, tamIc, colTxt, Math.max(1.4, 0.42 * u));
    if (activo && !o.redondo) this.punto(g, x + h * 0.42, y + h / 2, 0.55 * u, col);
  }
  anchoBoton(g, etiqueta, o = {}) {
    const u = this.k;
    return this.medir(g, etiqueta, { tam: o.tam || 7, peso: 500 }) + (o.icono ? (o.tamIcono || 4.4) * u + 1.8 * u : 0) + 2 * (o.relleno ?? 5) * u;
  }
  botonEnUV(uv) {
    const x = uv.x * this.W, y = (1 - uv.y) * this.H;
    return this.botones.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
  }
  botonEnLocal(xl, yl) { return this.botonEnUV({ x: xl / this.ancho + 0.5, y: yl / this.alto + 0.5 }); }
  ponerHover(id) { if (this.hover !== id) { this.hover = id; this.redibujar(); return true; } return false; }
  liberar() { this.tex.dispose(); this.mat.dispose(); this.mesh.geometry.dispose(); if (this.aura) { this.aura.material.dispose(); this.aura.geometry.dispose(); } todos.delete(this); }
}

// ---------- ficha de análisis ----------
const MODO_FICHA = { tomar: 'En su mano', archivo: 'Archivo', encuadre: 'Encuadre', voz: 'Por voz' };
export class Tarjeta extends Panel {
  constructor(ficha) { super(0.4, 0.25, 1500, { vista: 1 / 0.95 }); this.ficha = ficha; this.t = 0; }
  pintar(g) {
    const f = this.ficha, d = f.datos || {}, W = this.W, H = this.H, u = this.k;
    const err = f.estado === 'error', cargando = f.estado === 'escaneando' || f.estado === 'cargando';
    const consultando = f.vista === 'pregunta' && f.pregunta?.estado === 'cargando';
    const M = 8 * u, hb = 10 * u;
    const yBmax = H - M - hb, limite = yBmax - 5 * u; // con la tarjeta a todo lo alto
    // encabezado: quién y qué, y el estado a la derecha
    const yH = M + 6 * u;
    const wN = this.txt(g, f.nombreIA || 'Jarvis', M, yH, { tam: 7, peso: 600, color: err ? COL.rojo : COL.luz, esp: 0.04 });
    this.txt(g, MODO_FICHA[f.modo] || 'Análisis', M + wN + 2.4 * u, yH, { tam: 7, peso: 400, color: COL.tenue });
    const est = err ? 'Error' : cargando ? 'Analizando' : consultando ? 'Consultando' : 'En línea';
    const colEst = err ? COL.rojo : cargando || consultando ? COL.ambar : COL.verde;
    const wE = this.txt(g, est, W - M, yH, { tam: 6.6, peso: 500, color: colEst, alinear: 'right' });
    this.punto(g, W - M - wE - 2.6 * u, yH - 2.1 * u, 1.05 * u, colEst, cargando || consultando ? 0.55 + 0.45 * Math.sin(this.t * 7) : 1);
    this.divisor(g, M, yH + 4.2 * u, W - 2 * M);

    // columna derecha: la foto y lo que midió el visor
    const lado = 104 * u, alto = lado * 0.75, xd = W - M - lado, yd = yH + 10 * u;
    const xIzq = M, anchoIzq = xd - 9 * u - M;
    redondeado(g, xd, yd, lado, alto, 1.4 * u);
    g.fillStyle = 'rgba(0,8,20,0.5)'; g.fill();
    if (f.imgMini?.complete && f.imgMini.naturalWidth) {
      g.save(); redondeado(g, xd, yd, lado, alto, 1.4 * u); g.clip();
      const im = f.imgMini, s = Math.max(lado / im.naturalWidth, alto / im.naturalHeight);
      g.globalAlpha = 0.92; g.drawImage(im, xd + (lado - im.naturalWidth * s) / 2, yd + (alto - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s);
      g.restore();
    } else this.txt(g, f.sinCamara ? 'Sin cámara' : 'Sin imagen', xd + lado / 2, yd + alto / 2 + 2 * u, { tam: 7, peso: 400, color: COL.tenue, alinear: 'center' });
    this.esquinas(g, xd - 1.4 * u, yd - 1.4 * u, lado + 2.8 * u, alto + 2.8 * u, { largo: 6, color: err ? COL.rojo : COL.luz, grosor: 0.5 });
    if (cargando) { const ys = yd + ((this.t * 0.7) % 1) * alto; const gr = g.createLinearGradient(0, ys - 6 * u, 0, ys); gr.addColorStop(0, 'rgba(157,233,255,0)'); gr.addColorStop(1, 'rgba(157,233,255,0.5)'); g.fillStyle = gr; g.fillRect(xd, Math.max(yd, ys - 6 * u), lado, Math.min(6 * u, ys - yd)); g.fillStyle = 'rgba(200,245,255,0.85)'; g.fillRect(xd, ys, lado, Math.max(1.2, 0.3 * u)); }
    let yl = yd + alto + 9.5 * u, finDer = yd + alto + 1.4 * u;
    const lectura = (a, b, col) => { if (yl > H - M - 16 * u) return; this.lectura(g, a, b, xd, yl, lado, { color: col }); finDer = yl + 2.3 * u; yl += 9 * u; };
    if (f.etiquetaLocal) lectura('Detector', f.etiquetaLocal + (f.scoreLocal ? '  ' + Math.round(f.scoreLocal * 100) + '%' : ''));
    if (f.etiquetaCuarto) lectura('Habitación', f.etiquetaCuarto);
    if (f.dist) lectura('Distancia', f.dist.toFixed(2) + ' m');
    lectura('Modelo 3D', d.modelo ? 'Listo' : d.modeloPendiente || cargando ? 'Construyendo' : f.estado === 'listo' ? 'Sin modelo' : '—', d.modelo ? COL.verde : COL.ambar);

    // columna izquierda (finIzq: dónde termina lo escrito)
    let y = yH + 21 * u, finIzq = y;
    if (err) {
      this.txt(g, d.nombre || f.etiquetaLocal || 'Sin análisis', xIzq, y, { tam: 13, peso: 500, max: anchoIzq });
      finIzq = this.parrafo(g, f.error || 'Algo falló.', xIzq, y + 13 * u, anchoIzq, { tam: 8.2, color: '#ffc2c9', maxLineas: 6 }) - 8.2 * u * 1.34 + 2.4 * u;
    } else if (!d.nombre && cargando) {
      this.txt(g, f.etiquetaLocal || 'Escaneando', xIzq, y, { tam: 14, peso: 500, brillo: 'rgba(110,205,255,0.45)', max: anchoIzq });
      this.txt(g, f.etiquetaLocal ? 'El detector lo reconoció; Claude lo está confirmando.' : 'Leyendo la imagen…', xIzq, y + 11 * u, { tam: 7.6, color: COL.tenue, max: anchoIzq });
      const yb = y + 19 * u, p = (Math.sin(this.t * 2.2) + 1) / 2, wb = anchoIzq * 0.28;
      g.fillStyle = 'rgba(120,200,255,0.16)'; g.fillRect(xIzq, yb, anchoIzq, Math.max(1.2, 0.35 * u));
      const gr = g.createLinearGradient(xIzq + p * (anchoIzq - wb), 0, xIzq + p * (anchoIzq - wb) + wb, 0);
      gr.addColorStop(0, 'rgba(157,233,255,0)'); gr.addColorStop(0.5, 'rgba(200,245,255,0.95)'); gr.addColorStop(1, 'rgba(157,233,255,0)');
      g.fillStyle = gr; g.fillRect(xIzq + p * (anchoIzq - wb), yb - 0.3 * u, wb, Math.max(1.6, 0.9 * u));
      finIzq = yb + 2 * u;
    } else if (f.vista === 'pregunta' && f.pregunta) {
      this.txt(g, d.nombre || '', xIzq, y - 4 * u, { tam: 7.4, color: COL.tenue, max: anchoIzq });
      this.txt(g, f.pregunta.titulo, xIzq, y + 8 * u, { tam: 11, peso: 500, color: COL.luz, max: anchoIzq });
      const r = consultando && !f.pregunta.respuesta ? 'Consultando…' : (f.pregunta.respuesta || '');
      const caben = Math.max(2, Math.floor((limite - (y + 20 * u)) / (8.4 * u * 1.34)));
      finIzq = this.parrafo(g, r, xIzq, y + 20 * u, anchoIzq, { tam: 8.4, maxLineas: caben }) - 8.4 * u * 1.34 + 2.4 * u;
    } else {
      const nombre = this.lineas(g, d.nombre || '—', anchoIzq, { tam: 14, peso: 500 }).slice(0, 2);
      for (const l of nombre) { this.txt(g, l, xIzq, y, { tam: 14, peso: 500, brillo: 'rgba(110,205,255,0.42)' }); finIzq = y + 3.5 * u; y += 15 * u; }
      // tipo y medidas, separados por una línea fina
      if (d.tipo || d.medidas) {
        y += 0.5 * u;
        let x = xIzq;
        if (d.tipo) x += this.txt(g, d.tipo, x, y, { tam: 7.6, peso: 500, color: COL.luz, max: anchoIzq * 0.5 });
        if (d.tipo && d.medidas) { g.fillStyle = COL.tenue2; g.fillRect(x + 2.6 * u, y - 5.6 * u, Math.max(1, 0.28 * u), 6.4 * u); x += 5.2 * u; }
        if (d.medidas) this.txt(g, d.medidas, x, y, { tam: 7.6, peso: 400, color: COL.tenue, max: xIzq + anchoIzq - x, num: true });
        finIzq = y + 2 * u; y += 11.5 * u;
      } else y += 4 * u;
      // notas (precaución, dato curioso) después de los datos; si no cabe todo, los datos ceden lugar
      const sep = 4.4 * u, notas = [];
      if (d.cuidado) notas.push(['Precaución', d.cuidado, COL.rojo]);
      if (d.curioso) notas.push(['Dato curioso', d.curioso, COL.ambar]);
      const bloques = notas.map(([etq, txt, col]) => {
        const ls = this.lineas(g, txt, anchoIzq - 5 * u, { tam: 7.8 }).slice(0, 2);
        return { etq, col, ls, alto: 7.4 * u + ls.length * 7.8 * u * 1.28 };
      });
      let altoNotas = bloques.reduce((a, b) => a + b.alto + sep, 0);
      // si no dejan sitio ni para un dato de dos líneas, se quita la última (la precaución va primero y se queda)
      while (bloques.length && limite - altoNotas < y + 2 * 8.2 * u * 1.3) { const b = bloques.pop(); altoNotas -= b.alto + sep; }
      const limDatos = limite - altoNotas;
      for (const dato of (d.datos || []).slice(0, 4)) {
        if (y > limDatos - 4 * u) break;
        g.fillStyle = COL.luz; g.fillRect(xIzq, y - 3.2 * u, 1.4 * u, Math.max(1.2, 0.36 * u));
        const caben = Math.max(1, Math.min(2, Math.floor((limDatos - y) / (8.2 * u * 1.3)) + 1));
        y = this.parrafo(g, dato, xIzq + 4.4 * u, y, anchoIzq - 4.4 * u, { tam: 8.2, color: 'rgba(238,251,255,0.92)', maxLineas: caben, interlinea: 1.3 });
        finIzq = y - 8.2 * u * 1.3 + 2.3 * u; y += 2.6 * u;
      }
      let yn = finIzq + sep * 1.3;
      for (const b of bloques) {
        g.fillStyle = conAlfa(b.col, 0.9); g.fillRect(xIzq, yn, Math.max(1.4, 0.45 * u), b.alto);
        const base = yn + 5.8 * u;
        this.txt(g, b.etq, xIzq + 4 * u, base, { tam: 6.4, peso: 600, color: b.col, esp: 0.03 });
        let ly = base + 8.4 * u; for (const l of b.ls) { this.txt(g, l, xIzq + 4 * u, ly, { tam: 7.8, color: 'rgba(238,251,255,0.9)' }); ly += 7.8 * u * 1.28; }
        finIzq = yn + b.alto; yn += b.alto + sep;
      }
    }
    // botones justo debajo de lo escrito: la tarjeta mide lo que mide su contenido
    const yB = Math.min(yBmax, Math.max(finIzq, finDer) + 6.5 * u);
    const bs = [['ficha', 'Ficha'], ['funciona', 'Cómo funciona'], ['materiales', 'Materiales'], ['mas', 'Más datos'], ['modelo', 'Modelo 3D', 'cubo']];
    let xb = M;
    for (const [id, et, ic] of bs) {
      const w = this.anchoBoton(g, et, { icono: ic, relleno: 4.6 });
      this.boton(g, id, xb, yB, w, hb, et, { icono: ic, activo: (id === 'ficha' && f.vista !== 'pregunta') || (f.vista === 'pregunta' && f.pregunta?.id === id), apagado: id === 'modelo' && !d.modelo });
      xb += w + 2.8 * u;
    }
    this.boton(g, 'cerrar', W - M - hb, yB, hb, hb, '', { icono: 'x', redondo: true, tamIcono: 3.6 });
    const hv = Math.min(H, yB + hb + M);
    this.altoVisible = hv / H;
    this.vidrioDetras(g, hv, { acento: err ? COL.rojo : null });
  }
}

// ---------- etiqueta flotante (sin caja: un nodo de luz y el nombre) ----------
export class Etiqueta extends Panel {
  constructor() { super(0.2, 0.05, 800, { orden: 12, vista: 1.2, profundidad: false }); this.titulo = ''; this.sub = ''; this.color = COL.luz; }
  poner(titulo, sub, color = COL.luz) {
    if (titulo === this.titulo && sub === this.sub && color === this.color) return;
    this.titulo = titulo; this.sub = sub; this.color = color; this.redibujar();
  }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, sobre = !!this.hover;
    const x0 = 9 * u, cy = H * 0.4;
    const wT = this.medir(g, this.titulo, { tam: 10, peso: 500 });
    // velo oscuro detrás del texto, que se desvanece hacia la derecha
    const gr = g.createLinearGradient(0, 0, Math.min(W, x0 + wT + 26 * u), 0);
    gr.addColorStop(0, 'rgba(1,8,20,0.5)'); gr.addColorStop(0.75, 'rgba(1,8,20,0.34)'); gr.addColorStop(1, 'rgba(1,8,20,0)');
    g.fillStyle = gr; pastilla(g, 1.5 * u, H * 0.08, W - 3 * u, H * 0.84); g.fill();
    // nodo
    g.strokeStyle = this.color; g.lineWidth = Math.max(1.4, 0.45 * u);
    g.beginPath(); g.arc(4.6 * u, cy, 2.2 * u, 0, Math.PI * 2); g.stroke();
    this.punto(g, 4.6 * u, cy, (sobre ? 1.3 : 0.9) * u, this.color);
    this.txt(g, this.titulo, x0, cy + 3.4 * u, { tam: 10, peso: 500, color: sobre ? '#ffffff' : COL.blanco, max: W - x0 - 3 * u, brillo: 'rgba(110,205,255,0.4)' });
    // detalle: «72% · 1.0 m · Pellizque…» se dibuja con divisores finos
    this.partes(g, this.sub, x0, cy + 11.6 * u, W - x0 - 3 * u, { tam: 6.6, primero: true });
    this.botones.push({ id: 'abrir', x: 0, y: 0, w: W, h: H });
  }
}

// ---------- paneles laterales ----------
function silueta(g, cx, top, alto, partes, u, t) {
  const s = alto / 300;
  const col = (k) => { const v = partes[k] ?? 1; return v > 0.8 ? COL.luz : v > 0.4 ? COL.ambar : COL.rojo; };
  g.lineJoin = 'round'; g.lineWidth = Math.max(1.2, 0.36 * u);
  const forma = (k, fn) => { g.beginPath(); fn(); g.fillStyle = conAlfa(col(k), 0.1); g.fill(); g.strokeStyle = conAlfa(col(k), 0.85); g.stroke(); };
  forma('cabeza', () => { g.ellipse(cx, top + 30 * s, 22 * s, 29 * s, 0, 0, Math.PI * 2); });
  g.fillStyle = conAlfa(col('cabeza'), 0.85); g.fillRect(cx - 13 * s, top + 26 * s, 26 * s, 3 * s);
  forma('torso', () => { g.moveTo(cx - 48 * s, top + 68 * s); g.lineTo(cx + 48 * s, top + 68 * s); g.lineTo(cx + 36 * s, top + 160 * s); g.lineTo(cx - 36 * s, top + 160 * s); g.closePath(); });
  g.beginPath(); g.arc(cx, top + 100 * s, 9 * s, 0, Math.PI * 2); g.strokeStyle = col('torso'); g.stroke();
  g.beginPath(); g.arc(cx, top + 100 * s, 4 * s, 0, Math.PI * 2); g.fillStyle = col('torso'); g.fill();
  forma('brazos', () => {
    g.moveTo(cx - 54 * s, top + 72 * s); g.lineTo(cx - 74 * s, top + 150 * s); g.lineTo(cx - 68 * s, top + 196 * s); g.lineTo(cx - 56 * s, top + 196 * s); g.lineTo(cx - 53 * s, top + 150 * s); g.lineTo(cx - 43 * s, top + 100 * s); g.closePath();
    g.moveTo(cx + 54 * s, top + 72 * s); g.lineTo(cx + 74 * s, top + 150 * s); g.lineTo(cx + 68 * s, top + 196 * s); g.lineTo(cx + 56 * s, top + 196 * s); g.lineTo(cx + 53 * s, top + 150 * s); g.lineTo(cx + 43 * s, top + 100 * s); g.closePath();
  });
  forma('piernas', () => {
    g.moveTo(cx - 34 * s, top + 166 * s); g.lineTo(cx - 5 * s, top + 166 * s); g.lineTo(cx - 8 * s, top + 292 * s); g.lineTo(cx - 32 * s, top + 292 * s); g.closePath();
    g.moveTo(cx + 34 * s, top + 166 * s); g.lineTo(cx + 5 * s, top + 166 * s); g.lineTo(cx + 8 * s, top + 292 * s); g.lineTo(cx + 32 * s, top + 292 * s); g.closePath();
  });
  // escaneo que recorre la silueta
  const ys = top + ((t * 0.35) % 1) * alto;
  const gr = g.createLinearGradient(cx - 80 * s, 0, cx + 80 * s, 0);
  gr.addColorStop(0, 'rgba(157,233,255,0)'); gr.addColorStop(0.5, 'rgba(200,245,255,0.55)'); gr.addColorStop(1, 'rgba(157,233,255,0)');
  g.fillStyle = gr; g.fillRect(cx - 80 * s, ys, 160 * s, Math.max(1, 0.3 * u));
}

export class PanelSalud extends Panel {
  constructor(datos) { super(0.2, 0.16, 820, { interactivo: false, orden: 8, vista: 0.88 }); this.datos = datos; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, d = this.datos(), M = 7.5 * u;
    this.vidrio(g, 0, 0, W, H, {});
    const yH = M + 5.6 * u;
    this.txt(g, 'Armadura', M, yH, { tam: 7.4, peso: 600, color: COL.luz, esp: 0.04 });
    this.txt(g, 'Integridad', W - M, yH, { tam: 6.4, color: COL.tenue, alinear: 'right' });
    this.divisor(g, M, yH + 4 * u, W - 2 * M);
    const pct = Math.round(d.salud * 100);
    const colPct = d.salud > 0.8 ? COL.blanco : d.salud > 0.5 ? COL.ambar : COL.rojo;
    const yP = yH + 31 * u;
    const wP = this.txt(g, String(pct), M - 0.8 * u, yP, { tam: 30, peso: 200, num: true, color: colPct, brillo: 'rgba(110,205,255,0.5)' });
    this.txt(g, '%', M + wP + 1 * u, yP - 13 * u, { tam: 9, peso: 300, num: true, color: COL.tenue });
    const estado = d.salud > 0.8 ? 'Sistemas nominales' : d.salud > 0.5 ? 'Daño parcial' : 'Daño crítico';
    this.txt(g, estado, M, yP + 9 * u, { tam: 6.8, peso: 500, color: d.salud > 0.8 ? COL.verde : d.salud > 0.5 ? COL.ambar : COL.rojo });
    silueta(g, W - M - 24 * u, yH + 7 * u, 52 * u, d.partes, u, this.t);
    let y = yH + 70 * u;
    for (const s of d.sistemas) {
      const col = s.ok > 0.8 ? COL.verde : s.ok > 0.4 ? COL.ambar : COL.rojo;
      this.punto(g, M + 0.9 * u, y - 2.3 * u, 0.85 * u, col);
      this.txt(g, s.nombre, M + 4 * u, y, { tam: 7, peso: 500, color: 'rgba(238,251,255,0.92)' });
      this.txt(g, s.texto, W - M, y, { tam: 6.5, color: col === COL.verde ? COL.tenue : col, alinear: 'right', max: W - M * 2 - 36 * u });
      g.fillStyle = 'rgba(120,200,255,0.12)'; g.fillRect(M + 4 * u, y + 2.4 * u, W - M * 2 - 4 * u, Math.max(1, 0.3 * u));
      g.fillStyle = conAlfa(col, 0.85); g.fillRect(M + 4 * u, y + 2.4 * u, (W - M * 2 - 4 * u) * Math.max(0.04, s.ok), Math.max(1, 0.3 * u));
      y += 12.2 * u;
    }
    // señal de voz
    const yb = H - M - 6 * u;
    this.txt(g, d.oyendo ? 'Oyendo' : 'Señal de voz', M, yb - 8.5 * u, { tam: 6.2, color: d.oyendo ? COL.verde : COL.tenue });
    g.strokeStyle = d.oyendo ? COL.verde : conAlfa(COL.luz, 0.8); g.lineWidth = Math.max(1.2, 0.36 * u); g.beginPath();
    const h = d.nivelHist || [];
    for (let i = 0; i < h.length; i++) {
      const x = M + (i / Math.max(1, h.length - 1)) * (W - 2 * M);
      const a = Math.max(0, Math.min(1, (h[i] + 70) / 50));
      const yy = yb - a * 5 * u * Math.sin(i * 1.7 + this.t * 9);
      if (i === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }
}

export class PanelEnergia extends Panel {
  constructor(datos) { super(0.2, 0.16, 820, { interactivo: false, orden: 8, vista: 0.88 }); this.datos = datos; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, d = this.datos(), M = 7.5 * u;
    this.vidrio(g, 0, 0, W, H, {});
    const yH = M + 5.6 * u;
    this.txt(g, 'Energía', M, yH, { tam: 7.4, peso: 600, color: COL.luz, esp: 0.04 });
    this.txt(g, d.fuente, W - M, yH, { tam: 6.4, color: COL.tenue, alinear: 'right' });
    this.divisor(g, M, yH + 4 * u, W - 2 * M);
    // instrumento: escala que gira, arco de carga y anillo interior
    const cx = W / 2, cy = yH + 46 * u, R = 34 * u;
    const p = Math.max(0, Math.min(1, d.nivel));
    const col = p > 0.35 ? COL.luz : p > 0.15 ? COL.ambar : COL.rojo;
    g.lineWidth = Math.max(1, 0.3 * u);
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2 + this.t * 0.12, largo = i % 6 === 0 ? 2.6 * u : 1.2 * u;
      g.strokeStyle = conAlfa(COL.luz, i % 6 === 0 ? 0.65 : 0.3);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * (R + 2 * u), cy + Math.sin(a) * (R + 2 * u)); g.lineTo(cx + Math.cos(a) * (R + 2 * u + largo), cy + Math.sin(a) * (R + 2 * u + largo)); g.stroke();
    }
    g.lineWidth = 1.6 * u; g.strokeStyle = 'rgba(120,200,255,0.14)';
    g.beginPath(); g.arc(cx, cy, R - 1.5 * u, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 2.4 * u;
    g.beginPath(); g.arc(cx, cy, R - 1.5 * u, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.stroke(); g.shadowBlur = 0;
    g.lineWidth = Math.max(1, 0.3 * u); g.strokeStyle = 'rgba(157,233,255,0.35)';
    g.beginPath(); g.arc(cx, cy, R - 6 * u, -this.t * 0.6, -this.t * 0.6 + Math.PI * 1.2); g.stroke();
    const wP = this.medir(g, String(Math.round(p * 100)), { tam: 20, peso: 200, num: true });
    this.txt(g, String(Math.round(p * 100)), cx - 1.6 * u, cy + 5 * u, { tam: 20, peso: 200, num: true, alinear: 'center', color: COL.blanco, brillo: 'rgba(110,205,255,0.5)' });
    this.txt(g, '%', cx + wP / 2 - 0.8 * u, cy - 3.6 * u, { tam: 7, peso: 300, num: true, color: COL.tenue });
    this.txt(g, d.cargando ? 'Cargando' : 'Batería', cx, cy + 13 * u, { tam: 6.2, color: d.cargando ? COL.verde : COL.tenue, alinear: 'center' });
    let y = cy + R + 17 * u;
    const fila = (a, b, c) => { if (y > H - M) return; this.lectura(g, a, b, M, y, W - 2 * M, { color: c }); y += 10.6 * u; };
    fila('Hora', d.hora);
    fila('Sesión', d.sesion);
    fila('Rendimiento', d.fps + ' fps', d.fps >= 60 ? COL.verde : d.fps >= 45 ? COL.ambar : COL.rojo);
    if (d.consultas != null) { fila('Consultas', String(d.consultas)); fila('Tokens', d.tokens); } else if (d.ia) fila('IA', d.ia);
    if (d.musica) fila('Música', d.musica, COL.luz);
  }
}

// ---------- subtítulos (franja que se desvanece a los lados) ----------
export class Subtitulo extends Panel {
  constructor() { super(0.56, 0.064, 2000, { interactivo: false, orden: 14, vista: 0.95, profundidad: false }); this.quien = ''; this.texto = ''; this.fraccion = 0.82; }
  poner(quien, t) { this.quien = quien; this.texto = t; this.redibujar(); }
  // qué parte del ancho puede ocupar el texto (en pantalla se angosta cuando hay una ficha abierta al lado)
  ajustarAncho(f) { if (Math.abs(f - this.fraccion) > 0.01) { this.fraccion = f; if (this.texto) this.redibujar(); } }
  pintar(g) {
    if (!this.texto) return;
    const W = this.W, H = this.H, u = this.k;
    const nombre = this.quien === 'tu' ? 'Usted' : this.quien === 'sistema' ? 'Sistema' : this.quien;
    const wNom = this.medir(g, nombre, { tam: 6.6, peso: 600, esp: 0.06 });
    const maxW = Math.max(90 * u, Math.min(W * this.fraccion - wNom - 66 * u, 360 * u));
    const ls = this.lineas(g, this.texto, maxW, { tam: 9.4 }).slice(-2);
    const anchoTxt = Math.max(...ls.map((l) => this.medir(g, l, { tam: 9.4 })));
    const total = wNom + 6 * u + anchoTxt;
    const x0 = (W - total) / 2, alto = ls.length * 12.2 * u + 7 * u, y0 = (H - alto) / 2;
    const gr = g.createLinearGradient(x0 - 30 * u, 0, x0 + total + 30 * u, 0);
    gr.addColorStop(0, 'rgba(1,8,20,0)'); gr.addColorStop(0.18, 'rgba(1,8,20,0.62)'); gr.addColorStop(0.82, 'rgba(1,8,20,0.62)'); gr.addColorStop(1, 'rgba(1,8,20,0)');
    g.fillStyle = gr; g.fillRect(x0 - 30 * u, y0, total + 60 * u, alto);
    this.divisor(g, x0 - 20 * u, y0, total + 40 * u, this.quien === 'sistema' ? COL.ambar : COL.luz, 0.32);
    const colNom = this.quien === 'tu' ? COL.tenue : this.quien === 'sistema' ? COL.ambar : COL.luz;
    let y = y0 + 3.5 * u + 9.4 * u * 0.95;
    this.txt(g, nombre, x0, y, { tam: 6.6, peso: 600, color: colNom, esp: 0.06 });
    g.fillStyle = conAlfa(colNom, 0.5); g.fillRect(x0 + wNom + 2.9 * u, y0 + 3 * u, Math.max(1, 0.28 * u), alto - 6 * u);
    for (const l of ls) { this.txt(g, l, x0 + wNom + 6 * u, y, { tam: 9.4, color: this.quien === 'tu' ? 'rgba(238,251,255,0.82)' : COL.blanco }); y += 12.2 * u; }
  }
}

// ---------- menú de la muñeca ----------
export class Dock extends Panel {
  constructor(datos) { super(0.13, 0.08, 1300, { orden: 16, vista: 0.45 }); this.datos = datos; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, d = this.datos(), M = 7 * u;
    this.vidrio(g, 0, 0, W, H, { corte: 5 });
    const yH = M + 6 * u;
    this.txt(g, d.nombre, M, yH, { tam: 8, peso: 600, color: COL.luz, esp: 0.04 });
    this.txt(g, d.estado, W - M, yH, { tam: 7, color: d.colorEstado || COL.tenue, alinear: 'right', max: W * 0.6 });
    this.divisor(g, M, yH + 4.4 * u, W - 2 * M);
    const bs = [['hablar', 'Hablar', 'mic'], ['archivo', 'Archivo', 'archivo'], ['calibrar', 'Calibrar', 'mira'], ['hud', d.hud ? 'HUD activo' : 'HUD', 'capas'], ['musica', 'Música', d.musica ? 'pausa' : 'play'], ['salir', 'Salir', 'salir']];
    const cols = 3, gap = 4 * u, y0 = yH + 10 * u, w = (W - M * 2 - gap * (cols - 1)) / cols, h = (H - y0 - M - gap) / 2;
    bs.forEach(([id, et, ic], i) => {
      const x = M + (i % cols) * (w + gap), y = y0 + Math.floor(i / cols) * (h + gap);
      const sobre = this.hover === id, activo = id === 'hud' && d.hud, col = id === 'salir' ? COL.rojo : COL.luz;
      this.botones.push({ id, x: x - gap / 2, y: y - gap / 2, w: w + gap, h: h + gap });
      redondeado(g, x, y, w, h, 2.4 * u);
      g.fillStyle = sobre ? conAlfa(col, 0.18) : activo ? conAlfa(col, 0.12) : 'rgba(40,120,220,0.07)'; g.fill();
      g.lineWidth = Math.max(1.2, (sobre ? 0.45 : 0.3) * u); g.strokeStyle = conAlfa(col, sobre || activo ? 0.95 : 0.5); g.stroke();
      icono(g, ic, x + w / 2, y + h * 0.4, 12 * u, sobre ? '#ffffff' : col, Math.max(1.6, 0.75 * u));
      this.txt(g, et, x + w / 2, y + h * 0.8, { tam: 8.4, peso: 500, color: sobre ? '#ffffff' : conAlfa(id === 'salir' ? COL.rojo : COL.blanco, 0.9), alinear: 'center', max: w - 3 * u });
    });
  }
}

// ---------- archivo ----------
export class PanelArchivo extends Panel {
  constructor(lista) { super(0.72, 0.44, 2200, { vista: 1 }); this.lista = lista; this.pagina = 0; this.imgs = new Map(); }
  img(it) {
    if (!it.mini) return null;
    let im = this.imgs.get(it.id);
    if (!im) { im = new Image(); im.onload = () => this.redibujar(); im.src = it.mini; this.imgs.set(it.id, im); }
    return im.complete ? im : null;
  }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, L = this.lista(), M = 10 * u;
    this.vidrio(g, 0, 0, W, H, { corte: 6 });
    const yH = M + 8 * u;
    const wT = this.txt(g, 'Archivo', M, yH, { tam: 11, peso: 500, color: COL.luz, esp: 0.02 });
    this.txt(g, L.length + (L.length === 1 ? ' objeto analizado' : ' objetos analizados'), M + wT + 4 * u, yH, { tam: 7.6, color: COL.tenue });
    this.divisor(g, M, yH + 5 * u, W - 2 * M);
    const porPag = 8, paginas = Math.max(1, Math.ceil(L.length / porPag));
    this.pagina = Math.min(this.pagina, paginas - 1);
    const cols = 4, gap = 6 * u, y0 = yH + 12 * u, yPie = H - M - 11 * u, w = (W - M * 2 - gap * (cols - 1)) / cols, h = (yPie - 8 * u - y0 - gap) / 2;
    if (!L.length) this.txt(g, 'Aún no hay nada aquí. Pellizque un objeto o tómelo con la mano para analizarlo.', W / 2, H / 2, { tam: 9, alinear: 'center', color: COL.tenue });
    L.slice(this.pagina * porPag, this.pagina * porPag + porPag).forEach((it, i) => {
      const x = M + (i % cols) * (w + gap), y = y0 + Math.floor(i / cols) * (h + gap);
      const id = 'item:' + it.id, sobre = this.hover === id;
      this.botones.push({ id, x, y, w, h });
      redondeado(g, x, y, w, h, 2 * u);
      g.fillStyle = sobre ? 'rgba(90,180,255,0.16)' : 'rgba(20,70,140,0.12)'; g.fill();
      g.lineWidth = Math.max(1.2, (sobre ? 0.45 : 0.28) * u); g.strokeStyle = conAlfa(COL.luz, sobre ? 0.95 : 0.4); g.stroke();
      const im = this.img(it), pad = 3 * u, lado = h - 24 * u;
      g.save(); redondeado(g, x + pad, y + pad, w - pad * 2, lado, 1.4 * u); g.clip();
      if (im) { const s = Math.max((w - pad * 2) / im.width, lado / im.height); g.globalAlpha = 0.9; g.drawImage(im, x + pad + (w - pad * 2 - im.width * s) / 2, y + pad + (lado - im.height * s) / 2, im.width * s, im.height * s); }
      else { g.fillStyle = 'rgba(0,8,20,0.5)'; g.fillRect(x + pad, y + pad, w - pad * 2, lado); }
      g.restore();
      if (!im) icono(g, 'cubo', x + w / 2, y + pad + lado / 2, 12 * u, COL.tenue2, Math.max(1.2, 0.4 * u));
      this.txt(g, it.nombre || '—', x + pad, y + h - 11.5 * u, { tam: 8.4, peso: 500, max: w - pad * 2 });
      let xx = x + pad;
      if (it.tipo) xx += this.txt(g, it.tipo, xx, y + h - 3.6 * u, { tam: 6.6, color: COL.tenue, max: w - pad * 2 - 12 * u }) + 2.4 * u;
      if (it.modelo) this.txt(g, '3D', xx, y + h - 3.6 * u, { tam: 6.6, peso: 600, color: COL.verde });
    });
    const hb = 10 * u;
    this.boton(g, 'ant', M, yPie, hb * 1.6, hb, '', { icono: 'izq' });
    this.txt(g, `${this.pagina + 1} de ${paginas}`, M + hb * 1.6 + 16 * u, yPie + hb / 2 + 2.6 * u, { tam: 7.6, alinear: 'center', color: COL.tenue });
    this.boton(g, 'sig', M + hb * 1.6 + 32 * u, yPie, hb * 1.6, hb, '', { icono: 'der' });
    const wc = this.anchoBoton(g, 'Cerrar', { icono: 'x' });
    this.boton(g, 'cerrar', W - M - wc, yPie, wc, hb, 'Cerrar', { icono: 'x', tamIcono: 3.4 });
  }
}

// ---------- controles del modelo 3D ----------
export class ControlesModelo extends Panel {
  constructor(datos) { super(0.19, 0.034, 1200, { orden: 15, vista: 1 / 1.3 }); this.datos = datos; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, d = this.datos(), M = 6 * u;
    this.vidrio(g, 0, 0, W, H, { corte: 3.4 });
    const yT = M + 6.6 * u;
    const wT = this.txt(g, d.titulo, M, yT, { tam: 8.6, peso: 500, max: W * 0.5 });
    this.partes(g, d.sub, M + wT + 4 * u, yT, W - M * 2 - wT - 4 * u, { tam: 6.8 });
    const hb = 10 * u, yB = H - M - hb;
    const bs = [['real', 'Tamaño real', d.esReal], ['ajustar', 'A la mano'], ['holo', d.holo ? 'Color' : 'Holograma'], ['girar', 'Girar', d.girando]];
    let x = M;
    for (const [id, et, act] of bs) { const w = this.anchoBoton(g, et, { relleno: 4.6 }); this.boton(g, id, x, yB, w, hb, et, { activo: act }); x += w + 2.8 * u; }
    this.boton(g, 'cerrar', W - M - hb, yB, hb, hb, '', { icono: 'x', redondo: true, tamIcono: 3.6 });
  }
}

// ---------- seguimiento del objeto encuadrado ----------
export class PanelSeguimiento extends Panel {
  constructor(datos) { super(0.19, 0.042, 900, { orden: 15, vista: 1.18, profundidad: false }); this.datos = datos; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, d = this.datos(), M = 4 * u;
    const col = d.estado === 'perdido' ? COL.ambar : d.estado === 'pausa' ? COL.tenue : COL.verde;
    this.vidrio(g, 0, 0, W, H, { corte: 2.4, acento: col });
    const est = { siguiendo: 'Siguiendo', pausa: 'En pausa', perdido: 'Lo perdí de vista', analizando: 'Analizando' }[d.estado] || '';
    this.punto(g, M + 1 * u, M + 4.4 * u, 0.95 * u, col);
    this.txt(g, est, M + 4 * u, M + 6.6 * u, { tam: 6.6, peso: 500, color: col, max: W * 0.5 });
    this.txt(g, d.nombre || 'Objeto encuadrado', M, H - M - 2 * u, { tam: 8, peso: 500, max: W * 0.52 });
    const hb = 9.4 * u, yB = (H - hb) / 2;
    const et = d.estado === 'pausa' ? 'Seguir' : 'Pausar', ic = d.estado === 'pausa' ? 'play' : 'pausa';
    const wb = this.anchoBoton(g, et, { icono: ic, tamIcono: 3.4, relleno: 3.6 });
    this.boton(g, 'quitar', W - M - hb, yB, hb, hb, '', { icono: 'x', redondo: true, color: COL.rojo, tamIcono: 3.4, toque: 1 });
    this.boton(g, 'seguir', W - M - hb - 2.6 * u - wb, yB, wb, hb, et, { icono: ic, tamIcono: 3.4, toque: 1 });
  }
}

// ---------- música ----------
export class PanelMusica extends Panel {
  constructor(datos) { super(0.24, 0.037, 1100, { orden: 15, vista: 0.86 }); this.datos = datos; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, d = this.datos(), M = 6 * u;
    this.vidrio(g, 0, 0, W, H, { corte: 3 });
    // ecualizador (o una nota si no suena)
    const xe = M, ye = M + 8.6 * u;
    if (d.modo === 'sonando') for (let i = 0; i < 5; i++) { const h = (2 + 6 * Math.abs(Math.sin(this.t * (2.6 + i * 0.7) + i * 1.3))) * u; g.fillStyle = conAlfa(COL.luz, 0.85); g.fillRect(xe + i * 2.1 * u, ye - h, 1.2 * u, h); }
    else icono(g, 'nota', xe + 4.6 * u, ye - 4 * u, 8 * u, COL.tenue);
    const xt = M + 14 * u;
    this.txt(g, d.estado, xt, M + 4.6 * u, { tam: 6.4, color: d.modo === 'error' ? COL.rojo : d.modo === 'bloqueado' ? COL.ambar : COL.tenue, max: W - xt - M });
    this.txt(g, d.titulo || '—', xt, M + 13 * u, { tam: 8.6, peso: 500, max: W - xt - M });
    // botones redondos de icono, alineados con el título
    const bs = [['alternar', d.modo === 'sonando' ? 'pausa' : 'play'], ['siguiente', 'sig'], ['bajar', 'menos'], ['subir', 'mas'], ['detener', 'x']];
    const hb = 9.4 * u, gap = 3.6 * u, yB = H - M - hb;
    bs.forEach(([id, ic], i) => this.boton(g, id, xt + i * (hb + gap), yB, hb, hb, '', { icono: ic, tamIcono: 3.6, redondo: true, toque: 1.2, color: id === 'detener' ? COL.rojo : undefined }));
  }
}

// ---------- arranque ----------
export class PanelArranque extends Panel {
  constructor() { super(0.5, 0.17, 1700, { interactivo: false, orden: 18, vista: 1.15 }); this.lineas = []; this.t = 0; this.titulo = 'Iniciando sistemas'; this.progreso = 0; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, M = 10 * u;
    this.vidrio(g, 0, 0, W, H, { corte: 6 });
    const cx = M + 36 * u, cy = H / 2, R = 29 * u;
    g.lineWidth = Math.max(1, 0.3 * u);
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2, encendida = i / 90 <= this.progreso;
      g.strokeStyle = encendida ? conAlfa(COL.luz, i % 5 === 0 ? 0.95 : 0.6) : 'rgba(120,200,255,0.16)';
      const r1 = R + 2 * u, r2 = R + (i % 5 === 0 ? 5 : 3.4) * u;
      g.beginPath(); g.moveTo(cx + Math.cos(a - Math.PI / 2) * r1, cy + Math.sin(a - Math.PI / 2) * r1); g.lineTo(cx + Math.cos(a - Math.PI / 2) * r2, cy + Math.sin(a - Math.PI / 2) * r2); g.stroke();
    }
    g.lineWidth = Math.max(1, 0.32 * u); g.strokeStyle = 'rgba(157,233,255,0.45)';
    g.beginPath(); g.arc(cx, cy, R - 5 * u, this.t * 1.6, this.t * 1.6 + 1.7); g.stroke();
    g.beginPath(); g.arc(cx, cy, R - 9 * u, -this.t * 2.3, -this.t * 2.3 + 1.1); g.stroke();
    this.txt(g, String(Math.round(this.progreso * 100)), cx - 1.5 * u, cy + 6 * u, { tam: 22, peso: 200, num: true, alinear: 'center', brillo: 'rgba(110,205,255,0.5)' });
    const xT = cx + R + 18 * u, wT = W - xT - M;
    this.txt(g, this.titulo, xT, M + 11 * u, { tam: 12, peso: 500, color: COL.luz, esp: 0.02, max: wT, brillo: 'rgba(110,205,255,0.4)' });
    this.divisor(g, xT, M + 16 * u, wT);
    let y = M + 28 * u;
    for (const l of this.lineas) {
      const col = l.estado === 'ok' ? COL.verde : l.estado === 'falla' ? COL.rojo : l.estado === 'aviso' ? COL.ambar : COL.tenue;
      const etq = l.estado === 'ok' ? 'En línea' : l.estado === 'falla' ? 'No disponible' : l.estado === 'aviso' ? l.aviso || 'Limitado' : 'Revisando' + '.'.repeat(1 + (Math.floor(this.t * 4) % 3));
      this.punto(g, xT + 1 * u, y - 2.6 * u, 0.9 * u, col, l.estado === 'cargando' ? 0.5 + 0.5 * Math.sin(this.t * 8) : 1);
      this.txt(g, l.texto, xT + 4.6 * u, y, { tam: 8.6, color: 'rgba(238,251,255,0.92)', max: wT * 0.6 });
      this.txt(g, etq, W - M, y, { tam: 7, peso: 500, color: col, alinear: 'right', max: wT * 0.38 });
      y += 11.4 * u;
    }
  }
}

// ---------- respuesta a una pregunta por voz ----------
export class PanelRespuesta extends Panel {
  constructor() { super(0.36, 0.13, 1400, { orden: 13, vista: 0.95 }); this.pregunta = ''; this.respuesta = ''; this.cargando = false; this.nombre = 'Jarvis'; this.t = 0; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, M = 8 * u;
    const yH = M + 6 * u, y1 = yH + 15 * u;
    const pregunta = '«' + this.pregunta + '»', texto = this.cargando && !this.respuesta ? 'Pensando' + '.'.repeat(1 + (Math.floor(this.t * 3) % 3)) : this.respuesta;
    // primero se mide: el vidrio llega hasta donde llega el texto
    const nP = Math.min(2, this.lineas(g, pregunta, W - M * 2 - 14 * u, { tam: 7.8 }).length);
    const yR = y1 + nP * 7.8 * u * 1.34 + 3 * u;
    const caben = Math.max(2, Math.floor((H - M - yR) / (9 * u * 1.34)) + 1);
    const nR = Math.min(caben, Math.max(1, this.lineas(g, texto, W - M * 2, { tam: 9 }).length));
    const hv = Math.min(H, yR + (nR - 1) * 9 * u * 1.34 + 3 * u + M);
    this.altoVisible = hv / H;
    this.vidrio(g, 0, 0, W, hv, {});
    const wN = this.txt(g, this.nombre, M, yH, { tam: 7, peso: 600, color: COL.luz, esp: 0.04 });
    this.txt(g, 'Respuesta', M + wN + 2.4 * u, yH, { tam: 7, color: COL.tenue });
    this.divisor(g, M, yH + 4.2 * u, W - 2 * M - 14 * u);
    this.parrafo(g, pregunta, M, y1, W - M * 2 - 14 * u, { tam: 7.8, color: COL.tenue, maxLineas: 2 });
    this.parrafo(g, texto, M, yR, W - M * 2, { tam: 9, maxLineas: caben });
    const hb = 9.4 * u;
    this.boton(g, 'cerrar', W - M - hb, M - 1 * u, hb, hb, '', { icono: 'x', redondo: true, tamIcono: 3.4 });
  }
}

// ---------- calibración ----------
export class PanelCalib extends Panel {
  constructor() { super(0.42, 0.037, 2000, { orden: 16, vista: 0.7 }); this.info = ''; }
  pintar(g) {
    const W = this.W, H = this.H, u = this.k, M = 7 * u;
    this.vidrio(g, 0, 0, W, H, { corte: 4 });
    const yH = M + 6.4 * u;
    this.txt(g, 'Calibrar la mira', M, yH, { tam: 8.4, peso: 600, color: COL.luz, esp: 0.03 });
    this.txt(g, this.info, W - M, yH, { tam: 7, color: COL.tenue, alinear: 'right', max: W * 0.5, num: true });
    this.txt(g, 'Pellizque algo con detalle y mueva el círculo de la imagen hasta ese mismo punto.', M, yH + 11 * u, { tam: 7.8, color: 'rgba(238,251,255,0.9)', max: W - 2 * M });
    const hb = 10.5 * u, yB = H - M - hb;
    const bs = [['izq', 'izq'], ['arr', 'arr'], ['aba', 'aba'], ['der', 'der'], ['menos', 'menos'], ['mas', 'mas']];
    let x = M;
    for (const [id, ic] of bs) { this.boton(g, id, x, yB, hb * 1.5, hb, '', { icono: ic, tamIcono: 4 }); x += hb * 1.5 + 3 * u; }
    const wl = this.anchoBoton(g, 'Listo'), wr = this.anchoBoton(g, 'Restablecer');
    this.boton(g, 'listo', W - M - wl, yB, wl, hb, 'Listo', { color: COL.verde });
    this.boton(g, 'reset', W - M - wl - 3 * u - wr, yB, wr, hb, 'Restablecer');
  }
}
