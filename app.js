'use strict';
const $ = id => document.getElementById(id);
const URL_WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=';
const DEFAULTS = { key: '', model: 'gemini-4-live', voice: 'Charon', name: '', about: '', search: true };
let cfg = { ...DEFAULTS };
try { cfg = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('jarvis') || '{}') }; } catch {}

let on = false, ready = false, muted = false, front = false;
let ws, ctx, micStream, micNode, outGain, inMeter, outMeter, camStream, frameTimer, lock;
let handle = null, simple = 0, retries = 0, retryTimer, run = 0;
let playAt = 0, playing = new Set(), line = null, camBusy = false;
const grab = document.createElement('canvas');

/* ---------- interfaz ---------- */
const status = t => { $('status').textContent = t; };
function say(who, text, fresh) {
  if (!text) return;
  if (fresh || !line || line.className !== who) {
    line = document.createElement('p'); line.className = who; $('log').append(line);
    while ($('log').children.length > 60) $('log').firstChild.remove();
  }
  line.textContent += text;
  $('log').scrollTop = $('log').scrollHeight;
}
const fail = t => { say('err', t, true); line = null; };
function refresh() {
  $('mute').disabled = $('end').disabled = !on;
  $('textForm').hidden = !on;
  $('mute').setAttribute('aria-pressed', muted);
  $('mute').lastElementChild.textContent = muted ? 'Activar' : 'Silenciar';
  $('cam').setAttribute('aria-pressed', !!camStream);
  $('flip').hidden = $('video').hidden = !camStream;
  document.body.classList.toggle('live', !!camStream);
  $('orb').setAttribute('aria-label', on ? 'Interrumpir a Jarvis' : 'Empezar a hablar');
  status(!on ? 'Toca para hablar' : !ready ? 'Conectando…' : playing.size ? 'Hablando' : muted ? 'Micro silenciado' : camStream ? 'Te escucho y veo' : 'Te escucho');
}

/* ---------- conexión ---------- */
function prompt() {
  const now = new Date().toLocaleString('es', { dateStyle: 'full', timeStyle: 'short' });
  return [
    'Eres Jarvis, un asistente personal de voz: sereno, ingenioso, con humor seco y muy competente.',
    'Habla en el idioma del usuario; por defecto, español de España.',
    'Responde al momento y en una o dos frases, salvo que te pidan más detalle. Nada de listas ni símbolos: todo se escucha.',
    'Cuando la cámara está activa recibes imágenes de lo que ve el móvil. Úsalas para responder sobre lo que hay delante, leer textos o guiar paso a paso. Si no recibes imagen o no se distingue algo, dilo; no lo inventes.',
    'No puedes manejar otras aplicaciones, poner alarmas ni enviar mensajes. Si te lo piden, dilo claramente.',
    `Fecha y hora al empezar: ${now}.`,
    cfg.name && `Llama al usuario: ${cfg.name}.`,
    cfg.about && `Sobre el usuario: ${cfg.about}`
  ].filter(Boolean).join('\n');
}
function setup() {
  const s = {
    model: 'models/' + cfg.model,
    generationConfig: { responseModalities: ['AUDIO'] },
    systemInstruction: { parts: [{ text: prompt() }] },
    inputAudioTranscription: {}, outputAudioTranscription: {},
    contextWindowCompression: { slidingWindow: {} },
    sessionResumption: handle ? { handle } : {},
    realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 500, prefixPaddingMs: 200 } }
  };
  if (cfg.search && simple < 1) s.tools = [{ googleSearch: {} }];
  if (simple < 2) s.generationConfig.speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice } } };
  return { setup: s };
}
const send = o => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };

function connect() {
  clearTimeout(retryTimer);
  const old = ws, sock = new WebSocket(URL_WS + encodeURIComponent(cfg.key));
  let opened = false;
  ws = sock; ready = false;
  if (old) { old.onclose = old.onmessage = null; old.close(); }
  refresh();
  sock.binaryType = 'arraybuffer';
  sock.onopen = () => sock.send(JSON.stringify(setup()));
  // decodificación síncrona: conserva el orden de los trozos de audio
  sock.onmessage = e => {
    if (ws !== sock) return;
    let m;
    try { m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); } catch { return; }
    if (m.setupComplete) { opened = ready = true; retries = 0; refresh(); }
    receive(m);
  };
  sock.onclose = e => { if (ws === sock && on) closed(e, opened); };
}
function closed(e, opened) {
  ready = false;
  const why = e.reason || '';
  if (/api.?key|credential|unauthenticated/i.test(why)) { stop(); fail('Google no acepta la clave. Revísala en Ajustes.'); return openSettings(); }
  if (/quota|exhausted|rate.?limit|billing/i.test(why)) { stop(); return fail('Has llegado al límite de uso de tu cuenta de Google. Espera un poco o activa la facturación. Detalle: ' + why); }
  if (!opened && e.code !== 1006) {
    // la configuración no gustó: primero sin reanudar, luego sin búsqueda, luego sin voz elegida
    if (handle) { handle = null; return connect(); }
    if (simple < 2) { simple++; return connect(); }
    stop(); return fail('Google ha rechazado la conexión. Detalle: ' + (why || 'código ' + e.code));
  }
  if (++retries > 5) { stop(); return fail('No consigo conectar. Comprueba internet y la clave, y vuelve a tocar.'); }
  refresh(); status('Reconectando…');
  retryTimer = setTimeout(connect, Math.min(500 * 2 ** (retries - 1), 6000));
}
function receive(m) {
  const r = m.sessionResumptionUpdate;
  if (r?.resumable && r.newHandle) handle = r.newHandle;
  if (m.goAway) return connect();
  const c = m.serverContent;
  if (!c) return;
  if (c.interrupted) hush();
  if (c.inputTranscription) say('me', c.inputTranscription.text);
  if (c.outputTranscription) say('it', c.outputTranscription.text);
  for (const p of c.modelTurn?.parts || []) if (p.inlineData) play(p.inlineData.data);
  if (c.turnComplete) line = null;
}

/* ---------- audio ---------- */
function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
function play(data) {
  if (!ctx) return;
  const bin = atob(data), n = bin.length >> 1;
  if (!n) return;
  const buf = ctx.createBuffer(1, n, 24000), f = buf.getChannelData(0);
  for (let i = 0; i < n; i++) f[i] = ((bin.charCodeAt(2 * i) | bin.charCodeAt(2 * i + 1) << 8) << 16 >> 16) / 32768;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.connect(outGain);
  playAt = Math.max(playAt, ctx.currentTime + .03);
  src.start(playAt); playAt += buf.duration;
  playing.add(src);
  src.onended = () => { playing.delete(src); if (!playing.size) refresh(); };
  if (playing.size === 1) refresh();
}
function hush() {
  for (const s of playing) { s.onended = null; s.stop(); }
  playing.clear(); playAt = 0; refresh();
}
async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return stream;
}
function wireMic(stream) {
  micStream = stream;
  micNode = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 1 });
  const src = ctx.createMediaStreamSource(stream), quiet = ctx.createGain();
  quiet.gain.value = 0;
  src.connect(inMeter); src.connect(micNode); micNode.connect(quiet).connect(ctx.destination);
  micNode.port.onmessage = e => {
    if (!ready || ws.bufferedAmount > 200000) return;
    send({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64(muted ? new ArrayBuffer(e.data.byteLength) : e.data) } } });
  };
  stream.getAudioTracks()[0].onended = () => { if (on) { stop(); fail('El móvil ha cortado el micrófono. Toca para seguir.'); } };
}

/* ---------- empezar y terminar ---------- */
const denied = (e, what) => e.name === 'NotAllowedError' ? `No tengo permiso para usar ${what}. Actívalo en los ajustes del navegador para esta página.`
  : e.name === 'NotFoundError' ? `No encuentro ${what} en este dispositivo.` : `No puedo abrir ${what}: ${e.message}`;
async function start() {
  if (!cfg.key) return openSettings();
  if (!navigator.mediaDevices || !window.AudioWorkletNode) return fail('Abre esta página con https en Safari o Chrome actualizado.');
  const id = ++run;
  on = true; muted = false; handle = null; simple = retries = 0; refresh();
  // el contexto de audio debe crearse dentro del toque
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  ctx.resume();
  outGain = ctx.createGain(); inMeter = ctx.createAnalyser(); outMeter = ctx.createAnalyser();
  inMeter.fftSize = outMeter.fftSize = 256;
  outGain.connect(outMeter).connect(ctx.destination);
  connect();
  let stream;
  try {
    const mod = ctx.audioWorklet.addModule('mic-worklet.js');
    mod.catch(() => {});
    stream = await openMic();
    await mod;
    if (id !== run) return stream.getTracks().forEach(t => t.stop());
    wireMic(stream);
  } catch (e) {
    stream?.getTracks().forEach(t => t.stop());
    if (id !== run) return;
    stop(); return fail(denied(e, 'el micrófono'));
  }
  keepAwake();
}
function stop() {
  run++; on = ready = false; clearTimeout(retryTimer);
  hush();
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
  micStream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); micStream = null;
  if (micNode) micNode.port.onmessage = null;
  ctx?.close(); ctx = null; line = null;
  lock?.release().catch(() => {}); lock = null;
  camOff();
}
async function keepAwake() {
  try { const l = await navigator.wakeLock?.request('screen'); if (on) lock = l; else l?.release(); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !on) return;
  ctx.resume(); keepAwake();
  if (camStream) $('video').play().catch(() => {});
  if (!ws || ws.readyState > 1) { retries = 0; connect(); }
});

/* ---------- cámara ---------- */
async function camOn() {
  if (camBusy) return;
  camBusy = true;
  camStream?.getTracks().forEach(t => t.stop());
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: front ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (!on) { s.getTracks().forEach(t => t.stop()); return; }
    camStream = s;
    $('video').srcObject = s; $('video').classList.toggle('front', front);
    s.getVideoTracks()[0].onended = camOff;
    refresh();
    await $('video').play().catch(() => {});
    clearInterval(frameTimer); frameTimer = setInterval(frame, 1000); frame();
  } catch (e) { camOff(); fail(denied(e, 'la cámara')); }
  finally { camBusy = false; }
}
function camOff() {
  clearInterval(frameTimer);
  camStream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
  camStream = null; $('video').srcObject = null; refresh();
}
function frame() { // la API admite como máximo una imagen por segundo
  const v = $('video');
  if (!ready || !camStream || !v.videoWidth || document.hidden || ws.bufferedAmount > 100000) return;
  const k = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight));
  grab.width = v.videoWidth * k; grab.height = v.videoHeight * k;
  grab.getContext('2d').drawImage(v, 0, 0, grab.width, grab.height);
  send({ realtimeInput: { video: { mimeType: 'image/jpeg', data: grab.toDataURL('image/jpeg', .7).split(',')[1] } } });
}

/* ---------- anillo ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const level = a => { if (!a) return 0; const d = new Uint8Array(a.fftSize); a.getByteTimeDomainData(d); return Math.sqrt(d.reduce((s, x) => s + (x - 128) ** 2, 0) / d.length) / 128; };
let smooth = 0;
function draw(t) {
  requestAnimationFrame(draw);
  const c = $('ring'), dpr = Math.min(devicePixelRatio, 2), w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d'), talk = playing.size > 0;
  const l = on ? (talk ? level(outMeter) : muted ? 0 : level(inMeter)) : 0;
  smooth += (Math.min(1, l * 4) - smooth) * .25;
  const R = Math.min(w, h) * .4, turn = calm.matches ? 0 : t / (ready ? 4000 : on ? 900 : 14000);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.translate(w / 2, h / 2);
  g.fillStyle = '#36060a'; g.beginPath(); g.arc(0, 0, R * 1.08, 0, 7); g.fill();
  g.strokeStyle = '#f3c04b'; g.lineWidth = R * .035;
  g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
  for (let i = 0; i < 10; i++) { // bobinas del reactor
    const a = turn + i * Math.PI / 5;
    g.lineWidth = R * (.13 + smooth * .12); g.strokeStyle = i % 5 ? '#f3c04b' : '#fff3dc';
    g.beginPath(); g.arc(0, 0, R * .78, a, a + .42); g.stroke();
  }
  g.fillStyle = on ? '#fff3dc' : '#f3c04b';
  g.beginPath(); g.arc(0, 0, R * (.32 + smooth * .22), 0, 7); g.fill();
  g.strokeStyle = '#f3c04b'; g.lineWidth = R * .02;
  g.beginPath(); g.arc(0, 0, R * .6, 0, 7); g.stroke();
}
requestAnimationFrame(draw);

/* ---------- botones ---------- */
$('orb').onclick = () => on ? hush() : start();
$('end').onclick = stop;
$('mute').onclick = () => { muted = !muted; refresh(); };
$('cam').onclick = () => { if (camStream) return camOff(); if (!on) start(); if (on) camOn(); };
$('flip').onclick = () => { if (!camBusy) { front = !front; camOn(); } };
$('textForm').onsubmit = e => {
  e.preventDefault();
  const t = $('text').value.trim();
  if (!t || !ready) return;
  hush(); say('me', t, true); line = null; send({ realtimeInput: { text: t } }); $('text').value = '';
};
function openSettings() {
  for (const k of ['key', 'model', 'voice', 'name', 'about']) $(k).value = cfg[k];
  $('search').checked = cfg.search;
  if (!$('settings').open) $('settings').showModal();
}
$('openSettings').onclick = openSettings;
$('closeSettings').onclick = () => $('settings').close();
$('settingsForm').onsubmit = () => {
  for (const k of ['key', 'model', 'voice', 'name', 'about']) cfg[k] = $(k).value.trim();
  cfg.search = $('search').checked;
  try { localStorage.setItem('jarvis', JSON.stringify(cfg)); } catch { fail('El navegador no deja guardar los ajustes; valdrán solo hasta que cierres.'); }
  if (on) { stop(); fail('Ajustes cambiados. Toca para empezar de nuevo.'); }
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
refresh();
