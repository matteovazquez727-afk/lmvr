// NEXO · música: YouTube (búsqueda con Claude) y radio por internet (gratis) como respaldo.
import { estado, guardar, normal } from './util.js?v=9';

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
  bloqueado: null,    // lo que no sonó porque el navegador pide un gesto antes de dejar sonar audio: { tipo, el?, it }
  motivoRadio: '',    // por qué no sonó la radio (se le dice al usuario)
  alCambio: null,     // () => void
  buscarYoutube: null, // async (consulta) => [{id, titulo}]  (lo pone la app: usa Claude con búsqueda web)

  avisar() { this.alCambio?.(); },

  async pedir(consulta) {
    consulta = String(consulta || '').trim();
    if (!consulta) { this.reanudar(); return { ok: true }; }
    this.modo = 'buscando'; this.titulo = consulta; this.bloqueado = null; this.avisar();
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
      if (ok === true) return { ok: true, titulo: this.titulo };
      if (ok === 'bloqueado') return { ok: false, bloqueado: true, avisoErr: error };
      if (estado.musicaCache[clave] && !error) delete estado.musicaCache[clave];
      error = error || Object.assign(new Error('YouTube no reprodujo el video en este navegador.'), { tipo: 'yt' });
    }
    // respaldo gratis: radio por internet con esas palabras (o una estación popular)
    const r = await this.radio(consulta, true);
    if (r.ok) return { ok: true, titulo: this.titulo, radio: true, avisoErr: error, generica: r.generica };
    if (r.bloqueado) return { ok: false, bloqueado: true, radio: true, avisoErr: error };
    this.modo = 'error'; this.titulo = 'No sonó «' + consulta + '»'; this.avisar();
    return { ok: false, error: error?.message || 'No encontré esa música.', avisoErr: error, motivoRadio: this.motivoRadio };
  },

  async _tocarYT() {
    try { await cargarYT(); } catch (e) { this.motivoYT = e.message; return false; }
    this._pararRadio();
    const hasta = Math.min(this.lista.length, this.idx + 3); // como mucho 3 videos: si no, a la radio sin hacer esperar
    for (; this.idx < hasta; this.idx++) {
      const it = this.lista[this.idx];
      const ok = await this._probarVideo(it.id);
      if (ok === true) { this.titulo = it.titulo || 'YouTube'; this.modo = 'sonando'; this.fuente = 'youtube'; this.avisar(); return true; }
      if (ok === 'bloqueado') { this.bloqueado = { tipo: 'youtube', it }; this.titulo = it.titulo || 'YouTube'; this.modo = 'bloqueado'; this.fuente = 'youtube'; this.avisar(); return 'bloqueado'; }
    }
    return false;
  },

  _probarVideo(id) {
    return new Promise((res) => {
      let listo = false;
      const fin = (v) => { if (!listo) { listo = true; res(v); } };
      const alEstado = (e) => { if (e.data === 1) fin(true); else if (e.data === 0) this.siguiente(); };
      const alError = (e) => { this.errorYT = e?.data; fin(false); };
      const alBloqueo = () => fin('bloqueado'); // el navegador no dejó sonar sin un gesto
      this.errorYT = null;
      this._evYT = { alEstado, alError, alBloqueo };
      // un reproductor nuevo por video: si se reusa con loadVideoById, la música oficial se queda atorada sin empezar
      {
        const div = this._nuevoReproductor();
        this.yt = new YT.Player(div, {
          width: 320, height: 180, videoId: id,
          host: 'https://www.youtube.com',
          playerVars: { autoplay: 1, playsinline: 1, controls: 0, rel: 0, modestbranding: 1, origin: location.origin },
          events: {
            onReady: (e) => { e.target.setVolume(this._vol()); e.target.playVideo(); },
            onStateChange: (e) => this._evYT?.alEstado(e),
            onError: (e) => this._evYT?.alError(e),
            onAutoplayBlocked: () => this._evYT?.alBloqueo?.(),
          },
        });
      }
      setTimeout(() => fin(false), 10000);
    });
  },
  _evYT: null,
  _nuevoReproductor() {
    try { this.yt?.destroy?.(); } catch (e) { /* nada */ }
    this.yt = null;
    const caja = document.getElementById('ytCaja');
    caja.textContent = '';
    const div = document.createElement('div'); div.id = 'yt'; caja.appendChild(div);
    return div;
  },

  _vol() { return Math.round((this.bajado ? 0.28 : 1) * estado.volMusica); },

  // estaciones de Radio Browser (gratis); prueba varios servidores
  // devuelve null si ningún servidor respondió (y deja el motivo en _falloBusqueda)
  async _buscarRadio(filtro) {
    let fallo = '';
    for (const s of RADIO) {
      try {
        const r = await fetch(`https://${s}.api.radio-browser.info/json/stations/search?${filtro}&hidebroken=true&order=clickcount&reverse=true&limit=20&is_https=true`,
          { signal: AbortSignal.timeout ? AbortSignal.timeout(7000) : undefined });
        if (!r.ok) { fallo = 'HTTP ' + r.status; continue; }
        const lista = await r.json();
        return (Array.isArray(lista) ? lista : []).filter((e) => /^https:/.test(e.url_resolved || '') && /mp3|aac|ogg/i.test(e.codec || 'mp3'));
      } catch (e) { fallo = /timeout|abort/i.test(e?.name || '') ? 'no respondió' : (e?.message || 'sin conexión'); }
    }
    this._falloBusqueda = fallo || 'sin respuesta';
    return null;
  },

  async radio(consulta, silencioso = false) {
    this.modo = 'buscando'; this.titulo = 'Radio: ' + consulta; this.bloqueado = null; this.motivoRadio = ''; this.avisar();
    const q = normal(consulta).replace(/\b(musica|radio|de|del|la|el|los|las|estacion|pon|ponme|algo|una|un|cancion|canciones)\b/g, ' ').replace(/\s+/g, ' ').trim() || 'pop';
    // primero el nombre completo (artista o estación), luego como género, luego palabra por palabra
    const palabras = q.split(' ').filter((w) => w.length >= 4);
    const intentos = ['name=' + encodeURIComponent(q), 'tag=' + encodeURIComponent(q)];
    if (palabras.length > 1) for (const w of palabras) intentos.push('name=' + encodeURIComponent(w), 'tag=' + encodeURIComponent(w));
    let estaciones = [], generica = false, caido = false;
    for (const f of intentos) { const r = await this._buscarRadio(f); if (r === null) { caido = true; break; } if (r.length) { estaciones = r; break; } }
    if (!estaciones.length && !caido) { estaciones = (await this._buscarRadio('countrycode=MX&tag=pop')) || []; generica = estaciones.length > 0; }
    if (!estaciones.length && !caido) { estaciones = (await this._buscarRadio('tag=pop')) || []; generica = estaciones.length > 0; }
    if (!estaciones.length) {
      this.motivoRadio = caido ? 'no pude conectarme al directorio de radios (' + this._falloBusqueda + ')' : 'no hay estaciones de eso';
      if (!silencioso) { this.modo = 'error'; this.titulo = 'Radio: ' + this.motivoRadio; this.avisar(); }
      return { ok: false, motivo: this.motivoRadio };
    }
    this.lista = estaciones.slice(0, 5).map((e) => ({ url: e.url_resolved, titulo: (e.name || 'Radio').trim().slice(0, 60) }));
    this.idx = 0; this.fuente = 'radio';
    try { this.yt?.stopVideo?.(); } catch (e) { /* nada */ }
    const fallos = [];
    for (; this.idx < this.lista.length; this.idx++) {
      const r = await this._tocarRadio(this.lista[this.idx]);
      if (r === true) return { ok: true, generica };
      if (r === 'bloqueado') { this.titulo = this.lista[this.idx].titulo; this.modo = 'bloqueado'; this.avisar(); return { ok: false, bloqueado: true, generica }; }
      fallos.push(r);
    }
    this.motivoRadio = 'ninguna estación sonó (' + [...new Set(fallos)].join(', ') + ')';
    if (!silencioso) { this.modo = 'error'; this.titulo = 'Radio: ' + this.motivoRadio; this.avisar(); }
    return { ok: false, motivo: this.motivoRadio };
  },

  async _tocarRadio(it) {
    this._pararRadio();
    const el = new Audio();
    el.preload = 'none';
    el.src = it.url;
    el.volume = this._vol() / 100;
    this.el = el;
    try {
      await Promise.race([el.play(), new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('lento'), { name: 'Lento' })), 7000))]);
      this.titulo = 'Radio · ' + it.titulo; this.modo = 'sonando'; this.fuente = 'radio'; this.avisar();
      return true;
    } catch (e) {
      // el navegador pide un gesto antes de dejar sonar audio: se queda lista y suena con el próximo pellizco o toque
      if (e?.name === 'NotAllowedError') { this.bloqueado = { tipo: 'radio', el, it }; this.fuente = 'radio'; return 'bloqueado'; }
      if (this.el === el) this._pararRadio();
      return e?.name === 'Lento' ? 'no respondió' : e?.name === 'NotSupportedError' ? 'enlace o formato no soportado' : (e?.name || 'error');
    }
  },
  // se llama dentro de un gesto del usuario (pellizco del visor, clic o tecla): ahí el navegador sí deja sonar
  desbloquear() {
    const b = this.bloqueado;
    if (!b) return false;
    this.bloqueado = null;
    if (b.tipo === 'radio') {
      this.modo = 'buscando'; this.titulo = 'Conectando: ' + b.it.titulo; this.avisar();
      this._seguirRadio(b.el, b.el.play()); // play() dentro del gesto; si esa estación no responde, sigue con las demás en el mismo reproductor
    } else if (b.tipo === 'youtube' && this.yt) {
      this._evYT = {
        alEstado: (e) => { if (e.data === 1) { this.titulo = b.it.titulo || 'YouTube'; this.modo = 'sonando'; this.fuente = 'youtube'; this.avisar(); } else if (e.data === 0) this.siguiente(); },
        alError: (e) => { this.errorYT = e?.data; this.modo = 'error'; this.titulo = 'YouTube no reprodujo el video (' + (e?.data ?? '') + ')'; this.avisar(); },
        alBloqueo: () => { this.bloqueado = b; },
      };
      try { this.yt.setVolume(this._vol()); this.yt.playVideo(); } catch (e) { /* nada */ }
    }
    return true;
  },

  async _seguirRadio(el, primero) {
    const conLimite = (pr) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('lento'), { name: 'Lento' })), 7000))]);
    const fallos = [];
    for (let i = this.idx; i < this.lista.length; i++) {
      const it = this.lista[i];
      try {
        if (i !== this.idx) { this.titulo = 'Conectando: ' + it.titulo; this.avisar(); el.src = it.url; }
        await conLimite(i === this.idx ? primero : el.play());
        if (this.el !== el) return;
        this.idx = i; this.titulo = 'Radio · ' + it.titulo; this.modo = 'sonando'; this.fuente = 'radio'; this.avisar();
        return;
      } catch (e) {
        if (this.el !== el) return;
        if (e?.name === 'NotAllowedError') { this.idx = i; this.bloqueado = { tipo: 'radio', el, it }; this.titulo = it.titulo; this.modo = 'bloqueado'; this.avisar(); return; }
        fallos.push(e?.name === 'Lento' ? 'no respondió' : e?.name || 'error');
      }
    }
    if (this.el !== el) return;
    this._pararRadio();
    this.motivoRadio = 'ninguna estación sonó (' + [...new Set(fallos)].join(', ') + ')';
    this.modo = 'error'; this.titulo = 'Radio: ' + this.motivoRadio; this.avisar();
  },

  // ---------- diagnóstico: ¿suena aquí? (unos segundos y se detiene) ----------
  async probarYoutube(id) {
    try { await cargarYT(); } catch (e) { return { ok: false, motivo: e.message }; }
    this._pararRadio();
    const r = await this._probarVideo(id);
    if (r === true) await new Promise((ok) => setTimeout(ok, 1500));
    try { this.yt?.stopVideo?.(); } catch (e) { /* nada */ }
    this.modo = 'parado'; this.titulo = ''; this.avisar();
    if (r === true) return { ok: true };
    const COD = { 2: 'enlace inválido', 5: 'el reproductor del navegador falló', 100: 'video no encontrado', 101: 'el dueño no deja verlo fuera de YouTube', 150: 'el dueño no deja verlo fuera de YouTube', 153: 'YouTube rechazó la página (sin referer)' };
    return { ok: false, motivo: r === 'bloqueado' ? 'el navegador bloqueó el sonido automático' : this.errorYT != null ? 'error ' + this.errorYT + ': ' + (COD[this.errorYT] || 'desconocido') : 'no empezó a sonar en 10 s' };
  },
  async probarRadio() {
    const lista = await this._buscarRadio('tag=pop');
    if (lista === null) return { ok: false, motivo: 'no pude conectarme al directorio de radios (' + this._falloBusqueda + ')' };
    if (!lista.length) return { ok: false, motivo: 'el directorio no dio estaciones' };
    const fallos = [];
    for (const e of lista.slice(0, 3)) {
      const r = await this._tocarRadio({ url: e.url_resolved, titulo: (e.name || 'Radio').trim().slice(0, 60) });
      if (r === true) { await new Promise((ok) => setTimeout(ok, 2500)); const nombre = this.titulo; this.detener(); return { ok: true, estacion: nombre.replace(/^Radio · /, '') }; }
      if (r === 'bloqueado') { this.bloqueado = null; this._pararRadio(); this.detener(); return { ok: false, motivo: 'el navegador bloqueó el sonido automático' }; }
      fallos.push(r);
    }
    this.detener();
    return { ok: false, motivo: 'ninguna estación sonó (' + [...new Set(fallos)].join(', ') + ')' };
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
    this._pararRadio(); this.bloqueado = null;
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
