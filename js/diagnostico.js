// NEXO · diagnóstico: prueba cada paso (clave, saldo, modelos, foto, búsqueda web, YouTube, radio y voz)
// y muestra el mensaje exacto de cada falla, para saber qué arreglar sin adivinar.
import { estado } from './util.js?v=7';
import { MODELOS_IA, errorDe } from './ia.js?v=7';
import { musica } from './musica.js?v=7';
import { voz } from './voz.js?v=7';

const API = 'https://api.anthropic.com/v1/';
const YT_PRUEBA = 'fJ9rUzIMcZQ'; // Queen · Bohemian Rhapsody (video oficial), por si la búsqueda no da uno
const cabeceras = (clave) => ({ 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });

async function llamar(ruta, clave, cuerpo, ms = 30000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(API + ruta, { method: cuerpo ? 'POST' : 'GET', headers: cabeceras(clave), body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: ctl.signal });
    let j = null;
    try { j = await r.json(); } catch (e) { /* sin cuerpo */ }
    return { status: r.status, ok: r.ok, j };
  } catch (e) {
    return { status: 0, ok: false, red: e?.name === 'AbortError' ? 'no respondió en ' + Math.round(ms / 1000) + ' s' : 'sin conexión (' + (e?.message || e?.name || 'error') + ')' };
  } finally { clearTimeout(t); }
}

// qué significa en español + el mensaje original de la API (por si hay que mandarlo)
const QUE = {
  credito: 'Tu cuenta de la Console no tiene saldo: entra a platform.claude.com → Billing y agrega créditos. Ojo: Claude Pro no incluye la API; Max, Ultra y Team traen créditos mensuales que se reclaman ligando una organización de la Console.',
  clave: 'La clave no es válida: cópiala completa otra vez, o crea una nueva en platform.claude.com → API keys.',
  permiso: 'La clave no tiene permiso para esto.',
  modelo: 'Ese modelo no está disponible en tu cuenta.',
  limite: 'Llegaste al límite de peticiones por minuto de tu cuenta: espera un poco.',
  saturado: 'Claude está saturado en este momento: vuelve a probar en unos minutos.',
  servidor: 'Falla de los servidores de Claude: vuelve a probar en unos minutos.',
};
function explicar(r) {
  if (r.red) return 'No hubo respuesta de api.anthropic.com: ' + r.red + '. Revisa el wifi del visor; si lo demás de internet sí abre, algo en tu red bloquea a Claude (control parental, red de la escuela o DNS).';
  const e = errorDe(r.status, r.j);
  const original = r.j?.error?.message ? ' — «' + String(r.j.error.message).slice(0, 180) + '»' : '';
  return (QUE[e.tipo] || e.message) + ' (' + r.status + ')' + original;
}
const textoDe = (j) => ((j?.content || []).find((b) => b.type === 'text')?.text || '').trim().slice(0, 40);
const pedido = (modelo, contenido, extra = {}) => ({ model: modelo, max_tokens: 10, messages: [{ role: 'user', content: contenido }], ...extra });

function fotoPrueba() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#8a99a8'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#e0302f'; g.beginPath(); g.arc(32, 32, 20, 0, Math.PI * 2); g.fill();
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

export async function diagnosticar(alCambio) {
  const pasos = [];
  const nuevo = (titulo) => { const p = { titulo, estado: 'probando', texto: 'Probando…' }; pasos.push(p); alCambio(pasos); return p; };
  const fin = (p, est, texto) => { p.estado = est; p.texto = texto; alCambio(pasos); };
  const clave = estado.clave, rapido = MODELOS_IA.rapido, listo = MODELOS_IA.listo;
  let sigue = !!clave, porQue = 'no hay clave';

  // 1) clave e internet (gratis): la lista de modelos de tu cuenta
  let p = nuevo('Clave de Claude');
  if (!clave) fin(p, 'mal', 'No hay clave guardada en este visor: pégala arriba y toca GUARDAR.');
  else {
    const r = await llamar('models?limit=100', clave, null, 15000);
    if (r.ok) {
      const ids = (r.j?.data || []).map((m) => m.id);
      const hay = (id) => ids.some((x) => x === id || x.startsWith(id + '-'));
      fin(p, 'bien', 'Válida. Modelos: ' + [rapido, listo].map((m) => m.nombre + (hay(m.id) ? ' ✓' : ' ✗ (no aparece)')).join(' · '));
    } else { fin(p, 'mal', explicar(r)); sigue = false; porQue = r.red ? 'no hay conexión con Claude' : 'la clave falló'; }
  }

  // 2) saldo: una respuesta cortita del modelo rápido (una fracción de centavo)
  p = nuevo('Saldo y respuesta (' + rapido.nombre + ')');
  if (!sigue) fin(p, 'salto', 'Se salta porque ' + porQue + '.');
  else {
    const r = await llamar('messages', clave, pedido(rapido.id, 'Responde solo: OK'));
    if (r.ok) fin(p, 'bien', 'Claude respondió «' + textoDe(r.j) + '».');
    else {
      fin(p, 'mal', explicar(r));
      const t = r.red ? 'red' : errorDe(r.status, r.j).tipo;
      if (['credito', 'clave', 'permiso', 'red'].includes(t)) { sigue = false; porQue = t === 'credito' ? 'no hay saldo' : 'falló el paso anterior'; }
    }
  }

  // 3) el modelo preciso
  p = nuevo('Modelo preciso (' + listo.nombre + ')');
  if (!sigue) fin(p, 'salto', 'Se salta porque ' + porQue + '.');
  else { const r = await llamar('messages', clave, pedido(listo.id, 'Responde solo: OK')); fin(p, r.ok ? 'bien' : 'mal', r.ok ? 'Responde bien.' : explicar(r)); }

  // 4) foto (es lo que manda el análisis)
  p = nuevo('Foto para el análisis');
  if (!sigue) fin(p, 'salto', 'Se salta porque ' + porQue + '.');
  else {
    const r = await llamar('messages', clave, pedido(rapido.id, [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: fotoPrueba() } }, { type: 'text', text: '¿De qué color es el círculo? Una palabra.' }]));
    fin(p, r.ok ? 'bien' : 'mal', r.ok ? 'Claude vio la foto: «' + textoDe(r.j) + '».' : explicar(r));
  }

  // 5) búsqueda web: la usa la música para hallar el video en YouTube (más o menos 1 centavo)
  p = nuevo('Búsqueda web (para la música)');
  let idVideo = null;
  if (!sigue) fin(p, 'salto', 'Se salta porque ' + porQue + '. Sin esto la música usa radio.');
  else {
    const r = await llamar('messages', clave, { ...pedido(rapido.id, 'Busca el video oficial de Bohemian Rhapsody de Queen en YouTube y responde solo con su URL.'), max_tokens: 200,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1, allowed_domains: ['youtube.com'] }] }, 45000);
    if (r.ok) {
      const bloques = r.j?.content || [];
      const fallo = bloques.find((b) => b.type === 'web_search_tool_result' && b.content && !Array.isArray(b.content));
      idVideo = (JSON.stringify(bloques).match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([A-Za-z0-9_-]{11})/) || [])[1] || null;
      if (fallo) fin(p, 'mal', 'La búsqueda respondió con error: ' + (fallo.content.error_code || 'desconocido') + '.');
      else fin(p, idVideo ? 'bien' : 'aviso', idVideo ? 'Funciona: encontró el video ' + idVideo + '.' : 'Respondió, pero sin un video de YouTube.');
    } else {
      const m = r.j?.error?.message || '';
      fin(p, 'mal', /web.?search/i.test(m) ? 'La búsqueda web está apagada: actívala en la configuración de tu organización en platform.claude.com. Mientras, la música usa radio. — «' + m.slice(0, 140) + '»' : explicar(r));
    }
  }

  // 6) YouTube en este navegador (suena un momento y se detiene)
  p = nuevo('YouTube en este navegador');
  const ry = await musica.probarYoutube(idVideo || YT_PRUEBA);
  fin(p, ry.ok ? 'bien' : 'mal', ry.ok ? 'Sonó (se detuvo solo).' : 'No sonó: ' + ry.motivo + '.');

  // 7) radio por internet (suena 2 segundos y se detiene)
  p = nuevo('Radio por internet');
  const rr = await musica.probarRadio();
  fin(p, rr.ok ? 'bien' : 'mal', rr.ok ? 'Sonó «' + rr.estacion + '».' : 'No sonó: ' + rr.motivo + '.');

  // 8) voz de Jarvis
  p = nuevo('Voz de Jarvis');
  fin(p, voz.hablaLista ? 'bien' : 'aviso', voz.hablaLista ? 'Voz completa descargada.' : 'Sin descargar: Jarvis usa sus frases grabadas y la voz del navegador. Para su voz completa toca DESCARGAR TODO AHORA (tarjeta 4).');
  return pasos;
}

export const ICONO = { bien: '✓', mal: '✗', aviso: '!', salto: '–', probando: '…' };
export function textoDiagnostico(pasos) {
  return 'Diagnóstico NEXO · ' + new Date().toLocaleString('es-MX') + '\n' + pasos.map((p) => ICONO[p.estado] + ' ' + p.titulo + ': ' + p.texto).join('\n');
}
