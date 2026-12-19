// Voz de Jarvis: Piper (voz neuronal) dentro del visor, sin internet una vez descargada y sin gastar tokens.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.mjs';
import { createPiperPhonemize } from 'https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/dist/piper-DeOu3H9E.js';

const FONEMAS = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const VOCES = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const CACHE = 'nexo-voz-v1';
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
ort.env.wasm.numThreads = 1;

let sesion = null, cfg = null, fon = null, vozActual = '';

async function bajar(url, avisar) {
  let cache = null;
  try { cache = await caches.open(CACHE); const g = await cache.match(url); if (g) return await g.arrayBuffer(); } catch (e) { cache = null; }
  const r = await fetch(url);
  if (!r.ok) throw new Error('descarga ' + r.status + ' ' + url.split('/').pop());
  const total = +r.headers.get('content-length') || 0;
  const lector = r.body.getReader();
  const partes = []; let n = 0, ultimo = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value); n += value.length;
    if (avisar && total && n - ultimo > 1_500_000) { ultimo = n; avisar(n / total); }
  }
  const b = new Blob(partes);
  try { if (cache) await cache.put(url, new Response(b)); } catch (e) { /* sin espacio */ }
  return await b.arrayBuffer();
}

async function fonemizador() {
  if (fon) return fon;
  let salida = null;
  fon = await createPiperPhonemize({
    print: (l) => { salida = l; },
    printErr: () => {},
    locateFile: (f) => (f.endsWith('.wasm') ? FONEMAS + '.wasm' : f.endsWith('.data') ? FONEMAS + '.data' : f),
  });
  fon.__leer = () => { const s = salida; salida = null; return s; };
  return fon;
}

async function cargar(voz) {
  if (sesion && vozActual === voz) return;
  const ruta = voz.replace(/^([a-z]+)_([A-Z]+)-([a-z0-9_]+)-([a-z_]+)$/, (m, l, p, n, q) => `${l}/${l}_${p}/${n}/${q}/${voz}`);
  const [json, onnx] = await Promise.all([
    bajar(VOCES + ruta + '.onnx.json'),
    bajar(VOCES + ruta + '.onnx', (f) => postMessage({ tipo: 'progreso', f })),
    fonemizador(),
  ]);
  cfg = JSON.parse(new TextDecoder().decode(json));
  sesion = await ort.InferenceSession.create(onnx, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  vozActual = voz;
}

async function sintetizar(texto, velocidad) {
  const f = await fonemizador();
  f.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text: texto }]), '--espeak_data', '/espeak-ng-data']);
  const linea = f.__leer();
  if (!linea) throw new Error('sin fonemas');
  const ids = JSON.parse(linea).phoneme_ids;
  const inf = cfg.inference;
  const entradas = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale, inf.length_scale / (velocidad || 1), inf.noise_w]), [3]),
  };
  if (cfg.num_speakers > 1) entradas.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const r = await sesion.run(entradas);
  return r.output.data;
}

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.tipo === 'cargar') { await cargar(m.voz); postMessage({ tipo: 'listo', voz: m.voz }); return; }
    if (m.tipo === 'decir') {
      await cargar(m.voz);
      const t0 = performance.now();
      const pcm = await sintetizar(m.texto, m.velocidad);
      postMessage({ tipo: 'audio', id: m.id, pcm, sr: cfg.audio.sample_rate, ms: Math.round(performance.now() - t0) }, [pcm.buffer]);
    }
  } catch (err) {
    postMessage({ tipo: 'error', id: m.id, msg: String(err?.message || err) });
  }
};
