// NEXO · audio: efectos del HUD, cadena de voz de Jarvis y frases pregrabadas
import { esperar } from './util.js?v=9';

export const audio = {
  ctx: null,
  voz: null,       // entrada de la cadena de voz
  fx: null,        // salida de efectos
  maestro: null,
  hablandoHasta: 0, // momento (ctx.currentTime) en que termina lo que se está diciendo
  cola: Promise.resolve(),
  clips: {},       // nombre -> {texto, buf}
  alHablar: null,  // (texto) => void, para subtítulos
  nivelVoz: 0,
  analizador: null,

  iniciar() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return this.ctx; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.maestro = ctx.createGain(); this.maestro.gain.value = 1; this.maestro.connect(ctx.destination);
    this.fx = ctx.createGain(); this.fx.gain.value = 0.5; this.fx.connect(this.maestro);
    // Voz: limpia graves, da brillo, comprime y agrega un eco corto de «holograma»
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 110;
    const brillo = ctx.createBiquadFilter(); brillo.type = 'highshelf'; brillo.frequency.value = 4800; brillo.gain.value = 3.5;
    const cuerpo = ctx.createBiquadFilter(); cuerpo.type = 'peaking'; cuerpo.frequency.value = 220; cuerpo.Q.value = 0.9; cuerpo.gain.value = 2;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -22; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.18;
    const seco = ctx.createGain(); seco.gain.value = 1.05;
    const eco = ctx.createDelay(0.2); eco.delayTime.value = 0.024;
    const ecoGan = ctx.createGain(); ecoGan.gain.value = 0.16;
    const ecoFiltro = ctx.createBiquadFilter(); ecoFiltro.type = 'lowpass'; ecoFiltro.frequency.value = 3200;
    this.analizador = ctx.createAnalyser(); this.analizador.fftSize = 256;
    hp.connect(cuerpo).connect(brillo).connect(comp);
    comp.connect(seco).connect(this.maestro);
    comp.connect(eco).connect(ecoFiltro).connect(ecoGan).connect(this.maestro);
    comp.connect(this.analizador);
    this.voz = hp;
    return ctx;
  },

  get hablando() { return !!this.ctx && this.ctx.currentTime < this.hablandoHasta + 0.35; },

  // Sonidos sintetizados (no se descarga nada)
  sonido(tipo) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const tono = (f0, f1, dur, vol = 0.18, forma = 'sine', ini = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = forma; o.frequency.setValueAtTime(f0, t + ini); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + ini + dur);
      g.gain.setValueAtTime(0.0001, t + ini); g.gain.exponentialRampToValueAtTime(vol, t + ini + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + ini + dur);
      o.connect(g).connect(this.fx); o.start(t + ini); o.stop(t + ini + dur + 0.02);
    };
    switch (tipo) {
      case 'clic': tono(1800, 1400, 0.05, 0.12, 'triangle'); break;
      case 'hover': tono(2400, 2600, 0.03, 0.04, 'sine'); break;
      case 'fijar': tono(900, 1500, 0.09, 0.14, 'sine'); tono(1500, 1500, 0.06, 0.1, 'sine', 0.08); break;
      case 'escaneo': tono(300, 1600, 0.6, 0.09, 'sawtooth'); tono(600, 2400, 0.6, 0.05, 'sine', 0.05); break;
      case 'listo': tono(880, 880, 0.12, 0.14, 'sine'); tono(1320, 1320, 0.18, 0.12, 'sine', 0.1); break;
      case 'error': tono(240, 160, 0.25, 0.16, 'square'); break;
      case 'despertar': tono(700, 1100, 0.08, 0.12, 'sine'); tono(1100, 1650, 0.1, 0.12, 'sine', 0.07); break;
      case 'agarre': tono(500, 900, 0.12, 0.1, 'triangle'); break;
      case 'soltar': tono(900, 500, 0.1, 0.08, 'triangle'); break;
      case 'arranque': {
        tono(80, 220, 1.6, 0.16, 'sawtooth'); tono(160, 440, 1.6, 0.08, 'sine', 0.1); tono(1200, 2400, 0.4, 0.06, 'sine', 1.2); break;
      }
      case 'panel': tono(1200, 2000, 0.14, 0.07, 'sine'); break;
      default: break;
    }
  },

  async cargarClips(lista) {
    // lista: [{n, t}] con audio/<n>.mp3
    this.iniciar();
    await Promise.all(lista.map(async ({ n, t }) => {
      try {
        const r = await fetch('audio/' + n + '.mp3');
        if (!r.ok) return;
        const buf = await this.ctx.decodeAudioData(await r.arrayBuffer());
        this.clips[n] = { texto: t, buf };
      } catch (e) { /* clip faltante: se dirá con la voz neuronal */ }
    }));
  },

  // Reproduce un AudioBuffer por la cadena de voz (en cola). Devuelve promesa al terminar.
  gen: 0,
  fuentes: new Set(),
  reproducir(buf, texto) {
    this.iniciar();
    const gen = this.gen;
    const tarea = this.cola.then(() => new Promise((res) => {
      if (gen !== this.gen) { res(); return; }
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = buf;
      src.connect(this.voz);
      const ini = Math.max(ctx.currentTime + 0.02, this.hablandoHasta);
      this.hablandoHasta = ini + buf.duration;
      this.fuentes.add(src);
      src.start(ini);
      if (texto && this.alHablar) setTimeout(() => { if (gen === this.gen) this.alHablar(texto); }, Math.max(0, (ini - ctx.currentTime) * 1000));
      const fin = () => { this.fuentes.delete(src); res(); };
      src.onended = fin;
      setTimeout(fin, (ini - ctx.currentTime + buf.duration) * 1000 + 400);
    }));
    this.cola = tarea.catch(() => {});
    return tarea;
  },

  clip(n, { sinSub = false } = {}) {
    const c = this.clips[n];
    if (!c) return null;
    return this.reproducir(c.buf, sinSub ? '' : c.texto);
  },

  pcm(pcm, sr, texto) {
    this.iniciar();
    const buf = this.ctx.createBuffer(1, pcm.length, sr);
    buf.copyToChannel(pcm, 0);
    // pequeñas rampas para que no truene
    const d = buf.getChannelData(0), n = Math.min(240, d.length >> 2);
    for (let i = 0; i < n; i++) { const k = i / n; d[i] *= k; d[d.length - 1 - i] *= k; }
    return this.reproducir(buf, texto);
  },

  callar() {
    // corta lo que se está diciendo y lo que estaba en cola
    this.gen++;
    for (const f of this.fuentes) { try { f.stop(); } catch (e) { /* ya terminó */ } }
    this.fuentes.clear();
    this.hablandoHasta = this.ctx ? this.ctx.currentTime : 0;
    this.cola = Promise.resolve();
  },

  nivel() {
    if (!this.analizador) return 0;
    const a = new Uint8Array(this.analizador.frequencyBinCount);
    this.analizador.getByteTimeDomainData(a);
    let s = 0; for (const v of a) { const x = (v - 128) / 128; s += x * x; }
    return Math.sqrt(s / a.length);
  },
};

export { esperar };
