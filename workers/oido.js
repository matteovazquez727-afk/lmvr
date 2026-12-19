// Oído de Jarvis: Whisper dentro del visor (sin gastar tokens). Recibe audio a 16 kHz y devuelve texto.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm';

env.allowLocalModels = false;
env.useBrowserCache = true;

let asr = null, actual = '', cargando = null;

async function cargar(modelo) {
  if (asr && actual === modelo) return asr;
  if (cargando && actual === modelo) return cargando;
  actual = modelo;
  const avance = {};
  cargando = pipeline('automatic-speech-recognition', modelo, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.file && p.total) {
        avance[p.file] = [p.loaded, p.total];
        let a = 0, b = 0; for (const [x, y] of Object.values(avance)) { a += x; b += y; }
        postMessage({ tipo: 'progreso', f: b ? a / b : 0 });
      }
    },
  });
  asr = await cargando;
  cargando = null;
  return asr;
}

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.tipo === 'cargar') { await cargar(m.modelo); postMessage({ tipo: 'listo' }); return; }
    if (m.tipo === 'oir') {
      const a = await cargar(m.modelo);
      const t0 = performance.now();
      const r = await a(m.pcm, { language: 'spanish', task: 'transcribe' });
      postMessage({ tipo: 'texto', id: m.id, texto: (r && r.text) || '', ms: Math.round(performance.now() - t0) });
    }
  } catch (err) {
    postMessage({ tipo: 'error', id: m.id, msg: String((err && err.message) || err) });
  }
};
