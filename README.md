# Jarvis

App web instalable: hablas con ella, ve por la cámara, toma notas, guarda recordatorios y responde por voz en tiempo real (Gemini Live). No tiene servidor ni dependencias. Cada persona pone su clave de Gemini en Ajustes; la clave, las notas y los recordatorios se guardan solo en su móvil. No escribas nunca la clave en estos archivos.

- `app.js`: conversación, cámara y funciones de Jarvis
- `datos.js`: notas, recordatorios y calendario
- `videos.js`: vídeos grabados (se quedan en el móvil)
- `hud.js`: holograma

Los recordatorios solo suenan con la app abierta; para avisos con la app cerrada, pásalos al calendario con el botón que aparece al crearlos.

Necesita HTTPS (o `localhost`). Para probarla: `python3 -m http.server 8000`. Tipografía Rajdhani, licencia OFL (`fonts/LICENSE`).
