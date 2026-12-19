// Detector de objetos local (MediaPipe EfficientDet-Lite0): corre en el visor, gratis y sin tokens.
/* global Vision */
const VERSION = '1.2.3';
importScripts(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.js`);

let detector = null;

(async () => {
  const archivos = await Vision.FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`);
  detector = await Vision.ObjectDetector.createFromOptions(archivos, {
    baseOptions: { modelAssetPath: new URL('../modelos/efficientdet_lite0.tflite', self.location.href).href, delegate: 'CPU' },
    runningMode: 'IMAGE',
    scoreThreshold: 0.32,
    maxResults: 10,
  });
  postMessage({ tipo: 'listo' });
})().catch((e) => postMessage({ tipo: 'error', msg: String((e && e.message) || e) }));

onmessage = (e) => {
  const { bitmap, id, rec } = e.data;
  if (!detector) { bitmap && bitmap.close && bitmap.close(); postMessage({ tipo: 'res', id, rec, lista: [], ms: 0 }); return; }
  const W = bitmap.width, H = bitmap.height;
  const t0 = performance.now();
  let lista = [];
  try {
    const r = detector.detect(bitmap);
    lista = (r.detections || []).map((d) => {
      const c = d.categories && d.categories[0];
      const b = d.boundingBox;
      return { nombre: c ? c.categoryName : '', score: c ? c.score : 0, x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H };
    }).filter((d) => d.nombre && d.w > 0 && d.h > 0);
  } catch (err) {
    postMessage({ tipo: 'error', msg: String((err && err.message) || err) });
  }
  bitmap.close && bitmap.close();
  postMessage({ tipo: 'res', id, rec, lista, ms: Math.round(performance.now() - t0) });
};
