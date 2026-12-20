// NEXO · programa principal: realidad mixta con Jarvis (solo manos)
import * as THREE from 'three';
import { estado, guardar, $, clamp, normal, esperar } from './util.js?v=9';
import { audio } from './audio.js?v=9';
import { voz } from './voz.js?v=9';
import { camara } from './camara.js?v=9';
import { Cuarto } from './cuarto.js?v=9';
import { Mano } from './manos.js?v=9';
import { musica } from './musica.js?v=9';
import * as IA from './ia.js?v=9';
import * as H from './hud.js?v=9';
import { diagnosticar, textoDiagnostico, ICONO } from './diagnostico.js?v=9';

const PARAM = new URLSearchParams(location.search);
const DEMO = PARAM.has('demo');

// Frases pregrabadas (salen al instante, sin esperar a la voz neuronal)
export const CLIPS = [
  ['b1', 'Iniciando sistemas, señor.'], ['b2', 'Calibrando sensores ópticos.'], ['b2x', 'Cámara no disponible. Continuaré sin visión.'],
  ['b3', 'Mapeando la habitación.'], ['b3x', 'No encuentro el mapa de la habitación. Usaré solo la cámara.'], ['b4', 'Reconocimiento de objetos en línea.'], ['b5', 'Sistema de voz en línea.'],
  ['b5x', 'Micrófono no disponible. Use los gestos, señor.'], ['b6', 'Todos los sistemas operativos. Bienvenido, señor.'],
  ['b7', 'No tengo su clave de la consola. El análisis profundo está desactivado.'],
  ['si1', '¿Sí, señor?'], ['si2', 'Le escucho.'], ['si3', 'Dígame, señor.'],
  ['an1', 'Analizando.'], ['an2', 'Un momento, señor.'], ['an3', 'Escaneando.'],
  ['nover', 'No logro verlo, señor. Acérquelo a mi campo de visión.'], ['sinclave', 'Necesito su clave de la consola para eso, señor.'],
  ['error', 'Algo falló, señor. Le dejé el detalle escrito.'], ['sinred', 'No pude conectarme con Claude, señor. Revise el internet del visor.'],
  ['e_credito', 'Su cuenta de Claude no tiene saldo, señor. Agregue créditos en la Console.'], ['e_clave', 'La clave de Claude no es válida, señor. Cópiela otra vez en la portada.'],
  ['e_permiso', 'Su cuenta de Claude no tiene permiso para eso, señor.'], ['e_modelo', 'Ese modelo de Claude no está disponible en su cuenta, señor.'],
  ['e_limite', 'Llegó al límite de peticiones, señor. Deme unos segundos.'], ['e_saturado', 'Los servidores de Claude están saturados, señor. Intente en un momento.'],
  ['e_servidor', 'Los servidores de Claude fallaron, señor. Intente otra vez.'], ['e_foto', 'No pude enviar la foto, señor. Intente otra vez.'],
  ['e_incompleta', 'La respuesta llegó incompleta, señor. Intente otra vez.'],
  ['m_saldo', 'Sin saldo de Claude no puedo buscar en YouTube, señor. Puse radio.'], ['m_busqueda', 'La búsqueda en internet está apagada en su Console, señor. Puse radio.'],
  ['m_toque', 'Pellizque cualquier cosa para que suene la música, señor.'], ['m_nada', 'No pude poner música, señor. Le dejé el motivo escrito.'],
  ['buscando', 'Buscando su música.'], ['musica', 'Reproduciendo, señor.'], ['radio', 'Sintonizando la radio.'], ['pausa', 'Música en espera, señor.'],
  ['nomusica', 'No encontré esa canción, señor.'], ['hecho', 'Hecho, señor.'], ['adios', 'Apagando sistemas. Hasta pronto, señor.'],
  ['calibrar', 'Modo de calibración. Pellizque algo y ajuste el círculo.'], ['archivo', 'Abriendo el archivo.'], ['hudon', 'Paneles en pantalla.'],
  ['hudoff', 'Paneles ocultos.'], ['escaneo', 'Escaneando la habitación.'], ['entrar', 'Para eso necesito estar en realidad mixta, señor.'],
  ['noentendi', 'Disculpe, señor, no le entendí.'],
].map(([n, t]) => ({ n, t }));
const TEXTO_CLIP = Object.fromEntries(CLIPS.map((c) => [c.n, c.t]));
const frase = (n) => voz.decir(TEXTO_CLIP[n] || '', { clip: n });

// ---------- escena ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: DEMO });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.domElement.id = 'lienzo';
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.02, 60);
cam.position.set(0, 1.6, 0);
scene.add(cam);
scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x24384f, 2.4));
const sol = new THREE.DirectionalLight(0xffffff, 1.8); sol.position.set(0.6, 2.5, 1.2); scene.add(sol);

const cuarto = new Cuarto(scene);
const manos = [new Mano(renderer, 0, scene), new Mano(renderer, 1, scene)];
if (DEMO) {
  // vista previa: la «cámara» es la misma vista que se graba, y se dibujan manos de maniquí
  camara.desfase.set(0, 0, 0);
  if (PARAM.get('focal')) camara.focal = +PARAM.get('focal');
  for (const m of manos) m.crearEsqueleto(scene);
}
const rc = new THREE.Raycaster();

const app = {
  modo: 'portada', sesion: null, t: 0, fps: 72, tInicio: 0, uso: { consultas: 0, tokens: 0 }, historial: [], ultimaFicha: null,
  calibrando: false, calibPunto: null, oyendo: false, procesando: false, nivelDb: -90, nivelHist: new Array(46).fill(-90),
  errorIA: false, bateria: { nivel: 1, cargando: false, real: false }, arrancando: false, kClip: 0, tDetUsado: 0,
};


const cabeza = new THREE.Matrix4();
const posCabeza = new THREE.Vector3(0, 1.6, 0), quatCabeza = new THREE.Quaternion();
const adelante = new THREE.Vector3(0, 0, -1), derecha = new THREE.Vector3(1, 0, 0);
const ARRIBA = new THREE.Vector3(0, 1, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q1 = new THREE.Quaternion();
window.__nexo = { app, estado, camara, voz, musica, audio, manos, cuarto, renderer, cabeza, THREE, get modelo() { return modelo; }, get fichas() { return fichas; }, get dock() { return dock; }, get encuadre() { return enc; }, get seg() { return seg; }, get cam() { return cam; }, get paneles() { return { pArchivo, pCalib, pResp, pMusica, pSub, pSalud, pEnergia, calibVista, pSeg }; } };
const idModelo = () => (IA.MODELOS_IA[estado.modelo] || IA.MODELOS_IA.rapido).id;
// si el modelo elegido no está o está saturado, se prueba una vez el otro
const idRespaldo = () => (estado.modelo === 'listo' ? IA.MODELOS_IA.rapido : IA.MODELOS_IA.listo).id;
const avisoReintento = (err, ms) => subtitulo('sistema', ms ? 'Reintentando… ' + err.message : 'Probando con el otro modelo… ' + err.message, 3);

// Jarvis dice la causa real del error (y la deja escrita) en vez de un aviso genérico
// Cada causa tiene su frase grabada (suena aunque la voz neuronal no esté descargada) y el subtítulo
// se queda con el detalle exacto: la frase ya no lo tapa con un «problema con los servidores» genérico.
const CLIP_ERROR = { credito: 'e_credito', clave: 'e_clave', permiso: 'e_permiso', modelo: 'e_modelo', limite: 'e_limite', saturado: 'e_saturado',
  servidor: 'e_servidor', foto: 'e_foto', incompleta: 'e_incompleta', red: 'sinred' };
function decirError(e, { callado = false } = {}) {
  const msg = e?.message || String(e), tipo = e?.tipo || 'otro';
  app.errorIA = true; app.ultimoError = { msg, tipo, t: Date.now() };
  if (!callado) { const n = CLIP_ERROR[tipo] || 'error'; voz.decir(TEXTO_CLIP[n], { clip: n, interrumpir: true, sinSub: true }); }
  subtitulo('sistema', msg, 10);
}
// lo que falla dentro del visor (modelo 3D, voz, guardar) no es culpa de Claude: se avisa aparte y la ficha sigue lista
function enVisor(fn, aviso) {
  try { return fn(); } catch (e) { console.warn(aviso, e); if (aviso) subtitulo('sistema', aviso + ' (' + (e?.message || e) + ')', 6); return null; }
}
const alUso = (u) => { app.uso.tokens += (u.entrada || 0) + (u.salida || 0); };
const adelanteHoriz = () => _v3.set(adelante.x, 0, adelante.z).normalize();

// ---------- piezas visuales reutilizables ----------
const matLinea = new THREE.MeshBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
const geoBarra = new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6, 1, true).translate(0, 0.5, 0);
function barra(m, a, b) {
  m.position.copy(a);
  _v1.copy(b).sub(a);
  const L = _v1.length();
  m.scale.set(1, Math.max(L, 0.0001), 1);
  m.quaternion.setFromUnitVectors(ARRIBA, _v1.normalize());
}
function corchetesGeo(L = 0.28) {
  const p = [];
  for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
    p.push(x, y, 0, x - Math.sign(x) * L, y, 0, x, y, 0, x, y - Math.sign(y) * L, 0);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
}
const geoCorchetes = corchetesGeo();
const geosProgreso = Array.from({ length: 25 }, (_, i) => new THREE.RingGeometry(0.05, 0.059, 40, 1, Math.PI / 2, -Math.max(0.001, (i / 24) * Math.PI * 2)));

// ---------- HUD que acompaña la cabeza ----------
const rig = new THREE.Group(); scene.add(rig);
const pSalud = new H.PanelSalud(datosSalud), pEnergia = new H.PanelEnergia(datosEnergia);
const pSub = new H.Subtitulo(), pMusica = new H.PanelMusica(datosMusica), pResp = new H.PanelRespuesta(), pArranque = new H.PanelArranque();
for (const p of [pSalud, pEnergia, pSub, pMusica, pResp, pArranque]) { rig.add(p.grupo); p.visible = false; }
const dock = new H.Dock(datosDock); scene.add(dock.grupo); dock.visible = false;
const pArchivo = new H.PanelArchivo(() => estado.archivo); scene.add(pArchivo.grupo); pArchivo.visible = false;
const pCalib = new H.PanelCalib(); scene.add(pCalib.grupo); pCalib.visible = false;
const etiquetasMano = [new H.Etiqueta(), new H.Etiqueta()];
const etiquetasDet = Array.from({ length: 6 }, () => { const e = new H.Etiqueta(); e.interactivo = false; return e; });
for (const e of [...etiquetasMano, ...etiquetasDet]) { scene.add(e.grupo); e.visible = false; e.interactivo = false; }
// marco de la detección señalada
const marcosDet = manos.map(() => { const m = new THREE.LineSegments(geoCorchetes, new THREE.LineBasicMaterial({ color: 0x7ae6ff, transparent: true, depthTest: false, toneMapped: false })); m.renderOrder = 25; m.visible = false; scene.add(m); return m; });
// vista de la cámara para calibrar
const calibVista = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.36), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide }));
const calibAro = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.017, 32), new THREE.MeshBasicMaterial({ color: 0x00e5ff, depthTest: false, toneMapped: false }));
calibAro.renderOrder = 30; calibVista.add(calibAro); calibVista.visible = false; scene.add(calibVista);

pSalud.alClic = null; pEnergia.alClic = null;
pMusica.alClic = (id) => {
  if (id === 'alternar') musica.alternar();
  else if (id === 'siguiente') musica.siguiente();
  else if (id === 'bajar') musica.volumen(-12);
  else if (id === 'subir') musica.volumen(12);
  else if (id === 'detener') musica.detener();
};
pResp.alClic = (id) => { if (id === 'cerrar') pResp.visible = false; };
dock.alClic = (id) => accionDock(id);
pArchivo.alClic = (id) => {
  if (id === 'cerrar') pArchivo.visible = false;
  else if (id === 'ant') { pArchivo.pagina = Math.max(0, pArchivo.pagina - 1); pArchivo.redibujar(); }
  else if (id === 'sig') { pArchivo.pagina++; pArchivo.redibujar(); }
  else if (id.startsWith('item:')) abrirDeArchivo(id.slice(5));
};
pCalib.alClic = (id) => {
  const c = estado.calib;
  if (id === 'izq') c.dx -= 0.006; else if (id === 'der') c.dx += 0.006;
  else if (id === 'arr') c.dy -= 0.006; else if (id === 'aba') c.dy += 0.006;
  else if (id === 'menos') c.esc *= 0.97; else if (id === 'mas') c.esc *= 1.03;
  else if (id === 'reset') { c.dx = 0; c.dy = 0; c.esc = 1; }
  else if (id === 'listo') { cerrarCalib(); }
  guardar();
  pCalib.info = `X ${(c.dx * 100).toFixed(1)} · Y ${(c.dy * 100).toFixed(1)} · ZOOM ${c.esc.toFixed(2)}`;
  pCalib.redibujar();
};

// ---------- subtítulos ----------
let subHasta = 0;
function subtitulo(quien, txt, seg) {
  if (!txt) return;
  pSub.poner(quien === estado.nombre ? estado.nombre : quien, txt);
  subHasta = app.t + (seg || clamp(txt.length * 0.075, 2.6, 10));
  const d = $('subPortada');
  if (d) { d.textContent = (quien === 'tu' ? 'Usted: ' : quien === 'sistema' ? '' : estado.nombre + ': ') + txt; d.hidden = false; clearTimeout(subtitulo.t); subtitulo.t = setTimeout(() => { d.hidden = true; }, (seg || 6) * 1000); }
}
audio.alHablar = (t) => subtitulo(estado.nombre, t);

// ---------- datos de los paneles ----------
function datosSistemas() {
  const manosAct = manos.filter((m) => m.activa).length;
  const s = [
    { id: 'optica', nombre: 'Óptica', ok: camara.ok ? (camara.viva ? 1 : 0.35) : 0, texto: camara.ok ? (camara.viva ? camara.ancho + '×' + camara.alto : 'Sin señal') : 'Sin cámara' },
    { id: 'detector', nombre: 'Detector', ok: camara.detListo ? 1 : camara.detError ? 0 : 0.5, texto: camara.detListo ? camara.det.length + (camara.det.length === 1 ? ' objeto' : ' objetos') : camara.detError ? 'Falla' : 'Cargando' },
    { id: 'manos', nombre: 'Manos', ok: app.modo === 'xr' ? manosAct / 2 : 1, texto: app.modo === 'xr' ? (manosAct === 2 ? 'Las dos' : manosAct === 1 ? 'Una' : 'Sin manos') : 'Pantalla' },
    { id: 'mapa', nombre: 'Mapa', ok: cuarto.hayDatos ? 1 : app.modo === 'xr' ? 0.45 : 1, texto: cuarto.hayDatos ? cuarto.cuenta + ' objetos' : app.modo === 'xr' ? 'Sin Space Setup' : '—' },
    { id: 'oido', nombre: 'Oído', ok: voz.micOk ? (voz.oidoListo ? 1 : 0.6) : 0, texto: voz.micOk ? (app.oyendo ? 'Oyendo' : voz.oidoListo ? '«' + estado.nombre + '»' : 'Cargando') : 'Sin micrófono' },
    { id: 'ia', nombre: 'Núcleo IA', ok: estado.clave ? (app.errorIA ? 0.4 : 1) : 0, texto: estado.clave ? (app.errorIA ? ({ credito: 'Sin saldo', clave: 'Clave mala', limite: 'Límite', saturado: 'Saturado', red: 'Sin red', modelo: 'Sin modelo' }[app.ultimoError?.tipo] || 'Error') : estado.modelo === 'listo' ? 'Sonnet' : 'Haiku') : 'Sin clave' },
  ];
  return s;
}
function datosSalud() {
  const s = datosSistemas();
  const v = (id) => s.find((x) => x.id === id).ok;
  const partes = { cabeza: (v('optica') + v('oido')) / 2, torso: v('ia'), brazos: v('manos'), piernas: (v('mapa') + v('detector')) / 2 };
  const salud = s.reduce((a, x) => a + x.ok, 0) / s.length;
  return { sistemas: s, partes, salud, nivelHist: app.nivelHist, oyendo: app.oyendo };
}
const dosDig = (n) => String(Math.floor(n)).padStart(2, '0');
function datosEnergia() {
  const b = app.bateria;
  const sim = clamp(1 - (app.t - app.tInicio) / (3 * 3600), 0.05, 1);
  const d = new Date();
  const ses = app.t - app.tInicio;
  return {
    nivel: b.real ? b.nivel : sim, cargando: b.real && b.cargando, fuente: b.real ? 'Visor' : 'Simulada',
    hora: dosDig(d.getHours()) + ':' + dosDig(d.getMinutes()),
    sesion: dosDig(ses / 3600) + ':' + dosDig((ses / 60) % 60) + ':' + dosDig(ses % 60),
    fps: Math.round(app.fps),
    consultas: app.uso.consultas, tokens: (app.uso.tokens / 1000).toFixed(1) + ' mil',
    musica: musica.modo === 'sonando' ? musica.titulo : '',
  };
}
function datosMusica() {
  const est = { buscando: 'Buscando…', sonando: musica.fuente === 'radio' ? 'Radio en vivo' : 'Reproduciendo', pausa: 'En pausa', bloqueado: 'Pellizque para escuchar', error: 'No sonó', parado: '' }[musica.modo] || '';
  return { estado: est + (musica.modo === 'sonando' || musica.modo === 'pausa' ? ', volumen ' + estado.volMusica : ''), titulo: musica.titulo, modo: musica.modo };
}
function datosDock() {
  const est = app.procesando ? 'Procesando' : app.oyendo ? 'Oyendo' : voz.ventanaHasta > performance.now() / 1000 ? 'Le escucho' : voz.micOk ? 'Diga «' + estado.nombre + '»' : 'Sin micrófono';
  return { nombre: estado.nombre, estado: est, colorEstado: app.oyendo || app.procesando ? H.COL.verde : H.COL.tenue, hud: estado.hud, musica: musica.modo === 'sonando' };
}

// ================================================================
//  FICHAS (lo que Jarvis le dice de cada objeto)
// ================================================================
const fichas = [];
class Ficha {
  constructor(o) {
    Object.assign(this, { modo: 'señalar', etiquetaLocal: '', scoreLocal: 0, etiquetaCuarto: '', dist: 0, mano: null, sinCamara: false }, o);
    this.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.ancla = o.ancla.clone();
    this.estado = 'escaneando'; this.datos = {}; this.vista = 'ficha'; this.pregunta = null; this.respuestas = {};
    this.nombreIA = estado.nombre; this.tCreada = app.t; this.t = 0; this.sucio = true; this.tDibujo = 0;
    this.minimizada = false; this.siguiendo = this.modo === 'tomar'; this.tSoltada = 0;
    this.tarjeta = new H.Tarjeta(this); this.tarjeta.alClic = (id) => accionFicha(this, id);
    this.etq = new H.Etiqueta(); this.etq.alClic = () => this.expandir(); this.etq.visible = false;
    this.linea = new THREE.Mesh(geoBarra, matLinea); this.linea.renderOrder = 9;
    this.punto = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), new THREE.MeshBasicMaterial({ color: 0x7ae6ff, toneMapped: false }));
    this.fx = new THREE.Group();
    this.fxCorchetes = new THREE.LineSegments(geoCorchetes, new THREE.LineBasicMaterial({ color: 0x7ae6ff, transparent: true, depthTest: false, toneMapped: false }));
    this.fxAro = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.5, 48), new THREE.MeshBasicMaterial({ color: 0x48b8ff, transparent: true, depthTest: false, toneMapped: false, side: THREE.DoubleSide }));
    this.fx.add(this.fxCorchetes, this.fxAro); this.fx.renderOrder = 26;
    this.pos = this.#destino().clone();
    this.tarjeta.grupo.position.copy(this.pos);
    this.tarjeta.grupo.scale.setScalar(0.05);
    scene.add(this.tarjeta.grupo, this.etq.grupo, this.linea, this.punto, this.fx);
    fichas.push(this);
    limitarAbiertas(this);
  }
  cargarMini(dataUrl) { const im = new Image(); im.onload = () => { this.sucio = true; }; im.src = dataUrl; this.imgMini = im; this.mini = dataUrl; }
  fallar(msg) { this.estado = 'error'; this.error = msg; this.sucio = true; }
  minimizar() { this.minimizada = true; this.tarjeta.visible = false; this.etq.visible = true; this.sucio = true; }
  expandir() { this.minimizada = false; this.tarjeta.visible = true; this.etq.visible = false; this.tarjeta.grupo.scale.setScalar(0.3); limitarAbiertas(this); audio.sonido('panel'); }
  cerrar() {
    scene.remove(this.tarjeta.grupo, this.etq.grupo, this.linea, this.punto, this.fx);
    this.tarjeta.liberar(); this.etq.liberar();
    const i = fichas.indexOf(this); if (i >= 0) fichas.splice(i, 1);
  }
  #destino() {
    const d = new THREE.Vector3();
    if (app.modo === '2d') {
      const { hw, hh } = vista2d(), T = this.tarjeta;
      const s = Math.min(escala2d(T, 1.3), (hw * 2 * 0.48) / T.ancho); // en ventanas angostas no tapa más de la mitad
      T.grupo.userData.esc2d = s;
      return d.set(hw - (T.ancho * s) / 2 - 0.02, -hh * 0.83 + T.alto * s * (T.altoVisible - 0.5), -0.9).applyQuaternion(cam.quaternion).add(cam.position); // su borde de abajo no se mueve
    }
    const haciaCabeza = _v1.copy(posCabeza).sub(this.ancla);
    const dist = haciaCabeza.length(); haciaCabeza.normalize();
    if (this.modo === 'tomar') {
      const lado = this.mano?.lado === 'left' ? -1 : 1;
      d.copy(this.ancla).addScaledVector(ARRIBA, 0.19).addScaledVector(derecha, 0.17 * lado).addScaledVector(haciaCabeza, 0.03);
      d.y = Math.max(d.y, posCabeza.y - 0.16);
      return d;
    }
    if (this.modo === 'archivo' || this.modo === 'voz') return d.copy(this.ancla);
    if (dist < 1.4) d.copy(this.ancla).addScaledVector(ARRIBA, 0.26).addScaledVector(derecha, 0.34).addScaledVector(haciaCabeza, 0.14);
    else d.copy(posCabeza).addScaledVector(haciaCabeza, -1.15).addScaledVector(derecha, 0.3).addScaledVector(ARRIBA, 0.08);
    // que no quede muy abajo: así no hay que agachar la cabeza para leerla
    d.y = Math.max(d.y, posCabeza.y - 0.1);
    return d;
  }
  tick(dt) {
    this.t += dt; this.tarjeta.t = this.t;
    // la ficha de un objeto en la mano sigue a la mano mientras lo sostiene
    if (this.siguiendo && this.mano?.activa) {
      if (this.mano.agarre) { this.ancla.lerp(this.mano.palma, 1 - Math.exp(-dt * 12)); this.tSoltada = 0; }
      else if ((this.tSoltada += dt) > 1.5) this.siguiendo = false;
    }
    const cargando = this.estado === 'escaneando' || this.estado === 'cargando';
    // efecto de escaneo en el objeto
    this.fx.visible = cargando && app.modo === 'xr';
    if (this.fx.visible) {
      const d = this.ancla.distanceTo(posCabeza), s = clamp(0.09 * d + 0.06, 0.08, 0.3) * (1 + 0.12 * Math.sin(this.t * 6));
      this.fx.position.copy(this.ancla); this.fx.lookAt(posCabeza);
      this.fxCorchetes.scale.setScalar(s); this.fxCorchetes.rotation.z = Math.sin(this.t * 1.5) * 0.25;
      const k = (this.t * 1.4) % 1; this.fxAro.scale.setScalar(s * (0.3 + k)); this.fxAro.material.opacity = 0.8 * (1 - k);
    }
    // posición y orientación de la tarjeta
    const dest = this.#destino();
    this.pos.lerp(dest, 1 - Math.exp(-dt * (this.siguiendo ? 14 : 6)));
    const g = this.tarjeta.grupo;
    g.position.copy(this.pos);
    if (app.modo === '2d') g.quaternion.copy(cam.quaternion);
    else { _q1.copy(g.quaternion); g.lookAt(posCabeza); g.quaternion.copy(_q1.slerp(g.quaternion, 1 - Math.exp(-dt * 8))); }
    const escObj = app.modo === '2d' ? (g.userData.esc2d || 1) : clamp(this.pos.distanceTo(posCabeza) * 0.95, 0.42, 1.35);
    g.scale.setScalar(THREE.MathUtils.lerp(g.scale.x, this.minimizada ? 0.01 : escObj, 1 - Math.exp(-dt * 10)));
    // línea guía de la tarjeta al objeto
    const ver = !this.minimizada && app.modo === 'xr';
    this.linea.visible = ver; this.punto.visible = app.modo === 'xr';
    this.punto.position.copy(this.ancla);
    if (ver) {
      let mejor = null, dmin = Infinity;
      const ax = this.tarjeta.ancho / 2, ay = this.tarjeta.alto / 2, yb = ay - this.tarjeta.alto * this.tarjeta.altoVisible; // borde de abajo del vidrio
      for (const [x, y] of [[-ax, yb], [ax, yb], [-ax, ay], [ax, ay], [0, yb]]) {
        const p = g.localToWorld(_v2.set(x, y, 0)); const dd = p.distanceTo(this.ancla);
        if (dd < dmin) { dmin = dd; mejor = p.clone(); }
      }
      barra(this.linea, this.ancla, mejor);
    }
    // etiqueta minimizada
    if (this.minimizada) {
      const e = this.etq;
      e.poner(this.datos.nombre || this.etiquetaLocal || 'Objeto', this.estado === 'listo' ? 'Toque para abrir' : this.estado === 'error' ? 'Error' : 'Analizando…');
      e.grupo.position.copy(this.ancla).addScaledVector(ARRIBA, 0.06);
      e.grupo.lookAt(posCabeza);
      e.grupo.scale.setScalar(clamp(this.ancla.distanceTo(posCabeza) * 0.8, 0.45, 2));
    }
    // redibujo (más seguido mientras carga)
    if (!this.minimizada && (this.sucio || (cargando && this.t - this.tDibujo > 0.1) || (this.vista === 'pregunta' && this.pregunta?.estado === 'cargando' && this.t - this.tDibujo > 0.15))) {
      this.sucio = false; this.tDibujo = this.t; this.tarjeta.redibujar();
    }
  }
}
function limitarAbiertas(nueva) {
  const abiertas = fichas.filter((f) => !f.minimizada && f !== nueva);
  while (abiertas.length >= 2) abiertas.shift().minimizar();
}
function cerrarTodo() { for (const f of [...fichas]) f.cerrar(); pResp.visible = false; pArchivo.visible = false; }

async function accionFicha(f, id) {
  if (id === 'cerrar') { f.cerrar(); return; }
  if (id === 'abrir') { f.expandir(); return; }
  if (id === 'ficha') { f.vista = 'ficha'; f.sucio = true; return; }
  if (id === 'modelo') { if (f.datos.modelo) mostrarModelo(f.datos.modelo, f); else subtitulo('sistema', f.estado === 'listo' ? 'Este análisis no trajo modelo 3D.' : 'El modelo 3D aún se está construyendo.'); return; }
  if (IA.PREGUNTAS[id]) preguntarFicha(f, id);
}

async function preguntarFicha(f, id) {
  const P = IA.PREGUNTAS[id];
  f.vista = 'pregunta';
  if (f.respuestas[id]) { f.pregunta = f.respuestas[id]; f.sucio = true; return; }
  if (!estado.clave) { frase('sinclave'); return; }
  if (!f.datos.nombre) { subtitulo('sistema', 'Espere a que termine el análisis.'); return; }
  const q = { id, titulo: P.titulo, respuesta: '', estado: 'cargando' };
  f.pregunta = q; f.respuestas[id] = q; f.sucio = true;
  app.uso.consultas++;
  try {
    const t = await IA.preguntarSobre({ clave: estado.clave, modelo: idModelo(), respaldo: idRespaldo(), onReintento: avisoReintento, img64: f.img64, ficha: f.datos, pregunta: P.texto, nombre: estado.nombre, onTexto: (x) => { q.respuesta = IA.leerRespuesta(x).respuesta; f.sucio = true; }, onUso: alUso });
    const r = IA.leerRespuesta(t);
    q.respuesta = r.respuesta; q.estado = 'listo'; f.sucio = true;
    voz.decir(r.voz || r.respuesta);
  } catch (e) {
    q.respuesta = e.message; q.estado = 'error'; delete f.respuestas[id]; f.sucio = true; audio.sonido('error'); decirError(e);
  }
}

function archivar(f) {
  if (!f.datos?.nombre) return;
  const d = f.datos;
  const it = { id: f.id, t: Date.now(), nombre: d.nombre, tipo: d.tipo, medidas: d.medidas, datos: d.datos, curioso: d.curioso, cuidado: d.cuidado, modelo: d.modelo, mini: f.mini || '' };
  estado.archivo.unshift(it);
  if (estado.archivo.length > 60) estado.archivo.length = 60;
  guardar();
  if (pArchivo.visible) pArchivo.redibujar();
}

function enFrente(dist = 0.85, lado = 0, alto = -0.05) {
  if (app.modo === '2d') return new THREE.Vector3(lado * 0.3, alto, -0.9).add(cam.position);
  return posCabeza.clone().addScaledVector(adelanteHoriz(), dist).addScaledVector(derecha, lado).addScaledVector(ARRIBA, alto);
}

function abrirDeArchivo(id) {
  const it = estado.archivo.find((a) => a.id === id);
  if (!it) return;
  pArchivo.visible = false;
  const f = new Ficha({ modo: 'archivo', ancla: enFrente(0.85, 0.1, 0) });
  f.datos = { nombre: it.nombre, tipo: it.tipo, medidas: it.medidas, datos: it.datos || [], curioso: it.curioso, cuidado: it.cuidado, modelo: it.modelo };
  f.estado = 'listo';
  if (it.mini) f.cargarMini(it.mini);
  if (it.modelo) mostrarModelo(it.modelo, f);
}

// ================================================================
//  ANÁLISIS
// ================================================================
function fueraDeVista(pr) { return !pr || pr.u < 0.02 || pr.u > 0.98 || pr.v < 0.02 || pr.v > 0.98; }

function analizarSenalado(o) {
  // ¿ya hay una ficha de ese mismo lugar? se reabre sin gastar tokens
  const previa = fichas.find((f) => f.modo === 'señalar' && f.estado !== 'error' && f.ancla.distanceTo(o.punto) < 0.18 && app.t - f.tCreada < 600);
  if (previa) { previa.expandir(); previa.sucio = true; audio.sonido('fijar'); return previa; }
  const pr = o.uv || (camara.ok ? camara.proyectar(o.punto, cabeza) : null);
  if (camara.ok && fueraDeVista(pr)) { frase('nover'); subtitulo('sistema', 'Gire la cabeza hacia el objeto.'); return null; }
  audio.sonido('fijar');
  const f = new Ficha({ modo: 'señalar', ancla: o.punto, mano: o.mano || null, etiquetaLocal: o.det?.es || '', scoreLocal: o.det?.score || 0, etiquetaCuarto: o.item?.etiqueta || '', dist: o.dist || 0, sinCamara: !camara.ok });
  const cu = o.det ? o.det.x + o.det.w / 2 : pr?.u, cv = o.det ? o.det.y + o.det.h / 2 : pr?.v;
  const cap = camara.ok ? camara.capturar(cu, cv) : null;
  const medida = o.det && pr ? camara.medida(o.det, pr.z) : o.item ? 'según el mapa del cuarto: ' + cuarto.medidas(o.item) : '';
  correrAnalisis(f, cap, { modo: 'señalar', medida });
  return f;
}

function analizarTomado(h, det, pr) {
  if (det) {
    const previa = fichas.find((f) => f.modo === 'tomar' && f.etiquetaLocal === det.es && f.estado === 'listo' && app.t - f.tCreada < 120);
    if (previa) { previa.mano = h; previa.ancla.copy(h.palma); previa.siguiendo = true; previa.expandir(); return previa; }
  }
  if (camara.ok && fueraDeVista(pr)) { frase('nover'); subtitulo('sistema', 'Acerque el objeto a su vista.'); return null; }
  audio.sonido('fijar');
  const f = new Ficha({ modo: 'tomar', ancla: h.palma, mano: h, etiquetaLocal: det?.es || '', scoreLocal: det?.score || 0, dist: posCabeza.distanceTo(h.palma), sinCamara: !camara.ok });
  const cap = camara.ok ? camara.capturar(pr.u, pr.v, { radio: 0.09 }) : null;
  correrAnalisis(f, cap, { modo: 'tomar', mano: h.lado, medida: det && pr ? camara.medida(det, pr.z) : '' });
  return f;
}

async function correrAnalisis(f, cap, extra) {
  if (cap) { f.img64 = cap.img64; f.cargarMini(cap.mini); }
  if (!estado.clave) {
    f.datos = { nombre: f.etiquetaLocal || f.etiquetaCuarto || 'Objeto', tipo: 'Detección local (sin IA)' };
    f.fallar('Falta su clave de Claude Console: póngala en la portada para el análisis completo.');
    frase('sinclave');
    return;
  }
  f.estado = 'cargando'; f.sucio = true;
  audio.sonido('escaneo');
  frase(['an1', 'an2', 'an3'][app.kClip++ % 3]);
  app.uso.consultas++;
  let texto;
  try {
    texto = await IA.analizar({
      clave: estado.clave, modelo: idModelo(), respaldo: idRespaldo(), onReintento: avisoReintento, nombre: estado.nombre, img64: cap?.img64, modo: extra.modo, mano: extra.mano,
      etiquetaLocal: f.etiquetaLocal, etiquetaCuarto: f.etiquetaCuarto, dist: f.dist, medida: extra.medida,
      onTexto: (t) => { try { f.datos = IA.leerFicha(t); f.sucio = true; } catch (e) { /* llega a medias */ } }, onUso: alUso,
    });
    f.datos = IA.leerFicha(texto, true);
    if (!f.datos.nombre) throw new IA.ErrorIA('La respuesta de Claude llegó vacía. Intente otra vez.', 'incompleta');
  } catch (e) {
    f.fallar(e.message); audio.sonido('error');
    decirError(e);
    return;
  }
  // Claude ya respondió bien: de aquí en adelante, si algo falla es del visor y la ficha se queda lista
  f.estado = 'listo'; f.sucio = true; app.errorIA = false; app.ultimoError = null;
  audio.sonido('listo');
  enVisor(() => voz.decir(f.datos.voz || f.datos.nombre));
  if (f.datos.modelo) enVisor(() => mostrarModelo(f.datos.modelo, f), 'No pude armar el modelo 3D');
  if (f.modo === 'encuadre') enVisor(() => ajustarSeguimiento(f), 'No pude ajustar el recuadro');
  enVisor(() => archivar(f), 'No pude guardar en el archivo');
  app.ultimaFicha = f;
}

function analizarPorVoz() {
  if (app.modo === 'portada') { frase('entrar'); return; }
  if (app.modo === '2d') { const det = camara.buscar(0.5, 0.5); analizarSenalado({ punto: enFrente(), dist: 1, uv: { u: 0.5, v: 0.5, z: 1 }, det }); return; }
  const hA = manos.find((h) => h.activa && h.agarre);
  if (hA) { const pr = camara.ok ? camara.proyectar(hA.palma, cabeza) : null; analizarTomado(hA, pr ? camara.buscar(pr.u, pr.v, { sinPersonas: true, margen: 0.06 }) : null, pr); return; }
  const hR = manos.find((h) => h.activa && !h.cercaDe && h.objetivo && (h.objetivo.tipo === 'mundo' || h.objetivo.tipo === 'aire'));
  if (hR) { const o = hR.objetivo; analizarSenalado({ punto: o.punto, dist: o.dist, item: o.item, det: o.det, uv: o.uv, mano: hR }); return; }
  const w = cuarto.lanzar(posCabeza, adelante, 6);
  const punto = w ? w.punto : posCabeza.clone().addScaledVector(adelante, 1.2);
  const pr = camara.ok ? camara.proyectar(punto, cabeza) : null;
  analizarSenalado({ punto, dist: w ? w.dist : 1.2, item: w?.item, det: pr ? camara.buscar(pr.u, pr.v) : null, uv: pr });
}

// ================================================================
//  MODELO 3D (se agarra, gira y escala con las manos)
// ================================================================
let modelo = null;
function mostrarModelo(spec, ficha) {
  quitarModelo();
  let g;
  try { g = IA.construirModelo(spec); } catch (e) { subtitulo('sistema', 'No pude armar el modelo 3D.'); return; }
  const r = g.userData.radio;
  const escAjuste = clamp(0.11 / r, 0.02, 8);
  const m = { grupo: g, spec, ficha, r, esc: 0.001, escObj: escAjuste, escAjuste, girando: true, holo: false, agarres: [], dos: null, t: 0, tDibujo: 0, ultimoTexto: '' };
  m.controles = new H.ControlesModelo(() => datosModelo());
  m.controles.alClic = (id) => accionModelo(id);
  g.position.copy(app.modo === '2d' ? new THREE.Vector3(-vista2d().hw * 0.42, 0.02, -0.9).add(cam.position) : posCabeza.clone().addScaledVector(adelanteHoriz(), 0.52).addScaledVector(ARRIBA, -0.07).addScaledVector(derecha, -0.14));
  g.scale.setScalar(0.001);
  IA.modoModelo(g, 'holo'); // aparece como holograma y se «materializa»
  scene.add(g, m.controles.grupo);
  modelo = m;
  m.controles.redibujar();
  audio.sonido('panel');
}
function quitarModelo() {
  if (!modelo) return;
  for (const h of manos) if (h.agarrando) h.agarrando = null;
  scene.remove(modelo.grupo, modelo.controles.grupo);
  IA.liberarModelo(modelo.grupo);
  modelo.controles.liberar();
  modelo = null;
}
function escalaTexto(e) {
  if (Math.abs(e - 1) < 0.03) return 'Tamaño real';
  return e < 1 ? 'Escala 1:' + (1 / e).toFixed(e > 0.2 ? 1 : 0) : 'Escala ' + e.toFixed(1) + ':1';
}
function datosModelo() {
  const m = modelo; if (!m) return { titulo: '', sub: '' };
  const dim = m.spec.dim && m.spec.dim.length === 3 ? m.spec.dim.map((v) => (v < 10 ? v.toFixed(1) : Math.round(v))).join(' × ') + ' cm' : '';
  return { titulo: m.ficha?.datos?.nombre || 'Modelo 3D', sub: [dim, escalaTexto(m.esc)].filter(Boolean).join(' · '), esReal: Math.abs(m.esc - 1) < 0.03, holo: m.holo, girando: m.girando };
}
function accionModelo(id) {
  const m = modelo; if (!m) return;
  if (id === 'real') {
    m.escObj = 1; m.dos = null;
    if (app.modo === 'xr' && m.r > 0.2) m.grupo.position.copy(posCabeza).addScaledVector(adelanteHoriz(), 0.55 + m.r).addScaledVector(ARRIBA, -0.25);
  } else if (id === 'ajustar') {
    m.escObj = m.escAjuste;
    if (app.modo === 'xr') m.grupo.position.copy(posCabeza).addScaledVector(adelanteHoriz(), 0.52).addScaledVector(ARRIBA, -0.07);
  } else if (id === 'holo') { m.holo = !m.holo; IA.modoModelo(m.grupo, m.holo ? 'holo' : 'color'); }
  else if (id === 'girar') m.girando = !m.girando;
  else if (id === 'cerrar') { quitarModelo(); return; }
  m.controles.redibujar();
}
function anclaMano(h) {
  return h.agarrando.tipo === 'cerca' ? h.puntoPellizco : _v2.copy(h.rayoOrigen).addScaledVector(h.rayoDir, h.agarrando.dist);
}
function agarrarModelo(h, tipo, dist, sinSonido) {
  if (!modelo) return;
  h.agarrando = { tipo, dist: dist || 0 };
  const a = anclaMano(h).clone();
  const inv = h.quatMuneca.clone().invert();
  h.agarrando.offPos = modelo.grupo.position.clone().sub(a).applyQuaternion(inv);
  h.agarrando.offRot = inv.multiply(modelo.grupo.quaternion);
  if (!modelo.agarres.includes(h)) modelo.agarres.push(h);
  modelo.girando = false; modelo.dos = null;
  if (!sinSonido) audio.sonido('agarre');
  modelo.controles.redibujar();
}
function soltarModelo(h) {
  if (!h.agarrando) return;
  h.agarrando = null;
  if (modelo) {
    modelo.agarres = modelo.agarres.filter((x) => x !== h);
    modelo.dos = null;
    if (modelo.agarres.length === 1) { const o = modelo.agarres[0]; agarrarModelo(o, o.agarrando.tipo, o.agarrando.dist, true); }
  }
  audio.sonido('soltar');
}
function actualizarModelo(dt) {
  const m = modelo; if (!m) return;
  m.t += dt;
  if (m.t > 0.9 && m.t - dt <= 0.9 && !m.holo) IA.modoModelo(m.grupo, 'color');
  const g = m.grupo;
  if (m.agarres.length === 1) {
    const h = m.agarres[0];
    const a = anclaMano(h);
    const pos = _v1.copy(h.agarrando.offPos).applyQuaternion(h.quatMuneca).add(a);
    g.position.lerp(pos, 0.6);
    _q1.copy(h.quatMuneca).multiply(h.agarrando.offRot);
    g.quaternion.slerp(_q1, 0.6);
  } else if (m.agarres.length === 2) {
    const [a, b] = m.agarres;
    const p1 = anclaMano(a).clone(), p2 = anclaMano(b).clone();
    const v = p2.clone().sub(p1), d = Math.max(0.01, v.length()), mid = p1.clone().add(p2).multiplyScalar(0.5);
    if (!m.dos) m.dos = { v0: v.clone().normalize(), d0: d, esc0: m.esc, q0: g.quaternion.clone(), off: g.position.clone().sub(mid) };
    const qd = new THREE.Quaternion().setFromUnitVectors(m.dos.v0, v.clone().normalize());
    const s = d / m.dos.d0;
    m.escObj = clamp(m.dos.esc0 * s, 0.02, 12); m.esc = m.escObj;
    g.quaternion.copy(qd).multiply(m.dos.q0);
    g.position.copy(m.dos.off).applyQuaternion(qd).multiplyScalar(s).add(mid);
  } else if (m.girando) g.rotateOnWorldAxis(ARRIBA, dt * 0.55);
  if (m.agarres.length < 2) m.esc = THREE.MathUtils.lerp(m.esc, m.escObj, 1 - Math.exp(-dt * 7));
  g.scale.setScalar(Math.max(0.001, m.esc));
  // controles debajo del modelo, mirando al usuario
  const c = m.controles.grupo;
  c.position.copy(g.position).addScaledVector(ARRIBA, -(m.r * m.esc + 0.075));
  if (app.modo === '2d') { c.quaternion.copy(cam.quaternion); c.scale.setScalar(escala2d(m.controles, 1.3, c.position.distanceTo(cam.position))); }
  else { c.lookAt(posCabeza); c.scale.setScalar(clamp(c.position.distanceTo(posCabeza) * 1.3, 0.55, 1.6)); }
  const txt = JSON.stringify(datosModelo());
  if (txt !== m.ultimoTexto && m.t - m.tDibujo > 0.2) { m.ultimoTexto = txt; m.tDibujo = m.t; m.controles.redibujar(); }
}

// ================================================================
//  MANOS: rayos, botones con el dedo, pellizco, agarre
// ================================================================
function panelesInteractivos() {
  const L = [];
  const add = (p) => { if (p && p.interactivo && p.visible && p.grupo.parent && esVisible(p.grupo)) L.push(p.mesh); };
  for (const f of fichas) { if (!f.minimizada) add(f.tarjeta); else add(f.etq); }
  add(dock); add(pArchivo); add(pCalib); add(pMusica); add(pResp); add(pSeg);
  if (modelo) add(modelo.controles);
  return L;
}
function esVisible(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

function buscarPoke(h, mallas) {
  let mejor = null;
  for (const m of mallas) {
    const p = m.userData.panel;
    const loc = m.worldToLocal(_v1.copy(h.indice));
    if (Math.abs(loc.x) > p.ancho / 2 + 0.02 || Math.abs(loc.y) > p.alto / 2 + 0.02) continue;
    if (loc.y < p.alto / 2 - p.alto * p.altoVisible - 0.02) continue; // la parte sin vidrio no se toca
    if (loc.z < -0.04 || loc.z > 0.1) continue;
    if (!mejor || Math.abs(loc.z) < Math.abs(mejor.z)) mejor = { panel: p, malla: m, z: loc.z, x: loc.x, y: loc.y, boton: p.botonEnLocal(loc.x, loc.y) };
  }
  return mejor;
}

function objetivoRayo(h, mallas) {
  rc.set(h.rayoOrigen, h.rayoDir); rc.far = 10;
  let mejor = null;
  const hits = mallas.length ? rc.intersectObjects(mallas, false) : [];
  if (hits.length) { const x = hits[0]; const p = x.object.userData.panel; mejor = { tipo: 'panel', panel: p, boton: x.uv ? p.botonEnUV(x.uv) : null, punto: x.point, dist: x.distance }; }
  if (modelo) {
    const c = modelo.grupo.position, r = modelo.r * modelo.esc + 0.02;
    const t = _v1.copy(c).sub(h.rayoOrigen).dot(h.rayoDir);
    if (t > 0) {
      const dd = _v2.copy(h.rayoOrigen).addScaledVector(h.rayoDir, t).distanceTo(c);
      if (dd < r && (!mejor || t < mejor.dist)) mejor = { tipo: 'modelo', punto: _v2.clone(), dist: t };
    }
  }
  if (!mejor) {
    const w = cuarto.lanzar(h.rayoOrigen, h.rayoDir, 8);
    // el primer objeto detectado que cruza el rayo: la mira se queda sobre él, aunque esté más cerca que la pared
    const r = buscarEnRayo(h, w ? w.dist + 0.08 : 3);
    if (r && (!w || r.t < w.dist - 0.03)) {
      mejor = { tipo: 'aire', punto: h.rayoOrigen.clone().addScaledVector(h.rayoDir, r.t), dist: r.t, uv: r.uv, det: r.det };
    } else {
      mejor = w ? { tipo: 'mundo', ...w } : { tipo: 'aire', punto: h.rayoOrigen.clone().addScaledVector(h.rayoDir, AIRE), dist: AIRE };
      const pr = camara.ok ? camara.proyectar(mejor.punto, cabeza) : null;
      mejor.uv = pr;
      mejor.det = r?.det || (pr && !fueraDeVista(pr) ? camara.buscar(pr.u, pr.v, { sinPersonas: true }) : null);
    }
  }
  return mejor;
}

// Recorre el rayo (de 20 cm a «maxT») viendo dónde cae cada punto en la cámara. De los objetos que cruza,
// se queda con el que el rayo atraviesa más por el centro, prefiriendo cosas chicas a superficies grandes
// (la mesa no le gana al vaso que está encima). Las manos (detectadas como «persona») no cuentan.
const AIRE = 0.75; // sin nada detectado ni mapa, la mira queda a esta distancia
const SUPERFICIES = new Set(['dining table', 'bed', 'couch', 'bench']);
function dentroDe(d, u, v, m = 0.012) { return u >= d.x - m && u <= d.x + d.w + m && v >= d.y - m && v <= d.y + d.h + m; }
function buscarEnRayo(h, maxT) {
  if (!camara.ok || !camara.det.length || performance.now() - camara.tDet > 1500) return null;
  const T0 = 0.2, N = 36, tope = Math.max(maxT, 0.3);
  const en = (t) => camara.proyectar(_v3.copy(h.rayoOrigen).addScaledVector(h.rayoDir, t), cabeza);
  const dnDe = (d, pr) => Math.hypot((pr.u - d.x - d.w / 2) / (d.w / 2 + 0.012), (pr.v - d.y - d.h / 2) / (d.h / 2 + 0.012));
  const ts = [], cand = new Map();
  for (let k = 0; k <= N; k++) {
    const t = T0 * Math.pow(tope / T0, k / N);
    const pr = en(t);
    if (!pr || pr.z < 0.1 || fueraDeVista(pr)) continue;
    const i = ts.push(t) - 1;
    for (const d of camara.det) {
      if (d.nombre === 'person' || !dentroDe(d, pr.u, pr.v)) continue;
      const dn = dnDe(d, pr), c = cand.get(d);
      if (!c) cand.set(d, { iEntra: i, iMin: i, dn, uv: pr });
      else if (dn < c.dn) { c.dn = dn; c.iMin = i; c.uv = pr; }
    }
  }
  let mejor = null, costo = Infinity;
  for (const [d, c] of cand) {
    const k = c.dn + 1.6 * Math.sqrt(d.w * d.h) + (SUPERFICIES.has(d.nombre) ? 0.6 : 0) - 0.3 * d.score;
    if (k < costo) { costo = k; mejor = [d, c]; }
  }
  if (!mejor) return null;
  const [d, c] = mejor;
  // profundidad: donde el rayo pasa más cerca del centro del objeto (ahí suele estar de verdad);
  // si sigue acercándose hasta el final (apunta casi en línea con la vista), un poco después de entrar
  let t, uv = c.uv;
  if (c.iMin === ts.length - 1) t = Math.min(ts[c.iEntra] + 0.5, 1.5);
  else {
    let a = ts[Math.max(c.iEntra, c.iMin - 1)], b = ts[Math.min(ts.length - 1, c.iMin + 1)];
    for (let j = 0; j < 6; j++) {
      const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3, p1 = en(m1), p2 = en(m2);
      if (!p1 || !p2) break;
      if (dnDe(d, p1) < dnDe(d, p2)) b = m2; else a = m1;
    }
    t = (a + b) / 2;
  }
  t = Math.max(ts[c.iEntra], Math.min(t, tope));
  uv = en(t) || uv;
  return { det: d, t, uv };
}

const hoverPrevio = new Map();
// ================================================================
//  ENCUADRE CON LAS DOS MANOS Y SEGUIMIENTO DEL OBJETO
// ================================================================
// Pellizca con las dos manos juntas y sepáralas: se abre un recuadro con las esquinas en tus dedos.
// Al soltar, la foto es solo lo de adentro (así Claude ve exactamente lo que elegiste) y el recuadro
// se queda siguiendo al objeto; se pausa o se quita con su panel.
const geoBarraGruesa = new THREE.CylinderGeometry(0.0026, 0.0026, 1, 6, 1, true).translate(0, 0.5, 0);
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _qe = new THREE.Quaternion();
function barraG(m, a, b, k = 1) {
  m.position.copy(a);
  _e1.copy(b).sub(a);
  const L = _e1.length();
  m.scale.set(k, Math.max(L, 0.0001), k);
  m.quaternion.setFromUnitVectors(ARRIBA, _e1.normalize());
}
function crearRecuadro(color) {
  const grupo = new THREE.Group(); grupo.visible = false;
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, toneMapped: false });
  const relleno = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  const bordes = [0, 1, 2, 3].map(() => new THREE.Mesh(geoBarra, mat));
  const esquinas = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Mesh(geoBarraGruesa, mat));
  for (const m of [relleno, ...bordes, ...esquinas]) { m.renderOrder = 27; grupo.add(m); }
  scene.add(grupo);
  return {
    grupo, mat, relleno,
    // c: esquinas en el mundo (arriba-izq, arriba-der, abajo-der, abajo-izq)
    poner(c, k = 1) {
      for (let i = 0; i < 4; i++) barraG(bordes[i], c[i], c[(i + 1) % 4], k);
      for (let i = 0; i < 4; i++) {
        const p = c[i];
        for (const [j, vec] of [[0, c[(i + 1) % 4]], [1, c[(i + 3) % 4]]]) {
          const L = Math.min(0.05 * k, p.distanceTo(vec) * 0.22);
          barraG(esquinas[i * 2 + j], p, _e2.copy(vec).sub(p).setLength(L).add(p), k);
        }
      }
      relleno.position.copy(c[0]).add(c[2]).multiplyScalar(0.5);
      relleno.scale.set(c[0].distanceTo(c[1]), c[1].distanceTo(c[2]), 1);
      relleno.quaternion.copy(quatCabeza);
      grupo.visible = true;
    },
  };
}
const recEnc = crearRecuadro(0x7ae6ff);
const etqEnc = new H.Etiqueta(); etqEnc.interactivo = false; etqEnc.visible = false; scene.add(etqEnc.grupo);
const enc = { activo: false, r: null };

// recuadro en «tangentes» de la vista (x, y divididos entre la profundidad) a partir de los dos pellizcos
function rectDeManos(a, b) {
  _qe.copy(quatCabeza).invert();
  const la = _e1.copy(a.puntoPellizco).sub(posCabeza).applyQuaternion(_qe), za = Math.max(0.12, -la.z), xa = la.x / za, ya = la.y / za;
  const lb = _e2.copy(b.puntoPellizco).sub(posCabeza).applyQuaternion(_qe), zb = Math.max(0.12, -lb.z), xb = lb.x / zb, yb = lb.y / zb;
  return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: Math.min(ya, yb), y1: Math.max(ya, yb), d: (za + zb) / 2 };
}
const enVista = (x, y, d) => new THREE.Vector3(x * d, y * d, -d).applyQuaternion(quatCabeza).add(posCabeza);
function cancelarEncuadre() { enc.activo = false; recEnc.grupo.visible = false; etqEnc.visible = false; }

// devuelve true mientras el encuadre está activo (o justo se terminó en este cuadro)
function actualizarEncuadre() {
  const a = manos.find((m) => m.lado === 'left'), b = manos.find((m) => m.lado === 'right');
  if (!a || !b) return false;
  if (!enc.activo) {
    // empieza: las dos manos pellizcan casi al mismo tiempo, juntas y no sobre un panel ni el modelo
    if (!(a.activa && b.activa && a.pellizco && b.pellizco && a.pendiente && b.pendiente && !a.agarrando && !b.agarrando)) return false;
    if (Math.abs(a.pendiente.t - b.pendiente.t) > 0.8 || a.puntoPellizco.distanceTo(b.puntoPellizco) > 0.18 || app.calibrando) return false;
    enc.activo = true; a.pendiente = b.pendiente = null;
    audio.sonido('fijar');
  }
  // termina al soltar cualquiera de las dos
  if (!a.activa || !b.activa || !a.pellizco || !b.pellizco) {
    const r = enc.r; cancelarEncuadre();
    a.pendiente = b.pendiente = null;
    if (r) terminarEncuadre(r);
    return true;
  }
  const r = (enc.r = rectDeManos(a, b));
  const c = [enVista(r.x0, r.y1, r.d), enVista(r.x1, r.y1, r.d), enVista(r.x1, r.y0, r.d), enVista(r.x0, r.y0, r.d)];
  const chico = r.x1 - r.x0 < 0.07 || r.y1 - r.y0 < 0.07;
  recEnc.mat.color.set(chico ? 0xffbb52 : 0x7ae6ff);
  recEnc.poner(c, 1);
  const arriba = c[0].clone().lerp(c[1], 0.5);
  etqEnc.poner('Encuadre', chico ? 'Separe más las manos' : 'Suelte para analizar');
  etqEnc.grupo.position.copy(arriba).addScaledVector(_e1.set(0, 1, 0).applyQuaternion(quatCabeza), 0.03);
  etqEnc.grupo.quaternion.copy(quatCabeza);
  etqEnc.grupo.scale.setScalar(clamp(r.d * 0.9, 0.3, 0.8));
  etqEnc.visible = true;
  return true;
}

function terminarEncuadre(r) {
  if (r.x1 - r.x0 < 0.07 || r.y1 - r.y0 < 0.07) { audio.sonido('error'); subtitulo('sistema', 'Encuadre muy chico: separe más las manos.', 3); return; }
  if (!camara.ok) { subtitulo('sistema', 'Sin cámara no puedo tomar la foto.', 4); return; }
  // lo que se ve a través del recuadro, a la distancia del objeto (el mapa del cuarto la da; si no, 1.2 m)
  const dirCentro = new THREE.Vector3((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, -1).normalize().applyQuaternion(quatCabeza);
  const golpe = cuarto.lanzar(posCabeza, dirCentro, 6);
  const D = golpe ? clamp(golpe.dist, 0.3, 4) : 1.2;
  const uvs = [[r.x0, r.y1], [r.x1, r.y1], [r.x1, r.y0], [r.x0, r.y0]].map(([x, y]) =>
    camara.proyectar(posCabeza.clone().addScaledVector(new THREE.Vector3(x, y, -1).normalize().applyQuaternion(quatCabeza), D), cabeza));
  if (uvs.some((p) => !p)) { frase('nover'); return; }
  let u0 = Math.min(...uvs.map((p) => p.u)), u1 = Math.max(...uvs.map((p) => p.u)), v0 = Math.min(...uvs.map((p) => p.v)), v1 = Math.max(...uvs.map((p) => p.v));
  const mu = (u1 - u0) * 0.04, mv = (v1 - v0) * 0.04;
  u0 = clamp(u0 - mu, 0, 1); u1 = clamp(u1 + mu, 0, 1); v0 = clamp(v0 - mv, 0, 1); v1 = clamp(v1 + mv, 0, 1);
  if (u1 - u0 < 0.03 || v1 - v0 < 0.03) { frase('nover'); subtitulo('sistema', 'El recuadro quedó fuera de la cámara.', 4); return; }
  analizarEncuadre({ u0, v0, u1, v1 }, D, posCabeza.clone().addScaledVector(dirCentro, D));
}

// la detección local que más llena el recuadro (solo como pista para Claude)
function detEnRecuadro(r) {
  let mejor = null, mx = 0;
  for (const d of camara.det) {
    if (d.nombre === 'person') continue;
    const w = Math.max(0, Math.min(d.x + d.w, r.u1) - Math.max(d.x, r.u0)), h = Math.max(0, Math.min(d.y + d.h, r.v1) - Math.max(d.y, r.v0));
    const k = (w * h) / Math.max(1e-6, (r.u1 - r.u0) * (r.v1 - r.v0));
    if (k > mx && k > 0.15) { mx = k; mejor = d; }
  }
  return mejor;
}

function analizarEncuadre(r, D, centro) {
  app.tUltimoAnalisis = app.t;
  audio.sonido('fijar');
  const det = detEnRecuadro(r);
  const f = new Ficha({ modo: 'encuadre', ancla: centro, etiquetaLocal: det?.es || '', scoreLocal: det?.score || 0, dist: D, sinCamara: !camara.ok });
  const cap = camara.capturarRecorte(r.u0, r.v0, r.u1, r.v1);
  iniciarSeguimiento({ x: r.u0, y: r.v0, w: r.u1 - r.u0, h: r.v1 - r.v0 }, D, f);
  correrAnalisis(f, cap, { modo: 'encuadre', medida: '' });
  return f;
}

// ---------- seguimiento (gratis, en el visor) ----------
// en el visor el recuadro vive en el cuarto (mundo, ancho y alto en metros): si giras la cabeza se queda sobre el objeto,
// y cada búsqueda empieza donde el giro de la cabeza dice que debe estar el objeto en la imagen
const seg = { activo: false, pausado: false, perdido: false, fuera: false, caja: null, D: 1.2, Dobj: 1.2, ficha: null, nombre: '', tOk: 0, tPedido: 0, ocupado: false, id: 0, worker: null,
  mundo: new THREE.Vector3(), ancho: 0.1, alto: 0.1, cabPedido: new THREE.Matrix4() };
const _sR = new THREE.Vector3(), _sU = new THREE.Vector3(), esqSeg = [0, 1, 2, 3].map(() => new THREE.Vector3());
const recSeg = crearRecuadro(0x5cf2b6);
const pSeg = new H.PanelSeguimiento(() => ({
  estado: seg.pausado ? 'pausa' : seg.perdido ? 'perdido' : seg.ficha && (seg.ficha.estado === 'escaneando' || seg.ficha.estado === 'cargando') ? 'analizando' : 'siguiendo',
  nombre: seg.ficha?.datos?.nombre || seg.nombre || seg.ficha?.etiquetaLocal || 'Objeto encuadrado',
}));
pSeg.alClic = (id) => { if (id === 'seguir') pausarSeguimiento(!seg.pausado); else if (id === 'quitar') quitarSeguimiento(); };
scene.add(pSeg.grupo); pSeg.visible = false;

function iniciarSeguimiento(caja, D, f) {
  if (!seg.worker) {
    try { seg.worker = new Worker(new URL('../workers/seguidor.js?v=9', import.meta.url)); } catch (e) { return; }
    seg.worker.onmessage = alSeguidor;
    seg.worker.onerror = () => { seg.ocupado = false; };
  }
  Object.assign(seg, { activo: true, pausado: false, perdido: false, fuera: false, caja: { ...caja }, D, Dobj: D, ficha: f, nombre: f?.etiquetaLocal || '', tOk: app.t, ocupado: true, id: seg.id + 1 });
  anclarSeguimiento(caja, cabeza, 1);
  const id = seg.id;
  camara.cuadroChico().then((bmp) => {
    if (bmp && seg.activo && seg.id === id) seg.worker.postMessage({ tipo: 'iniciar', bitmap: bmp, caja: seg.caja, id }, [bmp]);
    else { bmp?.close?.(); seg.ocupado = false; }
  }).catch(() => { seg.ocupado = false; });
  pSeg.redibujar();
}
// recuadro de la imagen -> centro y tamaño en el cuarto (con la pose de la cabeza de cuando se tomó el cuadro)
function anclarSeguimiento(caja, cab, k) {
  // seg.D es la distancia al objeto (no la profundidad de frente): así no se recorre al girar la cabeza
  const { origen, dir } = camara.rayo(caja.x + caja.w / 2, caja.y + caja.h / 2, cab);
  const nuevo = origen.addScaledVector(dir, seg.D);
  const z = camara.proyectar(nuevo, cab)?.z || seg.D;
  const ancho = (caja.w / camara.fx()) * z, alto = (caja.h / camara.fy()) * z;
  if (k >= 1) { seg.mundo.copy(nuevo); seg.ancho = ancho; seg.alto = alto; return; }
  seg.mundo.lerp(nuevo, k); seg.ancho += (ancho - seg.ancho) * k; seg.alto += (alto - seg.alto) * k;
}
function alSeguidor(e) {
  const m = e.data;
  seg.ocupado = false;
  if (m.tipo !== 'caja' || !seg.activo || m.id !== seg.id) return;
  if (m.ok) {
    const c = seg.caja, n = m.caja, k = 0.65;
    seg.caja = { x: c.x + (n.x - c.x) * k, y: c.y + (n.y - c.y) * k, w: c.w + (n.w - c.w) * k, h: c.h + (n.h - c.h) * k };
    if (app.modo === 'xr' && m.tipo === 'caja' && m.pedido !== 'iniciar') anclarSeguimiento(n, seg.cabPedido, 0.7);
    seg.tOk = app.t;
    if (seg.perdido) { seg.perdido = false; pSeg.redibujar(); }
  } else if (!seg.perdido && app.t - seg.tOk > 1.2) { seg.perdido = true; pSeg.redibujar(); audio.sonido('error'); }
}
function pausarSeguimiento(p) { if (!seg.activo) return; seg.pausado = p; if (!p) seg.tOk = app.t; pSeg.redibujar(); }
function quitarSeguimiento(callado = false) {
  if (!seg.activo) return;
  seg.activo = false; seg.ficha = null; seg.id++; seg.ocupado = false;
  recSeg.grupo.visible = false; pSeg.visible = false;
  if (!callado) frase('hecho');
}
// cuando Claude dice dónde está el objeto dentro de la foto (CAJA) y cuánto mide, el recuadro
// se ajusta al objeto (se sigue mejor) y se calcula a qué distancia está de verdad
function ajustarSeguimiento(f) {
  if (!seg.activo || seg.ficha !== f) return;
  seg.nombre = f.datos.nombre || seg.nombre; pSeg.redibujar();
  const caja = f.datos.caja; if (!caja) return;
  const s = seg.caja, [a, b, c, d] = caja;
  const nueva = { x: s.x + a * s.w, y: s.y + b * s.h, w: (c - a) * s.w, h: (d - b) * s.h };
  if (nueva.w < 0.012 || nueva.h < 0.012) return;
  const m = (String(f.datos.medidas || '').match(/\d+(?:[.,]\d+)?/g) || []).slice(0, 3).map((x) => parseFloat(x.replace(',', '.')));
  let D = seg.D;
  if (m.length >= 2 && m.every((x) => x > 0)) {
    const dAlto = (m[0] / 100) * camara.fy() / nueva.h, dAncho = (Math.max(m[1], m[2] || 0) / 100) * camara.fx() / nueva.w;
    const est = Math.sqrt(dAlto * dAncho);
    if (isFinite(est) && est > 0) D = clamp(est, 0.25, 5);
  }
  iniciarSeguimiento(nueva, seg.D, f);
  seg.Dobj = D;
}
function tickSeguimiento(dt) {
  if (!seg.activo || app.modo === 'portada') { recSeg.grupo.visible = false; pSeg.visible = false; return; }
  const xr = app.modo === 'xr';
  // dónde debe estar el objeto en la imagen según el giro de la cabeza (en el visor)
  let pred = null;
  if (xr) {
    const p = camara.proyectar(seg.mundo, cabeza);
    const dentro = !!p && p.u > 0.01 && p.u < 0.99 && p.v > 0.01 && p.v < 0.99;
    if (dentro) { seg.fuera = false; pred = { x: p.u, y: p.v }; }
    else {
      seg.fuera = true;
      if (!seg.perdido && app.t - seg.tOk > 1.2) { seg.perdido = true; pSeg.redibujar(); }
    }
  }
  // un cuadro nuevo ~10 veces por segundo (si el objeto quedó fuera de la cámara, se espera a que vuelva)
  if (!seg.pausado && !seg.ocupado && !seg.fuera && camara.ok && app.t - seg.tPedido > 0.09) {
    seg.ocupado = true; seg.tPedido = app.t;
    const id = seg.id, cab = cabeza.clone();
    camara.cuadroChico().then((bmp) => {
      if (bmp && seg.activo && seg.id === id) { seg.cabPedido.copy(cab); seg.worker.postMessage({ tipo: 'seguir', bitmap: bmp, id, centro: pred }, [bmp]); }
      else { bmp?.close?.(); seg.ocupado = false; }
    }).catch(() => { seg.ocupado = false; });
  }
  // la distancia se ajusta suave (cuando Claude da las medidas) y el recuadro se recorre sobre la misma línea de vista
  const Dant = seg.D;
  seg.D += (seg.Dobj - seg.D) * (1 - Math.exp(-dt * 3));
  if (xr && Math.abs(seg.D - Dant) > 1e-5) seg.mundo.sub(posCabeza).multiplyScalar(seg.D / Dant).add(posCabeza), seg.ancho *= seg.D / Dant, seg.alto *= seg.D / Dant;
  const c = seg.caja;
  if (seg.ficha && fichas.includes(seg.ficha)) {
    if (!seg.pausado && !seg.perdido) seg.ficha.ancla.lerp(xr ? seg.mundo : camara.desproyectar(c.x + c.w / 2, c.y + c.h / 2, seg.D, cabeza), 1 - Math.exp(-dt * 10));
    if (seg.ficha.datos?.nombre && seg.nombre !== seg.ficha.datos.nombre) { seg.nombre = seg.ficha.datos.nombre; pSeg.redibujar(); }
  }
  pSeg.visible = true;
  if (xr) {
    // recuadro de frente a la cabeza, centrado en el objeto
    _sR.set(1, 0, 0).applyQuaternion(quatCabeza); _sU.set(0, 1, 0).applyQuaternion(quatCabeza);
    const a2 = seg.ancho / 2, h2 = seg.alto / 2;
    esqSeg[0].copy(seg.mundo).addScaledVector(_sR, -a2).addScaledVector(_sU, h2);
    esqSeg[1].copy(seg.mundo).addScaledVector(_sR, a2).addScaledVector(_sU, h2);
    esqSeg[2].copy(seg.mundo).addScaledVector(_sR, a2).addScaledVector(_sU, -h2);
    esqSeg[3].copy(seg.mundo).addScaledVector(_sR, -a2).addScaledVector(_sU, -h2);
    recSeg.mat.color.set(seg.pausado ? 0x8fb3cc : seg.perdido ? 0xffbb52 : 0x5cf2b6);
    recSeg.mat.opacity = seg.perdido ? 0.45 + 0.3 * Math.sin(app.t * 6) : 0.9;
    recSeg.relleno.material.color.copy(recSeg.mat.color);
    const dist = seg.mundo.distanceTo(posCabeza);
    recSeg.poner(esqSeg, clamp(dist / 0.6, 1, 3));
    const escP = clamp(dist * 0.85, 0.35, 1.6);
    pSeg.grupo.position.copy(seg.mundo).addScaledVector(_sU, h2 + 0.04 * escP);
    pSeg.grupo.lookAt(posCabeza); pSeg.grupo.scale.setScalar(escP);
  } else {
    recSeg.grupo.visible = false;
    const { hh } = vista2d(), s = escala2d(pSeg, 1.3);
    pSeg.grupo.position.set(0, hh - (pSeg.alto * s) / 2 - hh * 0.035, -0.9).applyQuaternion(cam.quaternion).add(cam.position);
    pSeg.grupo.quaternion.copy(cam.quaternion); pSeg.grupo.scale.setScalar(s);
  }
}

function interaccionManos(dt) {
  // encuadre con las dos manos: mientras dura, no hay rayos ni pellizcos sueltos
  if (actualizarEncuadre(dt)) {
    for (const h of manos) { h.ocultarRayo(); h.progreso.visible = false; etiquetasMano[h.i].visible = false; marcosDet[h.i].visible = false; }
    return;
  }
  const mallas = panelesInteractivos();
  const hovers = new Map();
  let resaltado = null;
  for (const h of manos) {
    const etq = etiquetasMano[h.i], marco = marcosDet[h.i];
    etq.visible = false; marco.visible = false;
    if (h.finPellizco) alSoltar(h);
    if (!h.activa) { h.ocultarTodo(); soltarModelo(h); h.objetivo = null; continue; }
    if (app.arrancando) { h.ocultarTodo(); h.objetivo = null; continue; }
    // 1) dedo cerca de un panel: se toca como pantalla
    const poke = h.agarrando ? null : buscarPoke(h, mallas);
    h.cercaDe = poke;
    if (poke) {
      h.ocultarRayo(); h.progreso.visible = false;
      h.punta.visible = true;
      h.punta.position.copy(poke.malla.localToWorld(_v1.set(poke.x, poke.y, 0.001)));
      h.punta.quaternion.copy(poke.malla.getWorldQuaternion(_q1));
      h.punta.scale.setScalar(1 + clamp(poke.z, 0, 0.08) * 25);
      if (poke.boton) hovers.set(poke.panel, poke.boton.id);
      // solo cuenta si el dedo llega por delante del panel (al pasar la mano por detrás no se pica nada)
      if (poke.z > 0.02) h.pokeArmado = poke.panel;
      if (poke.z < 0.008 && !h.pokeActivo && h.pokeArmado === poke.panel) {
        h.pokeActivo = true; h.pokeArmado = null;
        if (poke.boton) clic(poke.panel, poke.boton.id);
      }
      if (poke.z > 0.025) h.pokeActivo = false;
      continue;
    }
    h.punta.visible = false; h.pokeActivo = false; h.pokeArmado = null;
    // 2) sosteniendo el modelo 3D
    if (h.agarrando) {
      if (!h.pellizco) { soltarModelo(h); }
      else {
        if (h.agarrando.tipo === 'lejos') h.mostrarRayo(h.agarrando.dist, anclaMano(h), null, posCabeza, true); else h.ocultarRayo();
        continue;
      }
    }
    // 3) agarrando un objeto real
    if (h.agarre && !h.pellizco) { procesarAgarre(h, dt); h.ocultarRayo(); continue; }
    h.progreso.visible = false; h.tTomar = 0;
    // 4) rayo (con la mano abajo y apuntando al suelo no se muestra: así no estorba ni pellizca por accidente)
    if (h.rayoDir.y < -0.6 && posCabeza.y - h.rayoOrigen.y > 0.35) { h.ocultarRayo(); h.objetivo = null; continue; }
    // la mano que sostiene el menú en la palma tampoco apunta
    if (dock.visible && h.lado === 'left') { h.ocultarRayo(); h.objetivo = null; continue; }
    const o = objetivoRayo(h, mallas);
    h.objetivo = o;
    const fuerte = o.tipo === 'panel' ? !!o.boton : o.tipo === 'modelo' || !!o.det || !!o.item?.etiqueta;
    h.mostrarRayo(o.dist, o.punto, o.normal || null, posCabeza, fuerte);
    if (o.tipo === 'panel' && o.boton) hovers.set(o.panel, o.boton.id);
    if (o.tipo === 'mundo' || o.tipo === 'aire') {
      if (o.item && !o.item.global && !o.item.superficie && !resaltado) resaltado = o.item;
      if (o.uv && !fueraDeVista(o.uv)) camara.ponerFoco(o.det ? o.det.x + o.det.w / 2 : o.uv.u, o.det ? o.det.y + o.det.h / 2 : o.uv.v);
      const titulo = o.det ? o.det.es : o.item?.etiqueta || (h.tQuieto > 0.5 && o.uv && !fueraDeVista(o.uv) ? '¿Qué es esto?' : '');
      if (titulo && !app.calibrando) {
        const sub = o.det ? Math.round(o.det.score * 100) + '% · ' + o.dist.toFixed(1) + ' m · Pellizque para analizar' : o.item ? (cuarto.medidas(o.item) || o.dist.toFixed(1) + ' m') + ' · Pellizque para analizar' : 'Pellizque para analizar';
        etq.poner(titulo, sub);
        etq.visible = true;
        const esc = clamp(o.dist * 0.85, 0.5, 2.2);
        etq.grupo.position.copy(o.punto).addScaledVector(ARRIBA, 0.05 * esc + 0.02).addScaledVector(_v1.copy(posCabeza).sub(o.punto).normalize(), 0.04);
        etq.grupo.lookAt(posCabeza); etq.grupo.scale.setScalar(esc);
      }
      if (o.det && o.uv) marcoDeteccion(marco, o.det, o.uv.z);
    }
    // 5) pellizco
    if (h.inicioPellizco) alPellizcar(h, o);
  }
  cuarto.resaltar(resaltado);
  // hover de botones (uno por panel)
  for (const [p] of hoverPrevio) if (!hovers.has(p)) p.ponerHover(null);
  for (const [p, id] of hovers) p.ponerHover(id);
  hoverPrevio.clear(); for (const [p, id] of hovers) hoverPrevio.set(p, id);
}

function marcoDeteccion(marco, d, prof) {
  const c = camara.desproyectar(d.x + d.w / 2, d.y + d.h / 2, prof, cabeza);
  const w = (d.w / camara.fx()) * prof, hh = (d.h / camara.fy()) * prof;
  marco.position.copy(c);
  marco.quaternion.copy(quatCabeza);
  marco.scale.set(Math.max(0.02, w), Math.max(0.02, hh), 1);
  marco.visible = true;
}

function alPellizcar(h, o) {
  if (modelo && h.puntoPellizco.distanceTo(modelo.grupo.position) < modelo.r * modelo.esc + 0.035) { agarrarModelo(h, 'cerca'); return; }
  if (!o) return;
  if (o.tipo === 'panel') { if (o.boton) clic(o.panel, o.boton.id); return; }
  if (o.tipo === 'modelo') { agarrarModelo(h, 'lejos', o.dist); return; }
  if (app.calibrando) { app.calibPunto = o.punto.clone(); audio.sonido('fijar'); return; }
  // se analiza al soltar: si la otra mano también pellizca junto a esta, se vuelve un encuadre
  h.pendiente = { o: { punto: o.punto.clone(), dist: o.dist, item: o.item, det: o.det, uv: o.uv }, t: app.t, firme: h.velAng <= 70 };
}
// al soltar el pellizco: analiza lo que apuntaba (solo si apuntaba firme y no acaba de analizar algo)
function alSoltar(h) {
  const p = h.pendiente; h.pendiente = null;
  if (!p || !p.firme || enc.activo || app.t - p.t > 1.5) return;
  if (app.t - (app.tUltimoAnalisis ?? -99) < 2.5) return;
  app.tUltimoAnalisis = app.t;
  analizarSenalado({ ...p.o, mano: h });
}

const T_TOMAR = 1.4;
function procesarAgarre(h, dt) {
  const pr = camara.ok ? camara.proyectar(h.palma, cabeza) : null;
  const det = pr && !fueraDeVista(pr) ? camara.buscar(pr.u, pr.v, { sinPersonas: true, margen: 0.06 }) : null;
  const etq = etiquetasMano[h.i];
  // cuenta solo si la mano está enfrente, a la vista y quieta, como enseñando el objeto
  const dCab = h.palma.distanceTo(posCabeza);
  const mostrando = dCab > 0.18 && dCab < 0.62 && h.palma.y > posCabeza.y - 0.5 && h.velPalma.length() < 0.25 &&
    (!pr || (pr.u > 0.12 && pr.u < 0.88 && pr.v > 0.08 && pr.v < 0.92));
  h.tTomar = mostrando ? (h.tTomar || 0) + dt : 0;
  if (h.tTomar > 0.3) {
    etq.poner(det ? det.es : 'Objeto en la mano', h.agarreDisparado ? 'Analizado' : estado.autoTomar ? 'Sosténgalo para analizar' : 'Diga «' + estado.nombre + ', ¿qué es esto?»');
    etq.visible = true;
    etq.grupo.position.copy(h.palma).addScaledVector(ARRIBA, 0.12).addScaledVector(_v1.copy(posCabeza).sub(h.palma).normalize(), 0.05);
    etq.grupo.lookAt(posCabeza); etq.grupo.scale.setScalar(0.6);
    if (det && pr) marcoDeteccion(marcosDet[h.i], det, pr.z);
  }
  const prog = clamp(h.tTomar / T_TOMAR, 0, 1);
  h.progreso.visible = estado.autoTomar && !h.agarreDisparado && h.tTomar > 0.3;
  if (h.progreso.visible) {
    h.progreso.geometry = geosProgreso[Math.round(prog * 24)];
    h.progreso.position.copy(h.palma).addScaledVector(h.normalPalma, -0.02);
    h.progreso.lookAt(posCabeza);
  }
  if (estado.autoTomar && h.tTomar >= T_TOMAR && !h.agarreDisparado && app.t - (app.tUltimoTomar ?? -99) > 6) {
    h.agarreDisparado = true; h.progreso.visible = false; app.tUltimoTomar = app.t;
    analizarTomado(h, det, pr);
  }
}

function clic(panel, id) {
  audio.sonido('clic');
  try { panel.alClic?.(id); } catch (e) { console.error(e); }
}

// ================================================================
//  DOCK, ARCHIVO, CALIBRACIÓN, HUD
// ================================================================
function accionDock(id) {
  if (id === 'hablar') { voz.escucharSin(8); audio.sonido('despertar'); subtitulo('sistema', 'Le escucho…', 8); }
  else if (id === 'archivo') abrirArchivo();
  else if (id === 'calibrar') { if (app.calibrando) cerrarCalib(); else abrirCalib(); }
  else if (id === 'hud') ponerHud(!estado.hud);
  else if (id === 'musica') { if (musica.modo === 'parado' || musica.modo === 'error') subtitulo('sistema', 'Diga «' + estado.nombre + ', pon música de…»'); else musica.alternar(); }
  else if (id === 'salir') salir();
  dock.redibujar();
}
function abrirArchivo() {
  // el archivo sale al frente: las fichas abiertas se hacen etiqueta y el modelo suelto se guarda (se reabre con «MODELO 3D»)
  for (const f of fichas) if (!f.minimizada) f.minimizar();
  if (modelo && !modelo.agarres.length) quitarModelo();
  pArchivo.visible = true; pArchivo.pagina = 0;
  const p = enFrente(0.95, 0, 0.0);
  pArchivo.grupo.position.copy(p);
  if (app.modo === '2d') { pArchivo.grupo.quaternion.copy(cam.quaternion); pArchivo.grupo.scale.setScalar(Math.min(escala2d(pArchivo, 1.25, 0.95), (vista2d().hw * 2 * 0.92 * 0.95 / 0.9) / pArchivo.ancho)); } else pArchivo.grupo.lookAt(posCabeza);
  pArchivo.redibujar();
  frase('archivo');
}
function abrirCalib() {
  if (!camara.ok) { subtitulo('sistema', 'La calibración necesita la cámara.'); return; }
  app.calibrando = true; app.calibPunto = null;
  if (!calibVista.material.map) { const t = new THREE.VideoTexture(camara.video); t.colorSpace = THREE.SRGBColorSpace; calibVista.material.map = t; calibVista.material.needsUpdate = true; }
  const asp = camara.ancho / camara.alto || 4 / 3;
  calibVista.scale.set(asp / (4 / 3), 1, 1);
  calibVista.position.copy(enFrente(0.75, 0, 0.02)); calibVista.lookAt(posCabeza); calibVista.visible = true;
  pCalib.grupo.position.copy(calibVista.position).addScaledVector(ARRIBA, -0.27); pCalib.grupo.lookAt(posCabeza); pCalib.visible = true;
  pCalib.alClic('noop');
  frase('calibrar');
}
function cerrarCalib() { app.calibrando = false; calibVista.visible = false; pCalib.visible = false; guardar(); }
function actualizarCalib() {
  if (!app.calibrando) return;
  let p = app.calibPunto;
  if (!p) { const h = manos.find((m) => m.activa && m.objetivo && (m.objetivo.tipo === 'mundo' || m.objetivo.tipo === 'aire')); p = h?.objetivo.punto; }
  const pr = p ? camara.proyectar(p, cabeza) : null;
  calibAro.visible = !!pr;
  if (pr) calibAro.position.set((pr.u - 0.5) * 0.48, (0.5 - pr.v) * 0.36, 0.002);
}
function ponerHud(si) {
  estado.hud = si; guardar();
  frase(si ? 'hudon' : 'hudoff');
}
let tPalma = 0;
function actualizarDock(dt) {
  if (app.modo !== 'xr') { dock.visible = false; return; }
  const h = manos.find((m) => m.activa && m.lado === 'left');
  let ver = false;
  if (h && !h.agarre && !h.agarrando) {
    const d = h.normalPalma.dot(_v1.copy(posCabeza).sub(h.palma).normalize());
    // la palma tiene que quedarse un momento hacia usted: así no parpadea al bajar la mano
    tPalma = d > 0.62 ? tPalma + dt : 0;
    ver = dock.visible ? d > 0.35 : tPalma > 0.25;
  } else tPalma = 0;
  dock.visible = ver;
  if (ver) {
    dock.grupo.position.copy(h.palma).addScaledVector(h.normalPalma, 0.08).addScaledVector(h.dirDedos, 0.03);
    dock.grupo.lookAt(posCabeza);
    const txt = JSON.stringify(datosDock());
    if (txt !== dock._ult) { dock._ult = txt; dock.redibujar(); }
  }
}

// Etiquetas de todo lo que ve el detector (gratis)
const objetivosEtq = etiquetasDet.map(() => ({ activo: false, pos: new THREE.Vector3(), esc: 1 }));
function actualizarEtiquetasDet(dt) {
  if (!estado.etiquetas || app.modo !== 'xr' || !camara.viva || app.arrancando) { for (const e of etiquetasDet) e.visible = false; return; }
  if (camara.tDet !== app.tDetUsado) {
    app.tDetUsado = camara.tDet;
    const dets = camara.det.filter((d) => d.score >= 0.55).sort((a, b) => b.score - a.score).slice(0, etiquetasDet.length);
    etiquetasDet.forEach((e, i) => {
      const o = objetivosEtq[i], d = dets[i];
      if (!d) { o.activo = false; return; }
      const { origen, dir } = camara.rayo(d.x + d.w / 2, d.y + d.h / 2, cabeza);
      const hit = cuarto.lanzar(origen, dir, 6);
      const prof = hit ? hit.dist : 1.6;
      const alto = (d.h / camara.fy()) * prof;
      const nuevo = origen.clone().addScaledVector(dir, prof).addScaledVector(ARRIBA, alto / 2 + 0.03);
      if (!o.activo || o.pos.distanceTo(nuevo) > 0.5) o.pos.copy(nuevo); else o.pos.lerp(nuevo, 0.5);
      o.activo = true; o.esc = clamp(prof * 0.55, 0.35, 1.4);
      e.poner(d.es, Math.round(d.score * 100) + '% · ' + prof.toFixed(1) + ' m', H.COL.azul);
    });
  }
  etiquetasDet.forEach((e, i) => {
    const o = objetivosEtq[i];
    e.visible = o.activo;
    if (!o.activo) return;
    e.grupo.position.lerp(o.pos, 1 - Math.exp(-dt * 10));
    e.grupo.lookAt(posCabeza); e.grupo.scale.setScalar(o.esc);
  });
}

function vista2d() {
  const hh = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.9;
  return { hh, hw: hh * cam.aspect };
}
// En pantalla, el texto de los hologramas guarda la misma proporción con la ventana: «base» píxeles por dmm
// en una ventana de 720 px de alto (y crece con la ventana). dist = a qué distancia de la cámara está el panel.
function escala2d(p, base = 1.2, dist = 0.9) {
  const hh = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist;
  return (base * 2000 * hh) / (720 * p.vista);
}
let rigYaw = 0, tHud = 0, tMusica = 0;
function actualizarRig(dt) {
  if (app.modo === 'xr') {
    rig.position.lerp(posCabeza, 1 - Math.exp(-dt * 12));
    const yaw = Math.atan2(-adelante.x, -adelante.z);
    let d = yaw - rigYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    const vel = Math.abs(d) > 0.5 ? 3.5 : Math.abs(d) > 0.22 ? 1.4 : 0.3;
    rigYaw += d * (1 - Math.exp(-dt * vel));
    rig.rotation.set(0, rigYaw, 0);
    const A = 0.72, R = 0.88, yLado = -0.05; // a 41°: la ficha (a la derecha del objeto) ya no los pisa
    pSalud.grupo.position.set(-Math.sin(A) * R, yLado, -Math.cos(A) * R); pSalud.grupo.rotation.set(0, A, 0); pSalud.grupo.scale.setScalar(1);
    pEnergia.grupo.position.set(Math.sin(A) * R, yLado, -Math.cos(A) * R); pEnergia.grupo.rotation.set(0, -A, 0); pEnergia.grupo.scale.setScalar(1);
    const yMus = yLado - pEnergia.alto / 2 - 0.022 - pMusica.alto / 2;
    pMusica.grupo.position.set(Math.sin(A) * R * 0.98, yMus, -Math.cos(A) * R * 0.98); pMusica.grupo.rotation.set(0, -A, 0); pMusica.grupo.scale.setScalar(1);
    pSub.grupo.position.set(0, -0.36, -0.95); pSub.grupo.rotation.set(0.32, 0, 0); pSub.grupo.scale.setScalar(1);
    pSub.ajustarAncho(0.82);
    pResp.grupo.position.set(0, 0.17, -0.95); pResp.grupo.rotation.set(-0.1, 0, 0); pResp.grupo.scale.setScalar(1);
    pArranque.grupo.position.set(0, 0.02, -1.15); pArranque.grupo.rotation.set(0, 0, 0); pArranque.grupo.scale.setScalar(1);
  } else {
    rig.position.copy(cam.position); rig.quaternion.copy(cam.quaternion);
    const { hw, hh } = vista2d(), m = hh * 0.035;
    const sl = escala2d(pSalud, 1.15), sm = escala2d(pMusica, 1.2);
    const anchoL = pSalud.ancho * sl, altoL = pSalud.alto * sl;
    pSalud.grupo.position.set(-hw + anchoL / 2 + m, hh - altoL / 2 - m, -0.9); pSalud.grupo.rotation.set(0, 0, 0); pSalud.grupo.scale.setScalar(sl);
    pEnergia.grupo.position.set(hw - anchoL / 2 - m, hh - altoL / 2 - m, -0.9); pEnergia.grupo.rotation.set(0, 0, 0); pEnergia.grupo.scale.setScalar(sl);
    pMusica.grupo.position.set(hw - (pMusica.ancho * sm) / 2 - m, hh - altoL - m * 1.6 - (pMusica.alto * sm) / 2, -0.9); pMusica.grupo.rotation.set(0, 0, 0); pMusica.grupo.scale.setScalar(sm);
    // el escenario libre: con una ficha abierta a la derecha, el subtítulo y la respuesta se centran a su izquierda
    const fa = fichas.find((f) => !f.minimizada && f.tarjeta.visible && f.tarjeta.grupo.userData.esc2d);
    const izqLibre = -hw + m, derLibre = fa ? hw - fa.tarjeta.ancho * fa.tarjeta.grupo.userData.esc2d - 0.02 - m : hw - m;
    const cxLibre = (izqLibre + derLibre) / 2, anchoLibre = derLibre - izqLibre;
    const ss = escala2d(pSub, 1.4);
    pSub.grupo.position.set(cxLibre, -hh * 0.78 + (pSub.alto * ss) / 2, -0.9); pSub.grupo.rotation.set(0, 0, 0); pSub.grupo.scale.setScalar(ss); // arriba de la barra de botones
    pSub.ajustarAncho(Math.min(0.82, anchoLibre / (pSub.ancho * ss)));
    const sr = Math.min(escala2d(pResp, 1.35), anchoLibre / pResp.ancho), medioR = (pResp.ancho * sr) / 2;
    let techo = hh - m; // la respuesta no se mete bajo Armadura, Energía o Música si le quedan encima
    for (const q of [pSalud, pEnergia, pMusica]) {
      if (!q.visible) continue;
      const qx = q.grupo.position.x, qm = (q.ancho * q.grupo.scale.x) / 2;
      if (qx + qm > cxLibre - medioR && qx - qm < cxLibre + medioR) techo = Math.min(techo, q.grupo.position.y - (q.alto * q.grupo.scale.y) / 2 - m);
    }
    const yResp = Math.min(hh * 0.22, techo - (pResp.alto * sr) / 2);
    pResp.grupo.position.set(cxLibre, yResp, -0.9); pResp.grupo.rotation.set(0, 0, 0); pResp.grupo.scale.setScalar(sr);
    const sa = escala2d(pArranque, 1.3);
    pArranque.grupo.position.set(0, 0, -0.9); pArranque.grupo.rotation.set(0, 0, 0); pArranque.grupo.scale.setScalar(sa);
  }
  const hudVis = estado.hud && !app.arrancando && app.modo !== 'portada';
  pSalud.visible = hudVis; pEnergia.visible = hudVis;
  pMusica.visible = app.modo !== 'portada' && musica.modo !== 'parado';
  pSub.visible = app.modo !== 'portada' && app.t < subHasta;
  if (pResp.visible && app.t > pResp.hasta) pResp.visible = false;
  // redibujos periódicos
  tHud += dt;
  app.nivelHist.push(app.nivelDb); app.nivelHist.shift();
  pSalud.t += dt; pEnergia.t += dt; pMusica.t += dt; pResp.t += dt; pArranque.t += dt;
  if (hudVis && tHud > 0.2) { tHud = 0; pSalud.redibujar(); pEnergia.redibujar(); }
  if (pMusica.visible && (musica.modo === 'sonando' || musica.modo === 'buscando') && (tMusica += dt) > 0.12) { tMusica = 0; pMusica.redibujar(); }
  if (pResp.visible && pResp.cargando) pResp.redibujar();
  if (pArranque.visible) pArranque.redibujar();
}

// ================================================================
//  VOZ: órdenes
// ================================================================
voz.alNivel = (db) => { app.nivelDb = db; };
voz.alEstado = (tipo, msg) => {
  app.oyendo = tipo === 'oyendo';
  app.procesando = tipo === 'procesando' || tipo === 'despierto';
  if (tipo === 'oyendo') musica.bajar(true);
  if (tipo === 'inactivo') setTimeout(() => { if (!app.oyendo && !app.procesando) musica.bajar(false); }, 1200);
  if (tipo === 'error') subtitulo('sistema', 'Oído: ' + msg);
};
voz.alComando = async (texto, info = {}) => {
  if (info.despertar && !texto) {
    audio.sonido('despertar');
    frase(['si1', 'si2', 'si3'][app.kClip++ % 3]);
    voz.escucharSin(7);
    subtitulo('sistema', 'Le escucho…', 7);
    return;
  }
  // «por favor» y similares no cambian la orden
  const n = normal(texto).replace(/\b(por favor|porfa|porfis|plis|please)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return;
  subtitulo('tu', info.original || texto);
  try {
    if (await comandoLocal(n)) return;
    await charlarConClaude(texto);
  } catch (e) { subtitulo('sistema', e.message); }
};

// «una canción de Bad Bunny» → «bad bunny»; «a Queen» → «queen»; «la rola de…», «algo de…», «éxitos de…»
function limpiarMusica(q) {
  let s = ' ' + q + ' ';
  s = s.replace(/^\s*(?:a|al)\s+/, ' ');
  s = s.replace(/^\s*(?:(?:la|una|unas|un|el|los|las|algo|algunas?|un poco|lo mejor|lo nuevo|puros|puras|mis)\s+)?(?:(?:musica|cancion|canciones|rola|rolas|tema|temas|exitos|exito|disco|album|playlist|video)\s+)?(?:(?:de|del|de la|de los|de las)\s+)?/, ' ');
  s = s.replace(/\s+(?:en youtube|en spotify)\s*$/, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
const VERBO_MUSICA = /^(?:(?:puedes|podrias|quiero que|me|nos|oye|ahora)\s+)*(?:pon(?:me|le|ga|gas|er|erme|es)?|reproduce(?:me)?|reproducir|toca(?:me)?|tocar|quiero (?:escuchar|oir)|escuchar|oir|busca(?:me)?|pon a sonar|ponme a sonar|dale play a)\s+(.*)$/;
const NO_ES_MUSICA = /\b(modelo|holograma|hud|paneles|interfaz|etiquetas|archivo|tamano real|calibr\w*|volumen|pausa|silencio|seguimiento|recuadro|encuadre)\b/;

async function comandoLocal(n) {
  let m;
  const hecho = () => frase('hecho');
  n = n.replace(new RegExp('^(?:' + normal(estado.nombre) + '|jarvis|yarvis|harvis)\\s+'), '');
  if ((m = n.match(VERBO_MUSICA) || n.match(/^((?:musica|cancion|canciones|rolas?|algo) (?:de|del) .+)$/)) && !NO_ES_MUSICA.test(m[1])) {
    const resto = m[1];
    if (/^(?:la |una )?radio\b/.test(resto)) { radio(resto.replace(/^(?:la |una )?radio\s*(?:de |del )?/, '') || 'pop'); return true; }
    let q = limpiarMusica(resto);
    if (!q || /^(musica|algo|la musica)$/.test(q)) { if (musica.modo === 'pausa') { musica.reanudar(); hecho(); return true; } q = 'lofi hip hop para concentrarse'; }
    pedirMusica(q); return true;
  }
  if (/\b(quita|quitale|borra|cancela|deja de seguir|olvida)\b.*\b(seguimiento|recuadro|encuadre|objeto)\b|^deja de seguir/.test(n)) { if (seg.activo) quitarSeguimiento(); else hecho(); return true; }
  if (/\b(pausa|pausar|deten)\b.*\b(seguimiento|recuadro)\b/.test(n)) { pausarSeguimiento(true); hecho(); return true; }
  if (/\b(sigue|seguir|reanuda|continua)\b.*\b(seguimiento|objeto|siguiendo|recuadro)\b/.test(n)) { pausarSeguimiento(false); hecho(); return true; }
  if (/^(?:pon(?:le)? )?(?:pausa|pausala|pausar)$/.test(n)) { musica.pausar(); frase('pausa'); return true; }
  if (/^pon (?:las )?etiquetas$/.test(n)) { estado.etiquetas = true; guardar(); hecho(); return true; }
  if (/^pon (?:el )?(?:hud|paneles)$/.test(n)) { ponerHud(true); return true; }
  if (/\b(quita|apaga|cierra|deten|detener)\b.*\b(musica|radio|cancion)\b/.test(n)) { musica.detener(); hecho(); return true; }
  if (/\b(pausa|pausar|pausala|para|pare|silencia)\b.*\b(musica|cancion|rola|radio)\b/.test(n) || /^(pausa|pausala|pausar)$/.test(n)) { musica.pausar(); frase('pausa'); return true; }
  if (/\b(continua|sigue|reanuda|play)\b.*\b(musica|cancion|rola)\b/.test(n) || /^(continua|reanuda|play|dale play)$/.test(n)) { musica.reanudar(); hecho(); return true; }
  if (musica.modo !== 'parado' && /\b(siguiente|otra cancion|cambiala|cambia la cancion|cambia de cancion|saltala|la que sigue)\b/.test(n)) { musica.siguiente(); hecho(); return true; }
  if (/\b(sube|subele|aumenta|mas fuerte|mas alto)\b/.test(n) && /\b(volumen|musica|sonido)\b|subele|mas fuerte/.test(n)) { musica.volumen(15); hecho(); return true; }
  if (/\b(baja|bajale|disminuye|mas bajo|mas quedito)\b/.test(n) && /\b(volumen|musica|sonido)\b|bajale|mas bajo|quedito/.test(n)) { musica.volumen(-15); hecho(); return true; }
  if (/\b(que es (esto|eso|esta|este)|que tengo|que estoy (viendo|tocando|agarrando|sosteniendo|senalando)|analiza|analizalo|identifica|identificalo|dime que es|que objeto es|escanea (esto|eso))\b/.test(n)) { analizarPorVoz(); return true; }
  if (/\b(escanea|mapea|analiza)\b.*\b(cuarto|habitacion|lugar|todo)\b/.test(n)) { escanearCuarto(); return true; }
  if (/\btamano real\b/.test(n)) { if (modelo) accionModelo('real'); return true; }
  if (/\b(cierra|quita|oculta)\b.*\b(modelo|holograma)\b/.test(n)) { quitarModelo(); hecho(); return true; }
  if (/\b(muestra|ensename|abre|ver|saca|pon)\b.*\b(modelo|holograma)\b/.test(n)) { mostrarUltimoModelo(); return true; }
  if (/\b(oculta|esconde|quita|apaga)\b.*\b(hud|paneles|interfaz|pantallas)\b/.test(n)) { ponerHud(false); return true; }
  if (/\b(muestra|ensena|prende|activa|enciende)\b.*\b(hud|paneles|interfaz|pantallas)\b/.test(n)) { ponerHud(true); return true; }
  if (/\b(quita|oculta|apaga|desactiva)\b.*\betiquetas\b/.test(n)) { estado.etiquetas = false; guardar(); hecho(); return true; }
  if (/\b(muestra|activa|prende|enciende)\b.*\betiquetas\b/.test(n)) { estado.etiquetas = true; guardar(); hecho(); return true; }
  if (/\b(abre|muestra|ensename|ver)\b.*\b(archivo|historial)\b/.test(n) || /^(archivo|historial)$/.test(n)) { if (app.modo === 'portada') frase('entrar'); else abrirArchivo(); return true; }
  if (/\bcalibra/.test(n)) { if (app.modo === 'xr') abrirCalib(); else frase('entrar'); return true; }
  if (/\b(cierra|quita|limpia)\b.*\b(todo|fichas|tarjetas|ventanas)\b/.test(n)) { cerrarTodo(); hecho(); return true; }
  if (/\bque hora\b/.test(n)) { const d = new Date(); voz.decir(`Son las ${d.getHours()} con ${d.getMinutes()} minutos, señor.`); return true; }
  if (/\b(bateria|energia)\b/.test(n)) { const e = datosEnergia(); voz.decir(`Energía al ${Math.round(e.nivel * 100)} por ciento${e.cargando ? ', cargando' : ''}${e.fuente === 'SIMULADA' ? '. Es un cálculo aproximado' : ''}.`); return true; }
  if (/\b(diagnostico|estado de (la armadura|los sistemas)|como estan los sistemas|reporte|salud de la armadura)\b/.test(n)) { voz.decir(resumenSistemas()); return true; }
  if (/^(callate|silencio|basta|deja de hablar|ya callate)$/.test(n)) { audio.callar(); return true; }
  if (/\b(apagate|desconectate|apaga los sistemas|apagar sistemas|cierra el programa|sal del programa)\b/.test(n)) { await salir(); return true; }
  return false;
}
function resumenSistemas() {
  const d = datosSalud();
  const malos = d.sistemas.filter((s) => s.ok < 0.8).map((s) => s.nombre.toLowerCase().replace('núcleo ia', 'núcleo de inteligencia'));
  return `Integridad al ${Math.round(d.salud * 100)} por ciento. ` + (malos.length ? 'Atención en: ' + malos.join(', ') + '.' : 'Todos los sistemas nominales, señor.');
}
function mostrarUltimoModelo() {
  const f = app.ultimaFicha || fichas.find((x) => x.datos?.modelo);
  if (f?.datos?.modelo) mostrarModelo(f.datos.modelo, f);
  else { const it = estado.archivo.find((a) => a.modelo); if (it) abrirDeArchivo(it.id); else subtitulo('sistema', 'Aún no hay modelos. Analice un objeto primero.'); }
}
function escanearCuarto() {
  frase('escaneo');
  cuarto.barrer(posCabeza);
  const nombres = [...new Set([...cuarto.items.values()].filter((i) => i.etiqueta && !i.superficie && !i.global).map((i) => i.etiqueta.toLowerCase()))];
  const det = [...new Set(camara.det.filter((d) => d.score > 0.5).map((d) => d.es.toLowerCase()))];
  setTimeout(() => {
    const t = (nombres.length ? `En el mapa tengo: ${nombres.slice(0, 6).join(', ')}. ` : 'No tengo mapa de la habitación. ') + (det.length ? `Frente a usted veo: ${det.slice(0, 5).join(', ')}.` : '');
    voz.decir(t);
  }, 1800);
}

// por qué YouTube no sonó (se le dice al usuario y se pone radio en su lugar)
const MOTIVO_YT = {
  credito: 'su cuenta de Claude no tiene saldo', clave: 'la clave de Claude no sirve', permiso: 'la búsqueda web está apagada en la Console',
  limite: 'llegó al límite de peticiones', saturado: 'Claude está saturado', servidor: 'fallaron los servidores de Claude', red: 'no hay internet',
  modelo: 'el modelo no está disponible', vacio: 'no encontré el video', yt: 'YouTube no quiso reproducirlo aquí', otro: 'falló la búsqueda',
};
const decirClip = (n) => voz.decir(TEXTO_CLIP[n], { clip: n, interrumpir: true, sinSub: true });
async function pedirMusica(q) {
  frase('buscando');
  const bonito = q.charAt(0).toUpperCase() + q.slice(1);
  subtitulo('sistema', 'Buscando: ' + bonito);
  const r = await musica.pedir(q);
  const err = r.avisoErr, yt = err ? 'YouTube: ' + (err.message || MOTIVO_YT[err.tipo] || MOTIVO_YT.otro) : '';
  // una falla de la cuenta de Claude se deja anotada en la portada aunque la radio sí suene
  if (err && CLIP_ERROR[err.tipo] && err.tipo !== 'vacio') app.ultimoError = { msg: err.message, tipo: err.tipo, t: Date.now() };
  if (r.ok && !r.radio) {
    // al terminar la frase, el subtítulo deja el nombre de la canción
    Promise.resolve(frase('musica')).then(() => subtitulo(estado.nombre, 'Reproduciendo: ' + musica.titulo, 5));
  } else if (r.ok) {
    decirClip(err?.tipo === 'credito' ? 'm_saldo' : err?.tipo === 'permiso' ? 'm_busqueda' : 'radio');
    subtitulo('sistema', (yt ? yt + ' · ' : '') + (r.generica ? 'No hallé radio de ' + bonito + '; puse una estación popular: ' : 'Sonando: ') + musica.titulo, 11);
  } else if (r.bloqueado) {
    decirClip('m_toque');
    subtitulo('sistema', 'El visor pide un gesto para dejar sonar la música: pellizque cualquier cosa (en pantalla, un clic).' + (yt ? ' · ' + yt : ''), 12);
  } else {
    decirClip('m_nada');
    const txt = 'No sonó la música. ' + (yt || 'YouTube: no encontré el video.') + ' · Radio: ' + (r.motivoRadio || 'sin estaciones') + '.';
    subtitulo('sistema', txt, 12);
    app.ultimoError = { msg: txt, tipo: 'musica', t: Date.now() };
  }
}
async function radio(q) {
  frase('radio');
  const r = await musica.radio(q);
  if (r.ok) return;
  if (r.bloqueado) { decirClip('m_toque'); subtitulo('sistema', 'El visor pide un gesto para dejar sonar la radio: pellizque cualquier cosa (en pantalla, un clic).', 12); return; }
  decirClip('m_nada');
  subtitulo('sistema', 'Radio: ' + (r.motivo || musica.motivoRadio || 'no sonó') + '.', 11);
}
// si el navegador bloqueó el sonido, suena con el próximo gesto (pellizco del visor, clic o tecla)
Mano.alGesto = () => musica.desbloquear();
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => musica.desbloquear(), true);
musica.buscarYoutube = async (q) => {
  if (!estado.clave) throw Object.assign(new Error('Sin clave de la Console: pongo radio en su lugar.'), { tipo: 'clave' });
  app.uso.consultas++;
  return IA.buscarEnYoutube({ clave: estado.clave, modelo: IA.MODELOS_IA.rapido.id, respaldo: IA.MODELOS_IA.listo.id, consulta: q, onUso: alUso });
};
musica.alCambio = () => {
  pMusica.redibujar(); actualizarPortada();
  // en pantalla, el video de YouTube solo se ve cuando suena
  document.body.classList.toggle('yt-activo', musica.fuente === 'youtube' && ['sonando', 'pausa', 'bloqueado'].includes(musica.modo));
};

async function charlarConClaude(texto) {
  if (!estado.clave) { frase('sinclave'); return; }
  const n = normal(texto);
  const usaFoto = camara.ok && app.modo !== 'portada' && /\b(esto|eso|esta|este|aqui|ves|veo|mira|miro|tengo|enfrente|delante|color|mide|pesa|cuanto|donde|cual)\b/.test(n);
  const img = usaFoto ? camara.capturar(0.5, 0.5, { marca: false, ancho: 768 })?.img64 : null;
  pResp.nombre = estado.nombre; pResp.pregunta = texto; pResp.respuesta = ''; pResp.cargando = true; pResp.hasta = app.t + 60;
  pResp.visible = app.modo !== 'portada'; pResp.redibujar();
  const ultimo = app.ultimaFicha?.datos?.nombre ? `Último objeto analizado: ${app.ultimaFicha.datos.nombre} (${app.ultimaFicha.datos.tipo || ''}).` : '';
  const musicaTxt = musica.modo === 'sonando' ? ` Música sonando: ${musica.titulo}.` : '';
  app.uso.consultas++;
  try {
    const t = await IA.charlar({
      clave: estado.clave, modelo: idModelo(), respaldo: idRespaldo(), onReintento: avisoReintento, nombre: estado.nombre, texto, img64: img, historial: app.historial.slice(-3), contexto: ultimo + musicaTxt,
      onTexto: (x) => { pResp.respuesta = IA.leerCharla(x).respuesta; }, onUso: alUso,
    });
    const r = IA.leerCharla(t);
    pResp.respuesta = r.respuesta; pResp.cargando = false; pResp.hasta = app.t + clamp(r.respuesta.length * 0.09, 8, 22); pResp.redibujar();
    if (app.modo === 'portada') subtitulo(estado.nombre, r.respuesta, 10);
    voz.decir(r.voz || r.respuesta);
    app.historial.push({ u: texto, r: r.respuesta }); if (app.historial.length > 6) app.historial.shift();
    ejecutarAccion(r.accion, r.arg);
    app.errorIA = false; app.ultimoError = null;
  } catch (e) {
    pResp.respuesta = e.message; pResp.cargando = false; pResp.hasta = app.t + 8; pResp.redibujar();
    decirError(e);
  }
}
function ejecutarAccion(a, arg) {
  switch (a) {
    case 'MUSICA': if (arg) pedirMusica(arg); break;
    case 'RADIO': radio(arg || 'pop'); break;
    case 'PAUSA': musica.pausar(); break;
    case 'SIGUIENTE': musica.siguiente(); break;
    case 'SUBIR': musica.volumen(15); break;
    case 'BAJAR': musica.volumen(-15); break;
    case 'ANALIZAR': analizarPorVoz(); break;
    case 'MODELO': mostrarUltimoModelo(); break;
    default: break;
  }
}

// ================================================================
//  ARRANQUE (lo que dice al iniciar)
// ================================================================
async function esperarHasta(fn, seg) { const t0 = performance.now(); while (!fn() && performance.now() - t0 < seg * 1000) await esperar(100); return fn(); }
async function arranque() {
  app.arrancando = true;
  pArranque.titulo = 'Iniciando sistemas'; pArranque.lineas = []; pArranque.progreso = 0; pArranque.visible = true;
  audio.sonido('arranque');
  await frase('b1');
  const pasos = [
    { texto: 'Sensores ópticos', ok: () => camara.ok, si: 'b2', no: 'b2x', espera: 0.5 },
    { texto: 'Mapa de la habitación', ok: () => cuarto.hayDatos, si: 'b3', no: 'b3x', aviso: 'Sin Space Setup', espera: app.modo === 'xr' ? 2.5 : 0, efecto: () => cuarto.barrer(posCabeza) },
    { texto: 'Reconocimiento de objetos', ok: () => camara.detListo, si: 'b4', espera: 6, aviso: 'Cargando' },
    { texto: 'Seguimiento de manos', ok: () => app.modo !== 'xr' || manos.some((m) => m.activa), espera: 1.5, aviso: 'Muestre sus manos' },
    { texto: 'Sistema de voz', ok: () => voz.micOk, si: 'b5', no: 'b5x', espera: 0.3 },
    { texto: 'Núcleo de inteligencia', ok: () => !!estado.clave, no: 'b7', aviso: 'Sin clave', espera: 0.2 },
  ];
  if (app.modo !== 'xr') pasos.splice(1, 1);
  for (let i = 0; i < pasos.length; i++) {
    const p = pasos[i];
    const l = { texto: p.texto, estado: 'cargando' };
    pArranque.lineas.push(l);
    audio.sonido('panel');
    p.efecto?.();
    const ok = await esperarHasta(p.ok, p.espera || 0.6);
    l.estado = ok ? 'ok' : p.aviso ? 'aviso' : 'falla'; l.aviso = p.aviso;
    pArranque.progreso = (i + 1) / pasos.length;
    const clip = ok ? p.si : p.no;
    if (clip) await frase(clip); else await esperar(380);
  }
  pArranque.titulo = 'Sistemas en línea';
  await frase('b6');
  await esperar(500);
  pArranque.visible = false;
  app.arrancando = false;
  audio.sonido('panel');
}

// ================================================================
//  MODOS: realidad mixta, pantalla, portada
// ================================================================
async function prepararSistemas() {
  audio.iniciar();
  if (!prepararSistemas.clips) prepararSistemas.clips = audio.cargarClips(CLIPS.map((c) => ({ n: estado.vozTTS + '/' + c.n, t: c.t }))).then(() => {
    // los clips se guardan con nombre corto
    for (const c of CLIPS) { const k = estado.vozTTS + '/' + c.n; if (audio.clips[k]) audio.clips[c.n] = audio.clips[k]; }
  });
  if (camara.ok) camara.iniciarDetector(() => actualizarPortada());
  if (voz.micOk) voz.iniciarOido();
  voz.iniciarHabla();
  await prepararSistemas.clips;
}

async function entrarAR() {
  audio.iniciar();
  if (!navigator.xr) { avisoPortal('Este navegador no tiene WebXR. Abre la página en el navegador del Quest.'); return; }
  let s;
  try {
    s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'plane-detection', 'mesh-detection', 'anchors'] });
  } catch (e) { avisoPortal('No se pudo entrar a realidad mixta: ' + (e.message || e)); return; }
  try { renderer.xr.setFoveation(0.4); } catch (e) { /* nada */ }
  await renderer.xr.setSession(s);
  app.sesion = s; app.modo = 'xr';
  document.body.classList.add('en-xr'); H.modoPantalla(false);
  s.addEventListener('end', alSalirXR);
  await abrirSiYaHayPermiso();
  iniciarModo();
}
function alSalirXR() {
  app.sesion = null;
  terminarModo();
  document.body.classList.remove('en-xr');
}
async function abrirSiYaHayPermiso() {
  const permiso = async (n) => { try { return (await navigator.permissions.query({ name: n })).state; } catch (e) { return 'prompt'; } };
  if (!camara.ok && (await permiso('camera')) === 'granted') { try { await camara.abrir($('camara')); camara.iniciarDetector(); } catch (e) { /* sin cámara */ } }
  if (!voz.micOk && (await permiso('microphone')) === 'granted') { try { await voz.abrirMic(); voz.iniciarOido(); } catch (e) { /* sin micrófono */ } }
}
async function entrarPantalla() {
  audio.iniciar();
  await abrirSiYaHayPermiso();
  app.modo = '2d';
  document.body.classList.add('en-2d'); H.modoPantalla(true);
  ajustarTamano();
  iniciarModo();
}
function salirPantalla() { document.body.classList.remove('en-2d'); terminarModo(); }
async function salir() {
  await frase('adios');
  if (app.sesion) app.sesion.end().catch(() => {}); else if (app.modo === '2d') salirPantalla();
}
function iniciarModo() {
  app.tInicio = app.t;
  for (const c of [pSalud, pEnergia, pMusica]) c.redibujar();
  prepararSistemas().then(() => arranque());
}
function terminarModo() {
  app.modo = 'portada'; app.arrancando = false; app.calibrando = false;
  cerrarTodo(); quitarModelo(); cerrarCalib(); quitarSeguimiento(true); cancelarEncuadre();
  for (const h of manos) h.ocultarTodo();
  for (const e of [...etiquetasMano, ...etiquetasDet]) e.visible = false;
  for (const p of [pSalud, pEnergia, pSub, pMusica, pResp, pArranque, dock]) p.visible = false;
  cuarto.resaltar(null);
  actualizarPortada();
}

// ---------- modo pantalla (mouse o dedo) ----------
const puntero = { x: 0, y: 0, ndc: new THREE.Vector2(), arrastre: null, dentro: false, sel: null };
function rayoPantalla(e) {
  const r = renderer.domElement.getBoundingClientRect();
  puntero.x = e.clientX; puntero.y = e.clientY;
  puntero.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  rc.setFromCamera(puntero.ndc, cam);
}
function uvDePantalla(x, y) {
  const v = camara.video; if (!v || !camara.ok) return { u: 0.5, v: 0.5 };
  const W = window.innerWidth, Hh = window.innerHeight, esc = Math.max(W / camara.ancho, Hh / camara.alto);
  const dw = camara.ancho * esc, dh = camara.alto * esc;
  return { u: (x - (W - dw) / 2) / dw, v: (y - (Hh - dh) / 2) / dh, z: 1 };
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (app.modo !== '2d') return;
  audio.iniciar();
  rayoPantalla(e);
  const hits = rc.intersectObjects(panelesInteractivos(), false);
  if (hits.length) { const p = hits[0].object.userData.panel; const b = hits[0].uv ? p.botonEnUV(hits[0].uv) : null; if (b) clic(p, b.id); return; }
  if (modelo) {
    const s = new THREE.Sphere(modelo.grupo.position, modelo.r * modelo.esc + 0.02);
    if (rc.ray.intersectsSphere(s)) { puntero.arrastre = { x: e.clientX, y: e.clientY }; modelo.girando = false; renderer.domElement.setPointerCapture(e.pointerId); return; }
  }
  // espacio vacío: un clic analiza ese punto; arrastrar dibuja un recuadro y analiza solo lo de adentro
  puntero.sel = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
  try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (app.modo !== '2d') return;
  rayoPantalla(e); puntero.dentro = true;
  if (puntero.sel) { puntero.sel.x1 = e.clientX; puntero.sel.y1 = e.clientY; }
  if (puntero.arrastre && modelo) {
    const dx = e.clientX - puntero.arrastre.x, dy = e.clientY - puntero.arrastre.y;
    modelo.grupo.rotateOnWorldAxis(ARRIBA, dx * 0.01);
    modelo.grupo.rotateOnWorldAxis(_v1.set(1, 0, 0).applyQuaternion(cam.quaternion), dy * 0.01);
    puntero.arrastre = { x: e.clientX, y: e.clientY };
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  puntero.arrastre = null;
  const sel = puntero.sel; puntero.sel = null;
  if (!sel || app.modo !== '2d') return;
  rayoPantalla(e);
  const w = Math.abs(sel.x1 - sel.x0), h = Math.abs(sel.y1 - sel.y0);
  if (w > 24 && h > 24) {
    const a = uvDePantalla(Math.min(sel.x0, sel.x1), Math.min(sel.y0, sel.y1)), b = uvDePantalla(Math.max(sel.x0, sel.x1), Math.max(sel.y0, sel.y1));
    const r = { u0: clamp(a.u, 0, 1), v0: clamp(a.v, 0, 1), u1: clamp(b.u, 0, 1), v1: clamp(b.v, 0, 1) };
    if (r.u1 - r.u0 > 0.02 && r.v1 - r.v0 > 0.02) {
      rayoPantalla({ clientX: (sel.x0 + sel.x1) / 2, clientY: (sel.y0 + sel.y1) / 2 });
      analizarEncuadre(r, 1, rc.ray.origin.clone().addScaledVector(rc.ray.direction, 1.0));
    }
    return;
  }
  const uv = uvDePantalla(sel.x0, sel.y0);
  const punto = rc.ray.origin.clone().addScaledVector(rc.ray.direction, 1.0);
  analizarSenalado({ punto, dist: 1, uv, det: camara.buscar(uv.u, uv.v) });
});
renderer.domElement.addEventListener('pointerleave', () => { puntero.dentro = false; });
renderer.domElement.addEventListener('wheel', (e) => {
  if (app.modo !== '2d' || !modelo) return;
  modelo.escObj = clamp(modelo.escObj * (e.deltaY < 0 ? 1.1 : 0.9), 0.02, 12); e.preventDefault();
}, { passive: false });
function interaccionPuntero() {
  const etq = etiquetasMano[0];
  etq.visible = false;
  const hov = new Map();
  if (puntero.dentro) {
    const hits = rc.intersectObjects(panelesInteractivos(), false);
    if (hits.length) { const p = hits[0].object.userData.panel; const b = hits[0].uv ? p.botonEnUV(hits[0].uv) : null; if (b) hov.set(p, b.id); }
    else if (camara.ok) {
      const uv = uvDePantalla(puntero.x, puntero.y), d = camara.buscar(uv.u, uv.v);
      if (d) {
        etq.poner(d.es, Math.round(d.score * 100) + '% · Clic para analizar'); etq.visible = true;
        const se = escala2d(etq, 1.3, 0.85);
        etq.grupo.position.copy(rc.ray.origin).addScaledVector(rc.ray.direction, 0.85).addScaledVector(_v1.set(1, 0, 0).applyQuaternion(cam.quaternion), etq.ancho * se * 0.42).addScaledVector(_v2.set(0, 1, 0).applyQuaternion(cam.quaternion), etq.alto * se * 0.55);
        etq.grupo.quaternion.copy(cam.quaternion); etq.grupo.scale.setScalar(se);
      }
    }
  }
  for (const [p] of hoverPrevio) if (!hov.has(p)) p.ponerHover(null);
  for (const [p, id] of hov) p.ponerHover(id);
  hoverPrevio.clear(); for (const [p, id] of hov) hoverPrevio.set(p, id);
  dibujarCapa2d();
}
const _pp = new THREE.Vector3();
function rectPantalla(p) { // rectángulo que ocupa un holograma en la pantalla
  if (!p || !p.visible || !p.grupo.parent) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [sx, sy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
    _pp.set(sx * p.ancho, sy * p.alto, 0); p.mesh.localToWorld(_pp); _pp.project(cam);
    const x = ((_pp.x + 1) / 2) * window.innerWidth, y = ((1 - _pp.y) / 2) * window.innerHeight;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
function dibujarCapa2d() {
  const c = $('capa2d'); if (!c) return;
  const g = c.getContext('2d');
  if (c.width !== window.innerWidth || c.height !== window.innerHeight) { c.width = window.innerWidth; c.height = window.innerHeight; }
  g.clearRect(0, 0, c.width, c.height);
  if (!camara.ok || app.arrancando) return;
  const W = c.width, Hh = c.height, esc = Math.max(W / camara.ancho, Hh / camara.alto), dw = camara.ancho * esc, dh = camara.alto * esc, ox = (W - dw) / 2, oy = (Hh - dh) / 2;
  const px = Hh / 720; // crece con la ventana, igual que los hologramas
  const F = (peso, tam) => `${peso} ${Math.round(tam * px)}px "Saira Semi Condensed", Saira, sans-serif`;
  const esquinas = (x, y, w, h, L) => {
    g.beginPath();
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(cx + sx * L, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + sy * L); }
    g.stroke();
  };
  // nodo de luz, nombre y detalle sobre un velo oscuro que se desvanece
  const rotulo = (x, yBase, titulo, detalle, col) => {
    g.font = F(500, 13); const wt = g.measureText(titulo).width;
    g.font = F(400, 11); const wd = detalle ? g.measureText(detalle).width : 0;
    const h = 21 * px, w = 18 * px + wt + (detalle ? 7 * px + wd : 0) + 16 * px, y = Math.max(6 * px, yBase - h);
    x = Math.max(6 * px, Math.min(x, g.canvas.width - w - 6 * px)); // si el objeto se sale de la ventana, el rótulo no
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, 'rgba(1,8,20,0.66)'); gr.addColorStop(0.75, 'rgba(1,8,20,0.48)'); gr.addColorStop(1, 'rgba(1,8,20,0)');
    g.fillStyle = gr; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill();
    g.strokeStyle = col; g.lineWidth = Math.max(1, 1.2 * px); g.beginPath(); g.arc(x + 9.5 * px, y + h / 2, 3.8 * px, 0, Math.PI * 2); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(x + 9.5 * px, y + h / 2, 1.5 * px, 0, Math.PI * 2); g.fill();
    g.font = F(500, 13); g.fillStyle = '#eefbff'; g.fillText(titulo, x + 18 * px, y + h / 2 + 4.6 * px);
    if (detalle) { g.font = F(400, 11); g.fillStyle = 'rgba(164,214,255,0.8)'; g.fillText(detalle, x + 18 * px + wt + 7 * px, y + h / 2 + 4.2 * px); }
  };
  const sel = puntero.sel;
  if (sel && Math.abs(sel.x1 - sel.x0) > 6 && Math.abs(sel.y1 - sel.y0) > 6) {
    const x = Math.min(sel.x0, sel.x1), y = Math.min(sel.y0, sel.y1), w = Math.abs(sel.x1 - sel.x0), h = Math.abs(sel.y1 - sel.y0);
    g.fillStyle = 'rgba(157,233,255,0.07)'; g.fillRect(x, y, w, h);
    g.lineWidth = Math.max(1, px); g.strokeStyle = 'rgba(157,233,255,0.5)'; g.strokeRect(x + 0.5, y + 0.5, w, h);
    g.lineWidth = 2 * px; g.strokeStyle = '#9de9ff'; esquinas(x, y, w, h, Math.min(16 * px, w / 4, h / 4));
    rotulo(x, y - 5 * px, 'Suelte para analizar solo esto', '', '#9de9ff');
  }
  if (seg.activo && seg.caja) {
    const k = seg.caja, x = ox + k.x * dw, y = oy + k.y * dh, w = k.w * dw, h = k.h * dh;
    const col = seg.pausado ? '#8fb3cc' : seg.perdido ? '#ffb54a' : '#6bf0c6';
    g.globalAlpha = 0.5; g.lineWidth = Math.max(1, px); g.strokeStyle = col; g.strokeRect(x, y, w, h); g.globalAlpha = 1;
    g.lineWidth = 2.4 * px; esquinas(x, y, w, h, Math.min(22 * px, w / 3, h / 3));
  }
  if (!estado.etiquetas) return;
  // lo que tapan los hologramas no se marca (si no, las etiquetas se cruzan con la ficha)
  const tapados = [pSalud, pEnergia, pMusica, pResp, pSeg, pArchivo, modelo?.controles, ...fichas.map((f) => f.tarjeta), ...fichas.map((f) => f.etq)].map(rectPantalla).filter(Boolean);
  const tapado = (x, y) => tapados.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  for (const d of camara.det) {
    if (d.score < 0.45) continue;
    const x = ox + d.x * dw, y = oy + d.y * dh, w = d.w * dw, h = d.h * dh;
    if (tapado(x + w / 2, y + h / 2) || tapado(x + 40 * px, y - 10 * px)) continue;
    g.lineWidth = Math.max(1, 1.4 * px); g.strokeStyle = 'rgba(157,233,255,0.82)';
    esquinas(x, y, w, h, Math.min(14 * px, w / 4, h / 4));
    rotulo(x - 2 * px, y - 4 * px, d.es, Math.round(d.score * 100) + '%', '#3b8fff');
  }
}

function ajustarTamano() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  cam.aspect = window.innerWidth / window.innerHeight; cam.updateProjectionMatrix();
}
window.addEventListener('resize', () => { if (!renderer.xr.isPresenting) ajustarTamano(); });

// ================================================================
//  BUCLE
// ================================================================
let ultimo = 0;
renderer.setAnimationLoop((ms, frame) => {
  const dt = ultimo ? clamp((ms - ultimo) / 1000, 0.001, 0.1) : 1 / 72;
  ultimo = ms; app.t += dt; H.reloj.value = app.t; H.cuadro.n++;
  app.fps += (1 / dt - app.fps) * 0.05;
  if (app.modo === 'xr' && frame) {
    const ref = renderer.xr.getReferenceSpace();
    const vp = ref && frame.getViewerPose(ref);
    if (vp) cabeza.fromArray(vp.transform.matrix);
    try { cuarto.actualizar(frame, ref); } catch (e) { /* sin datos del cuarto */ }
  } else { cam.updateMatrixWorld(); cabeza.copy(cam.matrixWorld); }
  cabeza.decompose(posCabeza, quatCabeza, _v1);
  adelante.set(0, 0, -1).applyQuaternion(quatCabeza);
  derecha.set(1, 0, 0).applyQuaternion(quatCabeza);
  if (app.modo === 'portada') { portadaTick(); return; }
  camara.tick(performance.now());
  if (app.modo === 'xr') { for (const h of manos) { h.actualizar(dt); h.actualizarEsqueleto(); } interaccionManos(dt); }
  else interaccionPuntero(dt);
  tickSeguimiento(dt);
  for (const f of [...fichas]) f.tick(dt);
  actualizarModelo(dt);
  actualizarRig(dt);
  actualizarDock(dt);
  actualizarEtiquetasDet(dt);
  actualizarCalib();
  cuarto.tick(dt);
  renderer.render(scene, cam);
});

// ================================================================
//  PORTADA (ajustes antes de entrar)
// ================================================================
function avisoPortal(t) { const a = $('estXR'); if (a) { a.textContent = t; a.className = 'estado mal'; } }
function pintarDiag(pasos) {
  const ol = $('diag'); if (!ol) return;
  ol.textContent = '';
  for (const p of pasos) {
    const li = document.createElement('li'); li.className = p.estado;
    const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = ICONO[p.estado] || '·';
    const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = p.titulo;
    const t = document.createElement('div'); t.className = 'txt'; t.textContent = p.texto;
    d.append(b, t); li.append(ic, d); ol.append(li);
  }
}
function marcar(id, ok, txt) { const e = $(id); if (!e) return; e.textContent = txt; e.className = 'estado ' + (ok === true ? 'bien' : ok === false ? 'mal' : ''); }
function actualizarPortada() {
  if (estado.clave && app.ultimoError && Date.now() - app.ultimoError.t < 3600e3) marcar('estClave', false, 'Último error: ' + app.ultimoError.msg);
  else marcar('estClave', estado.clave ? true : null, estado.clave ? 'Clave guardada en este visor.' : 'Sin clave: Jarvis podrá ver y hablar, pero no analizar ni buscar música en YouTube.');
  marcar('estCam', camara.ok ? true : null, camara.ok ? 'Cámara: ' + camara.etiqueta + ' (' + camara.ancho + '×' + camara.alto + ')' + (camara.detListo ? ' · detector listo' : camara.detError ? ' · detector: ' + camara.detError : ' · cargando detector…') : camara.error || 'Cámara sin activar.');
  marcar('estMic', voz.micOk ? true : null, voz.micOk ? 'Micrófono activo.' : 'Micrófono sin activar.');
  marcar('estEntreno', estado.plantillas.length >= 2 ? true : null, estado.plantillas.length >= 2 ? '«' + estado.nombre + '» entrenado. Pruébalo: di «' + estado.nombre + '».' : 'Sin entrenar (también funciona, pero gasta más del visor).');
  const vt = $('vistaTxt'); if (vt) vt.hidden = camara.ok;
  const m = $('estMusica'); if (m) m.textContent = musica.modo === 'parado' ? '' : (musica.modo === 'sonando' ? '♪ ' : '') + musica.titulo;
}
let tPortal = 0;
function portadaTick() {
  if ((tPortal += 1) % 4) return;
  const barra = $('nivelMic'); if (barra) barra.style.width = clamp((app.nivelDb + 70) / 55, 0, 1) * 100 + '%';
  // vista previa de la cámara con los recuadros del detector local
  const c = $('vistaCam'); if (!c || !camara.ok) return;
  camara.tick(performance.now(), 250);
  const g = c.getContext('2d');
  const W = c.clientWidth || 320, Hh = Math.round((W * camara.alto) / camara.ancho) || 240;
  if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; c.style.height = Hh + 'px'; }
  g.drawImage(camara.video, 0, 0, W, Hh);
  g.lineWidth = 2; g.font = '600 13px Rajdhani, sans-serif';
  for (const d of camara.det) {
    if (d.score < 0.4) continue;
    g.strokeStyle = '#7ae6ff'; g.strokeRect(d.x * W, d.y * Hh, d.w * W, d.h * Hh);
    const t = d.es + ' ' + Math.round(d.score * 100) + '%';
    g.fillStyle = 'rgba(3,14,32,0.8)'; g.fillRect(d.x * W, d.y * Hh - 16, g.measureText(t).width + 8, 16);
    g.fillStyle = '#9feaff'; g.fillText(t, d.x * W + 4, d.y * Hh - 4);
  }
}

function iniciarPortada() {
  const clave = $('clave'), modeloSel = $('modelo'), nombre = $('nombreIA'), vozSel = $('vozTTS'), oidoSel = $('oido');
  clave.value = estado.clave ? '••••••••••' + estado.clave.slice(-4) : '';
  modeloSel.value = estado.modelo; nombre.value = estado.nombre; vozSel.value = estado.vozTTS; oidoSel.value = estado.oido;
  $('autoTomar').checked = estado.autoTomar; $('etiquetas').checked = estado.etiquetas; $('hablar').checked = estado.hablar;
  $('btnGuardarClave').onclick = () => {
    const v = clave.value.trim();
    if (v && !v.startsWith('••')) { estado.clave = v; guardar(true); clave.value = '••••••••••' + v.slice(-4); }
    actualizarPortada();
  };
  $('btnBorrarClave').onclick = () => { estado.clave = ''; guardar(true); clave.value = ''; actualizarPortada(); };
  $('btnDiag').onclick = async () => {
    const b = $('btnDiag');
    if (b.disabled) return;
    b.disabled = true; b.textContent = 'PROBANDO…';
    $('diag').hidden = false; $('btnCopiarDiag').hidden = true;
    audio.iniciar();
    let pasos = [];
    try { pasos = await diagnosticar(pintarDiag); } catch (e) { pasos.push({ titulo: 'Diagnóstico', estado: 'mal', texto: String(e?.message || e) }); pintarDiag(pasos); }
    b.disabled = false; b.textContent = 'DIAGNÓSTICO';
    app.textoDiag = textoDiagnostico(pasos);
    $('btnCopiarDiag').hidden = false; $('btnCopiarDiag').textContent = 'COPIAR RESULTADO';
  };
  $('btnCopiarDiag').onclick = async () => {
    try { await navigator.clipboard.writeText(app.textoDiag || ''); $('btnCopiarDiag').textContent = 'COPIADO'; }
    catch (e) { $('btnCopiarDiag').textContent = 'NO SE PUDO COPIAR'; }
  };
  $('btnProbarClave').onclick = async () => {
    if (!estado.clave) { marcar('estClave', false, 'Primero guarda la clave.'); return; }
    marcar('estClave', null, 'Probando…');
    try { await IA.probarClave(estado.clave, idModelo()); app.ultimoError = null; app.errorIA = false; marcar('estClave', true, 'Conexión con Claude correcta (' + (IA.MODELOS_IA[estado.modelo] || IA.MODELOS_IA.rapido).nombre + ').'); }
    catch (e) { marcar('estClave', false, e.message); }
  };
  modeloSel.onchange = () => { estado.modelo = modeloSel.value; guardar(); };
  nombre.onchange = () => { estado.nombre = nombre.value.trim() || 'Jarvis'; guardar(); actualizarPortada(); };
  vozSel.onchange = () => { estado.vozTTS = vozSel.value; guardar(); voz.habla?.terminate(); voz.habla = null; voz.hablaLista = false; prepararSistemas.clips = null; };
  oidoSel.onchange = () => { estado.oido = oidoSel.value; guardar(); voz.oido?.terminate(); voz.oido = null; voz.oidoListo = false; if (voz.micOk) voz.iniciarOido(); };
  $('autoTomar').onchange = (e) => { estado.autoTomar = e.target.checked; guardar(); };
  $('etiquetas').onchange = (e) => { estado.etiquetas = e.target.checked; guardar(); };
  $('hablar').onchange = (e) => { estado.hablar = e.target.checked; guardar(); };
  $('btnPermisos').onclick = async () => {
    audio.iniciar();
    try { await camara.abrir($('camara')); camara.iniciarDetector(() => actualizarPortada()); } catch (e) { camara.error = 'Cámara: ' + (e.message || e.name); }
    try { await voz.abrirMic(); voz.iniciarOido(); } catch (e) { marcar('estMic', false, 'Micrófono: ' + (e.message || e.name)); }
    actualizarPortada();
    prepararSistemas();
  };
  $('btnEntrenar').onclick = async () => {
    audio.iniciar();
    if (!voz.micOk) { try { await voz.abrirMic(); voz.iniciarOido(); } catch (e) { marcar('estEntreno', false, 'Activa el micrófono primero.'); return; } }
    const nom = estado.nombre;
    marcar('estEntreno', null, `Di «${nom}» (1 de 3)…`);
    try {
      const r = await voz.entrenar({ veces: 3, alPaso: (n, msg) => marcar('estEntreno', null, msg || (n < 3 ? `Bien. Di «${nom}» otra vez (${n + 1} de 3)…` : 'Calculando…')) });
      marcar('estEntreno', true, `Listo: te reconozco al decir «${nom}». Pruébalo ahora.`);
      void r;
    } catch (e) { marcar('estEntreno', false, e.message); }
  };
  $('btnProbarVoz').onclick = async () => {
    audio.iniciar();
    marcar('estVoz', null, voz.hablaLista ? 'Hablando…' : 'Descargando la voz (la primera vez tarda)…');
    await prepararSistemas();
    await voz.decir('A sus órdenes, señor. Todos los sistemas están listos.');
    marcar('estVoz', voz.hablaLista ? true : null, voz.hablaLista ? 'Voz lista.' : voz.hablaFallo ? 'No cargó la voz neuronal; usaré subtítulos.' : '');
  };
  $('btnDescargar').onclick = () => { audio.iniciar(); voz.iniciarHabla(); voz.iniciarOido(); if (camara.ok) camara.iniciarDetector(); prepararSistemas(); };
  voz.alProgreso = (que, f) => { const b = $('prog-' + que); if (b) b.style.width = Math.round(f * 100) + '%'; const t = $('txt-' + que); if (t) t.textContent = f >= 1 ? 'listo' : Math.round(f * 100) + '%'; };
  $('btnAR').onclick = entrarAR;
  $('btnPantalla').onclick = entrarPantalla;
  $('btnSalir2d').onclick = salirPantalla;
  $('btn2dHablar').onclick = () => accionDock('hablar');
  $('btn2dArchivo').onclick = () => abrirArchivo();
  $('btn2dHud').onclick = () => ponerHud(!estado.hud);
  if (navigator.xr?.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-ar').then((ok) => { if (!ok) avisoPortal('Este navegador no tiene realidad mixta (immersive-ar). Ábrelo en el navegador del Quest 3/3S.'); }).catch(() => {});
  } else avisoPortal('Este navegador no tiene WebXR: puedes usar «Probar en pantalla».');
  // si ya dio permiso de cámara antes, se abre sola
  navigator.permissions?.query({ name: 'camera' }).then((p) => { if (p.state === 'granted') $('btnPermisos').click(); }).catch(() => {});
  navigator.getBattery?.().then((b) => {
    const upd = () => { app.bateria = { nivel: b.level, cargando: b.charging, real: true }; };
    upd(); b.addEventListener('levelchange', upd); b.addEventListener('chargingchange', upd);
  }).catch(() => {});
  actualizarPortada();
}

H.cargarFuentes();
iniciarPortada();
