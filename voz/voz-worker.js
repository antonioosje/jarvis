'use strict';
// Voz de Jarvis: convierte frases en sonido dentro del móvil.
importScripts('../oido/ort.wasm.min.js', 'habla.js');
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('../oido/', self.location.href).href;
const ID = {" ": 3, "!": 4, ",": 8, ".": 10, ":": 11, ";": 12, "?": 13, "a": 14, "b": 15, "d": 17, "e": 18, "f": 19, "i": 21, "j": 22, "k": 23, "l": 24, "m": 25, "n": 26, "o": 27, "p": 28, "r": 30, "s": 31, "t": 32, "u": 33, "w": 35, "x": 36, "ð": 41, "ŋ": 44, "ɔ": 54, "ə": 59, "ɛ": 61, "ɡ": 66, "ɣ": 68, "ɪ": 74, "ɲ": 82, "ɾ": 92, "ʃ": 96, "ʊ": 100, "ʎ": 104, "ʒ": 108, "ʝ": 115, "ˈ": 120, "ˌ": 121, "β": 125, "θ": 126};
let red, cola = Promise.resolve(), corte = 0;
async function sintetiza(texto) {
  const ids = [1, 0];
  for (const s of Habla.sonidos(texto)) if (s in ID) ids.push(ID[s], 0);
  if (ids.length < 6) return new Float32Array(0);
  ids.push(2);
  const r = await red.run({ input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor('float32', Float32Array.of(.5, 1, .55), [3]) }); // poca variación: habla sereno
  return Float32Array.from(r.output.data);
}
onmessage = ({ data: m }) => {
  if (m.tipo === 'carga') {
    cola = ort.InferenceSession.create(new URL('davefx.onnx', self.location.href).href, { executionProviders: ['wasm'] })
      .then(async s => { red = s; await sintetiza('Hola.'); postMessage({ tipo: 'lista' }); }).catch(e => postMessage({ tipo: 'rota', msg: e.message }));
  } else if (m.tipo === 'calla') corte = m.id;
  else cola = cola.then(async () => {
    if (m.id <= corte) return;
    try { const pcm = await sintetiza(m.texto); postMessage({ id: m.id, pcm: pcm.buffer }, [pcm.buffer]); } catch (e) { postMessage({ id: m.id, error: e.message }); }
  });
};
