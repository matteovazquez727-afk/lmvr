// NEXO · cámara del visor (passthrough del Quest 3 por getUserMedia), fotos y detector local de objetos
import * as THREE from 'three';
import { estado, ESPANOL } from './util.js';

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export const camara = {
  video: null, stream: null, ok: false, etiqueta: '', error: '',
  det: [], tDet: 0, detListo: false, detError: '', msDet: 0, worker: null, ocupado: false, idDet: 0,
  // posición aproximada de la cámara RGB izquierda del Quest 3 respecto al centro de los ojos (m)
  desfase: new THREE.Vector3(-0.032, -0.016, -0.075),
  focal: 0.677, // distancia focal / ancho de la imagen (aprox.); se ajusta con la calibración

  async abrir(video) {
    this.video = video;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no da acceso a cámaras.');
    const pedir = (v) => navigator.mediaDevices.getUserMedia({ audio: false, video: v });
    let s;
    try { s = await pedir({ facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } }); }
    catch (e) { s = await pedir(true); }
    // En el Quest la cámara del avatar dice «facing front»: cambia a una «facing back» (la que ve el cuarto)
    try {
      const pista = s.getVideoTracks()[0];
      const disp = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      const atras = disp.filter((d) => /back|trasera|rear|environment/i.test(d.label));
      if (atras.length && !/back|trasera|rear|environment/i.test(pista.label)) {
        s.getTracks().forEach((t) => t.stop());
        s = await pedir({ deviceId: { exact: atras[0].deviceId }, width: { ideal: 1280 }, height: { ideal: 960 } });
      }
    } catch (e) { /* se queda con la que dio */ }
    this.stream = s;
    video.srcObject = s;
    video.muted = true; video.playsInline = true;
    await video.play().catch(() => {});
    await new Promise((r) => { if (video.videoWidth) r(); else video.onloadedmetadata = () => r(); setTimeout(r, 3000); });
    this.etiqueta = s.getVideoTracks()[0]?.label || 'cámara';
    this.ok = !!video.videoWidth;
    // marca de tiempo del último cuadro real (para saber si la imagen se congeló)
    this.tCuadro = performance.now();
    if (video.requestVideoFrameCallback) {
      const cada = () => { this.tCuadro = performance.now(); video.requestVideoFrameCallback(cada); };
      video.requestVideoFrameCallback(cada);
    } else {
      let ult = -1;
      setInterval(() => { if (video.currentTime !== ult) { ult = video.currentTime; this.tCuadro = performance.now(); } }, 250);
    }
    return this.ok;
  },
  get ancho() { return this.video?.videoWidth || 0; },
  get viva() { return this.ok && performance.now() - (this.tCuadro || 0) < 2500; },
  get alto() { return this.video?.videoHeight || 0; },

  // ---------- geometría ----------
  matrizCamara(cabeza, out = _m) {
    out.copy(cabeza);
    return out.multiply(new THREE.Matrix4().makeTranslation(this.desfase.x, this.desfase.y, this.desfase.z));
  },
  fx() { return this.focal * (estado.calib.esc || 1); },
  fy() { return this.fx() * (this.ancho && this.alto ? this.ancho / this.alto : 4 / 3); },
  // punto del mundo -> coordenadas normalizadas de la imagen (0..1)
  proyectar(p, cabeza) {
    _inv.copy(this.matrizCamara(cabeza)).invert();
    _v.copy(p).applyMatrix4(_inv);
    if (_v.z > -0.04) return null;
    const u = 0.5 + this.fx() * (_v.x / -_v.z) + estado.calib.dx;
    const v = 0.5 - this.fy() * (_v.y / -_v.z) + estado.calib.dy;
    return { u, v, z: -_v.z };
  },
  // coordenadas de imagen -> rayo en el mundo
  rayo(u, v, cabeza) {
    const M = this.matrizCamara(cabeza, new THREE.Matrix4());
    const x = (u - 0.5 - estado.calib.dx) / this.fx(), y = -(v - 0.5 - estado.calib.dy) / this.fy();
    const origen = new THREE.Vector3().setFromMatrixPosition(M);
    M.decompose(new THREE.Vector3(), _q, new THREE.Vector3());
    const dir = new THREE.Vector3(x, y, -1).normalize().applyQuaternion(_q);
    return { origen, dir };
  },
  // punto en el mundo a cierta profundidad (en el eje de la cámara)
  desproyectar(u, v, prof, cabeza) {
    const M = this.matrizCamara(cabeza, new THREE.Matrix4());
    const x = ((u - 0.5 - estado.calib.dx) / this.fx()) * prof, y = (-(v - 0.5 - estado.calib.dy) / this.fy()) * prof;
    return new THREE.Vector3(x, y, -prof).applyMatrix4(M);
  },
  // tamaño real aproximado de una caja de detección a cierta distancia
  medida(d, prof) {
    if (!d || !prof) return '';
    const w = (d.w / this.fx()) * prof * 100, h = (d.h / this.fy()) * prof * 100;
    if (!(w > 0.5 && h > 0.5)) return '';
    const r = (x) => (x < 20 ? Math.round(x * 2) / 2 : Math.round(x));
    return `~${r(w)} cm de ancho x ${r(h)} cm de alto (en la imagen)`;
  },

  // ---------- fotos ----------
  capturar(u, v, { marca = true, ancho = 1024, radio = 0.065 } = {}) {
    if (!this.ok) return null;
    const vw = this.ancho, vh = this.alto;
    const W = Math.min(ancho, vw), H = Math.round((W * vh) / vw);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(this.video, 0, 0, W, H);
    // miniatura (sin marca), recortada alrededor del punto
    const m = document.createElement('canvas'); m.width = 160; m.height = 160;
    const lado = Math.round(Math.min(W, H) * 0.42);
    const cx = Math.round((u ?? 0.5) * W), cy = Math.round((v ?? 0.5) * H);
    const sx = Math.max(0, Math.min(W - lado, cx - lado / 2)), sy = Math.max(0, Math.min(H - lado, cy - lado / 2));
    m.getContext('2d').drawImage(c, sx, sy, lado, lado, 0, 0, 160, 160);
    const mini = m.toDataURL('image/jpeg', 0.72);
    if (marca && u != null && v != null) {
      const r = radio * W;
      g.lineWidth = Math.max(3, W / 220);
      g.strokeStyle = 'rgba(0,0,0,0.65)'; g.beginPath(); g.arc(cx, cy, r + 3, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#00e5ff'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.35, cy); g.lineTo(cx + r * 0.35, cy); g.moveTo(cx, cy - r * 0.35); g.lineTo(cx, cy + r * 0.35); g.stroke();
    }
    const img64 = c.toDataURL('image/jpeg', 0.8).split(',')[1];
    return { img64, mini, W, H };
  },

  // ---------- detector local ----------
  iniciarDetector(alListo) {
    if (this.worker) return;
    try {
      this.worker = new Worker(new URL('../workers/detector.js', import.meta.url));
    } catch (e) { this.detError = 'No se pudo iniciar el detector.'; return; }
    this.worker.onmessage = (e) => {
      const m = e.data;
      if (m.tipo === 'listo') { this.detListo = true; alListo?.(); }
      else if (m.tipo === 'error') { this.detError = m.msg; this.ocupado = false; }
      else if (m.tipo === 'res') {
        this.ocupado = false;
        this.msDet = m.ms;
        this.tDet = performance.now();
        this.det = m.lista.map((d) => ({ ...d, es: ESPANOL[d.nombre] || d.nombre }));
      }
    };
    this.worker.onerror = (e) => { this.detError = 'El detector falló: ' + (e.message || ''); this.ocupado = false; };
  },
  async tick(ahoraMs, intervalo = 180) {
    if (!this.ok || !this.detListo || this.ocupado || ahoraMs - (this.tPedido || 0) < intervalo) return;
    this.ocupado = true; this.tPedido = ahoraMs;
    try {
      const W = 320, H = Math.round((W * this.alto) / this.ancho) || 240;
      const bmp = await createImageBitmap(this.video, { resizeWidth: W, resizeHeight: H, resizeQuality: 'low' });
      this.worker.postMessage({ bitmap: bmp, id: ++this.idDet }, [bmp]);
    } catch (e) { this.ocupado = false; }
  },
  // detección más probable en el punto (u, v)
  buscar(u, v, { sinPersonas = false, margen = 0.03 } = {}) {
    if (!this.det.length || performance.now() - this.tDet > 1500) return null;
    let mejor = null, area = Infinity;
    for (const d of this.det) {
      if (sinPersonas && d.nombre === 'person') continue;
      if (u >= d.x - margen && u <= d.x + d.w + margen && v >= d.y - margen && v <= d.y + d.h + margen) {
        const a = d.w * d.h; if (a < area) { area = a; mejor = d; }
      }
    }
    if (mejor) return mejor;
    let cerca = 0.12;
    for (const d of this.det) {
      if (sinPersonas && d.nombre === 'person') continue;
      const dx = d.x + d.w / 2 - u, dy = d.y + d.h / 2 - v, r = Math.hypot(dx, dy);
      if (r < cerca) { cerca = r; mejor = d; }
    }
    return mejor;
  },
};
