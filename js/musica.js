// NEXO · música: YouTube (búsqueda con Claude) y radio por internet (gratis) como respaldo.
import { estado, guardar, normal } from './util.js?v=5';

const RADIO = ['de1', 'de2', 'fi1', 'nl1', 'at1'];

function cargarYT() {
  if (window.YT?.Player) return Promise.resolve();
  if (cargarYT.p) return cargarYT.p;
  cargarYT.p = new Promise((res, rej) => {
    const previo = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previo?.(); res(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { cargarYT.p = null; rej(new Error('No cargó YouTube')); };
    document.head.appendChild(s);
    setTimeout(() => { if (!window.YT?.Player) { cargarYT.p = null; rej(new Error('YouTube tardó demasiado')); } }, 15000);
  });
  return cargarYT.p;
}

export const musica = {
  modo: 'parado',     // parado | buscando | sonando | pausa | error
  fuente: '',         // youtube | radio
  titulo: '',
  lista: [],          // [{id|url, titulo}]
  idx: 0,
  yt: null,
  el: null,           // <audio> de la radio
  bajado: false,
  alCambio: null,     // () => void
  buscarYoutube: null, // async (consulta) => [{id, titulo}]  (lo pone la app: usa Claude con búsqueda web)

  avisar() { this.alCambio?.(); },

  async pedir(consulta) {
    consulta = String(consulta || '').trim();
    if (!consulta) { this.reanudar(); return { ok: true }; }
    this.modo = 'buscando'; this.titulo = consulta; this.avisar();
    const clave = normal(consulta);
    let lista = estado.musicaCache[clave];
    let error = null; // por qué no sonó YouTube (para decírselo al usuario)
    if (!lista && this.buscarYoutube) {
      try { lista = await this.buscarYoutube(consulta); } catch (e) { error = e; lista = null; }
      if (lista?.length) { estado.musicaCache[clave] = lista.slice(0, 6); const ks = Object.keys(estado.musicaCache); if (ks.length > 40) delete estado.musicaCache[ks[0]]; guardar(); }
      else if (!error) error = Object.assign(new Error('No encontré ese video en YouTube.'), { tipo: 'vacio' });
    }
    if (lista?.length) {
      this.lista = lista; this.idx = 0; this.fuente = 'youtube';
      const ok = await this._tocarYT();
      if (ok) return { ok: true, titulo: this.titulo };
      if (estado.musicaCache[clave] && !error) delete estado.musicaCache[clave];
      error = error || Object.assign(new Error('YouTube no reprodujo el video en este navegador.'), { tipo: 'yt' });
    }
    // respaldo gratis: radio por internet con esas palabras (o una estación popular)
    const r = await this.radio(consulta, true);
    if (r.ok) return { ok: true, titulo: this.titulo, radio: true, avisoErr: error, generica: r.generica };
    this.modo = 'error'; this.titulo = 'No encontré «' + consulta + '»'; this.avisar();
    return { ok: false, error: error?.message || 'No encontré esa música.', avisoErr: error };
  },

  async _tocarYT() {
    try { await cargarYT(); } catch (e) { return false; }
    this._pararRadio();
    for (; this.idx < this.lista.length; this.idx++) {
      const it = this.lista[this.idx];
      const ok = await this._probarVideo(it.id);
      if (ok) { this.titulo = it.titulo || 'YouTube'; this.modo = 'sonando'; this.fuente = 'youtube'; this.avisar(); return true; }
    }
    return false;
  },

  _probarVideo(id) {
    return new Promise((res) => {
      let listo = false;
      const fin = (v) => { if (!listo) { listo = true; res(v); } };
      const alEstado = (e) => { if (e.data === 1) fin(true); else if (e.data === 0) this.siguiente(); };
      const alError = () => fin(false);
      this._evYT = { alEstado, alError };
      if (!this.yt) {
        const div = document.getElementById('yt');
        this.yt = new YT.Player(div, {
          width: 320, height: 180, videoId: id,
          host: 'https://www.youtube-nocookie.com',
          playerVars: { autoplay: 1, playsinline: 1, controls: 0, rel: 0, modestbranding: 1, origin: location.origin },
          events: {
            onReady: (e) => { e.target.setVolume(this._vol()); e.target.playVideo(); },
            onStateChange: (e) => this._evYT?.alEstado(e),
            onError: (e) => this._evYT?.alError(e),
          },
        });
      } else {
        this.yt.setVolume(this._vol());
        this.yt.loadVideoById(id);
      }
      setTimeout(() => fin(false), 9000);
    });
  },
  _evYT: null,

  _vol() { return Math.round((this.bajado ? 0.28 : 1) * estado.volMusica); },

  // estaciones de Radio Browser (gratis); prueba varios servidores
  async _buscarRadio(filtro) {
    for (const s of RADIO) {
      try {
        const r = await fetch(`https://${s}.api.radio-browser.info/json/stations/search?${filtro}&hidebroken=true&order=clickcount&reverse=true&limit=20&is_https=true`,
          { signal: AbortSignal.timeout ? AbortSignal.timeout(7000) : undefined });
        if (!r.ok) continue;
        const lista = await r.json();
        return (Array.isArray(lista) ? lista : []).filter((e) => /^https:/.test(e.url_resolved || '') && /mp3|aac|ogg/i.test(e.codec || 'mp3'));
      } catch (e) { /* prueba otro servidor */ }
    }
    return [];
  },

  async radio(consulta, silencioso = false) {
    this.modo = 'buscando'; this.titulo = 'Radio: ' + consulta; this.avisar();
    const q = normal(consulta).replace(/\b(musica|radio|de|del|la|el|los|las|estacion|pon|ponme|algo|una|un|cancion|canciones)\b/g, ' ').replace(/\s+/g, ' ').trim() || 'pop';
    // primero el nombre completo (artista o estación), luego como género, luego palabra por palabra
    const palabras = q.split(' ').filter((w) => w.length >= 4);
    const intentos = ['name=' + encodeURIComponent(q), 'tag=' + encodeURIComponent(q)];
    if (palabras.length > 1) for (const w of palabras) intentos.push('name=' + encodeURIComponent(w), 'tag=' + encodeURIComponent(w));
    let estaciones = [], generica = false;
    for (const f of intentos) { estaciones = await this._buscarRadio(f); if (estaciones.length) break; }
    if (!estaciones.length) { estaciones = await this._buscarRadio('countrycode=MX&tag=pop'); generica = estaciones.length > 0; }
    if (!estaciones.length) { estaciones = await this._buscarRadio('tag=pop'); generica = estaciones.length > 0; }
    if (!estaciones.length) { if (!silencioso) { this.modo = 'error'; this.titulo = 'Sin estaciones de «' + consulta + '»'; this.avisar(); } return { ok: false }; }
    this.lista = estaciones.slice(0, 8).map((e) => ({ url: e.url_resolved, titulo: (e.name || 'Radio').trim().slice(0, 60) }));
    this.idx = 0; this.fuente = 'radio';
    try { this.yt?.stopVideo?.(); } catch (e) { /* nada */ }
    for (; this.idx < this.lista.length; this.idx++) {
      if (await this._tocarRadio(this.lista[this.idx])) return { ok: true, generica };
    }
    if (!silencioso) { this.modo = 'error'; this.titulo = 'La radio no respondió'; this.avisar(); }
    return { ok: false };
  },

  async _tocarRadio(it) {
    this._pararRadio();
    const el = new Audio();
    el.preload = 'none';
    el.src = it.url;
    el.volume = this._vol() / 100;
    this.el = el;
    try {
      await Promise.race([el.play(), new Promise((_, rej) => setTimeout(() => rej(new Error('lento')), 8000))]);
      this.titulo = 'Radio · ' + it.titulo; this.modo = 'sonando'; this.avisar();
      return true;
    } catch (e) { this._pararRadio(); return false; }
  },
  _pararRadio() { if (this.el) { try { this.el.pause(); this.el.src = ''; } catch (e) { /* nada */ } this.el = null; } },

  pausar() {
    if (this.fuente === 'youtube') try { this.yt?.pauseVideo(); } catch (e) { /* nada */ }
    if (this.el) this.el.pause();
    if (this.modo === 'sonando') { this.modo = 'pausa'; this.avisar(); }
  },
  reanudar() {
    if (this.fuente === 'youtube' && this.yt) try { this.yt.playVideo(); } catch (e) { /* nada */ }
    if (this.el) this.el.play().catch(() => {});
    if (this.modo === 'pausa') { this.modo = 'sonando'; this.avisar(); }
  },
  alternar() { if (this.modo === 'sonando') this.pausar(); else this.reanudar(); },
  async siguiente() {
    if (!this.lista.length) return;
    this.idx = (this.idx + 1) % this.lista.length;
    if (this.fuente === 'youtube') { const i = this.idx; this.idx = i; await this._tocarYT(); }
    else await this._tocarRadio(this.lista[this.idx]);
  },
  detener() {
    try { this.yt?.stopVideo?.(); } catch (e) { /* nada */ }
    this._pararRadio();
    this.modo = 'parado'; this.titulo = ''; this.avisar();
  },
  volumen(delta) {
    estado.volMusica = Math.max(0, Math.min(100, estado.volMusica + delta)); guardar();
    this._aplicarVol();
    this.avisar();
  },
  bajar(si) { if (this.bajado === si) return; this.bajado = si; this._aplicarVol(); },
  _aplicarVol() {
    try { this.yt?.setVolume?.(this._vol()); } catch (e) { /* nada */ }
    if (this.el) this.el.volume = this._vol() / 100;
  },
};
