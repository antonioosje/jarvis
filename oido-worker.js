'use strict';
// Oído: todo ocurre dentro del móvil. Detecta «Jarvis», recorta lo que dices y solo entonces lo entrega.
importScripts('oido/ort.wasm.min.js');
const TROZO = 1280, SR = 16000; // 80 ms
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('oido/', self.location.href).href;

let mel, emb, vad, red, listo = false, cola = Promise.resolve(), espera = 0;
let resto = new Float32Array(0), previo = new Float32Array(480), espec = [], rasgos = [], h, c, vresto = new Float32Array(0), voz = 0;
let modo = 'dormido', guardado = [], t = 0, t0 = 0, plazo = 0, habla = 0, callado = 0, seguidos = 0, sordoHasta = 0;

async function carga() {
  const abre = f => ort.InferenceSession.create(new URL('oido/' + f, self.location.href).href, { executionProviders: ['wasm'] });
  [mel, emb, vad, red] = await Promise.all([abre('melspectrogram.onnx'), abre('embedding_model.onnx'), abre('silero_vad.onnx'),
    fetch('oido/jarvis.json').then(r => r.json())]);
  for (const k of red.capas) { k.w = Float32Array.from(atobF(k.w)); k.b = Float32Array.from(atobF(k.b)); }
  red.media = atobF(red.media); red.escala = atobF(red.escala);
  h = new ort.Tensor('float32', new Float32Array(128), [2, 1, 64]); c = new ort.Tensor('float32', new Float32Array(128), [2, 1, 64]);
  listo = true; postMessage({ tipo: 'listo' });
}
const atobF = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };

function nombre() { // red pequeña propia, entrenada para «Jarvis» dicho en español
  let x = new Float32Array(16 * 96);
  rasgos.slice(-16).forEach((r, i) => x.set(r, i * 96));
  for (let i = 0; i < x.length; i++) x[i] = (x[i] - red.media[i]) / red.escala[i];
  red.capas.forEach((k, n) => {
    const y = new Float32Array(k.b), m = y.length;
    for (let i = 0; i < x.length; i++) { const v = x[i]; if (v) for (let j = 0; j < m; j++) y[j] += v * k.w[i * m + j]; }
    if (n < red.capas.length - 1) for (let j = 0; j < m; j++) if (y[j] < 0) y[j] = 0;
    x = y;
  });
  return 1 / (1 + Math.exp(-x[0]));
}
async function trozo(a) {
  t += .08;
  // voz sí o no
  const v = new Float32Array(vresto.length + a.length); v.set(vresto); v.set(a, vresto.length);
  let i = 0; voz *= .5;
  for (; i + 512 <= v.length; i += 512) {
    const o = await vad.run({ input: new ort.Tensor('float32', v.slice(i, i + 512), [1, 512]), sr: new ort.Tensor('int64', BigInt64Array.of(16000n), []), h, c });
    h = o.hn; c = o.cn; voz = Math.max(voz, o.output.data[0]);
  }
  vresto = v.slice(i);
  // rasgos para el nombre
  const e = new Float32Array(480 + a.length); e.set(previo); e.set(a, 480); previo = a.slice(-480);
  for (let k = 0; k < e.length; k++) e[k] *= 32767;
  const m = (await mel.run({ input: new ort.Tensor('float32', e, [1, e.length]) })).output.data;
  for (let k = 0; k + 32 <= m.length; k += 32) espec.push(Float32Array.from(m.slice(k, k + 32), x => x / 10 + 2));
  if (espec.length > 76) espec = espec.slice(-76);
  let p = 0;
  if (espec.length === 76) {
    const w = new Float32Array(76 * 32); espec.forEach((r, k) => w.set(r, k * 32));
    rasgos.push(Float32Array.from((await emb.run({ input_1: new ort.Tensor('float32', w, [1, 76, 32, 1]) })).conv2d_19.data));
    if (rasgos.length > 16) rasgos.shift();
    if (rasgos.length === 16) p = nombre();
  }
  guardado.push(a);
  avanza(p);
}
function avanza(p) {
  const suena = voz > .5, llamado = (seguidos = p > red.umbral ? seguidos + 1 : 0) >= 2 && t > sordoHasta;
  if (modo === 'dormido') {
    if (guardado.length > 38) guardado.shift(); // 3 s de memoria, que se van borrando
    if (suena) { habla += .08; callado = 0; }
    else if ((callado += .08) > .8) { habla = 0; if (guardado.length > 5) guardado = guardado.slice(-5); } // lo de antes era otra frase
    if (llamado) {
      sordoHasta = t + 1.5; modo = 'captura'; t0 = t; callado = 0;
      postMessage({ tipo: 'nombre' });
    }
  } else if (modo === 'espera') {
    if (guardado.length > 6) guardado.shift();
    if (suena) { if (++callado >= 2) { modo = 'captura'; t0 = t; habla = .16 + 9; callado = 0; postMessage({ tipo: 'oye' }); } } // 9: ya no hace falta el nombre
    else { callado = 0; if (t > plazo) { modo = 'dormido'; habla = 0; postMessage({ tipo: 'nada' }); } }
  } else if (modo === 'captura') {
    if (suena) { habla += .08; callado = 0; } else callado += .08;
    if (callado >= .72 || t - t0 > 20) {
      // solo ha dicho «Jarvis»: hay que preguntarle qué quiere
      const algo = habla >= 9 ? habla - 9 >= .4 : habla >= 1.15;
      const n = guardado.reduce((s, x) => s + x.length, 0), pcm = new Int16Array(n); let k = 0;
      for (const x of guardado) for (const y of x) pcm[k++] = Math.max(-1, Math.min(1, y)) * 32767;
      const eraEspera = habla >= 9;
      modo = 'dormido'; habla = 0; guardado = [];
      if (algo) postMessage({ tipo: 'frase', pcm: pcm.buffer }, [pcm.buffer]); else postMessage({ tipo: eraEspera ? 'nada' : 'solo' });
    }
  }
}
onmessage = e => {
  const m = e.data;
  if (m.tipo === 'carga') return carga().catch(x => postMessage({ tipo: 'error', msg: x.message }));
  if (m.tipo === 'espera') { cola = cola.then(() => { modo = 'espera'; plazo = t + m.seg; callado = 0; guardado = []; }); return; }
  if (m.tipo === 'duerme') { cola = cola.then(() => { modo = 'dormido'; habla = 0; guardado = []; }); return; }
  if (!listo || espera > 40) return; // si el móvil no da abasto, se salta audio en vez de acumular retraso
  const s = new Int16Array(m.pcm), a = new Float32Array(resto.length + s.length);
  a.set(resto); for (let i = 0; i < s.length; i++) a[resto.length + i] = s[i] / 32768;
  let i = 0;
  for (; i + TROZO <= a.length; i += TROZO) {
    const x = a.slice(i, i + TROZO); espera++;
    cola = cola.then(() => trozo(x)).catch(err => postMessage({ tipo: 'error', msg: err.message })).finally(() => { espera--; });
  }
  resto = a.slice(i);
};
