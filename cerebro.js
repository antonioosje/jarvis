'use strict';
// Cerebro: modelos de texto de Gemini. Si uno agota su cupo, pasa al siguiente. Solo se le llama cuando le hablas.
const Cerebro = (() => {
  const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const MODELOS = [['gemini-3.5-flash-lite', 'minimal'], ['gemini-3.1-flash-lite', 'minimal'], ['gemini-helium', 'low'], ['gemini-4-hydrogen', 'low']];
  let hist = [], abort = null, pausa = {}, uso = { dia: '', n: 0 };
  try { pausa = JSON.parse(localStorage.getItem('jarvis-pausa') || '{}'); uso = JSON.parse(localStorage.getItem('jarvis-uso') || 'null') || uso; } catch {}
  const guarda = () => { try { localStorage.setItem('jarvis-pausa', JSON.stringify(pausa)); localStorage.setItem('jarvis-uso', JSON.stringify(uso)); } catch {} };
  // el cupo diario se renueva a medianoche en California
  function renovacion() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, +x.value]));
    return Date.now() + ((24 * 60 - p.hour * 60 - p.minute) * 60 + 60) * 1000;
  }
  const dia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  class Fallo extends Error { constructor(tipo, msg) { super(msg); this.tipo = tipo; } }

  async function pide(clave, cuerpo, metodo, signal) {
    let ultimo = null;
    for (const [m, nivel] of MODELOS) {
      if (pausa[m] > Date.now()) continue;
      const c = { ...cuerpo, generationConfig: { thinkingConfig: { thinkingLevel: nivel } } };
      let r;
      try {
        r = await fetch(API + m + ':' + metodo, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave }, body: JSON.stringify(c) });
      } catch (e) { if (e.name === 'AbortError') throw e; throw new Fallo('red', 'No hay conexión con Google.'); }
      if (uso.dia !== dia()) uso = { dia: dia(), n: 0 };
      uso.n++; guarda();
      if (r.ok) return r;
      const txt = await r.text(); let msg = txt.slice(0, 300);
      try { msg = JSON.parse(txt).error.message; } catch {}
      if (/api.?key/i.test(msg) && r.status < 500 && r.status !== 429 || r.status === 401) throw new Fallo('clave', 'Google no acepta la clave. Revísala en Ajustes.');
      ultimo = msg;
      if (r.status === 429) pausa[m] = /PerDay/i.test(txt) || !/PerMinute|retryDelay/i.test(txt) ? renovacion() : Date.now() + 60000;
      else if (r.status === 404 || r.status === 403) pausa[m] = renovacion();
      else if (r.status >= 500) pausa[m] = Date.now() + 30000;
      // 400: puede ser cosa de este modelo o del historial; se prueba el siguiente
      guarda();
    }
    const falta = Math.min(...MODELOS.map(([m]) => pausa[m] || Infinity));
    if (MODELOS.every(([m]) => pausa[m] > Date.now())) throw new Fallo('cupo', 'He agotado el cupo gratuito por ahora. Vuelvo a las ' + new Date(falta).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) + '.');
    throw new Fallo('otro', ultimo || 'Google no responde.');
  }
  async function* trozos(r) {
    const rd = r.body.getReader(), dec = new TextDecoder(); let b = '';
    for (;;) {
      const { value, done } = await rd.read();
      b += done ? '\n' : dec.decode(value, { stream: true });
      const l = b.split('\n'); b = l.pop();
      for (const x of l) if (x.startsWith('data:')) { try { yield JSON.parse(x.slice(5)); } catch {} }
      if (done) return;
    }
  }
  function recorta() { // el audio y las fotos viejas pesan: se quedan solo las dos últimas intervenciones
    let u = 0;
    for (let i = hist.length - 1; i >= 0; i--) {
      const h = hist[i];
      if (h.role !== 'user') continue;
      if (++u > 2) h.parts = h.parts.map(p => p.inlineData ? { text: p.inlineData.mimeType.startsWith('audio') ? '[mensaje de voz anterior]' : '[imagen anterior]' } : p);
    }
    while (hist.length > 30 || (hist.length && (hist[0].role !== 'user' || hist[0].parts.some(p => p.functionResponse)))) hist.shift();
  }
  return {
    get uso() { return uso.dia === dia() ? uso.n : 0; },
    olvida() { hist = []; },
    calla() { abort?.abort(); abort = null; },
    // partes: lo que dice el usuario. alHablar recibe el texto según llega. usar ejecuta funciones y devuelve {respuesta, partes}
    async responde({ clave, sistema, partes, herramientas, usar, alHablar }) {
      this.calla();
      const yo = abort = new AbortController(), turno = { role: 'user', parts: partes };
      hist.push(turno);
      const cuerpo = () => ({ systemInstruction: { parts: [{ text: sistema }] }, contents: hist, tools: [{ functionDeclarations: herramientas }] });
      try {
        for (let vuelta = 0; vuelta < 6; vuelta++) {
          recorta();
          let r;
          try { r = await pide(clave, cuerpo(), 'streamGenerateContent?alt=sse', yo.signal); }
          catch (e) {
            if (e.tipo !== 'otro' || vuelta || hist.length < 2) throw e;
            hist = [turno]; r = await pide(clave, cuerpo(), 'streamGenerateContent?alt=sse', yo.signal);
          }
          const dicho = [];
          for await (const t of trozos(r)) for (const p of t.candidates?.[0]?.content?.parts || []) {
            dicho.push(p); // tal cual: las firmas de pensamiento hay que devolverlas
            if (p.text && !p.thought) alHablar(p.text);
          }
          if (yo.signal.aborted) throw new DOMException('', 'AbortError');
          if (!dicho.length) throw new Fallo('otro', 'Me he quedado sin palabras. Repítemelo.');
          hist.push({ role: 'model', parts: dicho });
          const calls = dicho.filter(p => p.functionCall).map(p => p.functionCall);
          if (!calls.length) return;
          const out = await usar(calls);
          hist.push({ role: 'user', parts: [...calls.map((c, i) => ({ functionResponse: { ...(c.id && { id: c.id }), name: c.name, response: out.respuestas[i] } })), ...out.partes] });
        }
      } catch (e) {
        // no dejar a medias una llamada a función: rompería la siguiente petición
        const i = hist.indexOf(turno);
        if (i >= 0) hist.length = i;
        throw e;
      } finally { if (abort === yo) abort = null; }
    },
    async prueba(clave) { // consulta la ficha del modelo: no gasta cupo
      try {
        const r = await fetch(API + MODELOS[0][0], { headers: { 'x-goog-api-key': clave } });
        return [400, 401, 403].includes(r.status) ? 'mala' : 'ok';
      } catch { return 'red'; }
    },
    async busca(clave, q) {
      const r = await pide(clave, { contents: [{ role: 'user', parts: [{ text: 'Busca en internet y responde en español, breve y con datos concretos: ' + q }] }], tools: [{ googleSearch: {} }] }, 'generateContent');
      const d = await r.json();
      return (d.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
    }
  };
})();
