'use strict';
// Holograma: núcleo de plasma (WebGL) y anillos en 3D (2D). app.js pone el estado en Hud.
const Hud = { fase: 'off', cam: false, level: () => 0, espectro: () => null };
{
  const c2 = document.getElementById('hud'), g = c2.getContext('2d'), cg = document.getElementById('nucleo'), orb = document.getElementById('orb');
  const calma = matchMedia('(prefers-reduced-motion: reduce)'), TAU = Math.PI * 2;
  // color principal y secundario de cada estado
  const TINTA = { off: [[40, 120, 170], [20, 50, 110]], cargando: [[80, 170, 255], [60, 70, 220]], dormido: [[40, 215, 255], [30, 90, 255]],
    oyendo: [[60, 255, 205], [20, 170, 255]], pensando: [[190, 110, 255], [255, 60, 170]], hablando: [[120, 240, 255], [255, 170, 70]] };
  let A = [...TINTA.off[0]], B = [...TINTA.off[1]], vida = 0, lv = 0, t = 0, giro = 0, antes = 0, impar = 0, arranque = 0;

  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;
uniform vec2 res,cen;uniform float R,t,lv,vida;uniform vec3 A,B;
float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.;a*=.5;}return s;}
float hex(vec2 p){p=abs(p);return max(dot(p,vec2(.5,.8660254)),p.x);}
void main(){
 vec2 q=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)-cen;vec2 p=q/R;float r=length(p);
 vec3 col=mix(vec3(.004,.012,.03),vec3(0.,.002,.008),smoothstep(.2,2.6,r))+B*.10*exp(-r*1.5)*vida;
 // malla hexagonal con ondas que salen del centro
 vec2 s=vec2(1.,1.7320508),u=p*7.5;vec2 a=mod(u,s)-s*.5,b=mod(u-s*.5,s)-s*.5;vec2 gv=dot(a,a)<dot(b,b)?a:b;
 float e=smoothstep(.455,.5,hex(gv)),id=h(vec3(u-gv,1.));
 float onda=exp(-14.*abs(fract(r*.42-t*.13)-.5));
 col+=A*e*(.035+.22*onda+.1*lv)*vida*smoothstep(.75,1.25,r)*exp(-r*.5);
 col+=A*step(.93,id)*(.5+.5*sin(t*1.5+id*90.))*.07*vida*(1.-e)*smoothstep(1.,1.4,r);
 // esfera de plasma
 float S=.47+.06*lv;
 if(r<S){
  vec2 k=p/S;float z=sqrt(1.-dot(k,k));vec3 nrm=vec3(k,z);
  float ca=cos(t*.35),sa=sin(t*.35);vec3 d=vec3(nrm.x*ca+nrm.z*sa,nrm.y,nrm.z*ca-nrm.x*sa);
  float w=fbm(d*2.1+vec3(0.,t*.25,0.));float f=fbm(d*3.2+w*2.4+vec3(t*.18,0.,-t*.12));
  float hilo=pow(1.-abs(f*2.-1.),7.);float borde=pow(1.-z,2.4);
  float nuc=exp(-dot(k,k)*(6.-3.*lv));
  vec3 pl=B*(.16+.7*w*w)+A*hilo*(1.+2.2*lv)+A*borde*1.25+vec3(1.)*(nuc*(.35+.9*lv)+hilo*hilo*.55);
  float lat=abs(fract(asin(clamp(d.y,-1.,1.))*5.)-.5),lon=abs(fract(atan(d.x,d.z)*2.8648)-.5);
  pl+=A*.16*(smoothstep(.47,.5,lat)+smoothstep(.475,.5,lon)*(1.-abs(d.y)));
  col=mix(col,pl*vida,smoothstep(S,S-.012,r));
 }
 float halo=max(r-S,0.);col+=A*(.55*exp(-halo*16.)+.16*exp(-halo*4.))*vida*(.6+lv)*step(S-.01,r);
 // destellos horizontales de lente
 col+=A*.22*exp(-abs(p.y)*70.)*exp(-abs(p.x)*1.5)*vida*(.35+lv*1.4);
 col*=.965+.035*sin(gl_FragCoord.y*1.6);
 col+=(h(vec3(gl_FragCoord.xy,t))-.5)*.012;
 gl_FragColor=vec4(col/(1.+col*.28),1.);}`;
  let gl = cg.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' }), U = {};
  function prepara() {
    const P = gl.createProgram();
    for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return false; }
      gl.attachShader(P, s);
    }
    gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P); gl.useProgram(P);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['res', 'cen', 'R', 't', 'lv', 'vida', 'A', 'B']) U[n] = gl.getUniformLocation(P, n);
    return true;
  }
  if (gl && !prepara()) gl = null;
  cg.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
  cg.addEventListener('webglcontextrestored', () => { gl = cg.getContext('webgl'); if (!prepara()) gl = null; });

  const rgb = (c, o) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${o})`;
  const arco = (r, a, b, w, col, o) => { // tres pasadas: brillo sin desenfoque, barato en el móvil
    for (const [m, k] of [[6, .08], [2.6, .2], [1, 1]]) { g.lineWidth = w * m; g.strokeStyle = rgb(col, o * k); g.beginPath(); g.arc(0, 0, r, a, b); g.stroke(); }
  };
  function aro(r, ax, ay, fase, col, o) { // anillo de giroscopio en perspectiva
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), N = 72; let P = null;
    for (let i = 0; i <= N; i++) {
      const a = i / N * TAU, X = Math.cos(a), Y = Math.sin(a), y1 = Y * cx, z1 = Y * sx, x2 = X * cy + z1 * sy, z2 = z1 * cy - X * sy, k = 1 / (1 - z2 * .22), q = [x2 * r * k, y1 * r * k, z2];
      if (P && (i + fase | 0) % 12 < 10) {
        const f = (q[2] + 1) / 2; g.lineWidth = .8 + f * 2.2; g.strokeStyle = rgb(col, o * (.12 + f * .88));
        g.beginPath(); g.moveTo(P[0], P[1]); g.lineTo(q[0], q[1]); g.stroke();
      }
      P = q;
    }
  }
  const PUNTOS = Array.from({ length: 46 }, (_, i) => [i * 2.39996, .62 + (i * 7 % 13) / 13 * .75, .3 + (i * 5 % 7) / 7, (i * 3 % 11) / 11]);

  function pinta(ms) {
    requestAnimationFrame(pinta);
    const quieto = Hud.fase === 'off' || Hud.fase === 'dormido';
    if (quieto && (impar ^= 1)) return; // en reposo, la mitad de fotogramas: ahorra batería
    const dt = Math.min(60, ms - antes) / 1000; antes = ms;
    const [ta, tb] = TINTA[Hud.fase] || TINTA.off, piensa = Hud.fase === 'pensando';
    const s = 1 - Math.exp(-dt * 5);
    for (let i = 0; i < 3; i++) { A[i] += (ta[i] - A[i]) * s; B[i] += (tb[i] - B[i]) * s; }
    vida += ((Hud.fase === 'off' ? .42 : 1) - vida) * s; lv += (Math.min(1, Hud.level() * 5) - lv) * (1 - Math.exp(-dt * 14));
    arranque = Math.min(1, arranque + dt / 1.4);
    if (!calma.matches) { t += dt * (1 + lv * 1.5 + (piensa ? 2.2 : 0)); giro += dt * (.35 + lv + (piensa ? 2.4 : 0)); }
    const w = innerWidth === 0 ? 1 : c2.clientWidth, h = c2.clientHeight, k = Math.min(devicePixelRatio || 1, 2), kg = Math.min(devicePixelRatio || 1, 1.25);
    const mide = (c, z) => { const W = Math.round(w * z), H = Math.round(h * z); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } };
    mide(c2, k);
    const o = orb.getBoundingClientRect(), x = o.left + o.width / 2, y = o.top + o.height / 2, R = Math.max(40, Math.min(o.width * .42, o.height * .45));
    cg.hidden = Hud.cam || !gl;
    if (gl && !Hud.cam) {
      mide(cg, kg); gl.viewport(0, 0, cg.width, cg.height);
      gl.uniform2f(U.res, cg.width, cg.height); gl.uniform2f(U.cen, x * kg, y * kg); gl.uniform1f(U.R, R * kg);
      gl.uniform1f(U.t, t % 1000); gl.uniform1f(U.lv, lv); gl.uniform1f(U.vida, vida);
      gl.uniform3f(U.A, ...A.map(v => v / 255)); gl.uniform3f(U.B, ...B.map(v => v / 255));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    const ab = 1 - (1 - arranque) ** 3; // al abrir, los anillos se despliegan
    if (Hud.cam) { // mira de seguimiento sobre la cámara
      const m = 18, y0 = 78, y1 = Math.max(y0 + 80, o.bottom), L = 26; g.strokeStyle = rgb(A, .95); g.lineWidth = 2.5; g.beginPath();
      for (const [X, Y, a, b] of [[m, y0, 1, 1], [w - m, y0, -1, 1], [m, y1, 1, -1], [w - m, y1, -1, -1]]) { g.moveTo(X + a * L, Y); g.lineTo(X, Y); g.lineTo(X, Y + b * L); }
      g.stroke();
      const v = y0 + (y1 - y0) * (.5 + .5 * Math.sin(t * .9)), gr = g.createLinearGradient(0, v - 40, 0, v);
      gr.addColorStop(0, rgb(A, 0)); gr.addColorStop(1, rgb(A, .22)); g.fillStyle = gr; g.fillRect(m, v - 40, w - 2 * m, 40); g.fillStyle = rgb(A, .8); g.fillRect(m, v, w - 2 * m, 1.2);
    }
    g.translate(x, y); g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt';
    const V = vida;
    if (!Hud.cam) for (const [a, r, vel, f] of PUNTOS) {
      const an = a + giro * .25 * vel, q = R * (r + .05 * Math.sin(t * vel + f * 9)) * ab;
      g.fillStyle = rgb(A, V * (.25 + .6 * Math.abs(Math.sin(t * .7 + f * 20)))); const z = 1 + f * 1.8; g.fillRect(Math.cos(an) * q, Math.sin(an) * q * .92, z, z);
    }
    aro(R * .62 * ab, 1.15 + Math.sin(t * .21) * .25, giro * .55, 0, A, V * .95);
    aro(R * .69 * ab, 1.9 + Math.cos(t * .17) * .3, -giro * .42, 3, B, V * .95);
    if (piensa) aro(R * .55, giro * .8, giro * 1.1, 6, A, .9);
    // espectro real del micrófono
    const sp = Hud.espectro(), n = 96, base = R * .84;
    g.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      const j = i < n / 2 ? i : n - 1 - i, e = sp ? sp[2 + j] / 255 : Hud.fase === 'hablando' ? lv * (.45 + .55 * Math.abs(Math.sin(j * .55 + t * 7) * Math.sin(j * .21 - t * 4))) : 0;
      const a = -Math.PI / 2 + (i + .5) / n * TAU, l = R * (.018 + .15 * e * e * (sp ? 1 : 1.4)) * ab, c = Math.cos(a), q = Math.sin(a);
      g.strokeStyle = rgb(A, V * (.35 + .65 * e)); g.beginPath(); g.moveTo(c * base * ab, q * base * ab); g.lineTo(c * (base * ab + l), q * (base * ab + l)); g.stroke();
    }
    arco(R * .8, giro * .4, giro * .4 + TAU * .3 * ab, 2.2, A, V * .9); arco(R * .8, giro * .4 + Math.PI, giro * .4 + Math.PI + TAU * .18 * ab, 2.2, B, V);
    for (let i = 0; i < 4; i++) arco(R * 1.06, -giro * .22 + i * TAU / 4, -giro * .22 + i * TAU / 4 + 1.05 * ab, 1.2, A, V * .55);
    for (let i = 0; i < 3; i++) { const a = giro * .3 + i * TAU / 3; arco(R * 1.12, a, a + .26 * ab, 4, i ? A : B, V * .85); }
    g.globalCompositeOperation = 'source-over';
  }
  requestAnimationFrame(pinta);
}
