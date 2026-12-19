// Seguimiento de un objeto en la imagen de la cámara: gratis y dentro del visor.
// Guarda cómo se ve el recuadro (plantilla en gris) y en cada cuadro lo busca alrededor de donde estaba,
// en tres tamaños, con correlación normalizada (aguanta cambios de luz). Si se parece poco, avisa que lo perdió.
let W = 0, H = 0, gris = null;
let T = null, tw = 0, th = 0, caja = null, P = null;
let lienzo = null, ctx = null;

function aGris(bitmap) {
  if (!lienzo || lienzo.width !== bitmap.width || lienzo.height !== bitmap.height) {
    lienzo = new OffscreenCanvas(bitmap.width, bitmap.height);
    ctx = lienzo.getContext('2d', { willReadFrequently: true });
  }
  ctx.drawImage(bitmap, 0, 0);
  W = bitmap.width; H = bitmap.height;
  const d = ctx.getImageData(0, 0, W, H).data;
  if (!gris || gris.length !== W * H) gris = new Float32Array(W * H);
  for (let i = 0, j = 0; i < gris.length; i++, j += 4) gris[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114;
}

// muestra una rejilla tw×th dentro del recuadro (centro cx, cy y tamaño bw×bh en píxeles) y la normaliza
function muestrear(cx, cy, bw, bh, out) {
  const x0 = cx - bw / 2, y0 = cy - bh / 2, sx = bw / tw, sy = bh / th;
  let m = 0;
  for (let j = 0; j < th; j++) {
    let y = (y0 + (j + 0.5) * sy) | 0; y = y < 0 ? 0 : y >= H ? H - 1 : y;
    const fila = y * W;
    for (let i = 0; i < tw; i++) {
      let x = (x0 + (i + 0.5) * sx) | 0; x = x < 0 ? 0 : x >= W ? W - 1 : x;
      const v = gris[fila + x]; out[j * tw + i] = v; m += v;
    }
  }
  m /= out.length;
  let n = 0;
  for (let k = 0; k < out.length; k++) { out[k] -= m; n += out[k] * out[k]; }
  n = Math.sqrt(n);
  if (n < 1e-3) { out.fill(0); return 0; }
  for (let k = 0; k < out.length; k++) out[k] /= n;
  return n;
}
function parecido(cx, cy, bw, bh) {
  if (!muestrear(cx, cy, bw, bh, P)) return -1;
  let s = 0; for (let k = 0; k < P.length; k++) s += P[k] * T[k];
  return s;
}

onmessage = (e) => {
  const m = e.data;
  try {
    if (m.tipo === 'iniciar') {
      aGris(m.bitmap); m.bitmap.close?.();
      caja = { ...m.caja };
      const bw = caja.w * W, bh = caja.h * H, k = 26 / Math.max(bw, bh, 1);
      tw = Math.max(8, Math.round(bw * k)); th = Math.max(8, Math.round(bh * k));
      T = new Float32Array(tw * th); P = new Float32Array(tw * th);
      muestrear((caja.x + caja.w / 2) * W, (caja.y + caja.h / 2) * H, bw, bh, T);
      postMessage({ tipo: 'caja', id: m.id, caja, score: 1, ok: true, pedido: 'iniciar' });
      return;
    }
    if (m.tipo === 'seguir') {
      aGris(m.bitmap); m.bitmap.close?.();
      if (!T) { postMessage({ tipo: 'caja', id: m.id, caja, score: 0, ok: false }); return; }
      // en el visor: el giro de la cabeza ya dice dónde debe estar el objeto, se busca alrededor de ahí
      if (m.centro && isFinite(m.centro.x) && isFinite(m.centro.y)) caja = { ...caja, x: m.centro.x - caja.w / 2, y: m.centro.y - caja.h / 2 };
      const bw0 = caja.w * W, bh0 = caja.h * H, cx0 = (caja.x + caja.w / 2) * W, cy0 = (caja.y + caja.h / 2) * H;
      // radio PAR: la rejilla de 2 en 2 pasa siempre por donde estaba el objeto
      const R = 2 * Math.round(Math.max(8, Math.min(40, Math.max(bw0, bh0) * 0.6)) / 2);
      // tamaños posibles (sin dejar que el recuadro se vuelva diminuto o más grande que la imagen)
      const eMin = Math.max(6 / Math.min(bw0, bh0), 0.5), eMax = Math.min(W / bw0, H / bh0, 2);
      const escalas = [0.94, 1, 1.06].filter((e) => e === 1 || (e >= eMin && e <= eMax));
      // búsqueda gruesa (cada 2 píxeles) en cada tamaño
      const porEscala = escalas.map((e) => {
        let b = { s: -2, cx: cx0, cy: cy0, e };
        for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
          const s = parecido(cx0 + dx, cy0 + dy, bw0 * e, bh0 * e);
          if (s > b.s) b = { s, cx: cx0 + dx, cy: cy0 + dy, e };
        }
        return b;
      });
      // cambia de tamaño solo si gana claramente (si no, el recuadro se encoge o crece solo por ruido)
      let mejor = porEscala[escalas.indexOf(1)];
      for (const b of porEscala) if (b.e !== 1 && b.s > mejor.s + 0.012) mejor = b;
      // afinado: 1 píxel alrededor y luego ±3 % de tamaño
      const base = { ...mejor };
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const s = parecido(base.cx + dx, base.cy + dy, bw0 * base.e, bh0 * base.e);
        if (s > mejor.s) mejor = { s, cx: base.cx + dx, cy: base.cy + dy, e: base.e };
      }
      const pos = { ...mejor };
      for (const f of [0.97, 1.03]) {
        const e = pos.e * f;
        if (e < eMin || e > eMax) continue;
        const s = parecido(pos.cx, pos.cy, bw0 * e, bh0 * e);
        if (s > mejor.s + 0.006) mejor = { s, cx: pos.cx, cy: pos.cy, e };
      }
      const ok = mejor.s > 0.55;
      if (ok) {
        const bw = bw0 * mejor.e, bh = bh0 * mejor.e;
        caja = { x: (mejor.cx - bw / 2) / W, y: (mejor.cy - bh / 2) / H, w: bw / W, h: bh / H };
        // si se parece mucho, la plantilla se actualiza poquito (aguanta giros y cambios de luz lentos)
        if (mejor.s > 0.82) {
          muestrear(mejor.cx, mejor.cy, bw, bh, P);
          let n = 0;
          for (let k = 0; k < T.length; k++) { T[k] = T[k] * 0.9 + P[k] * 0.1; n += T[k] * T[k]; }
          n = Math.sqrt(n) || 1; for (let k = 0; k < T.length; k++) T[k] /= n;
        }
      }
      postMessage({ tipo: 'caja', id: m.id, caja, score: mejor.s, ok });
    }
  } catch (err) {
    postMessage({ tipo: 'error', msg: String((err && err.message) || err) });
  }
};
