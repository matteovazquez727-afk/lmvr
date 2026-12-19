// NEXO · utilidades y estado guardado en este dispositivo
export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ahora = () => performance.now() / 1000;
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const CLAVE = 'nexo-mr-v1';

const PREDETERMINADO = {
  clave: '',
  modelo: 'rapido',
  nombre: 'Jarvis',
  vozTTS: 'es_ES-davefx-medium', // la voz Piper de los videos de espíritus
  oido: 'rapido',
  hablar: true,
  escuchar: true,
  autoTomar: true,
  etiquetas: true,
  hud: true,
  volMusica: 70,
  calib: { dx: 0, dy: 0, esc: 1 },
  plantillas: [],     // huellas de la palabra «Jarvis» (MFCC), para reconocerla sin gastar tokens
  umbral: 0,
  archivo: [],        // objetos analizados
  musicaCache: {},    // búsqueda -> ids de YouTube
};

function cargar() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) || '{}');
    const e = { ...structuredClone(PREDETERMINADO), ...g };
    e.calib = { ...PREDETERMINADO.calib, ...(g.calib || {}) };
    if (!Array.isArray(e.archivo)) e.archivo = [];
    if (!Array.isArray(e.plantillas)) e.plantillas = [];
    return e;
  } catch (err) {
    return structuredClone(PREDETERMINADO);
  }
}

export const estado = cargar();

let temporizador = 0;
export function guardar(inmediato = false) {
  const hacer = () => {
    temporizador = 0;
    for (let intento = 0; intento < 6; intento++) {
      try { localStorage.setItem(CLAVE, JSON.stringify(estado)); return true; } catch (e) {
        // sin espacio: quita miniaturas viejas y luego objetos viejos
        const conMini = estado.archivo.findLastIndex((a) => a.mini);
        if (conMini > 5) estado.archivo[conMini].mini = '';
        else if (estado.archivo.length > 10) estado.archivo.pop();
        else return false;
      }
    }
    return false;
  };
  if (inmediato) { clearTimeout(temporizador); return hacer(); }
  if (!temporizador) temporizador = setTimeout(hacer, 400);
  return true;
}

// Texto seguro para la pantalla
export const limpio = (s, max = 400) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, max);

// Quita acentos y signos para comparar órdenes de voz
export const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();

export const ESPANOL = {
  person: 'Persona', bicycle: 'Bicicleta', car: 'Coche', motorcycle: 'Motocicleta', airplane: 'Avión', bus: 'Autobús', train: 'Tren', truck: 'Camión', boat: 'Bote',
  'traffic light': 'Semáforo', 'fire hydrant': 'Hidrante', 'stop sign': 'Señal de alto', 'parking meter': 'Parquímetro', bench: 'Banca', bird: 'Pájaro', cat: 'Gato', dog: 'Perro',
  horse: 'Caballo', sheep: 'Oveja', cow: 'Vaca', elephant: 'Elefante', bear: 'Oso', zebra: 'Cebra', giraffe: 'Jirafa', backpack: 'Mochila', umbrella: 'Paraguas', handbag: 'Bolsa',
  tie: 'Corbata', suitcase: 'Maleta', frisbee: 'Disco volador', skis: 'Esquís', snowboard: 'Tabla de nieve', 'sports ball': 'Balón', kite: 'Papalote', 'baseball bat': 'Bate',
  'baseball glove': 'Guante de béisbol', skateboard: 'Patineta', surfboard: 'Tabla de surf', 'tennis racket': 'Raqueta', bottle: 'Botella', 'wine glass': 'Copa', cup: 'Taza',
  fork: 'Tenedor', knife: 'Cuchillo', spoon: 'Cuchara', bowl: 'Tazón', banana: 'Plátano', apple: 'Manzana', sandwich: 'Sándwich', orange: 'Naranja', broccoli: 'Brócoli',
  carrot: 'Zanahoria', 'hot dog': 'Hot dog', pizza: 'Pizza', donut: 'Dona', cake: 'Pastel', chair: 'Silla', couch: 'Sillón', 'potted plant': 'Planta', bed: 'Cama',
  'dining table': 'Mesa', toilet: 'Inodoro', tv: 'Televisión', laptop: 'Laptop', mouse: 'Mouse', remote: 'Control remoto', keyboard: 'Teclado', 'cell phone': 'Celular',
  microwave: 'Microondas', oven: 'Horno', toaster: 'Tostador', sink: 'Fregadero', refrigerator: 'Refrigerador', book: 'Libro', clock: 'Reloj', vase: 'Florero',
  scissors: 'Tijeras', 'teddy bear': 'Peluche', 'hair drier': 'Secadora', toothbrush: 'Cepillo de dientes',
};

// Etiquetas del Space Setup del Quest
export const CUARTO = {
  table: 'Mesa', couch: 'Sillón', bed: 'Cama', screen: 'Pantalla', lamp: 'Lámpara', plant: 'Planta', storage: 'Mueble', 'wall art': 'Cuadro',
  'door frame': 'Puerta', 'window frame': 'Ventana', wall: 'Pared', floor: 'Piso', ceiling: 'Techo', other: 'Objeto', shelf: 'Repisa', 'global mesh': '',
};
export const etiquetaCuarto = (s) => {
  const k = String(s || '').toLowerCase().replace(/[_-]+/g, ' ').trim();
  return k in CUARTO ? CUARTO[k] : (k ? k[0].toUpperCase() + k.slice(1) : '');
};
