'use strict';
// Cerebro: modelos de texto de Gemini. Si uno agota su cupo, pasa al siguiente. Solo se le llama cuando le hablas.
const Cerebro = (() => {
  const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const FIJOS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  const DIARIO = 30 * 60000; // aunque digan que es el cupo del día, se vuelve a probar a la media hora: un rechazo no gasta
  let hist = [], abort = null, pausa = {}, uso = { dia: '', n: 0 }, lista = null;
  try {
    localStorage.removeItem('jarvis-pausa'); // versión anterior: daba por agotado hasta mañana cualquier rechazo
    pausa = JSON.parse(localStorage.getItem('jarvis-modelos') || '{}'); uso = JSON.parse(localStorage.getItem('jarvis-uso') || 'null') || uso;
  } catch {}
  const guarda = () => { try { localStorage.setItem('jarvis-modelos', JSON.stringify(pausa)); localStorage.setItem('jarvis-uso', JSON.stringify(uso)); } catch {} };
  const dia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); // el cupo cambia a medianoche en California
  const nivel = m => /lite/.test(m) ? 'minimal' : 'low';
  class Fallo extends Error { constructor(tipo, msg) { super(msg); this.tipo = tipo; } }

  async function modelos(clave) { // los que de verdad ofrece esta cuenta, primero los de más cupo
    if (lista) return lista;
    try {
      const r = await fetch(API.slice(0, -1) + '?pageSize=1000', { headers: { 'x-goog-api-key': clave } });
      if (!r.ok) return FIJOS;
      const hay = ((await r.json()).models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', ''));
      const otros = hay.filter(m => /^gemini-[\d.]+-flash(-lite)?(-preview.*)?$/.test(m) && !/^gemini-[12]\./.test(m) && !FIJOS.includes(m))
        .sort((x, y) => /lite/.test(y) - /lite/.test(x) || y.localeCompare(x, 'en', { numeric: true }));
      const todos = [...FIJOS.filter(m => hay.includes(m)), ...otros];
      if (!todos.length) return FIJOS;
      return lista = [...todos.filter(m => /lite/.test(m)), ...todos.filter(m => !/lite/.test(m))].slice(0, 8);
    } catch { return FIJOS; }
  }
  function motivo(estado, txt) {
    let e = {}; try { e = JSON.parse(txt); e = (Array.isArray(e) ? e[0] : e).error || {}; } catch {}
    const det = Array.isArray(e.details) ? e.details : [], v = det.flatMap(d => d.violations || []);
    const seg = parseFloat(det.find(d => d.retryDelay)?.retryDelay) || 0, minuto = v.some(x => /PerMinute/i.test(x.quotaId)), diario = v.some(x => /PerDay/i.test(x.quotaId));
    const cero = v.length > 0 && v.every(x => String(x.quotaValue ?? '') === '0') || /limit: 0\b/.test(e.message || '');
    const msg = e.message || txt.slice(0, 200);
    if (estado === 429) {
      if (cero) return { que: 'sin nivel gratuito', ms: DIARIO, msg };
      if (diario) return { que: 'cupo del día agotado' + (v.find(x => /PerDay/i.test(x.quotaId)).quotaValue ? ` (${v.find(x => /PerDay/i.test(x.quotaId)).quotaValue})` : ''), ms: DIARIO, msg };
      return { que: minuto ? 'demasiadas seguidas' : 'límite de Google', ms: Math.min(120, Math.max(5, seg || 30)) * 1000, msg };
    }
    if (estado === 404 || estado === 403) return { que: 'no disponible en tu cuenta', ms: DIARIO, msg };
    if (estado >= 500) return { que: 'Google saturado', ms: 10000, msg };
    return { que: 'petición rechazada', ms: 0, msg };
  }
  async function pide(clave, cuerpo, metodo, signal, potente) {
    let M = await modelos(clave), ultimo = null;
    if (potente) M = [...M.filter(m => !/lite/.test(m)), ...M.filter(m => /lite/.test(m))];
    for (const m of M) {
      if (pausa[m]?.hasta > Date.now()) continue;
      const c = { ...cuerpo, generationConfig: { thinkingConfig: { thinkingLevel: nivel(m) } } };
      let r;
      try {
        r = await fetch(API + m + ':' + metodo, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave }, body: JSON.stringify(c) });
      } catch (e) { if (e.name === 'AbortError') throw e; throw new Fallo('red', 'No hay conexión con Google.'); }
      if (r.ok) {
        if (uso.dia !== dia()) uso = { dia: dia(), n: 0 };
        uso.n++; pausa[m] = { que: 'funciona', hasta: 0, msg: '' }; guarda();
        return r;
      }
      const w = motivo(r.status, await r.text());
      if (r.status === 401 || r.status < 429 && /api.?key/i.test(w.msg)) throw new Fallo('clave', 'Google no acepta la clave. Revísala en Ajustes.');
      pausa[m] = { que: w.que, hasta: Date.now() + w.ms, msg: r.status + ' ' + w.msg.slice(0, 300) }; guarda();
      ultimo = w;
    }
    const vivos = M.map(m => pausa[m]).filter(p => p?.hasta > Date.now());
    if (vivos.length < M.length) throw new Fallo('otro', ultimo?.msg || 'Google no responde.');
    const seg = Math.ceil((Math.min(...vivos.map(p => p.hasta)) - Date.now()) / 1000);
    if (seg <= 120) throw new Fallo('cupo', `Google me pide una pausa. Pruebe otra vez en ${seg} segundos.`);
    if (vivos.some(p => /^cupo/.test(p.que))) throw new Fallo('cupo', 'Google dice que se ha acabado el cupo gratuito de hoy. Tiene el detalle en Ajustes.');
    throw new Fallo('cupo', 'Google no me deja usar ningún modelo con esta cuenta. Tiene el detalle en Ajustes.');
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
    olvida() { hist = []; lista = null; },
    estado() { return Object.entries(pausa).map(([m, p]) => ({ m, que: p.que, msg: p.msg, seg: Math.max(0, Math.ceil((p.hasta - Date.now()) / 1000)) })); },
    async diagnostico(clave) { // pregunta mínima a cada modelo
      pausa = {}; lista = null;
      for (const m of await modelos(clave)) {
        try {
          const r = await fetch(API + m + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Di ok' }] }], generationConfig: { thinkingConfig: { thinkingLevel: nivel(m) } } }) });
          if (r.ok) pausa[m] = { que: 'funciona', hasta: 0, msg: '' };
          else { const w = motivo(r.status, await r.text()); pausa[m] = { que: w.que, hasta: Date.now() + w.ms, msg: r.status + ' ' + w.msg.slice(0, 300) }; }
        } catch { pausa[m] = { que: 'sin conexión', hasta: 0, msg: '' }; }
      }
      guarda();
    },
    calla() { abort?.abort(); abort = null; },
    // partes: lo que dice el usuario. alHablar recibe el texto según llega. usar ejecuta funciones y devuelve {respuesta, partes}
    async responde({ clave, potente, sistema, partes, herramientas, usar, alHablar }) {
      this.calla();
      const yo = abort = new AbortController(), turno = { role: 'user', parts: partes };
      hist.push(turno);
      const cuerpo = () => ({ systemInstruction: { parts: [{ text: sistema }] }, contents: hist, tools: [{ functionDeclarations: herramientas }] });
      try {
        for (let vuelta = 0; vuelta < 6; vuelta++) {
          recorta();
          let r;
          try { r = await pide(clave, cuerpo(), 'streamGenerateContent?alt=sse', yo.signal, potente); }
          catch (e) {
            if (e.tipo !== 'otro' || vuelta || hist.length < 2) throw e;
            hist = [turno]; r = await pide(clave, cuerpo(), 'streamGenerateContent?alt=sse', yo.signal, potente);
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
          if (out.local) { hist.push({ role: 'model', parts: [{ text: out.local }] }); alHablar(out.local); return; } // lo sencillo no gasta otra consulta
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
        const r = await fetch(API.slice(0, -1) + '?pageSize=1', { headers: { 'x-goog-api-key': clave } });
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
