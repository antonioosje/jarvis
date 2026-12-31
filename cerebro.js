'use strict';
// Cerebro: modelos de texto de Gemini. Si uno agota su cupo, pasa al siguiente. Solo se le llama cuando le hablas.
const Cerebro = (() => {
  const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const FIJOS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  const DIARIO = 30 * 60000; // aunque digan que es el cupo del día, se vuelve a probar a la media hora: un rechazo no gasta
  let hist = [], abort = null, pausa = {}, uso = { dia: '', n: 0 }, lista = null; const sinBuscar = {};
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
    if (estado >= 500) return { que: 'Google saturado', ms: 4000, msg };
    return { que: 'petición rechazada', ms: 0, msg };
  }
  // un intento con tiempo máximo hasta que empieza a contestar
  async function intento(clave, m, metodo, cuerpo, signal, ms) {
    const c = new AbortController(), corta = () => c.abort(); let tarde = false;
    if (signal?.aborted) throw new DOMException('', 'AbortError');
    signal?.addEventListener('abort', corta);
    const reloj = setTimeout(() => { tarde = true; corta(); }, ms);
    try {
      const r = await fetch(API + m + ':' + metodo, { method: 'POST', signal: c.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave }, body: JSON.stringify(cuerpo) });
      return r.ok ? { r } : { w: motivo(r.status, await r.text()), estado: r.status };
    } catch (e) {
      if (signal?.aborted) throw new DOMException('', 'AbortError');
      if (tarde) return { w: { que: 'tarda demasiado', ms: 60000, msg: '' }, estado: 0 };
      throw new Fallo('red', 'No hay conexión con Google.');
    } finally { clearTimeout(reloj); } // el oyente se queda: calla() también corta la respuesta a medias
  }
  const sirve = () => { if (uso.dia !== dia()) uso = { dia: dia(), n: 0 }; uso.n++; };
  async function pide(clave, cuerpo, metodo, signal, potente, ms) {
    let M = await modelos(clave), ultimo = null;
    if (potente) M = [...M.filter(m => !/lite/.test(m)), ...M.filter(m => /lite/.test(m))];
    const bloqueados = () => M.map(m => pausa[m]).filter(p => p?.hasta > Date.now());
    for (let ronda = 0; ronda < 2; ronda++) {
      for (const m of M) {
        if (pausa[m]?.hasta > Date.now()) continue;
        const { r, w, estado } = await intento(clave, m, metodo, { ...cuerpo, generationConfig: { thinkingConfig: { thinkingLevel: nivel(m) } } }, signal, ms || (/lite/.test(m) ? 7000 : 12000));
        if (r) { sirve(); pausa[m] = { que: 'funciona', hasta: 0, msg: '' }; guarda(); return r; }
        if (estado === 401 || estado && estado < 429 && /api.?key/i.test(w.msg)) throw new Fallo('clave', 'Google no acepta la clave. Revísala en Ajustes.');
        pausa[m] = { que: w.que, hasta: Date.now() + w.ms, msg: (estado || '') + ' ' + w.msg.slice(0, 300) }; guarda();
        ultimo = w;
      }
      const b = bloqueados();
      if (b.length < M.length) throw new Fallo('otro', ultimo?.msg || 'Google no responde.');
      const falta = Math.min(...b.map(p => p.hasta)) - Date.now();
      if (ronda || falta > 6000) break;
      await new Promise(r => setTimeout(r, falta + 100)); // pausa corta: se espera solo, sin hacer repetir la pregunta
      if (signal?.aborted) throw new DOMException('', 'AbortError');
    }
    const v = bloqueados(), seg = Math.max(1, Math.ceil((Math.min(...v.map(p => p.hasta)) - Date.now()) / 1000));
    if (seg <= 120) throw new Fallo('cupo', v.some(p => /seguidas|límite/.test(p.que)) ? `Demasiadas preguntas seguidas para el plan gratuito de Google. Pruebe en ${seg} segundos.` : `Google está saturado. Pruebe en ${seg} segundos.`);
    if (v.some(p => /^cupo/.test(p.que))) throw new Fallo('cupo', 'Google dice que se ha acabado el cupo gratuito de hoy. Tiene el detalle en Ajustes.');
    throw new Fallo('cupo', 'Google no me deja usar ningún modelo con esta cuenta. Tiene el detalle en Ajustes.');
  }
  const texto = async r => ((await r.json()).candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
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
    // En el nivel gratuito Google solo deja buscar con los modelos 2.5. Un rechazo aquí no afecta a la conversación.
    async busca(clave, q) {
      for (const m of ['gemini-2.5-flash-lite', 'gemini-2.5-flash']) {
        if (sinBuscar[m] > Date.now()) continue;
        const { r, w } = await intento(clave, m, 'generateContent', { contents: [{ role: 'user', parts: [{ text: 'Busca en internet y responde en español, breve y con datos concretos: ' + q }] }], tools: [{ googleSearch: {} }] }, abort?.signal, 12000);
        if (r) { const t = await texto(r); if (t) return t; } else sinBuscar[m] = Date.now() + Math.max(w.ms, 60000);
      }
      return '';
    },
    // pregunta difícil: la contesta el modelo más potente que quede; si no hay ninguno, devuelve ''
    async experto(clave, q) {
      const M = (await modelos(clave)).filter(m => !/lite/.test(m) && !(pausa[m]?.hasta > Date.now())).slice(0, 2);
      for (const m of M) {
        const { r, w } = await intento(clave, m, 'generateContent', { contents: [{ role: 'user', parts: [{ text: 'Resuelve con rigor y responde en español, claro y sin adornos, en menos de 120 palabras: ' + q }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } }, abort?.signal, 20000);
        if (r) { sirve(); pausa[m] = { que: 'funciona', hasta: 0, msg: '' }; guarda(); return texto(r); }
        pausa[m] = { que: w.que, hasta: Date.now() + w.ms, msg: w.msg.slice(0, 300) }; guarda();
      }
      return '';
    }
  };
})();
