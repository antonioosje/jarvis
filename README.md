# Jarvis

App web instalable: detecta «Jarvis» dentro del móvil, manda solo esa frase a Gemini y contesta con la voz del teléfono. Ve por la cámara, graba, toma notas, recuerda y abre páginas. No tiene servidor. Cada persona pone su clave de Gemini en Ajustes; la clave, las notas y los vídeos se quedan en su móvil. No escribas nunca la clave en estos archivos.

- `app.js`: conversación, voz, cámara y funciones de Jarvis
- `cerebro.js`: modelos de Gemini y cambio de uno a otro cuando se agota el cupo
- `oido-worker.js` y `oido/`: detección del nombre y de cuándo terminas de hablar
- `datos.js`, `videos.js`, `hud.js`: agenda, vídeos y holograma

Los recordatorios solo suenan con la app abierta; para avisos con la app cerrada, pásalos al calendario.

Necesita HTTPS (o `localhost`). Para probarla: `python3 -m http.server 8000`.

## Componentes de terceros

- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1, MIT (`ort*`)
- [openWakeWord](https://github.com/dscripka/openWakeWord) v0.5.1: `melspectrogram.onnx` y `embedding_model.onnx`. El autor publica sus modelos con licencia CC BY-NC-SA 4.0 (sin uso comercial); el de embeddings deriva de speech_embedding de Google, Apache 2.0
- [Silero VAD](https://github.com/snakers4/silero-vad), MIT (`silero_vad.onnx`)
- `oido/jarvis.json`: detector propio, entrenado con voces sintéticas de Kokoro y habla real de FLEURS (Google, CC BY 4.0)
- Tipografías Rajdhani (`fonts/LICENSE`) y Orbitron (`fonts/LICENSE-orbitron`), OFL
