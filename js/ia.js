// NEXO · IA: llamadas a Claude (clave de la Console), lectura de la respuesta y armado del modelo 3D.
import * as THREE from 'three';

export const MODELOS_IA = {
  rapido: { id: 'claude-haiku-5-5', nombre: 'Haiku 5.5 (rápido)' },
  listo: { id: 'claude-sonnet-5-5', nombre: 'Sonnet 5.5 (más preciso)' },
};

const sistemaAnalisis = (nombre) => `Eres ${nombre}, el asistente de un visor de realidad mixta (Meta Quest). Hablas como un mayordomo-ingeniero elegante, con humor seco, en español de México, y de vez en cuando le dices "señor" al usuario (no en cada frase).
Recibes una foto de la cámara frontal del visor. Identificas el objeto indicado y das el contexto más útil, como el HUD de un traje de alta tecnología. Además construyes un modelo 3D simplificado pero con proporciones y medidas reales.

Responde SOLO con estas líneas, en este orden, sin markdown ni texto extra:
NOMBRE: nombre corto y específico (marca o modelo solo si se lee o se reconoce con claridad)
TIPO: categoría breve
MEDIDAS: alto x ancho x fondo en cm, con decimales si aplica (ej. 23 x 6.5 x 6.5 cm)
DATO: hecho útil o importante (máx. 14 palabras)
DATO: otro hecho útil (máx. 14 palabras)
DATO: otro hecho útil (máx. 14 palabras)
CURIOSO: un dato curioso real (máx. 20 palabras)
CUIDADO: advertencia de seguridad real y concreta (omite esta línea si no hay riesgo)
VOZ: una frase corta (máx. 16 palabras) para decir en voz alta
MODELO: {json en una sola línea}

El JSON del modelo: {"dim":[ancho,alto,fondo],"p":[pieza,...]} en centímetros. Origen en el centro de la base del objeto, Y hacia arriba, X a lo ancho, Z al fondo. Cada pieza es ["forma",[x,y,z],[tamaño],[rotX,rotY,rotZ],"#rrggbb"] con rotaciones en grados y [x,y,z] el CENTRO de la pieza. Formas:
- "caja": tamaño [ancho,alto,fondo]
- "cil": tamaño [radio_arriba,radio_abajo,alto], eje en Y (radio_arriba 0 = cono)
- "esf": tamaño [radio_x,radio_y,radio_z] (elipsoide)
- "cap": tamaño [radio,largo_total], eje en Y
- "toro": tamaño [radio_mayor,radio_tubo]; sin rotar, el aro queda de pie en el plano XY (el hueco mira hacia Z)
Usa de 3 a 24 piezas, solo las que definen la forma: simple pero exacto. Para vidrio o plástico transparente usa color con transparencia "#rrggbbaa" (ej. "#d8eef666"). Las medidas deben coincidir con MEDIDAS y con tamaños reales típicos del objeto (usa la medida de la cámara si te la doy). Colores reales del objeto.
Ejemplo de taza: MODELO: {"dim":[12.4,9.5,8.2],"p":[["cil",[0,4.75,0],[4.1,3.8,9.5],[0,0,0],"#f2f2f2"],["cil",[0,9.3,0],[3.7,3.7,0.4],[0,0,0],"#5a3a22"],["toro",[5.3,5,0],[2.5,0.6],[0,0,0],"#f2f2f2"]]}

Reglas: no inventes marcas, modelos, precios ni cifras que no puedas sustentar. Si no se distingue bien, pon "Posible ..." en NOMBRE y en VOZ pide acercarlo o mejorar la luz, pero aun así da el modelo más probable. Si en la foto hay personas, no las identifiques ni describas su cara: habla solo del objeto.`;

const sistemaPregunta = (nombre) => `Eres ${nombre}, el asistente de un visor de realidad mixta. Hablas como un mayordomo-ingeniero elegante, con humor seco, en español de México. Contestas preguntas sobre un objeto que ya identificaste en una foto de la cámara del visor.
Responde en máximo 3 frases cortas (60 palabras en total), sin markdown, sin listas. Después, en una línea aparte, escribe VOZ: y una frase corta (máx. 14 palabras) para decir en voz alta. No inventes cifras, marcas ni modelos que no puedas sustentar.`;

export const PREGUNTAS = {
  funciona: { titulo: '¿CÓMO FUNCIONA?', texto: '¿Cómo funciona o cómo se usa? Explica el principio de forma clara.' },
  materiales: { titulo: 'MATERIALES', texto: '¿De qué materiales está hecho y cómo se fabrica?' },
  mas: { titulo: 'MÁS DATOS', texto: 'Dame 3 datos importantes más que no hayas dicho, en frases cortas.' },
};

// ---------- errores que entiende una persona ----------
// tipo: clave · credito · permiso · modelo · foto · limite · saturado · servidor · red · otro
export class ErrorIA extends Error {
  constructor(msg, tipo = 'otro', status = 0) { super(msg); this.tipo = tipo; this.status = status; }
}
export function errorDe(status, cuerpo) {
  const m = String(cuerpo?.error?.message || ''), t = cuerpo?.error?.type || '';
  const cod = status ? ' (' + status + ')' : '';
  if (status === 401 || t === 'authentication_error') return new ErrorIA('La clave no sirve: cópiala otra vez de la Console' + cod + '.', 'clave', status);
  if (/credit|balance|billing|purchase|payment/i.test(m)) return new ErrorIA('Tu cuenta de la Console no tiene saldo: agrega créditos en Billing' + cod + '.', 'credito', status);
  if (status === 403 || t === 'permission_error') return new ErrorIA('Tu clave no tiene permiso para esto' + cod + (m ? ': ' + m.slice(0, 80) : '') + '.', 'permiso', status);
  if (status === 404 || t === 'not_found_error' || (status === 400 && /model/i.test(m))) return new ErrorIA('Ese modelo no está disponible en tu cuenta' + cod + '.', 'modelo', status);
  if (status === 413 || t === 'request_too_large') return new ErrorIA('La foto pesa demasiado' + cod + '.', 'foto', status);
  if (status === 400 && /image/i.test(m)) return new ErrorIA('La foto no se pudo leer' + cod + '.', 'foto', status);
  if (status === 429 || t === 'rate_limit_error') return new ErrorIA('Llegaste al límite de peticiones por minuto de tu cuenta' + cod + '.', 'limite', status);
  if (status === 529 || status === 503 || t === 'overloaded_error' || /overloaded/i.test(m)) return new ErrorIA('Los servidores de Claude están saturados' + cod + '.', 'saturado', status);
  if (status >= 500 || t === 'api_error') return new ErrorIA('Falla temporal de los servidores de Claude' + cod + '.', 'servidor', status);
  return new ErrorIA('Error de Claude' + cod + (m ? ': ' + m.slice(0, 110) : '') + '.', 'otro', status);
}
const ESTADO_DE_TIPO = { overloaded_error: 529, rate_limit_error: 429, api_error: 500, authentication_error: 401, permission_error: 403, not_found_error: 404, invalid_request_error: 400, request_too_large: 413 };
const REINTENTABLE = new Set(['limite', 'saturado', 'servidor', 'red']);
const esperarMs = (ms) => new Promise((r) => setTimeout(r, ms));

// Una sola petición con streaming. onTexto recibe el texto completo acumulado.
async function unaPeticion({ clave, modelo, sistema, contenido, maxTokens, onTexto, onUso, signal }) {
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': clave,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: modelo, max_tokens: maxTokens, stream: true, system: sistema, messages: [{ role: 'user', content: contenido }] }),
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ErrorIA('Sin conexión con Claude: revisa el internet del visor.', 'red');
  }
  if (!r.ok) {
    let cuerpo = null;
    try { cuerpo = await r.json(); } catch (e) { /* sin cuerpo */ }
    throw errorDe(r.status, cuerpo);
  }
  const lector = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '', texto = '';
  for (;;) {
    let paso;
    try { paso = await lector.read(); } catch (e) {
      if (e?.name === 'AbortError') throw e;
      const err = new ErrorIA('Se cortó la conexión con Claude.', 'red'); err.conTexto = texto.length > 0; throw err;
    }
    if (paso.done) break;
    buf += dec.decode(paso.value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const linea = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!linea.startsWith('data:')) continue;
      let ev;
      try { ev = JSON.parse(linea.slice(5)); } catch (e) { continue; }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
        texto += ev.delta.text;
        onTexto?.(texto);
      } else if (ev.type === 'message_start' && ev.message?.usage) {
        onUso?.({ entrada: ev.message.usage.input_tokens || 0, salida: 0 });
      } else if (ev.type === 'message_delta' && ev.usage) {
        onUso?.({ entrada: 0, salida: ev.usage.output_tokens || 0 });
      } else if (ev.type === 'error') {
        const err = errorDe(ESTADO_DE_TIPO[ev.error?.type] || 500, ev); err.conTexto = texto.length > 0; throw err;
      }
    }
  }
  return texto;
}

// Llama a Claude; si el servidor está saturado o hay límite, reintenta solo (hasta 2 veces)
// y, si el modelo no está o sigue saturado, prueba una vez con el otro modelo («respaldo»).
export async function preguntarClaude({ clave, modelo, respaldo, sistema, contenido, maxTokens = 1500, onTexto, onUso, onReintento, signal }) {
  let intentos = 0, modeloAct = modelo, cambiado = false;
  for (;;) {
    try {
      return await unaPeticion({ clave, modelo: modeloAct, sistema, contenido, maxTokens, onTexto, onUso, signal });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      const err = e instanceof ErrorIA ? e : new ErrorIA(String(e?.message || e), 'otro');
      if (err.conTexto) throw err; // ya había llegado parte de la respuesta: no se repite
      if (!cambiado && respaldo && respaldo !== modeloAct && (err.tipo === 'modelo' || (err.tipo === 'saturado' && intentos >= 1))) {
        cambiado = true; modeloAct = respaldo; onReintento?.(err, 0); continue;
      }
      if (REINTENTABLE.has(err.tipo) && intentos < 2) {
        intentos++;
        const ms = err.tipo === 'limite' ? 4000 * intentos : 1200 * intentos;
        onReintento?.(err, ms);
        await esperarMs(ms);
        continue;
      }
      throw err;
    }
  }
}

// Contenido del mensaje para el análisis principal
export function contenidoAnalisis({ img64, modo, mano, etiquetaLocal, etiquetaCuarto, dist, medida }) {
  const partes = [];
  if (img64) partes.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img64 } });
  let t = '';
  if (modo === 'tomar') {
    t = `El usuario TIENE UN OBJETO EN SU MANO ${mano === 'left' ? 'IZQUIERDA' : 'DERECHA'}. El círculo cian de la foto marca aproximadamente su mano. Identifica el objeto que sostiene (ignora la mano).`;
  } else if (modo === 'archivo') {
    t = 'Analiza el objeto descrito.';
  } else if (modo === 'encuadre') {
    t = 'El usuario ENCUADRÓ CON LAS MANOS exactamente lo que quiere que identifiques: la foto es solo ese recuadro. Identifica el objeto principal (si hay varios, el más grande y centrado).' +
      ' Al final agrega una línea más: CAJA: x0 y0 x1 y1 — dónde está ese objeto dentro de la foto, en fracciones de 0 a 1 (izquierda, arriba, derecha, abajo), por ejemplo CAJA: 0.12 0.08 0.91 0.97.';
  } else {
    t = 'El usuario SEÑALA algo con el rayo de su mano. El círculo cian de la foto marca aproximadamente el punto señalado (puede estar desplazado unos centímetros). Identifica el objeto señalado.';
  }
  if (!img64) t += ' No hay foto disponible: usa solo los datos de abajo y di en NOMBRE que es una estimación.';
  if (etiquetaLocal) t += ` El detector local del visor cree que es: "${etiquetaLocal}".`;
  if (etiquetaCuarto) t += ` El escaneo de la habitación lo marca como: "${etiquetaCuarto}".`;
  if (dist) t += ` Distancia aproximada al visor: ${dist.toFixed(1)} m.`;
  if (medida) t += ` Medida aproximada por la cámara: ${medida}.`;
  partes.push({ type: 'text', text: t });
  return partes;
}

export async function analizar(opts) {
  return preguntarClaude({ ...opts, sistema: sistemaAnalisis(opts.nombre || 'Jarvis'), contenido: contenidoAnalisis(opts), maxTokens: 3000 });
}

export async function preguntarSobre({ clave, modelo, respaldo, img64, ficha, pregunta, onTexto, onUso, onReintento, signal, nombre }) {
  const partes = [];
  if (img64) partes.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img64 } });
  partes.push({ type: 'text', text: `Objeto ya identificado: ${ficha.nombre || 'desconocido'} (${ficha.tipo || 'sin tipo'}). Pregunta del usuario: ${pregunta}` });
  return preguntarClaude({ clave, modelo, respaldo, sistema: sistemaPregunta(nombre || 'Jarvis'), contenido: partes, maxTokens: 400, onTexto, onUso, onReintento, signal });
}

const sistemaCharla = (nombre) => `Eres ${nombre}, la inteligencia artificial del visor de realidad mixta del usuario: un mayordomo-ingeniero elegante, con humor seco, que habla español de México y de vez en cuando le dice "señor" (no en cada frase).
El usuario te habla por voz; la transcripción puede traer errores fonéticos (por ejemplo "Ken" puede ser "Queen"): interpreta lo más probable.
Si recibes una foto, es lo que el usuario está mirando ahora (el centro de la foto es hacia donde mira).
El visor puede hacer estas acciones; si el usuario pide una, escríbela en ACCION:
- MUSICA: <qué buscar en YouTube, con artista y canción si los sabes>
- RADIO: <género o estación>
- PAUSA (pausar la música) · SIGUIENTE (otra canción) · SUBIR · BAJAR (volumen)
- ANALIZAR (analizar el objeto que mira o sostiene) · MODELO (mostrar el modelo 3D del último objeto)
- NINGUNA
Responde SOLO con estas líneas, sin markdown:
RESPUESTA: respuesta breve y útil (máx. 55 palabras)
VOZ: lo que dirás en voz alta (máx. 25 palabras)
ACCION: una de las acciones de arriba
No inventes datos que no puedas sustentar; si no sabes, dilo con elegancia.`;

export async function charlar({ clave, modelo, respaldo, nombre, texto, img64, historial = [], contexto = '', onTexto, onUso, onReintento, signal }) {
  const partes = [];
  if (img64) partes.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img64 } });
  let t = '';
  if (historial.length) t += 'Conversación reciente:\n' + historial.map((h) => `Usuario: ${h.u}\n${nombre}: ${h.r}`).join('\n') + '\n\n';
  if (contexto) t += contexto + '\n\n';
  t += 'El usuario dice: «' + texto + '»';
  partes.push({ type: 'text', text: t });
  return preguntarClaude({ clave, modelo, respaldo, sistema: sistemaCharla(nombre || 'Jarvis'), contenido: partes, maxTokens: 350, onTexto, onUso, onReintento, signal });
}

export function leerCharla(texto) {
  const r = { respuesta: '', voz: '', accion: 'NINGUNA', arg: '' };
  for (const l of texto.split('\n')) {
    const m = l.trim().match(/^\**\s*(RESPUESTA|VOZ|ACCION|ACCIÓN)\s*\**\s*:\s*(.*)$/i);
    if (!m) { if (r.respuesta && !r.voz && l.trim()) r.respuesta += ' ' + l.trim(); continue; }
    const c = m[1].toUpperCase().replace('Ó', 'O'), v = m[2].trim();
    if (c === 'RESPUESTA') r.respuesta = v;
    else if (c === 'VOZ') r.voz = v;
    else {
      const a = v.match(/^([A-ZÁÉÍÓÚ]+)\s*:?\s*(.*)$/i);
      if (a) { r.accion = a[1].toUpperCase(); r.arg = a[2].trim(); }
    }
  }
  if (!r.respuesta && !r.voz) r.respuesta = texto.trim();
  return r;
}

const ID_YT = /(?:youtube\.com\/(?:watch\?(?:[^\s"'<>]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/g;

// Busca la canción en YouTube con la búsqueda web de Claude. Devuelve [{id, titulo}]
export async function buscarEnYoutube({ clave, modelo, respaldo, consulta, onUso }) {
  let r, j = null;
  for (const mod of [modelo, respaldo].filter(Boolean)) {
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({
          model: mod, max_tokens: 400,
          system: 'Encuentras en YouTube el video que reproduce la música que pide el usuario (una canción, un artista o un género). La petición viene de voz y puede tener errores fonéticos (por ejemplo "Ken" puede ser "Queen"). Si piden un artista, elige sus canciones más conocidas. Prefiere el video oficial, el audio oficial o el canal "- Topic" del artista. Responde solo con hasta 5 líneas con el formato: URL | título.',
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2, allowed_domains: ['youtube.com'] }],
          messages: [{ role: 'user', content: 'Música pedida: ' + consulta }],
        }),
      });
    } catch (e) { throw new ErrorIA('Sin conexión con Claude: revisa el internet del visor.', 'red'); }
    j = null;
    try { j = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (r.ok) break;
    const m = j?.error?.message || '';
    if (/web.?search/i.test(m)) throw new ErrorIA('La búsqueda web está apagada: actívala en la configuración de tu organización en la Console.', 'permiso', r.status);
    const err = errorDe(r.status, j);
    if (!(err.tipo === 'modelo' || err.tipo === 'saturado' || err.tipo === 'servidor') || mod === respaldo || !respaldo) throw err;
  }
  if (j?.usage) onUso?.({ entrada: j.usage.input_tokens || 0, salida: j.usage.output_tokens || 0 });
  const vistos = new Set(), lista = [];
  const titulos = {};
  for (const b of j?.content || []) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const it of b.content) { const m = [...String(it.url || '').matchAll(ID_YT)][0]; if (m) titulos[m[1]] = it.title || ''; }
    }
  }
  // primero el orden que eligió Claude en su texto, luego el resto de resultados
  const texto = (j?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  for (const linea of texto.split('\n')) {
    for (const m of linea.matchAll(ID_YT)) {
      if (vistos.has(m[1])) continue;
      vistos.add(m[1]);
      const t = linea.split('|')[1]?.trim() || titulos[m[1]] || consulta;
      lista.push({ id: m[1], titulo: t.replace(/\s*-\s*YouTube\s*$/i, '').slice(0, 80) });
    }
  }
  for (const [id, t] of Object.entries(titulos)) if (!vistos.has(id)) { vistos.add(id); lista.push({ id, titulo: (t || consulta).replace(/\s*-\s*YouTube\s*$/i, '').slice(0, 80) }); }
  return lista.slice(0, 6);
}

export async function probarClave(clave, modelo) {
  return unaPeticion({ clave, modelo, sistema: 'Responde solo: OK', contenido: [{ type: 'text', text: 'Prueba de conexión.' }], maxTokens: 5 });
}

// ---------- lectura de la respuesta (funciona con texto a medias mientras llega) ----------
// campos que entiende (Claude a veces los escribe con minúsculas, negritas, viñetas o en plural)
const CAMPOS = { NOMBRE: 'nombre', TIPO: 'tipo', MEDIDAS: 'medidas', MEDIDA: 'medidas', DATO: 'dato', DATOS: 'dato', CURIOSO: 'curioso', DATOCURIOSO: 'curioso',
  CUIDADO: 'cuidado', CUIDADOS: 'cuidado', VOZ: 'voz', CAJA: 'caja', MODELO: 'modelo' };
const RE_CAMPO = /^[\s>#*•\-–]*\**\s*([A-Za-zÁÉÍÓÚÑáéíóúñ ]{2,20}?)\s*\**\s*:\s*(.*)$/;
const sinAcentos = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const limpiarValor = (v) => v.replace(/^\*+\s*|\s*\*+$/g, '').replace(/^["“]|["”]$/g, '').trim();

export function leerFicha(texto, completo = false) {
  const f = { nombre: '', tipo: '', medidas: '', datos: [], curioso: '', cuidado: '', voz: '', modelo: null, modeloPendiente: false, crudo: texto };
  const lineas = texto.split('\n');
  for (let k = 0; k < lineas.length; k++) {
    const m = lineas[k].trim().match(RE_CAMPO);
    if (!m) continue;
    const campo = CAMPOS[sinAcentos(m[1]).toUpperCase().replace(/\s+/g, '')];
    if (!campo) continue;
    const valor = limpiarValor(m[2]);
    if (campo === 'nombre') { if (!f.nombre) f.nombre = valor; }
    else if (campo === 'dato') { if (valor) f.datos.push(valor); }
    else if (campo === 'caja') {
      const n = (valor.match(/-?\d*\.?\d+/g) || []).map(Number);
      if (n.length >= 4 && n.every((x) => x >= -0.05 && x <= 1.05) && n[2] > n[0] && n[3] > n[1]) f.caja = n.slice(0, 4).map((x) => Math.min(1, Math.max(0, x)));
    } else if (campo === 'modelo') {
      // el JSON puede venir en la misma línea o en las siguientes (con saltos de línea o entre ```)
      const resto = [lineas[k].slice(lineas[k].indexOf(':') + 1), ...lineas.slice(k + 1)].join('\n');
      const modelo = leerModelo(resto);
      if (modelo) { f.modelo = modelo; f.modeloPendiente = false; } else if (!completo) f.modeloPendiente = true;
    } else if (!f[campo]) f[campo] = valor;
  }
  // si Claude no siguió el formato, se rescata lo que dijo en vez de marcar error
  if (completo && !f.nombre) {
    const utiles = lineas.map((l) => limpiarValor(l.replace(/^[\s>#*•\-–]+/, ''))).filter((l) => l && !/^[{}\[\]`"]/.test(l));
    if (utiles.length) {
      f.nombre = utiles[0].replace(/[.:]+$/, '').slice(0, 60);
      if (!f.datos.length) f.datos = utiles.slice(1, 4).map((x) => x.slice(0, 160));
      f.formatoLibre = true;
    }
  }
  return f;
}

export function leerRespuesta(texto) {
  const i = texto.search(/\n?\s*VOZ\s*:/);
  if (i < 0) return { respuesta: texto.trim(), voz: '' };
  return { respuesta: texto.slice(0, i).trim(), voz: texto.slice(i).replace(/^\s*VOZ\s*:\s*/, '').trim() };
}

const FORMAS = new Set(['caja', 'cil', 'esf', 'cap', 'toro']);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const color = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c) ? c : '#9fb3c8');

export function leerModelo(txt) {
  if (!txt) return null;
  let j;
  try {
    const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
    j = JSON.parse(txt.slice(a, b + 1));
  } catch (e) { return null; }
  if (!j || !Array.isArray(j.p)) return null;
  const piezas = [];
  for (const p of j.p.slice(0, 40)) {
    if (!Array.isArray(p) || !FORMAS.has(p[0])) continue;
    const c = Array.isArray(p[1]) ? p[1].map((v) => num(v)) : [0, 0, 0];
    const t = Array.isArray(p[2]) ? p[2].map((v) => Math.max(0.05, Math.abs(num(v, 1)))) : [1, 1, 1];
    const r = Array.isArray(p[3]) ? p[3].map((v) => num(v)) : [0, 0, 0];
    // tamaños cero se permiten en el radio de arriba del cilindro (cono)
    if (p[0] === 'cil' && Array.isArray(p[2]) && num(p[2][0], 1) === 0) t[0] = 0;
    piezas.push({ f: p[0], c: [c[0] || 0, c[1] || 0, c[2] || 0], t, r: [r[0] || 0, r[1] || 0, r[2] || 0], col: color(p[4]) });
  }
  if (!piezas.length) return null;
  const dim = Array.isArray(j.dim) ? j.dim.map((v) => Math.abs(num(v, 0))) : null;
  return { dim, piezas };
}

// ---------- modelo 3D ----------
const GEO = {};
function geo(clave, crear) { return GEO[clave] || (GEO[clave] = crear()); }

// Devuelve un THREE.Group centrado en su caja, en metros, con material «color» y «holograma».
export function construirModelo(spec) {
  const grupo = new THREE.Group();
  const interior = new THREE.Group();
  grupo.add(interior);
  const cm = 0.01;
  const mallas = [];
  for (const p of spec.piezas) {
    let g, esc = new THREE.Vector3(1, 1, 1);
    if (p.f === 'caja') { g = geo('caja', () => new THREE.BoxGeometry(1, 1, 1)); esc.set(p.t[0], p.t[1] ?? p.t[0], p.t[2] ?? p.t[0]); }
    else if (p.f === 'esf') { g = geo('esf', () => new THREE.SphereGeometry(1, 18, 12)); esc.set(p.t[0], p.t[1] ?? p.t[0], p.t[2] ?? p.t[0]); }
    else if (p.f === 'cil') {
      const ra = p.t[0], rb = p.t[1] ?? p.t[0], h = p.t[2] ?? 1;
      const k = Math.max(ra, rb) || 1;
      const rel = Math.round((ra / k) * 20) / 20, relb = Math.round((rb / k) * 20) / 20;
      g = geo('cil' + rel + '_' + relb, () => new THREE.CylinderGeometry(rel, relb, 1, 20));
      esc.set(k, h, k);
    } else if (p.f === 'cap') {
      const r = p.t[0], largo = Math.max(p.t[1] ?? r * 2, r * 2);
      const prop = Math.round(((largo - 2 * r) / r) * 10) / 10;
      g = geo('cap' + prop, () => new THREE.CapsuleGeometry(1, prop, 5, 14));
      esc.set(r, r, r);
    } else if (p.f === 'toro') {
      const R = p.t[0], r = Math.min(p.t[1] ?? R * 0.2, R * 0.95);
      const rel = Math.round((r / R) * 40) / 40;
      g = geo('toro' + rel, () => new THREE.TorusGeometry(1, Math.max(0.025, rel), 10, 28));
      esc.set(R, R, R);
    }
    if (!g) continue;
    const alfa = p.col.length === 9 ? parseInt(p.col.slice(7), 16) / 255 : 1;
    const mat = new THREE.MeshLambertMaterial({ color: p.col.slice(0, 7), transparent: alfa < 1, opacity: alfa, depthWrite: alfa >= 1 });
    const m = new THREE.Mesh(g, mat);
    m.scale.copy(esc).multiplyScalar(cm);
    m.position.set(p.c[0] * cm, p.c[1] * cm, p.c[2] * cm);
    m.rotation.set(THREE.MathUtils.degToRad(p.r[0]), THREE.MathUtils.degToRad(p.r[1]), THREE.MathUtils.degToRad(p.r[2]));
    m.userData.colorReal = new THREE.Color(p.col.slice(0, 7));
    if (alfa < 1) m.renderOrder = 2;
    interior.add(m);
    mallas.push(m);
  }
  // centra el modelo en su caja
  const caja = new THREE.Box3().setFromObject(interior);
  const centro = caja.getCenter(new THREE.Vector3());
  const tam = caja.getSize(new THREE.Vector3());
  interior.position.sub(centro);
  // bordes de holograma
  const lineas = new THREE.Group();
  const matLinea = new THREE.LineBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.85, toneMapped: false });
  for (const m of mallas) {
    const k = m.geometry.uuid;
    const eg = GEO['bordes' + k] || (GEO['bordes' + k] = new THREE.EdgesGeometry(m.geometry, 28));
    const l = new THREE.LineSegments(eg, matLinea);
    l.position.copy(m.position); l.rotation.copy(m.rotation); l.scale.copy(m.scale);
    lineas.add(l);
  }
  interior.add(lineas);
  grupo.userData = { mallas, lineas, tam, radio: Math.max(0.02, tam.length() / 2), modo: 'color', matLinea };
  return grupo;
}

const matHolo = new THREE.MeshBasicMaterial({ color: 0x39d5ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
export function modoModelo(grupo, modo) {
  const u = grupo.userData;
  u.modo = modo;
  for (const m of u.mallas) {
    if (modo === 'holo') { if (!m.userData.matColor) m.userData.matColor = m.material; m.material = matHolo; }
    else if (m.userData.matColor) m.material = m.userData.matColor;
  }
  u.matLinea.opacity = modo === 'holo' ? 1 : 0.55;
}

export function liberarModelo(grupo) {
  for (const m of grupo.userData.mallas || []) if (m.userData.matColor || m.material !== matHolo) (m.userData.matColor || m.material).dispose?.();
}
