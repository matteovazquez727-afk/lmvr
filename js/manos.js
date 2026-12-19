// NEXO · manos (sin controles): pellizco, agarre de objetos reales, rayo, dedo para tocar botones
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const DEDOS = ['index', 'middle', 'ring', 'pinky'];

export class Mano {
  constructor(renderer, i, scene) {
    this.i = i;
    this.ctrl = renderer.xr.getController(i);
    this.hand = renderer.xr.getHand(i);
    scene.add(this.ctrl); scene.add(this.hand);
    this.fuente = null; this.lado = i === 0 ? 'right' : 'left';
    this.ctrl.addEventListener('connected', (e) => { this.fuente = e.data; this.lado = e.data?.handedness || this.lado; });
    this.ctrl.addEventListener('disconnected', () => { this.fuente = null; this.activa = false; this.osSel = false; });
    // pellizco del sistema del Quest (el mismo que usa para hacer clic): es el más confiable
    this.osSel = false; this.osVisto = false; this.tPell = 0;
    // el pellizco del sistema es un gesto del usuario: ahí el navegador deja sonar audio (ver musica.desbloquear)
    this.ctrl.addEventListener('selectstart', () => { this.osSel = true; this.osVisto = true; Mano.alGesto?.(); });
    this.ctrl.addEventListener('selectend', () => { this.osSel = false; });

    this.activa = false;
    this.pellizco = false; this.inicioPellizco = false; this.finPellizco = false; this.dPellizco = 1;
    this.puntoPellizco = new THREE.Vector3();
    this.agarre = false; this.tAgarre = 0; this.tSoltado = 9; this.agarreDisparado = false;
    this.palma = new THREE.Vector3(); this.normalPalma = new THREE.Vector3(0, 1, 0); this.dirDedos = new THREE.Vector3(0, 0, -1);
    this.velPalma = new THREE.Vector3(); this._palmaPrev = null;
    this.indice = new THREE.Vector3();
    this.rayoOrigen = new THREE.Vector3(); this.rayoDir = new THREE.Vector3(0, 0, -1);
    this._dirPrev = new THREE.Vector3(0, 0, -1); this.velAng = 0; this.tQuieto = 0; // qué tan firme apunta (grados/s)
    this.quatMuneca = new THREE.Quaternion();
    // estado de interacción (lo maneja la app)
    this.objetivo = null; this.cercaDe = null; this.pokeActivo = false; this.agarrando = null;

    // visuales
    this.grupoVis = new THREE.Group(); scene.add(this.grupoVis);
    const geoL = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    this.matRayo = new THREE.MeshBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.rayo = new THREE.Mesh(geoL, this.matRayo); this.rayo.renderOrder = 30; this.grupoVis.add(this.rayo);
    this.matMira = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.mira = new THREE.Mesh(new THREE.RingGeometry(0.62, 1, 36), this.matMira);
    this.mira.add(new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), this.matMira));
    this.mira.renderOrder = 40; this.grupoVis.add(this.mira);
    this.punta = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.0065, 24), new THREE.MeshBasicMaterial({ color: 0x7ae6ff, transparent: true, depthTest: false, toneMapped: false, side: THREE.DoubleSide }));
    this.punta.renderOrder = 41; this.grupoVis.add(this.punta);
    // anillo de progreso del agarre
    this.matProg = new THREE.MeshBasicMaterial({ color: 0x7ae6ff, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
    this.progreso = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.064, 48, 1, 0, Math.PI * 2), this.matProg);
    this.progreso.renderOrder = 41; this.grupoVis.add(this.progreso);
    this.ocultarTodo();
  }

  get esMano() { return !!this.fuente?.hand; }
  j(nombre) { return this.hand.joints?.[nombre]; }
  pos(nombre, out) { const j = this.j(nombre); return j ? j.getWorldPosition(out) : null; }

  actualizar(dt) {
    this.inicioPellizco = false; this.finPellizco = false;
    const muneca = this.j('wrist');
    this.activa = this.esMano && !!muneca && muneca.visible !== false && !!this.j('index-finger-tip');
    if (!this.activa) {
      if (this.pellizco) { this.pellizco = false; this.finPellizco = true; }
      this.agarre = false; this.tAgarre = 0; this._palmaPrev = null;
      return;
    }
    // pellizco (pulgar con índice), con histéresis
    this.pos('thumb-tip', _a); this.pos('index-finger-tip', _b);
    this.dPellizco = _a.distanceTo(_b);
    this.puntoPellizco.copy(_a).add(_b).multiplyScalar(0.5);
    this.indice.copy(_b);
    const antes = this.pellizco;
    // con el pellizco del sistema basta; si el navegador no lo manda, se mide la distancia
    // y el pellizco tiene que durar un momento (así el temblor del seguimiento no dispara nada)
    const crudo = this.osVisto ? this.osSel : this.pellizco ? this.dPellizco < 0.034 : this.dPellizco < 0.016;
    if (!crudo) { this.pellizco = false; this.tPell = 0; }
    else if (!this.pellizco) { this.tPell += dt; if (this.osVisto || this.tPell >= 0.08) this.pellizco = true; }
    this.inicioPellizco = !antes && this.pellizco;
    this.finPellizco = antes && !this.pellizco;

    // palma
    this.pos('wrist', _a); this.pos('middle-finger-phalanx-proximal', _b);
    this.palma.copy(_a).add(_b).multiplyScalar(0.5);
    this.dirDedos.copy(_b).sub(_a).normalize();
    const idx = this.pos('index-finger-phalanx-proximal', new THREE.Vector3()), mei = this.pos('pinky-finger-phalanx-proximal', new THREE.Vector3());
    if (idx && mei) {
      idx.sub(_a); mei.sub(_a);
      if (this.lado === 'left') this.normalPalma.crossVectors(mei, idx); else this.normalPalma.crossVectors(idx, mei);
      this.normalPalma.normalize();
    }
    muneca.getWorldQuaternion(this.quatMuneca);
    if (this._palmaPrev && dt > 0) this.velPalma.copy(this.palma).sub(this._palmaPrev).divideScalar(dt);
    this._palmaPrev = (this._palmaPrev || new THREE.Vector3()).copy(this.palma);

    // agarre: 3 o más dedos doblados (yemas cerca de los nudillos) sin estar pellizcando
    // (el índice también debe doblarse: así señalar con el dedo no cuenta como agarrar)
    let doblados = 0, indiceDoblado = false;
    for (const d of DEDOS) {
      const tip = this.pos(d + '-finger-tip', _a), nud = this.pos(d + '-finger-phalanx-proximal', _c);
      const dob = tip && nud && tip.distanceTo(nud) < 0.06;
      if (dob) { doblados++; if (d === 'index') indiceDoblado = true; }
    }
    const agarraba = this.agarre;
    this.agarre = indiceDoblado && doblados >= 3 && !this.pellizco;
    if (this.agarre) { this.tAgarre += dt; this.tSoltado = 0; }
    else { if (agarraba) this.tSoltado = 0; this.tSoltado += dt; this.tAgarre = 0; if (this.tSoltado > 0.5) this.agarreDisparado = false; }

    // rayo del sistema (desde el hombro a través de la mano)
    this.ctrl.updateMatrixWorld();
    this.rayoOrigen.setFromMatrixPosition(this.ctrl.matrixWorld);
    this.rayoDir.set(0, 0, -1).transformDirection(this.ctrl.matrixWorld);
    if (dt > 0) {
      const ang = (this._dirPrev.angleTo(this.rayoDir) * 180) / Math.PI / dt;
      this.velAng += (Math.min(ang, 720) - this.velAng) * Math.min(1, dt * 8);
      this.tQuieto = this.velAng < 35 ? this.tQuieto + dt : 0;
    }
    this._dirPrev.copy(this.rayoDir);
  }

  // dibuja el rayo hasta «dist»; mira en «punto» con «normal» (o mirando a la cabeza)
  mostrarRayo(dist, punto, normal, cabeza, fuerte = false) {
    this.rayo.visible = true;
    this.rayo.position.copy(this.rayoOrigen);
    this.rayo.lookAt(_a.copy(this.rayoOrigen).sub(this.rayoDir));
    this.rayo.scale.set(1, 1, Math.max(0.01, dist));
    this.matRayo.opacity = fuerte ? 0.85 : 0.4;
    if (punto) {
      this.mira.visible = true;
      this.mira.position.copy(punto);
      const esc = Math.max(0.006, 0.012 * punto.distanceTo(cabeza));
      this.mira.scale.setScalar(esc * (this.pellizco ? 0.7 : 1));
      if (normal) this.mira.lookAt(_a.copy(punto).add(normal)); else this.mira.lookAt(cabeza);
      this.matMira.color.set(fuerte ? 0x7ae6ff : 0xffffff);
    } else this.mira.visible = false;
  }
  ocultarRayo() { this.rayo.visible = false; this.mira.visible = false; }

  // Solo para la vista previa (en el visor se ven tus manos reales)
  crearEsqueleto(scene) {
    const piel = new THREE.MeshLambertMaterial({ color: 0xd8a47e });
    const geoH = new THREE.CylinderGeometry(1, 1, 1, 10, 1).translate(0, 0.5, 0);
    const geoB = new THREE.SphereGeometry(1, 12, 8);
    this.esq = { grupo: new THREE.Group(), huesos: [], bolas: [] };
    const cadenas = [['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']];
    for (const d of DEDOS) cadenas.push(['wrist', d + '-finger-metacarpal', d + '-finger-phalanx-proximal', d + '-finger-phalanx-intermediate', d + '-finger-phalanx-distal', d + '-finger-tip']);
    cadenas.push(['index-finger-metacarpal', 'middle-finger-metacarpal', 'ring-finger-metacarpal', 'pinky-finger-metacarpal']);
    cadenas.push(['index-finger-phalanx-proximal', 'middle-finger-phalanx-proximal', 'ring-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal']);
    for (const c of cadenas) for (let k = 0; k < c.length - 1; k++) {
      const m = new THREE.Mesh(geoH, piel); m.userData.par = [c[k], c[k + 1]]; m.userData.r = c[k] === 'wrist' ? 0.012 : 0.0085;
      this.esq.huesos.push(m); this.esq.grupo.add(m);
    }
    for (const n of ['wrist', ...cadenas.flat()]) { if (this.esq.bolas.some((b) => b.userData.n === n)) continue; const b = new THREE.Mesh(geoB, piel); b.userData.n = n; b.scale.setScalar(n.endsWith('tip') ? 0.0085 : 0.0095); this.esq.bolas.push(b); this.esq.grupo.add(b); }
    scene.add(this.esq.grupo);
  }
  actualizarEsqueleto() {
    if (!this.esq) return;
    this.esq.grupo.visible = this.activa;
    if (!this.activa) return;
    for (const b of this.esq.bolas) { const p = this.pos(b.userData.n, _a); if (p) b.position.copy(p); }
    for (const m of this.esq.huesos) {
      const a = this.pos(m.userData.par[0], _a), b = this.pos(m.userData.par[1], _b);
      if (!a || !b) continue;
      m.position.copy(a); _c.copy(b).sub(a); const L = _c.length();
      m.scale.set(m.userData.r, Math.max(L, 0.001), m.userData.r);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _c.normalize());
    }
  }
  ocultarTodo() { this.ocultarRayo(); this.punta.visible = false; this.progreso.visible = false; }
}
