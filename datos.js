'use strict';
// Notas y recordatorios: viven solo en este móvil.
const Datos = (() => {
  let d = { n: 1, notas: [], avisos: [] };
  try { d = { ...d, ...JSON.parse(localStorage.getItem('jarvis-datos') || '{}') }; } catch {}
  const save = () => { try { localStorage.setItem('jarvis-datos', JSON.stringify(d)); return true; } catch { return false; } };
  const cuando = t => new Date(t).toLocaleString('es', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const siguiente = a => {
    const t = new Date(a.t), paso = a.repetir === 'diario' ? 1 : 7;
    do t.setDate(t.getDate() + paso); while (t <= Date.now());
    return +t;
  };
  return {
    get notas() { return d.notas; },
    get avisos() { return d.avisos; },
    cuando,
    apuntar(texto) {
      texto = String(texto || '').trim();
      if (!texto) return { error: 'La nota está vacía' };
      const x = { id: d.n++, texto, t: Date.now() };
      d.notas.push(x);
      if (!save()) { d.notas.pop(); return { error: 'El móvil no deja guardar datos' }; }
      return { ok: true, id: x.id };
    },
    recordar({ texto, fecha, minutos, repetir }) {
      texto = String(texto || '').trim();
      const t = minutos != null ? Date.now() + minutos * 60000 : +new Date(fecha);
      if (!texto) return { error: 'Falta qué recordar' };
      if (!Number.isFinite(t)) return { error: 'Fecha no válida; usa AAAA-MM-DDTHH:MM' };
      if (t < Date.now() - 60000) return { error: 'Esa hora ya ha pasado' };
      const x = { id: d.n++, texto, t, repetir: ['diario', 'semanal'].includes(repetir) ? repetir : 'no' };
      d.avisos.push(x); d.avisos.sort((a, b) => a.t - b.t);
      if (!save()) { d.avisos = d.avisos.filter(a => a !== x); return { error: 'El móvil no deja guardar datos' }; }
      return { ok: true, id: x.id, aviso: x };
    },
    borrar(id) {
      const n = d.notas.length + d.avisos.length;
      d.notas = d.notas.filter(x => x.id !== +id); d.avisos = d.avisos.filter(x => x.id !== +id);
      save();
      return n > d.notas.length + d.avisos.length ? { ok: true } : { error: 'No existe ese número' };
    },
    vencidos() { // los saca de la lista, o los pasa a la siguiente vez si se repiten
      const now = Date.now(), v = d.avisos.filter(a => a.t <= now).map(a => ({ ...a }));
      if (!v.length) return v;
      d.avisos = d.avisos.filter(a => a.t > now || a.repetir !== 'no');
      for (const a of d.avisos) if (a.t <= now) a.t = siguiente(a);
      d.avisos.sort((a, b) => a.t - b.t); save();
      return v;
    },
    resumen() {
      return {
        notas: d.notas.map(x => ({ id: x.id, texto: x.texto })),
        recordatorios: d.avisos.map(x => ({ id: x.id, texto: x.texto, cuando: cuando(x.t), repetir: x.repetir }))
      };
    },
    calendario(a) { // enlace para que avise el calendario del móvil aunque Jarvis esté cerrado
      const utc = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
      // hora local, para que lo repetido no se mueva con el cambio de hora
      const f = t => utc(t - new Date(t).getTimezoneOffset() * 60000).slice(0, -1), fin = a.t + 15 * 60000;
      const regla = { diario: 'RRULE:FREQ=DAILY', semanal: 'RRULE:FREQ=WEEKLY' }[a.repetir];
      if (!/iPhone|iPad|Macintosh/.test(navigator.userAgent)) {
        const q = new URLSearchParams({ action: 'TEMPLATE', text: a.texto, dates: f(a.t) + '/' + f(fin), ctz: Intl.DateTimeFormat().resolvedOptions().timeZone });
        if (regla) q.set('recur', regla);
        return { href: 'https://calendar.google.com/calendar/render?' + q };
      }
      const esc = a.texto.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
      const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jarvis//ES', 'BEGIN:VEVENT', `UID:jarvis-${a.id}-${a.t}`, 'DTSTAMP:' + utc(Date.now()),
        'DTSTART:' + f(a.t), 'DTEND:' + f(fin), 'SUMMARY:' + esc, regla, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
      return { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'recordatorio.ics' };
    }
  };
})();
