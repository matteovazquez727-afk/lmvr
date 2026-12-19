// NEXO · la habitación: planos y mallas del Space Setup del Quest (sin tokens), rayos y barrido de escaneo
import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { etiquetaCuarto } from './util.js?v=4';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const _v = new THREE.Vector3(), _n = new THREE.Matrix3();

// Material del barrido: una ola de luz azul que recorre las superficies desde la cabeza
function materialBarrido() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uRadio: { value: -1 }, uCentro: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(0x48b8ff) }, uFin: { value: 6 } },
    vertexShader: `varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uRadio; uniform vec3 uCentro; uniform vec3 uColor; uniform float uFin; varying vec3 vP;
      void main(){
        if (uRadio < 0.0) discard;
        float d = distance(vP, uCentro);
        float banda = smoothstep(uRadio - 0.35, uRadio, d) * (1.0 - smoothstep(uRadio, uRadio + 0.03, d));
        vec3 g = abs(fract(vP * 8.0) - 0.5);
        float rejilla = 1.0 - smoothstep(0.0, 0.035, min(min(g.x, g.y), g.z));
        float estela = (d < uRadio) ? 0.22 * (1.0 - smoothstep(0.0, 1.2, uRadio - d)) : 0.0;
        float a = banda * (0.55 + 0.45 * rejilla) + estela * rejilla;
        a *= 1.0 - smoothstep(uFin - 1.0, uFin, uRadio);
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor * (0.8 + 0.6 * banda), a);
      }`,
  });
}

// Corchetes en las 8 esquinas de una caja unitaria (para resaltar muebles)
function geometriaCorchetes() {
  const p = [], L = 0.18;
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
    p.push(x, y, z, x - Math.sign(x) * L, y, z);
    p.push(x, y, z, x, y - Math.sign(y) * L, z);
    p.push(x, y, z, x, y, z - Math.sign(z) * L);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
}

export class Cuarto {
  constructor(scene) {
    this.grupo = new THREE.Group();
    scene.add(this.grupo);
    this.items = new Map();
    this.rc = new THREE.Raycaster();
    this.rc.firstHitOnly = true;
    this.mat = materialBarrido();
    this.barridoT = -1;
    this.nuevos = 0;
    this.resalte = new THREE.LineSegments(geometriaCorchetes(), new THREE.LineBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false }));
    this.resalte.matrixAutoUpdate = false; this.resalte.visible = false; this.resalte.renderOrder = 20;
    scene.add(this.resalte);
  }

  get cuenta() { let n = 0; for (const it of this.items.values()) if (it.etiqueta && !it.superficie) n++; return n; }
  get hayDatos() { return this.items.size > 0; }

  actualizar(frame, ref) {
    const vistos = new Set();
    const conjuntos = [frame.detectedMeshes, frame.detectedPlanes];
    for (const conj of conjuntos) {
      if (!conj) continue;
      for (const x of conj) {
        vistos.add(x);
        let it = this.items.get(x);
        if (!it || it.t !== x.lastChangedTime) it = this.#crear(x, it);
        if (!it) continue;
        const pose = frame.getPose(x.meshSpace || x.planeSpace, ref);
        if (pose) {
          it.obj.matrix.fromArray(pose.transform.matrix);
          it.obj.matrixWorld.copy(it.obj.matrix);
          it.obj.matrixWorldNeedsUpdate = false;
        }
      }
    }
    for (const [x, it] of this.items) if (!vistos.has(x)) { this.#quitar(it); this.items.delete(x); }
  }

  #crear(x, viejo) {
    if (viejo) this.#quitar(viejo);
    const esMalla = !!x.meshSpace;
    let geo;
    try {
      if (esMalla) {
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(x.vertices), 3));
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(x.indices), 1));
      } else {
        const pts = x.polygon || [];
        if (pts.length < 3) return null;
        const pos = [];
        for (let i = 1; i < pts.length - 1; i++) pos.push(pts[0].x, pts[0].y, pts[0].z, pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
        geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      }
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      if (geo.index && geo.index.count > 900) geo.computeBoundsTree();
    } catch (e) { return null; }
    const obj = new THREE.Mesh(geo, this.mat);
    obj.matrixAutoUpdate = false;
    obj.visible = this.barridoT >= 0;
    obj.frustumCulled = false;
    const crudo = String(x.semanticLabel || '').toLowerCase().replace(/[_-]+/g, ' ');
    const global = crudo === 'global mesh';
    const superficie = ['wall', 'floor', 'ceiling', 'wall face', 'invisible wall face'].includes(crudo) || (!esMalla && !crudo);
    const it = { x, obj, t: x.lastChangedTime, etiqueta: global ? '' : etiquetaCuarto(crudo), crudo, global, superficie, caja: geo.boundingBox.clone() };
    obj.userData.item = it;
    this.grupo.add(obj);
    this.items.set(x, it);
    this.nuevos++;
    return it;
  }

  #quitar(it) {
    this.grupo.remove(it.obj);
    it.obj.geometry.disposeBoundsTree?.();
    it.obj.geometry.dispose();
  }

  // Rayo contra la habitación. Devuelve {punto, normal, dist, item}
  lanzar(origen, dir, max = 8) {
    if (!this.items.size) return null;
    this.rc.set(origen, dir); this.rc.far = max;
    const hits = this.rc.intersectObjects(this.grupo.children, false);
    if (!hits.length) return null;
    const h = hits[0];
    const normal = h.face ? h.face.normal.clone().applyMatrix3(_n.getNormalMatrix(h.object.matrixWorld)).normalize() : dir.clone().negate();
    if (normal.dot(dir) > 0) normal.negate();
    let item = h.object.userData.item;
    if (item.global || item.superficie) item = this.queEs(h.point) || item;
    return { punto: h.point.clone(), normal, dist: h.distance, item };
  }

  // ¿Qué mueble contiene este punto?
  queEs(p) {
    let mejor = null, vol = Infinity;
    for (const it of this.items.values()) {
      if (it.global || it.superficie || !it.etiqueta) continue;
      _v.copy(p).applyMatrix4(new THREE.Matrix4().copy(it.obj.matrixWorld).invert());
      const c = it.caja.clone().expandByScalar(0.06);
      if (c.containsPoint(_v)) { const s = c.getSize(new THREE.Vector3()); const v = s.x * s.y * s.z; if (v < vol) { vol = v; mejor = it; } }
    }
    return mejor;
  }

  medidas(it) {
    if (!it) return '';
    const s = it.caja.getSize(new THREE.Vector3());
    const d = [s.x, s.y, s.z].filter((v) => v > 0.02).map((v) => (v * 100).toFixed(0));
    return d.length ? d.join(' × ') + ' cm' : '';
  }

  resaltar(it) {
    if (!it || it.global || it.superficie) { this.resalte.visible = false; return; }
    const c = it.caja.getCenter(new THREE.Vector3()), s = it.caja.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.02, 0.02, 0.02));
    this.resalte.matrix.copy(it.obj.matrixWorld).multiply(new THREE.Matrix4().compose(c, new THREE.Quaternion(), s));
    this.resalte.matrixWorld.copy(this.resalte.matrix);
    this.resalte.visible = true;
  }

  barrer(centro) { this.barridoT = 0; this.mat.uniforms.uCentro.value.copy(centro); for (const it of this.items.values()) it.obj.visible = true; }

  tick(dt) {
    if (this.barridoT < 0) return;
    this.barridoT += dt;
    const r = this.barridoT * 2.2;
    this.mat.uniforms.uRadio.value = r;
    if (r > this.mat.uniforms.uFin.value) {
      this.barridoT = -1; this.mat.uniforms.uRadio.value = -1;
      for (const it of this.items.values()) it.obj.visible = false;
    }
  }
}
