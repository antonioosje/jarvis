'use strict';
// Holograma: esfera de partículas y anillos. app.js pone el estado en Hud.
const Hud = { on: false, talk: false, cam: false, level: () => 0 };
{
  const c = document.getElementById('hud'), g = c.getContext('2d'), orb = document.getElementById('orb');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), TAU = Math.PI * 2;
  const pts = Array.from({ length: 340 }, (_, i) => { // reparto uniforme sobre la esfera
    const y = 1 - 2 * (i + .5) / 340, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  let lv = 0, spin = 0, last = 0, wake = 0;
  const arc = (r, a, b, w, o) => { g.lineWidth = w; g.globalAlpha = o; g.beginPath(); g.arc(0, 0, r, a, b); g.stroke(); };
  const glow = (r, a, b, w, o) => { arc(r, a, b, w * 5, o * .1); arc(r, a, b, w * 2.4, o * .2); arc(r, a, b, w, o); };
  function draw(t) {
    requestAnimationFrame(draw);
    const dt = Math.min(50, t - last); last = t;
    const k = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
    wake += ((Hud.on ? 1 : .35) - wake) * .05;
    lv += (Math.min(1, Hud.level() * 5) - lv) * .25;
    if (!calm.matches) spin += dt * (.00018 + wake * .00022 + lv * .0012);
    g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    const o = orb.getBoundingClientRect(), x = o.left + o.width / 2, y = o.top + o.height / 2;
    const R = Math.min(o.width * .43, o.height * .46);
    if (!Hud.cam) {
      const bg = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * .6);
      bg.addColorStop(0, '#07344c'); bg.addColorStop(.45, '#031522'); bg.addColorStop(1, '#01060c');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
    }
    g.translate(x, y); g.globalCompositeOperation = 'lighter';
    const col = Hud.talk ? '#ffcf7a' : '#5fe3ff';
    g.strokeStyle = '#5fe3ff';
    // esfera
    if (!Hud.cam) {
      const S = R * (.46 + lv * .12), cy = Math.cos(spin * 2), sy = Math.sin(spin * 2), ct = Math.cos(.4), st = Math.sin(.4);
      const core = g.createRadialGradient(0, 0, 0, 0, 0, S);
      core.addColorStop(0, Hud.talk ? '#ffd58a' : '#c9f6ff'); core.addColorStop(.25, Hud.talk ? '#a0601a' : '#1587ab'); core.addColorStop(1, '#00000000');
      g.globalAlpha = wake * (.45 + lv * .5); g.fillStyle = core; g.beginPath(); g.arc(0, 0, S, 0, TAU); g.fill();
      g.fillStyle = col;
      pts.forEach(([a, b, d], i) => {
        const X = a * cy + d * sy, z = d * cy - a * sy, Y = b * ct - z * st, Z = z * ct + b * st;
        const s = S * (1 + lv * .25 * Math.sin(i * 1.7 + t * .012));
        const q = 1 + (Z + 1) * .7;
        g.globalAlpha = wake * (.2 + (Z + 1) * .38); g.fillRect(X * s - q / 2, Y * s - q / 2, q, q);
      });
    }
    // anillos
    const n = Math.PI / 180;
    g.strokeStyle = col; glow(R * .62, 0, TAU, 1.2, wake * .8);
    g.strokeStyle = '#5fe3ff';
    for (let i = 0; i < 3; i++) glow(R * .7, spin + i * 120 * n, spin + (i * 120 + 78) * n, 4, wake * .75);
    for (let i = 0; i < 48; i++) { const a = -spin * .6 + i * 7.5 * n; arc(R * .79, a, a + 4 * n, R * (.03 + (i % 4 ? 0 : .025)), wake * (i % 4 ? .35 : .8)); }
    glow(R * .87, -spin * 1.4, -spin * 1.4 + 210 * n, 1.4, wake); glow(R * .87, -spin * 1.4 + 230 * n, -spin * 1.4 + 330 * n, 1.4, wake * .6);
    for (let i = 0; i < 90; i++) { // el anillo exterior se mueve con la voz
      const a = i * 4 * n + spin * .3, e = R * (.93 + .07 * (i % 5 ? .35 : .6) + lv * .1 * Math.abs(Math.sin(i * 1.3 + t * .006)));
      g.lineWidth = 1.4; g.globalAlpha = wake * .6; g.beginPath(); g.moveTo(Math.cos(a) * R * .93, Math.sin(a) * R * .93); g.lineTo(Math.cos(a) * e, Math.sin(a) * e); g.stroke();
    }
    g.fillStyle = '#5fe3ff';
    for (const [r, s] of [[.62, 2.2], [.87, -1.4], [.93, .8]]) { g.globalAlpha = wake; g.beginPath(); g.arc(Math.cos(spin * s) * R * r, Math.sin(spin * s) * R * r, 3.5, 0, TAU); g.fill(); }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  requestAnimationFrame(draw);
}
