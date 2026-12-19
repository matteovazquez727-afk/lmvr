// NEXO · voz: escucha «Jarvis» (sin tokens), transcribe con Whisper local y habla con Piper local.
import { audio } from './audio.js?v=7';
import { estado, guardar, normal, ahora } from './util.js?v=7';

// velocidad de cada voz (Davefx igual que en los videos: 1.0)
const VELOCIDAD = { 'es_ES-davefx-medium': 1.0, 'es_MX-ald-medium': 1.04 };
const OIDOS = { rapido: 'onnx-community/whisper-tiny', preciso: 'onnx-community/whisper-base' };
const SR = 16000;

// ---------- MFCC (huella de la voz) ----------
const NFFT = 512, VENT = 400, SALTO = 160, NMEL = 26, NCEP = 13;
const hamming = Float32Array.from({ length: VENT }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (VENT - 1)));
const melFiltros = (() => {
  const hz2mel = (f) => 2595 * Math.log10(1 + f / 700), mel2hz = (m) => 700 * (10 ** (m / 2595) - 1);
  const lo = hz2mel(60), hi = hz2mel(7600);
  const pts = Array.from({ length: NMEL + 2 }, (_, i) => Math.floor(((NFFT + 1) * mel2hz(lo + ((hi - lo) * i) / (NMEL + 1))) / SR));
  const f = [];
  for (let m = 1; m <= NMEL; m++) {
    const fila = new Float32Array(NFFT / 2 + 1);
    for (let k = pts[m - 1]; k < pts[m]; k++) fila[k] = (k - pts[m - 1]) / Math.max(1, pts[m] - pts[m - 1]);
    for (let k = pts[m]; k < pts[m + 1]; k++) fila[k] = (pts[m + 1] - k) / Math.max(1, pts[m + 1] - pts[m]);
    f.push(fila);
  }
  return f;
})();
const dct = Array.from({ length: NCEP }, (_, i) => Float32Array.from({ length: NMEL }, (_, j) => Math.cos((Math.PI * i * (j + 0.5)) / NMEL)));
const re = new Float32Array(NFFT), im = new Float32Array(NFFT);
function fft(r, m) {
  const n = r.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [r[i], r[j]] = [r[j], r[i]]; [m[i], m[j]] = [m[j], m[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const tr = r[b] * cr - m[b] * ci, ti = r[b] * ci + m[b] * cr;
        r[b] = r[a] - tr; m[b] = m[a] - ti; r[a] += tr; m[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
export function mfcc(x) {
  const frames = [];
  const n = Math.floor((x.length - VENT) / SALTO) + 1;
  const mel = new Float32Array(NMEL);
  for (let f = 0; f < n; f++) {
    const o = f * SALTO;
    re.fill(0); im.fill(0);
    for (let i = 0; i < VENT; i++) re[i] = (x[o + i] - 0.97 * (o + i > 0 ? x[o + i - 1] : 0)) * hamming[i];
    fft(re, im);
    for (let m = 0; m < NMEL; m++) {
      let s = 0; const fil = melFiltros[m];
      for (let k = 0; k <= NFFT / 2; k++) if (fil[k]) s += fil[k] * (re[k] * re[k] + im[k] * im[k]);
      mel[m] = Math.log(s + 1e-8);
    }
    const c = new Float32Array(NCEP - 1);
    let norma = 0;
    for (let i = 1; i < NCEP; i++) { let s = 0; for (let j = 0; j < NMEL; j++) s += dct[i][j] * mel[j]; c[i - 1] = s; norma += s * s; }
    norma = Math.sqrt(norma) || 1;
    for (let i = 0; i < c.length; i++) c[i] /= norma; // forma del sonido, no su volumen
    frames.push(c);
  }
  // (sin normalizar por promedio: la plantilla y lo que oye salen del mismo micrófono, y así
  //  «Jarvis» al inicio de una frase larga se parece igual que dicho solo)
  return frames;
}
const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };

// DTW: costo de alinear la plantilla T dentro del inicio del segmento S. Devuelve {costo, fin} (fin en cuadros de S)
export function dtwBuscar(T, S, maxInicio) {
  const m = T.length, n = S.length;
  if (!m || !n) return { costo: Infinity, fin: 0 };
  let prev = new Float32Array(n).fill(Infinity), prevL = new Float32Array(n);
  let cur = new Float32Array(n), curL = new Float32Array(n);
  for (let j = 0; j < n; j++) { if (j <= maxInicio) { prev[j] = dist(T[0], S[j]); prevL[j] = 1; } }
  for (let i = 1; i < m; i++) {
    cur.fill(Infinity);
    for (let j = 0; j < n; j++) {
      const d = dist(T[i], S[j]);
      let best = prev[j], L = prevL[j] + 1;
      if (j > 0 && prev[j - 1] <= best) { best = prev[j - 1]; L = prevL[j - 1] + 1; }
      if (j > 0 && cur[j - 1] < best) { best = cur[j - 1]; L = curL[j - 1] + 1; }
      if (best < Infinity) { cur[j] = best + d; curL[j] = L; }
    }
    [prev, cur] = [cur, prev]; [prevL, curL] = [curL, prevL];
  }
  let costo = Infinity, fin = 0;
  for (let j = 0; j < n; j++) { const c = prev[j] / Math.max(prevL[j], m); if (c < costo) { costo = c; fin = j; } }
  return { costo, fin };
}
export function dtwCompleto(A, B) {
  const r = dtwBuscar(A, B, 3);
  return r.costo;
}

// ---------- palabra de activación por texto (respaldo) ----------
function patronNombre() {
  const n = normal(estado.nombre || 'jarvis');
  const extra = n && n !== 'jarvis' ? '|' + n.replace(/[^a-zñ ]/g, '') : '';
  return new RegExp('\\b(?:(?:j|y|h|g|f|x|ch|ll|sh)?h?[ae]r[vbmw][iye]?[sz]?' + extra + ')\\b');
}
export function separarDespertar(texto) {
  const n = normal(texto);
  const re = patronNombre();
  const m = n.match(re);
  if (!m) return null;
  return n.slice(m.index + m[0].length).trim();
}
const ALUCINACIONES = /(gracias por ver|suscribete|subtitulos|amara org|gracias por su atencion|musica de fondo|^\s*$)/;

// ---------- voz (salida) ----------
function prepararTexto(t) {
  return String(t || '')
    .replace(/[*_#`>|~]/g, ' ')
    .replace(/(\d)\s*[x×]\s*(\d)/g, '$1 por $2')
    .replace(/(\d)\s*cm\b/gi, '$1 centímetros').replace(/(\d)\s*mm\b/gi, '$1 milímetros')
    .replace(/(\d)\s*kg\b/gi, '$1 kilos').replace(/(\d)\s*g\b/g, '$1 gramos').replace(/(\d)\s*ml\b/gi, '$1 mililitros')
    .replace(/(\d)\s*m\b/g, '$1 metros').replace(/(\d)\s*km\b/gi, '$1 kilómetros').replace(/(\d)\s*°\s*C\b/g, '$1 grados')
    .replace(/(\d)\s*%/g, '$1 por ciento').replace(/\s+/g, ' ').trim();
}
function enFrases(t) {
  const partes = prepararTexto(t).match(/[^.!?¡¿;]+[.!?;]*|[¡¿][^.!?]+[.!?]*/g) || [];
  const out = [];
  for (let p of partes) {
    p = p.trim(); if (!p) continue;
    while (p.length > 170) { const k = p.lastIndexOf(',', 160); const c = k > 40 ? k + 1 : 160; out.push(p.slice(0, c)); p = p.slice(c).trim(); }
    if (p) out.push(p);
  }
  return out;
}

export const voz = {
  // estado
  micOk: false, oidoListo: false, hablaLista: false, escuchando: false,
  alComando: null,     // (texto, {despertar}) => void
  alEstado: null,      // (tipo, texto)  tipo: 'oyendo' | 'procesando' | 'despierto' | 'inactivo' | 'error'
  alNivel: null,       // (dB)
  alSegmento: null,    // para el entrenamiento: (pcm16k) => boolean (true = lo consumió)
  alProgreso: null,    // (que, fraccion)
  nivelDb: -90,
  ventanaHasta: 0,     // escucha sin palabra de activación hasta este momento (s)
  ocupado: false,
  pendiente: null,

  // ---------- micrófono ----------
  async abrirMic() {
    if (this.micOk) return true;
    const ctx = audio.iniciar();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.stream = stream;
    const codigo = `class C extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}process(i){const c=i[0]&&i[0][0];if(c){for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===1024){this.port.postMessage(this.b.slice(0));this.n=0}}}return true}}registerProcessor('nexo-mic',C)`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([codigo], { type: 'application/javascript' })));
    const src = ctx.createMediaStreamSource(stream);
    const nodo = new AudioWorkletNode(ctx, 'nexo-mic');
    const mudo = ctx.createGain(); mudo.gain.value = 0;
    src.connect(nodo).connect(mudo).connect(ctx.destination);
    this.razon = ctx.sampleRate / SR;
    this.pos = 0; this.resto = new Float32Array(0);
    nodo.port.onmessage = (e) => this._entrada(e.data);
    this.micOk = true;
    this.escuchando = true;
    return true;
  },

  // baja la tasa a 16 kHz promediando
  _entrada(bloque) {
    const r = this.razon;
    const datos = new Float32Array(this.resto.length + bloque.length);
    datos.set(this.resto); datos.set(bloque, this.resto.length);
    const n = Math.floor((datos.length - 1) / r);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = i * r, b = Math.min(datos.length, (i + 1) * r);
      let s = 0, c = 0;
      for (let k = Math.floor(a); k < b; k++) { s += datos[k]; c++; }
      out[i] = c ? s / c : 0;
    }
    this.resto = datos.slice(Math.floor(n * r));
    this._vad(out);
  },

  // ---------- detector de voz (VAD) por energía ----------
  buf: new Float32Array(SR * 12), escrito: 0, cuadro: new Float32Array(320), nc: 0,
  piso: -58, enVoz: false, sobre: 0, bajo: 0, inicio: 0,
  _vad(x) {
    for (let i = 0; i < x.length; i++) {
      this.buf[this.escrito % this.buf.length] = x[i];
      this.escrito++;
      this.cuadro[this.nc++] = x[i];
      if (this.nc === 320) { this.nc = 0; this._cuadro(); }
    }
  },
  _cuadro() {
    let s = 0; for (const v of this.cuadro) s += v * v;
    const db = 10 * Math.log10(s / 320 + 1e-10);
    this.nivelDb = db;
    this.alNivel?.(db);
    const bloqueado = audio.hablando || !this.escuchando;
    if (!this.enVoz) {
      this.piso = db < this.piso ? this.piso + (db - this.piso) * 0.25 : this.piso + (db - this.piso) * 0.004;
      if (!bloqueado && db > Math.max(this.piso + 11, -50)) {
        if (++this.sobre >= 4) { this.enVoz = true; this.bajo = 0; this.inicio = this.escrito - 320 * (4 + 16); this.alEstado?.('oyendo'); this.alVozInicio?.(); }
      } else this.sobre = 0;
    } else {
      if (db < this.piso + 6) this.bajo++; else this.bajo = 0;
      const largo = (this.escrito - this.inicio) / SR;
      if (this.bajo >= 36 || largo > 9) {
        this.enVoz = false; this.sobre = 0;
        const fin = this.escrito - 320 * Math.max(0, this.bajo - 6);
        const ini = Math.max(this.inicio, this.escrito - this.buf.length + 1);
        const pcm = new Float32Array(Math.max(0, fin - ini));
        for (let k = 0; k < pcm.length; k++) pcm[k] = this.buf[(ini + k) % this.buf.length];
        this.alEstado?.('inactivo');
        this._segmento(pcm);
      }
    }
  },

  async _segmento(pcm) {
    const dur = pcm.length / SR;
    if (dur < 0.28) return;
    if (this.alSegmento && this.alSegmento(pcm)) return; // entrenamiento
    const enVentana = ahora() < this.ventanaHasta;
    if (enVentana) { this.ventanaHasta = 0; this._transcribir(pcm, { sinDespertar: true }); return; }
    if (estado.plantillas.length >= 2 && estado.umbral > 0) {
      const S = mfcc(pcm.subarray(0, Math.min(pcm.length, SR * 2)));
      let mejor = { costo: Infinity, fin: 0 };
      for (const T of estado.plantillas) {
        const r = dtwBuscar(T, S, 45);
        if (r.costo < mejor.costo) mejor = r;
      }
      this.ultimoCosto = mejor.costo;
      if (mejor.costo <= estado.umbral) {
        const corte = Math.min(pcm.length, (mejor.fin + 3) * SALTO + VENT);
        const resto = pcm.subarray(corte);
        // ¿después de «Jarvis» hubo más voz o solo silencio? (Whisper inventa frases con el silencio)
        if (resto.length / SR < 0.45 || segundosConVoz(resto, pcm) < 0.3) { this.alComando?.('', { despertar: true }); return; }
        this.alEstado?.('despierto');
        this._transcribir(resto, { sinDespertar: true, despertado: true });
        return;
      }
      if (mejor.costo > estado.umbral * 1.25 || dur > 6) return; // claramente no era «Jarvis»: no gasta CPU
    }
    if (dur > 7) return;
    this._transcribir(pcm, { sinDespertar: false });
  },

  // ---------- Whisper ----------
  oido: null, idOido: 0, esperas: new Map(),
  iniciarOido() {
    if (this.oido) return;
    this.oido = new Worker(new URL('../workers/oido.js?v=7', import.meta.url), { type: 'module' });
    this.oido.onmessage = (e) => {
      const m = e.data;
      if (m.tipo === 'progreso') this.alProgreso?.('oido', m.f);
      else if (m.tipo === 'listo') { this.oidoListo = true; this.alProgreso?.('oido', 1); }
      else if (m.tipo === 'texto' || m.tipo === 'error') { const r = this.esperas.get(m.id); this.esperas.delete(m.id); r?.(m); }
    };
    this.oido.onerror = () => { this.oido = null; this.oidoListo = false; };
    this.oido.postMessage({ tipo: 'cargar', modelo: OIDOS[estado.oido] || OIDOS.rapido });
  },
  async oir(pcm) {
    this.iniciarOido();
    const id = ++this.idOido;
    return new Promise((res) => {
      this.esperas.set(id, res);
      this.oido.postMessage({ tipo: 'oir', id, pcm, modelo: OIDOS[estado.oido] || OIDOS.rapido }, [pcm.buffer]);
    });
  },
  async _transcribir(pcm, { sinDespertar, despertado }) {
    if (this.ocupado) { this.pendiente = { pcm: pcm.slice(), sinDespertar, despertado }; return; }
    this.ocupado = true;
    this.alEstado?.('procesando');
    try {
      const r = await this.oir(pcm.slice());
      const texto = (r.texto || '').trim();
      if (r.tipo === 'error') this.alEstado?.('error', r.msg);
      else if (texto && !ALUCINACIONES.test(normal(texto))) {
        if (sinDespertar) this.alComando?.(texto, { despertado: !!despertado, original: texto });
        else {
          const resto = separarDespertar(texto);
          if (resto !== null) {
            if (!resto) this.alComando?.('', { despertar: true, original: texto });
            else this.alComando?.(resto, { despertado: true, original: texto });
          }
        }
      }
    } finally {
      this.ocupado = false;
      this.alEstado?.('inactivo');
      if (this.pendiente) { const p = this.pendiente; this.pendiente = null; this._transcribir(p.pcm, p); }
    }
  },
  escucharSin(seg = 7) { this.ventanaHasta = ahora() + seg; },

  // ---------- entrenamiento de «Jarvis» ----------
  entrenar({ veces = 3, alPaso }) {
    const huellas = [];
    return new Promise((res, rej) => {
      const limite = setTimeout(() => { this.alSegmento = null; rej(new Error('No te escuché. Revisa el micrófono.')); }, 40000);
      this.alSegmento = (pcm) => {
        const dur = pcm.length / SR;
        if (dur < 0.3 || dur > 2.2) { alPaso?.(huellas.length, 'Di solo «' + (estado.nombre || 'Jarvis') + '», corto.'); return true; }
        // recorta silencio de las orillas por energía
        const f = mfcc(recortar(pcm));
        if (f.length < 15) { alPaso?.(huellas.length, 'Muy corto, otra vez.'); return true; }
        huellas.push(f);
        alPaso?.(huellas.length, '');
        if (huellas.length >= veces) {
          clearTimeout(limite);
          this.alSegmento = null;
          let s = 0, c = 0;
          for (let i = 0; i < huellas.length; i++) for (let j = 0; j < huellas.length; j++) if (i !== j) { s += dtwCompleto(huellas[i], huellas[j]); c++; }
          const intra = s / Math.max(1, c);
          estado.plantillas = huellas.map((h) => h.map((c2) => Array.from(c2, (v) => Math.round(v * 1000) / 1000)));
          estado.umbral = Math.round(intra * 1.95 * 10000) / 10000;
          guardar(true);
          res({ intra, umbral: estado.umbral });
        }
        return true;
      };
    });
  },

  // ---------- hablar ----------
  habla: null, idHabla: 0, esperasHabla: new Map(), cargandoVoz: null,
  iniciarHabla() {
    if (this.habla) return this.cargandoVoz;
    this.habla = new Worker(new URL('../workers/habla.js?v=7', import.meta.url), { type: 'module' });
    this.cargandoVoz = new Promise((res) => {
      this.habla.onmessage = (e) => {
        const m = e.data;
        if (m.tipo === 'progreso') this.alProgreso?.('voz', m.f);
        else if (m.tipo === 'listo') { this.hablaLista = true; this.alProgreso?.('voz', 1); res(true); }
        else if (m.tipo === 'audio' || m.tipo === 'error') {
          if (m.tipo === 'error' && !this.hablaLista) res(false);
          const r = this.esperasHabla.get(m.id); this.esperasHabla.delete(m.id); r?.(m);
        }
      };
      this.habla.onerror = () => { this.hablaFallo = true; res(false); };
    });
    this.habla.postMessage({ tipo: 'cargar', voz: estado.vozTTS });
    return this.cargandoVoz;
  },
  sintetizar(texto) {
    this.iniciarHabla();
    const id = ++this.idHabla;
    return new Promise((res) => {
      this.esperasHabla.set(id, res);
      this.habla.postMessage({ tipo: 'decir', id, texto, voz: estado.vozTTS, velocidad: VELOCIDAD[estado.vozTTS] || 1 });
    });
  },
  // Dice un texto. clip = nombre de frase pregrabada (sale al instante)
  async decir(texto, { clip, interrumpir = false, sinSub = false } = {}) {
    if (!texto && !clip) return;
    if (interrumpir) audio.callar();
    if (!estado.hablar) { if (texto && !sinSub) audio.alHablar?.(texto); return; }
    if (clip && audio.clips[clip]) return audio.clip(clip, { sinSub });
    const frases = enFrases(texto);
    if (!frases.length) return;
    if (!this.hablaLista) { this.iniciarHabla(); this._respaldo(texto, sinSub); return; } // la voz aún se descarga: subtítulos ya
    if (!this.hablaFallo) {
      this.iniciarHabla();
      // pide todas las frases en orden; cada una suena en cuanto está lista
      const pedidas = frases.map((f) => this.sintetizar(f));
      let ultima = null;
      for (let i = 0; i < pedidas.length; i++) {
        const r = await pedidas[i];
        if (r.tipo === 'audio') ultima = audio.pcm(r.pcm, r.sr, sinSub ? '' : frases[i]);
        else if (i === 0) { this._respaldo(texto, sinSub); return; }
      }
      return ultima;
    }
    this._respaldo(texto, sinSub);
  },
  _respaldo(texto, sinSub = false) {
    try {
      if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
        const u = new SpeechSynthesisUtterance(prepararTexto(texto));
        u.lang = 'es-MX'; u.rate = 1.02;
        speechSynthesis.speak(u);
      }
    } catch (e) { /* sin voz */ }
    if (!sinSub) audio.alHablar?.(texto);
  },
};

// segundos de «x» que suenan fuerte comparados con el pico de todo el segmento
function segundosConVoz(x, todo) {
  const n = 320, db = (a, i) => { let e = 0; for (let k = i; k < Math.min(a.length, i + n); k++) e += a[k] * a[k]; return 10 * Math.log10(e / n + 1e-10); };
  let pico = -200; for (let i = 0; i + n <= todo.length; i += n) pico = Math.max(pico, db(todo, i));
  let c = 0; for (let i = 0; i + n <= x.length; i += n) if (db(x, i) > pico - 22) c++;
  return (c * n) / SR;
}

function recortar(pcm) {
  const n = 320; let a = 0, b = pcm.length;
  const e = (i) => { let s = 0; for (let k = i; k < Math.min(pcm.length, i + n); k++) s += pcm[k] * pcm[k]; return 10 * Math.log10(s / n + 1e-10); };
  let max = -200; for (let i = 0; i < pcm.length; i += n) max = Math.max(max, e(i));
  while (a < b - n && e(a) < max - 28) a += n;
  while (b - n > a && e(b - n) < max - 28) b -= n;
  return pcm.subarray(Math.max(0, a - 480), Math.min(pcm.length, b + 480));
}
