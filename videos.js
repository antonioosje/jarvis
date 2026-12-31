'use strict';
// Vídeos grabados: se guardan en este móvil hasta que el usuario los exporte o los borre.
const Videos = (() => {
  let db;
  const open = () => db ||= new Promise((ok, ko) => {
    const r = indexedDB.open('jarvis-videos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('v', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; ko(r.error); };
  });
  const run = async (mode, f) => {
    const d = await open();
    return new Promise((ok, ko) => {
      const t = d.transaction('v', mode), r = f(t.objectStore('v'));
      t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => ko(t.error);
    });
  };
  return {
    guardar: v => run('readwrite', s => s.put(v)),
    borrar: id => run('readwrite', s => s.delete(id)),
    todos: () => run('readonly', s => s.getAll()),
    async exportar(v) { // hay que llamarla desde un toque
      const ext = v.blob.type.includes('mp4') ? 'mp4' : 'webm', d = new Date(v.id);
      const p = n => String(n).padStart(2, '0');
      const file = new File([v.blob], `jarvis-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`, { type: v.blob.type.split(';')[0] });
      if (/iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
  };
})();
