'use strict';
// Texto en español → sonidos (AFI), con las convenciones que espera la voz.
const Habla = (() => {
  const U = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
    'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  const corta = s => s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  function numero(n) {
    if (n < 30) return U[n];
    if (n < 100) return D[n / 10 | 0] + (n % 10 ? ' y ' + U[n % 10] : '');
    if (n === 100) return 'cien';
    if (n < 1000) return C[n / 100 | 0] + (n % 100 ? ' ' + numero(n % 100) : '');
    if (n < 1e6) { const m = Math.floor(n / 1000); return (m > 1 ? corta(numero(m)) + ' ' : '') + 'mil' + (n % 1000 ? ' ' + numero(n % 1000) : ''); }
    if (n < 1e12) { const m = Math.floor(n / 1e6); return (m > 1 ? corta(numero(m)) + ' millones' : 'un millón') + (n % 1e6 ? ' ' + numero(n % 1e6) : ''); }
    return String(n).split('').map(x => U[x]).join(' ');
  }
  const LETRAS = { a: 'a', b: 'be', c: 'ce', d: 'de', e: 'e', f: 'efe', g: 'ge', h: 'hache', i: 'i', j: 'jota', k: 'ka', l: 'ele', m: 'eme', n: 'ene', ñ: 'eñe', o: 'o', p: 'pe', q: 'cu', r: 'erre', s: 'ese', t: 'te', u: 'u', v: 'uve', w: 'uve doble', x: 'equis', y: 'i griega', z: 'zeta' };
  const MES = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const SIGLA = { sr: 'señor', sra: 'señora', 'dña': 'doña', dr: 'doctor', dra: 'doctora', ud: 'usted', uds: 'ustedes', etc: 'etcétera', aprox: 'aproximadamente', km: 'kilómetros', kg: 'kilos', cm: 'centímetros', mm: 'milímetros', min: 'minutos', 'km/h': 'kilómetros por hora', mb: 'megas', gb: 'gigas' };
  // palabras de fuera, escritas como suenan
  const FUERA = { youtube: 'yutub', google: 'gúguel', whatsapp: 'guásap', wifi: 'guífi', 'wi-fi': 'guífi', email: 'ímeil', gmail: 'yímeil', ok: 'okéi', okay: 'okéi', iphone: 'áifon', ipad: 'áipad', instagram: 'ínstagram', facebook: 'féisbuk', tiktok: 'tíktok', spotify: 'espótifai', netflix: 'nétfliks', online: 'onláin', offline: 'ofláin', app: 'ap', apps: 'aps', apple: 'ápel', amazon: 'ámason', twitter: 'tuíter', gemini: 'yéminai', jarvis: 'yárvis', stark: 'estárk', tony: 'tóni', software: 'sófgüer', hardware: 'járgüer', bluetooth: 'blutúz', safari: 'safári', link: 'link', links: 'links', chat: 'chat', show: 'chóu', streaming: 'estrímin', marketing: 'márquetin', smartphone: 'esmárfon', hello: 'jelóu', shorts: 'chorts', reels: 'rils', podcast: 'pódcast', weekend: 'uíken', iron: 'áiron', man: 'man', playlist: 'pléilist', feedback: 'fídbak', mail: 'méil', web: 'güeb', webs: 'güebs' };

  function limpia(t) {
    return t.replace(/https?:\/\/\S+/g, 'el enlace').replace(/[*_#`"“”«»()[\]{}<>|~]/g, ' ')
      .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => (+h === 1 ? 'una' : numero(+h)) + (+m ? ' y ' + (+m === 30 ? 'media' : +m === 15 ? 'cuarto' : numero(+m)) : ''))
      .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, (x, d, m, a) => MES[m - 1] ? d + ' de ' + MES[m - 1] + (a ? ' de ' + a : '') : x)
      .replace(/(\d)\.(?=\d{3}\b)/g, '$1')
      .replace(/-(?=\d)/g, (x, i, s) => /[\p{L}\d]$/u.test(s.slice(0, i)) ? ' ' : 'menos ')
      .replace(/([\d.,]*\d)\s*(€|\$|%|°C|°|º)(?![\p{L}])/gu, (_, n, s) => n + ' ' + { '€': n === '1' ? 'euro' : 'euros', '$': 'dólares', '%': 'por ciento', '°C': 'grados', '°': 'grados', 'º': 'grados' }[s])
      .replace(/(\d+)[.,](\d+)/g, (_, a, b) => numero(+a) + ' coma ' + (b[0] === '0' ? b.split('').map(x => U[x]).join(' ') : numero(+b)))
      .replace(/(\bla )?\b(\d+)\b(?=(\s+\p{L}+)?)/gu, (_, la, n, s) => la && +n === 1 ? 'la una' : (la || '') + (s && /1$/.test(n) && !/11$/.test(n) && !/^\s+[yaoe]$/.test(s) ? corta(numero(+n)) : numero(+n)))
      .replace(/\bun (km|kg|cm|mm|min|mb|gb)\b/gi, (_, a) => 'un ' + SIGLA[a.toLowerCase()].slice(0, -1)).replace(/&/g, ' y ').replace(/\+/g, ' más ').replace(/=/g, ' igual a ').replace(/@/g, ' arroba ')
      .replace(/\bkm\/h\b/gi, SIGLA['km/h']).replace(/(?<!\p{L})(sra?|dra?|dña|uds?|etc|aprox)\.\s*/giu, (_, a) => SIGLA[a.toLowerCase()] + ' ').replace(/\b(km|kg|cm|mm|min|mb|gb)\b/gi, (_, a) => SIGLA[a.toLowerCase()])
      .replace(/\p{Lu}{2,5}(?!\p{L})/gu, s => /[AEIOUÁÉÍÓÚ]/.test(s) && s.length > 2 ? s : FUERA[s.toLowerCase()] || s.length === 2 && /^(LA|EL|DE|EN|UN|SU|MI|TU|YA|NO|SÍ|SI|ES|AL|LO|LE|SE|TE|ME|HA|HE|VA|DA|QUE)$/.test(s) ? s : [...s.toLowerCase()].map(x => LETRAS[x] || x).join(' '))
      .replace(/…|\.{2,}/g, '.').replace(/\s[-–—]\s|[–—]/g, ', ').replace(/[-/]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const V = 'aeiouáéíóúü', FUERTE = 'aeoáéóíú';
  const ATONAS = new Set('a al ante con contra de del desde e el en entre hacia hasta la las le les lo los me mi mis ni nos o os para pero por porque pues que se si sin sobre su sus te tu tus u un y'.split(' '));
  function palabra(w) {
    w = FUERA[w] || w;
    if (w === 'y') return 'i';
    const f = []; // [sonido, vocal?, acento?]
    const n = w.length, ve = i => i >= 0 && i < n && V.includes(w[i]), ei = i => 'eiéí'.includes(w[i] || '-');
    for (let i = 0; i < n; i++) {
      const c = w[i], s = w[i + 1];
      if (V.includes(c)) {
        const b = c.normalize('NFD')[0], tilde = c !== 'ü' && c !== b;
        const debil = (b === 'i' || b === 'u') && !tilde, sig = ve(i + 1), ant = i > 0 && ve(i - 1) && f.at(-1)?.[1];
        if (debil && sig && !(ant && !'iuü'.includes(w[i + 1]))) f.push([b === 'i' ? 'j' : 'w']);
        else if (debil && ant && (FUERTE.includes(w[i - 1]))) f.push([b === 'i' ? 'ɪ' : 'ʊ']);
        else if (debil && ant && w[i - 1] !== c) { f.at(-1)[1] = false; f.at(-1)[0] = 'iíy'.includes(w[i - 1]) ? 'j' : 'w'; f.push([b, true, tilde]); }
        else f.push([b, true, tilde]);
        continue;
      }
      switch (c) {
        case 'b': case 'v': f.push(['b']); break;
        case 'c': if (s === 'h') { f.push(['tʃ']); i++; } else f.push([ei(i + 1) ? 'θ' : 'k']); break;
        case 'd': f.push(['d']); break;
        case 'g': if (s === 'u' && ei(i + 2)) { f.push(['ɡ']); i++; } else f.push([ei(i + 1) ? 'x' : 'ɡ']); break;
        case 'h': if (s === 'u' && ve(i + 2)) { f.push(['w']); i++; } break;
        case 'j': f.push(['x']); break;
        case 'l': if (s === 'l') { f.push(['ʎ']); i++; } else f.push(['l']); break;
        case 'ñ': f.push(['ɲ']); break;
        case 'q': f.push(['k']); if (s === 'u') i++; break;
        case 'r': if (s === 'r') { f.push(['r']); i++; } else f.push([i === 0 || 'nls'.includes(w[i - 1]) ? 'r' : 'ɾ']); break;
        case 'w': f.push(['w']); break;
        case 'x': f.push(i === 0 ? ['s'] : ['k']); if (i) f.push(['s']); break;
        case 'y': if (s && ve(i + 1)) f.push(['ʝ']); else if (i && ve(i - 1)) f.push(['ɪ']); else f.push(['i', true]); break;
        case 'z': f.push(['θ']); break;
        case 'p': if (i === 0 && s === 's') break; f.push(['p']); break;
        default: if ('fkmnpst'.includes(c)) f.push([c]);
      }
    }
    if (!f.some(x => x[1])) return f.length ? [...w].map(x => LETRAS[x] ? palabra(LETRAS[x].split(' ')[0]) : '').join(' ') : '';
    const voc = f.map((x, i) => x[1] ? i : -1).filter(i => i >= 0);
    let ac = voc.find(i => f[i][2]);
    if (ac === undefined) ac = voc.length === 1 || !/[aeiouns]$/.test(w) ? voc.at(-1) : voc.at(-2);
    const atona = ATONAS.has(w), mente = /..mente$/.test(w) && w !== 'mente' && voc.length > 3;
    if (!atona) { const u = f[ac][0], z = f[ac + 1]?.[0], y = f[ac + 2]; if (u === 'e' && (z === 'x' || z === 'k' && y?.[0] === 's' || z === 'n' && y && !y[1] && y[0] !== 'j' && y[0] !== 'w')) f[ac][0] = 'ɛ'; }
    if (f[ac][0] === 'i' && f[ac - 1]?.[0] === 'w' && !'qg'.includes(w[w.search(/u[ií]/) - 1] || '-') && !/hu[ií]/.test(w)) f[ac - 1][0] = 'u'; // ruido, construido
    const sec = !atona && voc.indexOf(ac) >= 2 ? voc[0] : -1;
    let out = '';
    f.forEach((x, i) => { out += (i === sec ? 'ˌ' : x[1] && !atona && i === ac ? 'ˈ' : '') + x[0]; });
    if (mente) { out = palabra(w.slice(0, -5)).replace('ˌ', '').replace('ˈ', 'ˌ') + 'mˈɛnte'; }
    return out;
  }
  function suaviza(s) { // b, d, g se ablandan entre sonidos, también de una palabra a otra
    return s.replace(/n(?= ?[ɡx])/g, 'ŋ').replace(/n(?=[fpb])/g, 'm').replace(/([aeɛiouɪʊjwɾrlsθðβɣxf] ?[ˈˌ]?)([bdɡ])(?!b|[^aeɛiouɪʊjwɾlˈˌs])/g, (x, a, c, i, t) => c === 'd' && (/l ?[ˈˌ]?$/.test(a) || /^( |$)/.test(t.slice(i + x.length))) ? x : a + { b: 'β', d: 'ð', ɡ: 'ɣ' }[c]);
  }
  function sonidos(t) {
    return limpia(t).toLowerCase().normalize('NFC').replace(/[àèìòùâêîôûäëïöãõçåøß]/g, c => ({ ç: 's', ß: 's', ø: 'o' })[c] || c.normalize('NFD')[0])
      .split(/([,.;:?!]+)/).map(x => /^[,.;:?!]/.test(x) ? (x.includes('?') ? '?' : x.includes('!') ? '!' : x[0]) + ' '
        : suaviza((x.match(/[a-záéíóúüñ]+/g) || []).map(palabra).join(' ').replace(/ +/g, ' ').trim())).join('').replace(/^[,.;:?! ]+/, '').trim();
  }
  // ¿parece de otro idioma? entonces que lo lea el móvil
  const ajeno = t => /[^\P{L}\p{Script=Latin}]/u.test(t) || (t.match(/\b(the|and|is|are|you|your|with|this|that|have|what|of|to|les|est|vous|une|der|die|und|ist|você|não)\b/gi) || []).length >= 2;
  return { sonidos, limpia, palabra, ajeno };
})();
if (typeof module !== 'undefined') module.exports = Habla;
