// Prism: a glass sphere with bubbles of a colour inside (the Percepta brand "Prism", Figma 5971:970), drawn once per
// colour and variant on a canvas and then stamped, scaled, wherever a particle is big enough to show it.
// Inside the clip of the sphere: bubbles of the main colour (a big one, a cluster around it, some running out past the
// rim) and a few small ones of another palette colour; each bubble lit from the upper left (its lighter shade, the
// colour, its darker shade) with a soft dark rim. The lower part of the sphere is out of focus (the bubbles blurred,
// fading in from the middle down); near the rim the content is magnified and smeared, as through thick glass, with a
// faint red / blue fringe; then a thin light rim and a soft highlight.
(() => {
  // shades: the same criterion as the brand ramps (OKLCH, hue kept; darker towards L 0.30, lighter towards L 0.95)
  const s2l = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, l2s = c => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;
  function toOklch(hex) {
    const n = parseInt(hex.slice(1), 16), r = s2l((n >> 16 & 255) / 255), g = s2l((n >> 8 & 255) / 255), b = s2l((n & 255) / 255);
    let l = .4122214708 * r + .5363325363 * g + .0514459929 * b, m = .2119034982 * r + .6806995451 * g + .1073969566 * b, s = .0883024619 * r + .2817188376 * g + .6299787005 * b;
    l = Math.cbrt(l); m = Math.cbrt(m); s = Math.cbrt(s);
    const L = .2104542553 * l + .793617785 * m - .0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
    return [L, Math.hypot(A, B), Math.atan2(B, A)];
  }
  function rgbOf(L, C, H) {
    const A = C * Math.cos(H), B = C * Math.sin(H);
    const l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
  }
  function fromOklch(L, C, H) {
    const ok = c => c.every(v => v >= -1e-4 && v <= 1 + 1e-4);
    if (!ok(rgbOf(L, C, H))) { let lo = 0, hi = C; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(rgbOf(L, mid, H))) lo = mid; else hi = mid; } C = lo; }
    return '#' + rgbOf(L, C, H).map(v => Math.round(Math.max(0, Math.min(1, l2s(v))) * 255).toString(16).padStart(2, '0')).join('');
  }
  // step −3…+3 of a colour's ramp
  function shade(hex, step) {
    const [L, C, H] = toOklch(hex);
    if (!step) return hex;
    if (step < 0) { const i = -step; return fromOklch(L + (.30 - L) * i / 3, C * [1, .95, .88][i - 1], H); }
    return fromOklch(L + (.95 - L) * step / 3, C * [.7, .42, .18][step - 1], H);
  }
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // a soft blur that works everywhere: shrunk and stretched back
  function blurred(src, k) {
    const w = Math.max(2, Math.round(src.width / k)), h = Math.max(2, Math.round(src.height / k)), a = canvas(w, h), ax = a.getContext('2d');
    ax.imageSmoothingQuality = 'high'; ax.drawImage(src, 0, 0, w, h);
    const b = canvas(src.width, src.height), bx = b.getContext('2d'); bx.imageSmoothingEnabled = true; bx.imageSmoothingQuality = 'high'; bx.drawImage(a, 0, 0, src.width, src.height);
    return b;
  }
  const SIZE = 256, cache = new Map();
  let liveKey = '', live = new Map(); // moving prisms: their drawings by time step
  let pLive = new Map(); const pSheets = []; // Imágenes part way through its change: this frame's drawings, on sheets of their own
  const BUDGET = 12; // ms of new drawings a frame (see get)
  const LIVE_RES = [96, 128, 160, 192, 256, 320, 384, 448, 512, 640, 768];
  const ATLAS = 2048, atlases = []; let atlasUsed = 0; // (the sheets the moving prisms of a moment are drawn on)
  // The bubbles drift on a turbulent noise when moving (move: how far, 0–1 of a bubble's room; speed; turb: how
  // tangled, more and faster swirls): each bubble on a sum of slow sines of its own, so the motion never repeats
  // soon and neighbours don't move together. At time t the prism is drawn again (smaller, as it is redrawn often).
  // loopTau (0: off): a loop of that length (in t, seconds × speed): every sine then turns a whole number of times over
  // it (its frequency the nearest such, one turn at least), so the motion comes back exactly where it started.
  let loopTau = 0;
  const lf = f => loopTau > 0 ? Math.max(1, Math.round(f * loopTau / 6.283185307)) * 6.283185307 / loopTau : f;
  const drift = (seed, t, move, turb) => {
    if (!move) return [0, 0];
    const q = rng(seed), f = [.31, .53 * turb, .97 * turb * turb], ph = [q(), q(), q(), q(), q(), q()].map(v => v * 6.283);
    const x = Math.sin(t * lf(f[0]) + ph[0]) * .55 + Math.sin(t * lf(f[1]) + ph[1]) * .3 + Math.sin(t * lf(f[2]) + ph[2]) * .15;
    const y = Math.cos(t * lf(f[0] * 1.13) + ph[3]) * .55 + Math.cos(t * lf(f[1] * .91) + ph[4]) * .3 + Math.cos(t * lf(f[2] * 1.07) + ph[5]) * .15;
    return [x * move, y * move];
  };
  // The bubbles of a prism, at time t: [x, y, r, which] in units of the sphere's radius (centre 0), which: 0 the main
  // colour, 1 the accent; the big ones first (behind).
  // C / D, an atom (Figma 5996:551): a nucleus of glossy spheres packed round the middle, turning slowly, and a few
  // small particles on orbits round it; a blurred echo of the nucleus below (the glass's progressive blur). Every seed
  // and variant builds another: how many spheres, how they are packed and tilted, how many orbits and where.
  // which: 0–3 one of the four colours given; +10: drawn blurred.
  function atom(variant, t, move, turb, seed) {
    const r = rng(variant * 104729 + seed * 7919 + 17), balls = [], back = [], front = [];
    const n = 6 + Math.floor(r() * 7), rad = .15 + r() * .05, spread = rad * (1 + r() * .3), tilt = (r() - .5) * 1.2, spin = r() * 6.283;
    // (every sphere keeps its place in the stack, always: the nucleus sways, it doesn't turn round, so none passes in front
    // of another, and each orbiting particle swings to and fro on its side of it)
    const turn = spin + Math.sin(t * move * (.35 + turb * .25)) * .35, cy0 = -.06 + (r() - .5) * .08;
    // the nucleus: a sphere in the middle and the rest round it (points spread over a sphere), seen turned and tilted
    const pts = [[0, 0, 0]];
    for (let i = 1; i < n; i++) { const k = (i - .5) / (n - 1), phi = Math.acos(1 - 2 * k), th = i * 2.39996 + r() * .4; pts.push([Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)]); }
    const cb = Math.cos(tilt), sb = Math.sin(tilt), cols = pts.map(() => Math.floor(r() * 4));
    const view = a => { const ca = Math.cos(a), sa = Math.sin(a); return pts.map(([x, y, z], i) => { const x1 = x * ca + z * sa, z1 = -x * sa + z * ca, y1 = y * cb - z1 * sb, z2 = y * sb + z1 * cb; return { x: x1 * spread, y: cy0 + y1 * spread, z: z2, r: rad * (1 + z2 * .12) * (i ? 1 : 1.08), c: cols[i] }; }); };
    // the order of the stack: as at rest (spin), whatever the sway does
    const order = view(spin).map((q, i) => [q.z, i]).sort((a, b) => a[0] - b[0]).map(e => e[1]), now = view(turn), nuc = order.map(i => now[i]);
    // its blurred echo below
    for (const q of nuc) back.push([q.x, q.y + .26, q.r * 1.05, 10 + q.c]);
    // the orbits
    for (let k = 0, m = 3 + Math.floor(r() * 4); k < m; k++) {
      const A = .42 + r() * .26, B = A * (.15 + r() * .45), ot = r() * 3.1416, ph = r() * 6.283, sp = (.4 + r() * .8) * (r() < .5 ? -1 : 1);
      // its side (behind or in front of the nucleus) is where it starts, and it stays there: it swings along its orbit
      // within that half
      const z0 = Math.sin(ph), ang = (z0 < 0 ? -1 : 1) * (Math.PI / 2) + Math.cos(ph) * .9 * Math.cos(t * move * sp * (.6 + turb * .4)), ox = Math.cos(ang) * A, oy = Math.sin(ang) * B;
      const b = [ox * Math.cos(ot) - oy * Math.sin(ot), cy0 + ox * Math.sin(ot) + oy * Math.cos(ot), .022 + r() * .022, Math.floor(r() * 4) + (z0 < -.3 ? 10 : 0)];
      (z0 < 0 ? back : front).push(b);
    }
    return [...back, ...nuc.map(q => [q.x, q.y, q.r, q.c]), ...front].slice(0, 36);
  }
  // E (the Figma designs, see E_FIGMA): every circle where the design has it, drifting a little round its place when
  // moving; drawn always in the design's layer order, so none passes another.
  function circles(des, variant, t, move, turb) {
    return des.map((b, i) => { const [dx, dy] = drift(variant * 97 + i * 13 + 3, t, move, turb); return [b.x + dx * .25, b.y + dy * .25, b.r, 0]; });
  }
  function layout(main, variant, t = 0, move = 0, turb = 1, style = 'a', seed = 1) {
    if (style === 'c' || style === 'd') return atom(variant, t, move, turb, seed);
    if (style === 'e') return circles(eDesign(main, true, variant, seed), variant, t, move, turb);
    const r = rng(variant * 7919 + parseInt(main.slice(1), 16) % 9973), balls = [];
    // B: a big, dark, very soft blob too (which 2), off to one side
    if (style === 'b') { const a = r() * Math.PI * 2; balls.push([Math.cos(a) * .35, Math.sin(a) * .35, .42 + r() * .12, 4]); }
    const cx0 = (r() - .5) * .25, cy0 = (r() - .3) * .2;
    balls.push([cx0, cy0, .26 + r() * .08, 0]);
    for (let i = 0, n = 5 + Math.floor(r() * 4); i < n; i++) { const a = r() * Math.PI * 2, d = .25 + r() * .45; balls.push([cx0 + Math.cos(a) * d, cy0 + Math.sin(a) * d, .09 + r() * .17, 0]); }
    for (let i = 0, n = 2 + Math.floor(r() * 2); i < n; i++) { const a = r() * Math.PI * 2; balls.push([Math.cos(a) * .95, Math.sin(a) * .95, .18 + r() * .14, 0]); } // running out past the rim
    for (let i = 0, n = 6 + Math.floor(r() * 5); i < n; i++) { const a = r() * Math.PI * 2, d = .3 + r() * .55; balls.push([Math.cos(a) * d, Math.sin(a) * d, .04 + r() * .06, 1]); }
    balls.forEach((b, i) => { const [dx, dy] = drift(variant * 131 + i * 17 + 5, t, move, turb); b[0] += dx * .3; b[1] += dy * .3; });
    return balls.sort((a, b) => (b[3] === 4) - (a[3] === 4) || b[2] - a[2]).slice(0, 36); // (the dark blob furthest behind)
  }
  // ---- The glass, on the graphics card (WebGL), with the settings of the Figma "Glass" effect of the Prism
  // (refraction 1, depth 75 of the 120 px radius, dispersion 1, light intensity 1, splay 1) and its progressive
  // background blur (none at the top, 47.6 px at the bottom). The bubbles are worked out in the shader too (each a
  // lit sphere: light shade, colour, dark shade, with a soft dark rim), so a moving prism is just drawn again.
  const WARM = '#FFC266'; // B: the warm light inside (the Figma orbs: a pale yellow to orange core)
  const GLASS = { refraction: 1, depth: 75 / 120, dispersion: 1, light: 1, splay: 1, blur: 47.6 / 120, lightAngle: -2.36 };
  let glassSig = JSON.stringify(GLASS);
  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  const FS = `precision highp float;
uniform vec2 uRes, uOff; uniform float uScale; uniform int uN; uniform vec4 uB[36]; uniform vec3 uC[16];
uniform float uRefr, uDepth, uDisp, uLight, uSplay, uBlur, uAng, uLine, uStyle; uniform vec3 uWarm;
vec3 ramp(float ci, float g) {
  if (ci > 3.5) return uC[3] * .75; // B's dark blob
  // four colours, each its light shade, itself, its darker and darkest (ci: which)
  vec3 l = uC[0], b = uC[1], d = uC[2], e = uC[3];
  if (ci > 2.5) { l = uC[12]; b = uC[13]; d = uC[14]; e = uC[15]; }
  else if (ci > 1.5) { l = uC[8]; b = uC[9]; d = uC[10]; e = uC[11]; }
  else if (ci > .5) { l = uC[4]; b = uC[5]; d = uC[6]; e = uC[7]; }
  return g < .5 ? mix(l, b, g / .5) : mix(b, d, (g - .5) / .5); // (the Figma ball: light → colour → dark)
}
vec3 shadeOf(float ci, int k) { // k 0 light, 2 dark, of colour ci
  if (ci > 2.5) return k == 0 ? uC[12] : uC[14];
  if (ci > 1.5) return k == 0 ? uC[8] : uC[10];
  if (ci > .5) return k == 0 ? uC[4] : uC[6];
  return k == 0 ? uC[0] : uC[2];
}
vec4 field(vec2 p, float bw) {
  vec3 col = vec3(0.); float a = 0.;
  if (uStyle > .5) { // B: the sphere filled with its colour, warm where the light gathers (lower right), darker away
    float g = clamp(length(p - vec2(.45, .5)) / 1.7, 0., 1.);
    vec3 f = g < .35 ? mix(mix(uWarm, uC[1], .35), uC[1], g / .35) : mix(uC[1], uC[2], (g - .35) / .65);
    col = f * .72; a = .72;
  }
  for (int i = 0; i < 36; i++) {
    if (i >= uN) break;
    vec4 b = uB[i];
    float ci = mod(b.w, 10.), lv = floor(b.w / 10. + .01), soft = lv > 2.5 ? .133 : lv > 1.5 ? .05 : lv > .5 ? .07 : 0.; // (+10 an atom's echo or far orbit, +20 a little soft, +30 out of focus)
    float blur = bw + soft + uStyle * (ci > 3.5 ? .34 : .14); // (B: every bubble blurred as in Figma: 16 px, the dark blob 40, of the 120 px radius)
    if (length(p - b.xy) > b.z + blur + soft + .02) continue; // (out of its reach: nothing to work out)
    vec3 c; float m;
    if (lv > 1.5 && lv < 3.5) {
      // out of focus as through a lens (bokeh): the circle grows by its blur and stays an even disc of its colour with
      // a soft but definite edge, fainter the more it has spread (its light shared over a larger disc)
      float R2 = b.z + soft * .9, d2 = length((p - b.xy) / R2), we = max(.12, bw / R2) * (soft / (soft + .03));
      m = (1. - smoothstep(1. - we, 1. + we * .4, d2)) * clamp(pow(b.z / R2, 1.6) * 1.15, .3, 1.);
      c = mix(ramp(ci, .42), shadeOf(ci, 0), .15 + .2 * smoothstep(.55, 1., d2)); // (a faintly brighter rim, as real bokeh)
    } else {
      vec2 q = (p - b.xy) / b.z; float d = length(q);
      float w = max(blur / b.z, 1.5 / (uRes.x * .5 * b.z));
      m = 1. - smoothstep(1. - w, 1. + w, d);
      float g = clamp(length(q - vec2(-.32, -.38)) / 1.42, 0., 1.);
      // a blurred ball is lit and shaded less and less (and its spread edge is its middle colour, not its shadow: no
      // dark halo round a soft ball, which on the light background read as a shadow)
      float fade = smoothstep(.02, .35, w);
      g = mix(g, .5, clamp(fade * .85 + uStyle * w * .6, 0., .85));
      c = ramp(ci, g);
      // the Figma ball's two inner shadows: its dark shade, 12 px in from the edge, then its light shade, 3.8 px
      // (of the 120 px radius); towards the colour's own dark and light, never towards black
      if (ci < 3.5) { float e = max(0., 1. - d) * b.z, k = (1. - fade) * (1. - uStyle * .7) * step(d, 1.); c = mix(c, shadeOf(ci, 2), exp(-e / .05) * .85 * k); c = mix(c, shadeOf(ci, 0), exp(-e / .016) * .75 * k); }
    }
    if (m <= 0.) continue;
    col = col * (1. - m) + c * m; a = a * (1. - m) + m;
  }
  return vec4(col, a);
}
void main() {
  vec2 uv = ((gl_FragCoord.xy - uOff) / uRes) * 2. - 1.; uv.y = -uv.y; uv *= uScale;
  float r = length(uv), aa = 2. * uScale / uRes.x;
  float inside = 1. - smoothstep(1. - aa, 1. + aa, r);
  if (inside <= 0.) {
    // B: a glow of its colour round it, fading out a quarter of its radius away
    if (uStyle > .5) { float h = exp(-pow((r - 1.) / .13, 2.)) * .55; gl_FragColor = vec4(mix(uC[1], uC[0], .4) * h, h); }
    else gl_FragColor = vec4(0.);
    return;
  }
  // the glass bends what is behind it within depth of its rim: drawn in from further out, more near the edge,
  // each colour a little differently (dispersion)
  float band = smoothstep(1. - uDepth, 1., r), k = uRefr * .34 * band * band;
  float bw = uBlur * smoothstep(-.15, .95, uv.y) * .55 + k * .06;
  vec4 G = field(uv * (1. - k), bw), R = G, B = G; // (where the glass doesn't bend, one picture for the three colours)
  if (uDisp * k > .001) { R = field(uv * (1. - k * (1. + .1 * uDisp)), bw); B = field(uv * (1. - k * (1. - .1 * uDisp)), bw); }
  // one coverage for the three colours (as Figma bends one picture): each channel taken unblended, then laid over the
  // same coverage, so where they part there is a fringe of colour, never a grey veil
  float a = (R.a + G.a + B.a) / 3.;
  vec3 col = vec3(R.a > 0. ? R.r / R.a : 0., G.a > 0. ? G.g / G.a : 0., B.a > 0. ? B.b / B.a : 0.) * a;
  col += vec3(.01) * (1. - a); a += .01 * (1. - a); // the glass body (1 % white)
  // the light: a sheen along the rim, towards the light and its opposite side (splay widens it), and a soft glow
  vec2 L = vec2(cos(uAng), sin(uAng));
  float face = abs(dot(normalize(uv + 1e-5), L)), rim = smoothstep(1. - .16 * uSplay, 1., r);
  float spec = uLight * rim * face * face * .5 + uLight * .07 * (1. - smoothstep(0., .75, length(uv - L * .5)));
  col += vec3(spec); a = max(a, min(1., spec));
  // the thin light line round it
  float line = smoothstep(1. - uLine - aa, 1. - uLine, r);
  col = mix(col, vec3(.853), line * .9); a = max(a, line * .9);
  gl_FragColor = vec4(col, a) * inside;
}`;
  // ---- E, exactly as the Figma designs (Partículas E, the bottom row of section 6011:1236: 6001:763 green, 6001:625
  // blue, 6001:675 yellow, 6001:650 violet). Each circle as drawn there, in its layer order (the first is the bottom
  // one): [x, y, radius] in units of the sphere's radius (centre 0, y down), its layer blur (px of the 120.7 px radius),
  // its radial gradient (stops 0, .5, 1) and its two inner shadows (colour, blur px). (Figma keeps these circles turned
  // 180°: their positions here are where they show, and their gradient is lit from below, as they show.)
  const E_FIGMA = {
    green: [
      [-0.1816,-0.3386,0.1915,0,'#6bcdae','#40bf97','#1b4a3b','#26735b',16,'#9affdf',5.1],
      [0.3588,-0.186,0.2011,16,'#f5b921','#fbecc5','#b386ff','#0075f5',12,'#84bfff',3.8],
      [0.0312,0.3128,0.2112,0,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [-0.2502,0.5076,0.1339,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.5586,0.0288,0.1228,0,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [-0.568,-0.2424,0.1153,0,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [-0.6832,0.5566,0.0869,4,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [-0.1034,0.8404,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.2322,0.7474,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.0108,0.618,0.0615,4,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.7042,0.1338,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.442,-0.5244,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.0714,-0.6456,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.4984,-0.5244,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.708,-0.1214,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.3584,-0.0764,0.3479,0,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [-0.3664,0.284,0.1201,0,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [0.4662,0.4082,0.0828,8,'#6bcdae','#40bf97','#26735b','#26735b',16,'#6bcdae',5.1],
      [0.2322,0.2352,0.1626,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.2512,-0.0712,0.1349,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
    ],
    blue: [
      [-0.1816,0.334,0.1915,16,'#be9bf9','#89c1fe','#84bfff','#0075f5',12,'#84bfff',3.8],
      [0.3588,0.1816,0.2011,2,'#be9bf9','#89c1fe','#84bfff','#0075f5',12,'#84bfff',3.8],
      [0.1464,-0.2712,0.2836,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.2502,-0.512,0.1339,16,'#be9bf9','#89c1fe','#84bfff','#0075f5',12,'#84bfff',3.8],
      [-0.5586,-0.0334,0.1228,2,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.568,0.2378,0.1153,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.6832,-0.5612,0.0869,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.1034,-0.8448,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.2322,-0.7518,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.3378,-0.5728,0.0615,2,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.7042,-0.1384,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.442,0.5198,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.0714,0.6412,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.4984,0.5198,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.708,0.117,0.0615,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.0352,-0.0264,0.3289,0,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.4984,-0.4472,0.1142,0,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [0.2322,-0.2398,0.1626,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
      [-0.2298,0.3786,0.413,40.6,'#1761b1','#19528f','#0753a6','#0075f5',30.5,'#84bfff',9.7],
      [-0.2512,0.0668,0.1349,16,'#84bfff','#4ca2ff','#0075f5','#0075f5',12,'#84bfff',3.8],
    ],
    yellow: [
      [-0.1816,-0.3386,0.1915,16,'#f5b921','#fbecc5','#b386ff','#0075f5',12,'#84bfff',3.8],
      [0.3588,-0.186,0.2011,16,'#f5b921','#fbecc5','#b386ff','#0075f5',12,'#84bfff',3.8],
      [0.1464,0.2668,0.2836,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.2016,0.5334,0.1339,16,'#f8e2a8','#f5b921','#f5a421','#f59f00',12,'#ffd15b',3.8],
      [-0.5586,0.0288,0.1228,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.568,-0.2424,0.1153,4,'#f8e2a8','#f5b921','#f5a421','#f59f00',12,'#ffd15b',3.8],
      [-0.6832,0.5566,0.0869,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.0256,0.7836,0.0615,4,'#f8e2a8','#f5b921','#f5a421','#f59f00',12,'#ffd15b',3.8],
      [0.2322,0.7474,0.0615,4,'#f8e2a8','#f5b921','#f5a421','#f59f00',12,'#ffd15b',3.8],
      [-0.3378,0.5682,0.0615,4,'#f8e2a8','#f5b921','#f5a421','#f59f00',12,'#ffd15b',3.8],
      [-0.7042,0.1338,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.442,-0.5244,0.0615,4,'#f8e2a8','#f5b921','#f5a421','#f59f00',12,'#ffd15b',3.8],
      [0.0714,-0.6456,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.4984,-0.5244,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.708,-0.1214,0.0615,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [0.2692,-0.209,0.381,4,'#f8e2a8','#f5b921','#f5a421','#f8e2a8',12,'#f8e2a8',3.8],
      [-0.2402,0.11,0.3355,0,'#f8e2a8','#f5b921','#f5a421','#f0b61b',12,'#f8e2a8',3.8],
      [0.4984,0.4428,0.1142,0,'#f8e2a8','#f5b921','#f5a421','#f0b61b',12,'#f8e2a8',3.8],
      [0.2322,0.2352,0.1626,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
      [-0.2512,-0.0712,0.1349,16,'#f8e2a8','#f5b921','#f5a421','#0075f5',12,'#84bfff',3.8],
    ],
    purple: [
      [-0.1816,0.334,0.1915,16,'#be9bf9','#ffffff','#7b52d4','#0075f5',12,'#84bfff',3.8],
      [0.3588,0.1816,0.2011,16,'#be9bf9','#ffffff','#7b52d4','#0075f5',12,'#84bfff',3.8],
      [0.1464,-0.2712,0.2836,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.2502,-0.512,0.1339,16,'#be9bf9','#ffffff','#7b52d4','#0075f5',12,'#84bfff',3.8],
      [-0.5586,-0.0334,0.1228,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.568,0.2378,0.1153,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.6832,-0.5612,0.0869,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.1034,-0.8448,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [0.2322,-0.7518,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.3378,-0.5728,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.7042,-0.1384,0.0615,0,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [-0.442,0.5198,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [0.0714,0.6412,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [0.4984,0.5198,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [0.708,0.117,0.0615,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [0.2026,0.2092,0.5669,0,'#c6a9ff','#b386ff','#6434ae','#480cfd',12,'#e684ff',3.8],
      [0.4984,-0.4472,0.1142,0,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
      [0.2332,-0.491,0.1617,16,'#f8e2a8','#f5b921','#f5a421','#f0b61b',12,'#f8e2a8',3.8],
      [-0.4684,0.2384,0.1947,4,'#6434ae','#6434ae','#c2b3fa','#0075f5',12,'#84bfff',3.8],
      [-0.2512,0.0668,0.1349,16,'#c6a9ff','#b386ff','#6434ae','#0075f5',12,'#84bfff',3.8],
    ],
  };
  const E_PX = 120.7; // the sphere's radius in the Figma frame (241.45 px across)
  // light-mode stand-ins for the designs' yellow tones (no yellow on the light background, except where the particle
  // itself is yellow): the matching greens
  const NO_YELLOW = { '#f5b921': '#6bcdae', '#fbecc5': '#d4f2e8', '#f8e2a8': '#a8e3d0', '#f5a421': '#40bf97', '#f0b61b': '#26735b', '#f59f00': '#26735b', '#ffd15b': '#9affdf' };
  const hueOf = hex => toOklch(hex)[2];
  // which design a colour takes (its own, or the one nearest in hue) and, when it isn't one of the four, its tones in
  // place of the design's own colour
  const E_OWN = { green: '#6bcdae,#40bf97', blue: '#84bfff,#4ca2ff', yellow: '#f8e2a8,#f5b921', purple: '#c6a9ff,#b386ff' };
  const E_MAIN = { green: '#6bcdae', blue: '#84bfff', yellow: '#f5b921', purple: '#b386ff' };
  const eMemo = new Map();
  // Every E is a new composition built the way the Figma designs are (their circles are its parts, in their layer
  // order, with their gradients, blurs and shadows), only placed anew: the small ones (0.06 across) on a ring towards
  // the rim, the middle ones (0.08–0.22) anywhere but the very rim, the big sharp ones (0.25+) near the middle; sizes
  // a little different, some small ones left out, and the middle ones' blur taken from among the design's own. The
  // sharp ones keep apart, so they read as in the designs (one in front of another, never one swallowing another).
  function eDesign(m, yellowOk, variant = 0, seed = 1) {
    const mk = m + yellowOk + '|' + variant + '|' + seed; if (eMemo.has(mk)) return eMemo.get(mk);
    if (eMemo.size > 400) eMemo.clear();
    let key = Object.keys(E_MAIN).find(k => E_MAIN[k] === m);
    const exact = !!key;
    if (!key) { const h = hueOf(m); let best = 9; for (const k in E_MAIN) { let dh = Math.abs(hueOf(E_MAIN[k]) - h); dh = Math.min(dh, 6.283 - dh); if (dh < best) { best = dh; key = k; } } }
    const own = E_OWN[key]; // (the design's own gradient: by its first two stops)
    const tone = [shade(m, 1), m, shade(m, -2)], sh = [shade(m, -2), shade(m, 1)];
    const out = E_FIGMA[key].map(b => {
      let g = b.slice(4, 7), s = [b[7], b[9]];
      if (!exact && g.slice(0, 2).join() === own) { g = tone; s = sh; }
      if (!yellowOk && m !== YELLOW_E) { g = g.map(c => NO_YELLOW[c] || c); s = s.map(c => NO_YELLOW[c] || c); }
      return { x: b[0], y: b[1], r: b[2], blur: b[3], g, s, sr: [b[8], b[10]] };
    });
    const r = rng(variant * 92821 + seed * 68917 + parseInt(m.slice(1), 16) % 7919 + 3), blurs = [...new Set(out.filter(b => b.r >= .07 && b.r < .25).map(b => b.blur))];
    const placed = [], free = (b, x, y) => b.blur > 4 || b.r < .07 || placed.every(o => Math.hypot(o.x - x, o.y - y) > (o.r + b.r) * .8);
    const comp = [];
    for (const b of out) {
      if (b.r < .07 && r() < .25) continue; // (some small ones left out)
      const big = b.r >= .25, k = big ? .85 + r() * .3 : .75 + r() * .5, rad = b.r * k;
      const c = { ...b, r: rad };
      if (!big && b.r >= .07 && blurs.length && r() < .4) c.blur = blurs[Math.floor(r() * blurs.length)];
      for (let tries = 0; tries < 12; tries++) {
        const a = r() * 6.283, d = b.r < .07 ? .55 + r() * .35 : big ? .05 + r() * .35 : .2 + r() * .65;
        c.x = Math.cos(a) * d; c.y = Math.sin(a) * d;
        if (free(c, c.x, c.y)) break;
      }
      if (c.blur <= 4 && c.r >= .07) placed.push(c);
      comp.push(c);
    }
    comp.forEach(b => { b.mean = eMean(b); });
    // its nucleus: the biggest sharp circle (in the designs, the big one of the particle's own colour)
    comp.nuc = comp.reduce((best, b, i) => b.blur <= 4 && (best < 0 || b.r > comp[best].r) ? i : best, -1);
    eMemo.set(mk, comp); return comp;
  }
  const YELLOW_E = '#f5b921';
  // the ball's colour at q (in its own radius, centre 0): Figma's radial gradient (centre 0.1, 0.51; radius 1.77), then
  // its two inner shadows (a shadow of blur R reaches in as the edge of the disc blurred by R / 2)
  const erf = x => { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + .3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-a * a)); };
  function eMean(b) {
    const G = b.g.map(rgb01), S = b.s.map(rgb01), acc = [0, 0, 0]; let n = 0;
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
      const qx = i / 6, qy = j / 6, d = Math.hypot(qx, qy); if (d > 1) continue;
      const g = Math.min(1, Math.hypot(qx - .1, qy - .512) / 1.77), c = g < .5 ? G[0].map((v, k) => v + (G[1][k] - v) * g * 2) : G[1].map((v, k) => v + (G[2][k] - v) * (g * 2 - 1));
      const e = (1 - d) * b.r * E_PX;
      for (let k = 0; k < 2; k++) { const w = .5 * (1 - erf(e / (b.sr[k] / 2) * Math.SQRT1_2)); for (let z = 0; z < 3; z++) c[z] += (S[k][z] - c[z]) * w; }
      for (let z = 0; z < 3; z++) acc[z] += c[z]; n++;
    }
    return acc.map(v => v / n);
  }
  // Drawn in two passes, as it is drawn often (30 times a second while moving): first the circles as they lie, once per
  // pixel (FS_E1, into a texture), then the glass over them (FS_E2), which only reads that picture, three times (the
  // dispersion). Done in one pass, the twenty circles were worked out three times for every pixel.
  const FS_E_HEAD = `precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes, uOff; uniform float uScale; uniform int uN;
uniform vec4 uB[20]; uniform vec3 uG[60]; uniform vec3 uS[40]; uniform vec2 uSR[20]; uniform vec3 uM[20];
uniform float uRefr, uDepth, uDisp, uLight, uSplay, uBlur, uAng, uLine, uRP, uGl; uniform float uAl[20];
float erf(float x) { float a = abs(x), t = 1. / (1. + .3275911 * a); return sign(x) * (1. - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * exp(-a * a)); }
vec4 field(vec2 p, float bw) {
  vec3 col = vec3(0.); float a = 0.; float px = uScale * 2. / uRes.x;
  for (int i = 0; i < 20; i++) {
    if (i >= uN) break;
    vec4 b = uB[i];
    // the layer blur and the glass's background blur (sigmas add as squares); at least half a pixel (the edge's antialias)
    float sg = max(sqrt(b.w * b.w + bw * bw), px * .5), k = .70710678 / sg;
    vec2 q = (p - b.xy) / b.z; float d = length(q) * b.z;
    if (d > b.z + sg * 3.5) continue;
    // the blurred disc's coverage (exact in the middle, and at the rim for a ball much larger than its blur)
    float m = .5 * (erf((b.z - d) * k) + erf((b.z + d) * k));
    m *= (1. - exp(-b.z * b.z / (2. * sg * sg))) / max(erf(b.z * k), 1e-4);
    // its colour: the gradient, then the two inner shadows, as on the sharp ball; blurred, towards its mean colour
    vec2 qc = q / max(1., length(q));
    float g = clamp(length(qc - vec2(.1, .512)) / 1.77, 0., 1.);
    vec3 c = g < .5 ? mix(uG[i * 3], uG[i * 3 + 1], g * 2.) : mix(uG[i * 3 + 1], uG[i * 3 + 2], g * 2. - 1.);
    float e = max(0., b.z - d);
    vec2 sr = uSR[i];
    c = mix(c, uS[i * 2], .5 * (1. - erf(e / sr.x * .70710678)));
    c = mix(c, uS[i * 2 + 1], .5 * (1. - erf(e / sr.y * .70710678)));
    c = mix(c, uM[i], smoothstep(0., 1., sg / b.z * 1.4));
    m = clamp(m, 0., 1.) * uAl[i]; // (growing to fill the prism, the nucleus covers and the rest fades)
    col = col * (1. - m) + c * m; a = a * (1. - m) + m;
  }
  return vec4(col, a);
}
`;
  // the circles, as they lie (the background blur, progressive: none from a little above the middle down, the most at the top)
  const FS_E1 = FS_E_HEAD + `
void main() {
  vec2 uv = (gl_FragCoord.xy / uRes) * 2. - 1.; uv.y = -uv.y; uv *= uScale;
  if (length(uv) > 1.03) { gl_FragColor = vec4(0.); return; }
  gl_FragColor = field(uv, uBlur * uGl * clamp((-.132 - uv.y) / .868, 0., 1.));
}`;
  // the glass over them
  const FS_E2 = FS_E_HEAD + `
uniform vec4 uBl; uniform vec3 uBC; uniform vec2 uPan;
// what the glass sees: the picture, and (Imágenes, part way to its flat dot) the particle's colour rising over it from
// below, flat and opaque, its top edge straight (uBl.x: its height, 1 the bottom of the rim, -1 the top; uBl.w: whether
// there is one). It lies behind the glass, so the glass bends it with the photo: a straight edge in a round lens shows
// the bending (a ring centred in it stays a ring)
vec4 pic(vec2 s) {
  // (Imágenes, turning: the photo slid by uPan, most in the middle and none at the rim, as on a sphere that turns)
  vec2 sp = s - uPan * sqrt(max(0., 1. - dot(s, s)));
  vec4 c = texture2D(uTex, vec2(sp.x, -sp.y) / uScale * .5 + .5);
  if (uBl.w > 0.) { float aa = uScale / uRes.x, a = smoothstep(uBl.x - aa, uBl.x + aa, s.y); c = vec4(uBC * a, a) + c * (1. - a); }
  return c;
}
void main() {
  vec2 uv = ((gl_FragCoord.xy - uOff) / uRes) * 2. - 1.; uv.y = -uv.y; uv *= uScale;
  float r = length(uv), aa = 2. * uScale / uRes.x;
  float inside = 1. - smoothstep(1. - aa, 1. + aa, r);
  if (inside <= 0.) { gl_FragColor = vec4(0.); return; }
  // the glass bends what is behind it within depth of its rim, more towards the edge (past a point, what shows near
  // the rim comes from across the middle: mirrored, as through a thick lens), each colour a little differently
  float x = clamp((r - (1. - uDepth)) / uDepth, 0., 1.), k = uRefr * pow(x, uRP) * uGl; // (uGl: the glass, less of it as the nucleus fills the prism)
  vec2 sR = uv * (1. - k * (1. + .06 * uDisp)), sG = uv * (1. - k), sB = uv * (1. - k * (1. - .06 * uDisp));
  vec4 G = pic(sG), R = G, B = G; // (where the glass doesn't bend, one picture for the three colours)
  if (uDisp * k > .001) { R = pic(sR); B = pic(sB); }
  float a = (R.a + G.a + B.a) / 3.;
  vec3 col = vec3(R.a > 0. ? R.r / R.a : 0., G.a > 0. ? G.g / G.a : 0., B.a > 0. ? B.b / B.a : 0.) * a;
  col += vec3(.01 * uGl) * (1. - a); a += .01 * uGl * (1. - a); // the glass body (1 % white)
  vec2 L = vec2(cos(uAng), sin(uAng));
  float face = abs(dot(normalize(uv + 1e-5), L)), rim = smoothstep(1. - .16 * uSplay, 1., r);
  float spec = uLight * uGl * rim * face * face * .05; // (Figma's light on these shows as little more than the rim line)
  col += vec3(spec); a = max(a, min(1., spec));
  float line = smoothstep(1. - uLine - aa, 1. - uLine, r) * uGl;
  col = mix(col, vec3(.853), line * .9); a = max(a, line * .9);
  gl_FragColor = vec4(col, a) * inside;
}`;
  let gl = null, glCv = null, prog = null, loc = null, progE = null, locE = null, progE1 = null, locE1 = null, glFailed = false, eFbo = null;
  function glInit() {
    if (gl || glFailed) return !!gl;
    try {
      glCv = document.createElement('canvas'); glCv.width = glCv.height = 64;
      gl = glCv.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true, antialias: false });
      if (!gl) throw new Error('no webgl');
      const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      const mk = fs => { const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); return pr; };
      gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); progE = mk(FS_E2); progE1 = mk(FS_E1);
      gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      loc = {}; for (const n of ['uRes', 'uOff', 'uScale', 'uN', 'uB', 'uC', 'uRefr', 'uDepth', 'uDisp', 'uLight', 'uSplay', 'uBlur', 'uAng', 'uLine', 'uStyle', 'uWarm']) loc[n] = gl.getUniformLocation(prog, n);
      locE = {}; for (const n of ['uRes', 'uOff', 'uScale', 'uN', 'uB', 'uG', 'uS', 'uSR', 'uM', 'uRefr', 'uDepth', 'uDisp', 'uLight', 'uSplay', 'uBlur', 'uAng', 'uLine', 'uRP', 'uGl', 'uAl']) locE[n] = gl.getUniformLocation(progE, n);
      locE1 = {}; for (const n of ['uRes', 'uScale', 'uN', 'uB', 'uG', 'uS', 'uSR', 'uM', 'uBlur', 'uGl', 'uAl']) locE1[n] = gl.getUniformLocation(progE1, n);
      locE.uTex = gl.getUniformLocation(progE, 'uTex'); locE.uBl = gl.getUniformLocation(progE, 'uBl'); locE.uBC = gl.getUniformLocation(progE, 'uBC'); locE.uPan = gl.getUniformLocation(progE, 'uPan');
      return true;
    } catch (e) { console.warn('Prism: sin WebGL, vidrio aproximado', e); gl = null; glFailed = true; return false; }
  }
  const rgb01 = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  // B keeps a margin for its glow: its sphere is this share of the drawing (drawn that much bigger, see extent)
  const B_SPHERE = .78;
  // Where a drawing goes: alone (the canvas grows to it, is cleared, and the drawing is copied out to a canvas of its
  // own), or, while an atlas is being filled (cell), into its cell of the canvas, left there (see prepare).
  let cell = null;
  function begin(pr, L, S) {
    gl.useProgram(pr);
    if (cell) { gl.viewport(cell[0], cell[1], S, S); gl.uniform2f(L.uOff, cell[0], cell[1]); return; }
    if (glCv.width < S || glCv.height < S) { glCv.width = Math.max(glCv.width, S); glCv.height = Math.max(glCv.height, S); }
    gl.viewport(0, 0, S, S); gl.uniform2f(L.uOff, 0, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function finish(S) {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (cell) return null;
    const out = canvas(S); out.getContext('2d').drawImage(glCv, 0, glCv.height - S, S, S, 0, 0, S, S); return out;
  }
  // E: the circles of a design (eDesign) drawn by FS_E; balls: their places now ([x, y] each, moved or not)
  // g (0–1): how far the nucleus has grown. At 1 it fills the prism with the particle's own colour, flat, and the rest
  // (the other circles, the glass) is gone: the drawing is then the particle's flat dot; zooming in, g goes down to 0
  // and the nucleus draws back into its place in the composition, the others and the glass coming in round it.
  // (Every circle keeps its layer: the nucleus covers by growing, the ones over it fade.)
  function buildE(des, balls, S, g = 0, m = '#000000') {
    const R = S / 2 - 3 * S / SIZE, n = des.length, flat = rgb01(m), e = g * g * (3 - 2 * g);
    // pass 1: the circles into a texture of the drawing's size
    const S1 = Math.max(32, Math.round(S * eQ)); // (the circles' picture: smaller while moving, eQ)
    if (!eFbo || eFbo.S !== S1) {
      if (eFbo) { gl.deleteTexture(eFbo.t); gl.deleteFramebuffer(eFbo.f); }
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S1, S1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      eFbo = { t, f, S: S1 };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, eFbo.f); gl.viewport(0, 0, S1, S1); gl.useProgram(progE1); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const L = locE1;
    const B = new Float32Array(80), G = new Float32Array(180), Sh = new Float32Array(120), SR = new Float32Array(40), M = new Float32Array(60), A = new Float32Array(20);
    const mix3 = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
    des.forEach((b, i) => {
      const nuc = i === des.nuc, k = nuc ? e : 0;
      const x = balls[i][0] * (1 - k), y = balls[i][1] * (1 - k), r = b.r + (1.08 - b.r) * k;
      B.set([x, y, r, b.blur * (1 - k) / 2 * E_GLASS.bs / E_PX], i * 4);
      b.g.forEach((c, j) => G.set(mix3(rgb01(c), flat, k), i * 9 + j * 3)); b.s.forEach((c, j) => Sh.set(mix3(rgb01(c), flat, k), i * 6 + j * 3));
      SR.set([b.sr[0] / 2 / E_PX, b.sr[1] / 2 / E_PX], i * 2); M.set(mix3(b.mean, flat, k), i * 3);
      A[i] = nuc ? 1 : 1 - e;
    });
    gl.uniform1fv(L.uAl, A); gl.uniform1f(L.uGl, 1 - e);
    gl.uniform2f(L.uRes, S1, S1); gl.uniform1f(L.uScale, (S / 2) / R); gl.uniform1i(L.uN, n);
    gl.uniform4fv(L.uB, B); gl.uniform3fv(L.uG, G); gl.uniform3fv(L.uS, Sh); gl.uniform2fv(L.uSR, SR); gl.uniform3fv(L.uM, M); gl.uniform1f(L.uBlur, GLASS.blur / 4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // pass 2: the glass, reading that picture, into the drawing (or its cell of the sheet)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    begin(progE, locE, S); const L2 = locE;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, eFbo.t); gl.uniform1i(L2.uTex, 0); gl.uniform1f(L2.uGl, 1 - e); gl.uniform4f(L2.uBl, 0, 0, 0, 0); gl.uniform2f(L2.uPan, 0, 0);
    gl.uniform2f(L2.uRes, S, S); gl.uniform1f(L2.uScale, (S / 2) / R);
    gl.uniform1f(L2.uRefr, GLASS.refraction * E_GLASS.k); gl.uniform1f(L2.uRP, E_GLASS.p); gl.uniform1f(L2.uDepth, GLASS.depth); gl.uniform1f(L2.uDisp, GLASS.dispersion);
    gl.uniform1f(L2.uLight, GLASS.light); gl.uniform1f(L2.uSplay, GLASS.splay); gl.uniform1f(L2.uAng, GLASS.lightAngle);
    gl.uniform1f(L2.uLine, Math.max(.004, 1.1 / R));
    return finish(S);
  }
  // how Figma's glass bends near the rim, fitted on the four E designs: the pull towards the middle reaches k (in
  // the sphere's radius, 1 = the middle itself) at the rim, rising as the power p across the depth
  const E_GLASS = { k: .8, p: 4, bs: 1 };
  // the share of the drawing's size the circles' picture is worked out at: all of it for a still prism, less for the
  // ones drawn again at every step while they move (the glass softens it anyway)
  let eQ = 1;
  function buildGL(cols, balls, S, style = 'a') {
    if (!glInit()) return null;
    begin(prog, loc, S);
    const R = style === 'b' ? S / 2 * B_SPHERE : S / 2 - 3 * S / SIZE;
    gl.uniform2f(loc.uRes, S, S); gl.uniform1f(loc.uScale, (S / 2) / R); gl.uniform1f(loc.uStyle, style === 'b' ? 1 : 0); gl.uniform3fv(loc.uWarm, new Float32Array(rgb01(WARM))); gl.uniform1i(loc.uN, balls.length);
    const B = new Float32Array(36 * 4); balls.forEach((b, i) => B.set(b, i * 4)); gl.uniform4fv(loc.uB, B);
    const C = []; for (const col of cols) for (const st of [1, 0, -1, -2]) C.push(...rgb01(shade(col, st))); gl.uniform3fv(loc.uC, new Float32Array(C));
    gl.uniform1f(loc.uRefr, GLASS.refraction); gl.uniform1f(loc.uDepth, GLASS.depth); gl.uniform1f(loc.uDisp, GLASS.dispersion);
    gl.uniform1f(loc.uLight, GLASS.light); gl.uniform1f(loc.uSplay, GLASS.splay); gl.uniform1f(loc.uBlur, GLASS.blur); gl.uniform1f(loc.uAng, GLASS.lightAngle);
    gl.uniform1f(loc.uLine, Math.max(.004, 1.1 / R));
    return finish(S);
  }
  // ---- without WebGL: the glass approximated on a 2D canvas
  function build2D(cols, balls, S) {
    const c = S / 2, R = S / 2 - 3 * S / SIZE;
    const bub = canvas(S), bx = bub.getContext('2d');
    for (const [x0, y0, rr, w] of balls) {
      const x = c + x0 * R, y = c + y0 * R, rad = rr * R, col = cols[Math.min(3, w % 10)] || cols[0];
      const g = bx.createRadialGradient(x - rad * .32, y - rad * .38, rad * .05, x, y, rad);
      g.addColorStop(0, shade(col, 1)); g.addColorStop(.5, col); g.addColorStop(.92, shade(col, -1)); g.addColorStop(1, shade(col, -2));
      bx.fillStyle = g; bx.beginPath(); bx.arc(x, y, rad, 0, Math.PI * 2); bx.fill();
    }
    const out = canvas(S), o = out.getContext('2d');
    o.save(); o.beginPath(); o.arc(c, c, R, 0, Math.PI * 2); o.clip();
    o.fillStyle = 'rgba(255,255,255,.03)'; o.fillRect(0, 0, S, S);
    o.drawImage(blurred(bub, 9), 0, 0);
    const sharp = canvas(S), sx = sharp.getContext('2d'); sx.drawImage(bub, 0, 0);
    const fade = sx.createLinearGradient(0, c - R, 0, c + R); fade.addColorStop(0, '#000'); fade.addColorStop(.5, '#000'); fade.addColorStop(.86, 'rgba(0,0,0,0)');
    sx.globalCompositeOperation = 'destination-in'; sx.fillStyle = fade; sx.fillRect(0, 0, S, S);
    o.drawImage(sharp, 0, 0);
    const rim = canvas(S), rx = rim.getContext('2d'), mag = 1.22;
    rx.drawImage(blurred(bub, 4), c - c * mag, c - c * mag, S * mag, S * mag);
    rx.globalCompositeOperation = 'destination-in';
    const ring = rx.createRadialGradient(c, c, R * .72, c, c, R); ring.addColorStop(0, 'rgba(0,0,0,0)'); ring.addColorStop(.55, 'rgba(0,0,0,.85)'); ring.addColorStop(1, '#000');
    rx.fillStyle = ring; rx.fillRect(0, 0, S, S);
    o.drawImage(rim, 0, 0);
    o.globalCompositeOperation = 'lighter';
    const u = S / SIZE;
    for (const [col, dx, dy] of [['rgba(255,70,40,.32)', -1.6, -1.2], ['rgba(40,140,255,.32)', 1.6, 1.2]]) { o.strokeStyle = col; o.lineWidth = 3 * u; o.beginPath(); o.arc(c + dx * u, c + dy * u, R - 2.5 * u, 0, Math.PI * 2); o.stroke(); }
    o.globalCompositeOperation = 'source-over';
    const hl = o.createRadialGradient(c - R * .45, c - R * .5, 0, c - R * .45, c - R * .5, R * .6); hl.addColorStop(0, 'rgba(255,255,255,.16)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = hl; o.fillRect(0, 0, S, S);
    o.restore();
    o.strokeStyle = 'rgba(218,218,218,.85)'; o.lineWidth = 1.2 * u; o.beginPath(); o.arc(c, c, R, 0, Math.PI * 2); o.stroke();
    return out;
  }
  // Caracteres: a sphere of characters (Greek letters and 0 / 1, in ABC Areal Mono; the Greek ones, which it hasn't,
  // in the monospace after it) laid along its parallels (glyphRows of them), turning; the ones in front bigger and
  // bigger, the ones towards the rim narrowed as the sphere turns them away, the back half hidden. Its nucleus is a
  // disc of the colour, under them: g 1 fills the sphere (the flat dot), and zooming in it shrinks away.
  // Drawn cheaply, as it is drawn again at every step while it turns: where each character sits on the sphere is worked
  // out once (GLYPH_LAYOUT); each character of a colour is drawn once, big, on a sheet (glyphSheet), and then only
  // stamped, scaled, where it goes; and a turning sphere is drawn again on the same canvas (gPool), not a new one.
  const GLYPHS = ['θ', 'λ', 'σ', 'μ', 'π', 'Δ', 'ε', 'φ', 'γ', '0', '1', '0', '1', '0', '1'], UNIQUE = [...new Set(GLYPHS)];
  const GLYPH_FONT = '"ABC Areal Mono", "JetBrains Mono", ui-monospace, monospace';
  // how far round the back the characters go: a little past the rim (the back half not all hidden: the rings wrap a
  // little round the edge), never the whole of it
  const BACK = -.4;
  let glyphRows = 15, glyphTrans = 'core', glyphSize = 1; // (glyphSize: the characters' size; smaller, more of them on each line)
  const glyphLayouts = new Map(), glyphSheets = new Map(), gPool = new Map();
  function glyphLayout(rows, seed, variant) {
    const k = rows + '|' + glyphSize + '|' + seed + '|' + variant; let L = glyphLayouts.get(k); if (L) return L;
    if (glyphLayouts.size > 200) glyphLayouts.clear();
    L = [];
    for (let i = 0; i < rows; i++) {
      const lat = -Math.PI / 2 + (i + .5) / rows * Math.PI, cl = Math.cos(lat), n = Math.max(3, Math.round(cl * rows * 2 / glyphSize));
      for (let j = 0; j < n; j++) {
        let h = Math.imul(i * 374761393 + j * 668265263 + seed * 1442695041 + variant * 974634, 2246822519); h = Math.imul(h ^ h >>> 13, 3266489917); h = (h ^ h >>> 16) >>> 0;
        L.push(cl, Math.sin(lat), (j + (i % 2) * .5) / n * 6.283, UNIQUE.indexOf(GLYPHS[h % GLYPHS.length]));
      }
    }
    glyphLayouts.set(k, L = new Float32Array(L)); return L;
  }
  // the characters of a colour, each in a square cell of a sheet, at a size (px) at least as big as any stamped from it
  function glyphSheet(m, px) {
    const P = Math.max(8, Math.ceil(px / 8) * 8), k = m + '|' + P; let G = glyphSheets.get(k); if (G) return G;
    if (glyphSheets.size > 60) glyphSheets.clear();
    const cellW = Math.ceil(P * 1.2), c = canvas(cellW * UNIQUE.length, cellW), x = c.getContext('2d');
    x.fillStyle = m; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${P}px ${GLYPH_FONT}`;
    UNIQUE.forEach((ch, i) => x.fillText(ch, i * cellW + cellW / 2, cellW / 2));
    glyphSheets.set(k, G = { c, cellW, P }); return G;
  }
  function buildGlyphs(m, variant, t, move, S, g, seed, target) {
    const out = target && target.width === S ? target : canvas(S), x = out.getContext('2d'), R = S / 2 - 3 * S / SIZE, c = S / 2, rr = rng(variant * 733 + seed * 977 + 11);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, S, S);
    const w = .45 * (move > 0 ? .35 + move : 0), tilt = .22 + rr() * .3, spin = rr() * 6.283 + t * (w > 0 ? lf(w) : 0), ct = Math.cos(tilt), st = Math.sin(tilt); // (in a loop, lf: whole turns over it)
    const e = g * g * (3 - 2 * g), rows = glyphRows, L = glyphLayout(rows, seed, variant), big = R * 2.3 / rows * glyphSize;
    const fadeG = glyphTrans === 'core' ? 1 - e : 1; // (only the growing disc makes the characters fade; the others cover them)
    if (e < 1) {
      const G = glyphSheet(m, big), cw = G.cellW, items = [];
      for (let q = 0; q < L.length; q += 4) {
        const cl = L[q], Y = L[q + 1], th = spin + L[q + 2], X = cl * Math.cos(th), Z = cl * Math.sin(th);
        const Y2 = Y * ct - Z * st, Z2 = Y * st + Z * ct; if (Z2 < BACK) continue;
        items.push([Z2, X, Y2, L[q + 3]]);
      }
      items.sort((a, b) => a[0] - b[0]);
      for (const [Z, X, Y, gi] of items) {
        const k = (.45 + .55 * Math.max(0, Z)) * big / G.P, w = cw * k, sx = Math.max(.25, Math.sqrt(Math.max(0, 1 - X * X)));
        // as bright as the next, all of them, but the ones coming round the back (or going) fade in over the last stretch
        // before the cut instead of popping in: no flicker of small characters at the edge
        const u = Math.min(1, Math.max(0, (Z - BACK) / .3));
        x.globalAlpha = fadeG * u * u * (3 - 2 * u);
        x.drawImage(G.c, gi * cw, 0, cw, cw, c + X * R * .93 - w * sx / 2, c + Y * R * .93 - w / 2, w * sx, w);
      }
    }
    // the full sphere of the colour coming over the characters, as the particle goes back to its flat dot (e 1):
    //  'core'  a disc in the middle growing to the whole sphere (and the characters fading)
    //  'fade'  the whole sphere at once, more and more opaque (the characters stay under it)
    //  'blur'  growing from nothing to the whole sphere, from transparent and out of focus to opaque and sharp
    if (e > 0) {
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = m;
      if (glyphTrans === 'fade') { x.globalAlpha = e; x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.fill(); }
      else if (glyphTrans === 'blur') {
        const r = R * e, soft = (1 - e) * R * .45; x.globalAlpha = e;
        if (soft < .5) { x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.fill(); }
        else {
          // out of focus: the disc's edge spread over soft on each side (its blur), never past the sphere
          const n = parseInt(m.slice(1), 16), rgb = `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`, r0 = Math.max(0, r - soft), r1 = Math.min(R, r + soft);
          const gr = x.createRadialGradient(c, c, r0, c, c, r1); gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(1, `rgba(${rgb},0)`);
          x.fillStyle = gr; x.beginPath(); x.arc(c, c, r1, 0, Math.PI * 2); x.fill();
        }
      } else { x.globalAlpha = 1; x.beginPath(); x.arc(c, c, R * e, 0, Math.PI * 2); x.fill(); }
    }
    return out;
  }
  // once the font is in, the characters are drawn again with it (onFont: the page draws again)
  if (document.fonts) document.fonts.load(`48px ${GLYPH_FONT}`).then(() => { glyphSheets.clear(); for (const k of [...cache.keys()]) if (k.startsWith('g|')) cache.delete(k); window.PrismSprite?.onFont?.(); }).catch(() => {});
  // Imágenes: each particle a photo (particles/: the brand's pictures), cut to the particle's circle, filling it (the
  // middle of the picture, as much as fits); inside the orbs' glass (buildPhotoE); the change to the flat dot behind the glass (see buildPhotoE). Which photo: by the
  // particle's variant. Until they are in, the particle stays its flat colour.
  const PHOTOS = [], photosReady = [];
  function loadPhotos(base) {
    if (PHOTOS.length) return;
    for (let i = 1; i <= 7; i++) { const im = new Image(); im.src = base + 'foto-' + i + '.jpg'; PHOTOS.push(im); photosReady.push(im.decode().then(() => true, () => false)); }
    Promise.all(photosReady).then(() => { for (const k of [...cache.keys()]) if (k.startsWith('i|')) cache.delete(k); pLive = new Map(); window.PrismSprite?.onFont?.(); });
  }
  // Imágenes, as the orbs: the photo cut to the circle where the orbs' circles are (the picture the glass reads,
  // uploaded once for each photo and size, pTex), and the same glass over it (FS_E2). The change to the flat dot is
  // Caracteres's Desenfoque, but behind the glass: a disc of the particle's colour grows from the middle, blurred and
  // clearing as it lands (the same curve), and the glass bends it, mirrors it near the rim and splits its colours,
  // while the glass itself fades. g 1: the flat dot.
  const pTexs = new Map();
  function photoTex(m, variant, S) {
    const k = 'w|' + variant + '|' + S + '|' + (PHOTOS[variant % Math.max(1, PHOTOS.length)]?.naturalWidth ? 'p' : m);
    let t = pTexs.get(k); if (t) return t;
    if (pTexs.size > 80) { for (const v of pTexs.values()) gl.deleteTexture(v); pTexs.clear(); }
    t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    // (as the first pass of the orbs leaves its picture: bottom row first, colours premultiplied)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildPhoto(m, variant, S, true));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    pTexs.set(k, t); return t;
  }
  // Moving (Movimiento, Velocidad): the orb seems to turn, a little: the photo sways behind the glass, round and back,
  // on two slow sines of its own (each photo at its own pace), as far as about a tenth of the radius at the default
  // Movimiento; the glass, its light and rim stay, so it reads as a sphere turning, not as a picture sliding.
  function photoPan(variant, t, move) {
    if (!(move > 0)) return [0, 0];
    const r = rng(variant * 7177 + 31), ph = [r() * 6.283, r() * 6.283], A = .26 * move;
    return [Math.sin(t * lf(.42) + ph[0]) * A, Math.sin(t * lf(.29) + ph[1]) * A * .35];
  }
  function buildPhotoE(m, variant, S, g, t = 0, move = 0) {
    const e = g * g * (3 - 2 * g), R = S / 2 - 3 * S / SIZE, tex = photoTex(m, variant, S);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    begin(progE, locE, S); const L2 = locE;
    // the glass stays nearly whole until the colour has risen over it all (so it bends it all the way), then goes
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L2.uTex, 0); gl.uniform1f(L2.uGl, 1 - e ** 4);
    // the colour's top edge, on the stretch's curve: from about 0.72 below the middle (as low as the glass shows: near
    // its rim it shows what lies further in) to past the top of the rim (all of it covered once the glass has gone)
    // (-0.74 by 90 %: past what the glass shows while it is there; the last stretch, as it goes, to past the top)
    gl.uniform4f(L2.uBl, .72 - 1.5 * e - .26 * e ** 8, 0, 1, g > 0 ? 1 : 0);
    gl.uniform3fv(L2.uBC, new Float32Array(rgb01(m))); { const [px, py] = photoPan(variant, t, move); gl.uniform2f(L2.uPan, px, py); }
    gl.uniform2f(L2.uRes, S, S); gl.uniform1f(L2.uScale, (S / 2) / R);
    gl.uniform1f(L2.uRefr, GLASS.refraction * E_GLASS.k); gl.uniform1f(L2.uRP, E_GLASS.p); gl.uniform1f(L2.uDepth, GLASS.depth); gl.uniform1f(L2.uDisp, GLASS.dispersion);
    gl.uniform1f(L2.uLight, GLASS.light); gl.uniform1f(L2.uSplay, GLASS.splay); gl.uniform1f(L2.uAng, GLASS.lightAngle);
    gl.uniform1f(L2.uLine, Math.max(.004, 1.1 / R));
    return finish(S);
  }
  // (whole: the photo over the whole square and a little larger than the circle, for the glass to read: it slides
  // behind it as the orb turns, and must not run out at the edge)
  function buildPhoto(m, variant, S, whole = false) {
    const out = canvas(S), x = out.getContext('2d'), R = S / 2 - 3 * S / SIZE, c = S / 2, im = PHOTOS[variant % Math.max(1, PHOTOS.length)], over = whole ? 1.22 : 1;
    if (!whole) { x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.clip(); }
    if (im && im.complete && im.naturalWidth) {
      const k = Math.max(2 * R / im.naturalWidth, 2 * R / im.naturalHeight) * over, w = im.naturalWidth * k, h = im.naturalHeight * k;
      x.imageSmoothingQuality = 'high'; x.drawImage(im, c - w / 2, c - h / 2, w, h);
    } else { x.fillStyle = m; x.fillRect(0, 0, S, S); }
    return out;
  }
  // ---------- Option A–D: many dots that become one (Figma, "Exploration R5": 6235:9619 A, 6235:9749 B, 6247:10916 C,
  // 6251:11410 D, each a "Zoom Out" animation). Up close, a cluster of circles; going away, they gather into one disc
  // of the particle's colour, its flat dot. The change follows each animation as it is in Figma: its layers, their
  // start, their sizes and places (in the design's pixels, from the middle of the cluster), but not its curves,
  // with g (0 the cluster … 1 the flat dot) for its time. Drawn on a 2D canvas, every frame while part way (as the
  // other changes: no steps).
  const win = (u, a, b) => Math.min(1, Math.max(0, (u - a) / (b - a)));
  // the cluster of A, B and C: a grid 58.5 apart, the circles smaller away from the middle ([x, y, diameter, ring]:
  // ring 0 the four next to the middle, 1 the eight beyond, 2 the eight outermost)
  const GRID = [];
  for (const [x, y] of [[-58.5, 0], [58.5, 0], [0, -58], [0, 59]]) GRID.push([x, y, 47.5, 0]);
  for (const [x, y] of [[0, -117], [0, 118], [-117.5, 0], [117.5, 0], [-58.5, -58.5], [58.5, -58.5], [-58.5, 58.5], [58.5, 58.5]]) GRID.push([x, y, 35.5, 1]);
  for (const [x, y] of [[-58.5, -117.5], [58.5, -117.5], [-117.5, -58.5], [-117.5, 58.5], [-58.5, 117.5], [58.5, 117.5], [117.5, -58.5], [117.5, 58.5]]) GRID.push([x, y, 23, 2]);
  // Option C's cluster (Figma 6247:10916): [x, y, diameter] from the middle
  const CLUSTER_C = [[-62, 0, 54], [62, 0, 54], [0, -62, 54], [0, 62, 54], [-108, 0, 38], [108, 0, 38], [0, -108, 38], [0, 108, 38],
    [-58.5, -58.5, 35], [58.5, -58.5, 35], [-58.5, 58.5, 35], [58.5, 58.5, 35],
    [-58.5, -95.5, 23], [58.5, -95.5, 23], [-95.5, -58.5, 23], [-95.5, 58.5, 23], [-58.5, 95.5, 23], [58.5, 95.5, 23], [96.5, -58.5, 23], [96.5, 58.5, 23]];
  // Option E: a quadtree over the disc of radius r (its square, 2r across). Level n: 2^n × 2^n cells; each cell's dot
  // has the area of the part of the disc inside it (so level 0 is the disc itself), a little smaller the finer the grid
  // (they would touch). Part way (sub between n and n + 1), each dot of level n splits into its four quarters, which
  // leave its place for their own, sizes on a straight line: the same as Halftone's wheel.
  // Its settings (Pixel's panel): levels, how many halvings up close (4: up to 16 × 16); rot, the grid's turn in
  // degrees; gap, the room between neighbours (a share of each dot, at the finest grid; none at the disc); size, the
  // dots larger or smaller than their share of the disc (1: as much area as their part of it).
  let optSub = { levels: 4, rot: 45, gap: .12, size: 1 };
  const subCache = new Map();
  function subLevel(r, n) {
    const key = r + '|' + n; let L = subCache.get(key); if (L) return L;
    const m = 2 ** n, C = 2 * r / m, q = 12, out = new Float64Array(m * m * 3);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
      const x0 = -r + i * C, y0 = -r + j * C; let inside = 0;
      for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { const x = x0 + (a + .5) * C / q, y = y0 + (b + .5) * C / q; if (x * x + y * y <= r * r) inside++; }
      const o = (i * m + j) * 3; out[o] = x0 + C / 2; out[o + 1] = y0 + C / 2; out[o + 2] = 2 * Math.sqrt(inside / (q * q) * C * C / Math.PI);
    }
    subCache.set(key, out); return out;
  }
  // the grid of B and C: the finest level of A's quadtree, turned, each dot a little larger or smaller than its share
  // ([x, y, diameter, distance from the middle]), built once for each setting
  function gridBase(r) {
    const key = [r, optSub.levels, optSub.rot, optSub.gap, optSub.size].join('|');
    if (gridBase.key !== key) {
      const top = Math.max(1, optSub.levels), L = subLevel(r, top), m = 2 ** top, th = optSub.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), f = (1 - optSub.gap) * optSub.size;
      gridBase.base = [];
      for (let q = 0, i = 0; q < m * m * 3; q += 3, i++) {
        // (each a little larger or smaller than its share, its own way)
        const d = L[q + 2] * f * (.88 + .24 * hashU(i, 17)); if (d < .5) continue;
        const x = L[q] * cs - L[q + 1] * sn, y = L[q] * sn + L[q + 1] * cs;
        gridBase.base.push([x, y, d, Math.hypot(x, y)]);
      }
      gridBase.key = key; gridBase.cell = 2 * r / m;
    }
    return gridBase;
  }
  function gathered(r, u) {
    gathered.base = gridBase(r).base; gathered.cell = gridBase.cell;
    // The core's edge runs out from the middle at one pace (r·u; a little past r at the end, so the last ones are in by
    // then). The dots it nears (within reach, a few cells) lean toward it, the nearer the more, and swell a little: drawn
    // with the core as goo, so a neck grows between them and it, and they flow in. The rest wait where they are.
    // (it all comes in over the first tenth: at 0 the grid as it is set, nothing leaning yet; the goo goes over the last
    // tenth, the disc's edge clean at the end)
    const core = (r + gathered.cell) * u, reach = 3 * gathered.cell, dots = [], on = Math.min(1, u / .1), off = Math.min(1, (1 - u) / .1);
    for (const [x, y, d, rho] of gathered.base) {
      const near = Math.min(1, Math.max(0, (core + reach - rho) / reach)) * on, e = near * near;
      const to = rho - Math.max(0, rho - core) * .55 * e, k = rho > 0 ? to / rho : 0, dd = d * (1 + .35 * e);
      if (u >= 1 || to + dd * .2 <= core) continue; // (mostly in the core: gone into it, the goo's neck covers the rest; all of them at the end)
      dots.push([x * k, y * k, dd, near > 0]);
    }
    return { dots, mid: 2 * Math.min(r, core), flat: 0, goo: .3 * gathered.cell * on * off, gooOnly: true };
  }
  // G (shown as "Option C"): a metaball. A small dot in the middle (in the room between the four nearest) grows by
  // taking the others in, the nearest first, the outermost at the very end: each leaves its place at its turn and is
  // drawn into it, faster and faster, as a drop into a larger one; the core grows by what it has taken (its area is the
  // seed's plus theirs, scaled so that all of them make the whole disc). Every dot is a field
  // (½·e^(−(distance − its radius)/w), so alone it is exactly its circle) and the drawing is where the fields add up
  // past ½: a dot on its way and the core, or two on their way side by side, grow a neck between them and run into
  // each other. The ones still waiting are drawn as their own circles only (no field: they stay apart and crisp).
  // w is the same for every dot, in the design's pixels: the edge is as sharp for a small dot as for the core.
  const sstep = t => (t = Math.min(1, Math.max(0, t))) * t * (3 - 2 * t);
  const META_GO = .78, META_T = .22; // (when the outermost leaves; how long a dot takes to go in)
  // C's own grid: the same cell as A's finest level, but centred on the middle (a dot on it), so it is the same under
  // every quarter turn and mirror. Each dot as large as the part of the disc its cell holds; its own size a little
  // larger or smaller by a hash of its place up to symmetry (|i|, |j| in either order), so the jitter is symmetric too.
  // The middle dot is the seed: the four next to it are left out, so it has room to be larger than any other (at least
  // 1.25 times the largest, even where that means touching the next ones).
  function metaBase(r) {
    const key = [r, optSub.levels, optSub.rot, optSub.gap, optSub.size].join('|');
    if (metaBase.key === key) return metaBase;
    const cell = 2 * r / 2 ** Math.max(1, optSub.levels), n = Math.ceil(r / cell), f = (1 - optSub.gap) * optSub.size, q = 12;
    const th = optSub.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), base = [];
    let big = 0, diag = 0;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      if (Math.abs(i) + Math.abs(j) <= 1) continue; // (the middle and the four next to it)
      let inside = 0;
      for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { const x = (i - .5 + (a + .5) / q) * cell, y = (j - .5 + (b + .5) / q) * cell; if (x * x + y * y <= r * r) inside++; }
      const A = Math.abs(i), B = Math.abs(j), d = 2 * Math.sqrt(inside / (q * q) * cell * cell / Math.PI) * f * (.88 + .24 * hashU(Math.min(A, B), Math.max(A, B) + 17));
      if (d < .5) continue;
      const x = i * cell * cs - j * cell * sn, y = i * cell * sn + j * cell * cs;
      base.push([x, y, d, Math.hypot(x, y)]); big = Math.max(big, d / 2); if (A === 1 && B === 1) diag = d / 2;
    }
    metaBase.base = base; metaBase.cell = cell; metaBase.key = key;
    metaBase.seed = Math.max(Math.SQRT2 * cell - diag - optSub.gap * cell, 1.25 * big);
    metaBase.top = Math.max(1e-9, ...base.map(t => t[3])); metaBase.area = base.reduce((t, b) => t + b[2] * b[2] / 4, 0);
    return metaBase;
  }
  function metaballs(r, u) {
    const { base, cell, seed, top, area } = metaBase(r), w = .35 * cell, balls = [];
    let took = 0;
    const go = base.map(([, , d, rho]) => { const t = (u - META_GO * rho / top) / META_T, tau = Math.min(1, Math.max(0, t)); took += d * d / 4 * sstep(tau); return tau; });
    // (the core's area: the seed's and what it has taken, scaled so that all of them make the whole disc; never smaller
    // than the seed)
    const rc = Math.sqrt(seed * seed + Math.max(0, r * r - seed * seed) * Math.min(1, took / area));
    base.forEach(([x, y, d, rho], i) => {
      const tau = go[i];
      if (tau <= 0) { balls.push([x, y, d, 0, i]); return; } // (waiting where it is)
      if (tau >= 1) return; // (in)
      // (drawn in, faster and faster, to well inside the core; it shrinks as it goes under the core's edge)
      const to = rho + (.4 * rc - rho) * tau * tau, k = rho > 0 ? to / rho : 0, ri = d / 2;
      const p = Math.max(sstep((rc - to) / (ri + 2 * w)), sstep((tau - .8) / .2));
      if (p >= 1) return;
      balls.push([x * k, y * k, d * (1 - p), sstep(tau / .3) * (1 - p), i]);
    });
    return { meta: true, core: Math.min(r, rc), w, balls, dots: [], mid: 0, flat: 0 };
  }
  // H (shown as "Option D"): the particle as Halftone draws it, and its wheel's animation (halftone/index.html,
  // screen()): a screen of dots at an angle over the disc, each as large as its tone by area (Punto mínimo .06 …
  // máximo .95 of its cell, tone through Contraste 1.15; none on the clean paper, under 2 %), the disc read softened by
  // Suavizado (a gaussian of .3 of the cell: its edge 0.5·erfc), Grano (±22 %·0.7) and Desorden (8 % of the cell), all
  // Halftone's defaults, the grain and place by grid index only. Going away, every four gather into one, out of their
  // places to its own, sizes on a straight line, level by level (sub = Subdivisiones · (1 − u)), until one dot is the
  // whole disc (the cell of the top level centred on the middle, as large as the disc at Punto máximo: no grain on it,
  // it is the flat dot). Giro de la grilla is the screen's angle.
  const erfcS = x => x >= 0 ? erfc(x) : 2 - erfc(-x); // (erfc below is for x ≥ 0)
  const HT = { dotMin: .06, dotMax: .95, contrast: 1.15, bright: 0, smooth: .5, grain: .22, jitter: .08, k: 7 };
  const htHash = (i, j, k) => { let h = Math.imul(i * 374761393 + j * 668265263 + k * 1442695041 + 974634, 2246822519); h = Math.imul(h ^ h >>> 13, 3266489917); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  function halftoned(r, sub) {
    const top = Math.max(1, optSub.levels); sub = Math.max(0, Math.min(top, sub));
    const n = Math.min(top - 1, Math.floor(sub + 1e-9)), fr = sub - n, C0 = 2 * r / HT.dotMax;
    // a dot of level L (cell C0 / 2^L) at grid index (i, j) (level 0: the one cell, on the middle; deeper: cells at
    // (i + ½) of a cell from it, so a cell's four quarters are the cells of the next level): [u, v, diameter]
    const dot = (L, i, j) => {
      if (L === 0) return [0, 0, 2 * r];
      const c = C0 / 2 ** L; let u = (i + .5) * c, v = (j + .5) * c;
      const sg = HT.smooth * c * .6, rho = Math.hypot(u, v), raw = sg > 1e-6 ? .5 * erfcS((rho - r) / (sg * Math.SQRT2)) : rho <= r ? 1 : 0;
      const t = Math.min(1, Math.max(0, (Math.min(1, Math.max(0, raw)) - .5) * HT.contrast + .5 + HT.bright));
      let s = t < .02 ? 0 : HT.dotMin + (HT.dotMax - HT.dotMin) * Math.sqrt(t);
      s *= 1 + HT.grain * (htHash(i, j, HT.k) - .5) * 1.4;
      u += (htHash(i, j, HT.k + 11) - .5) * HT.jitter * c; v += (htHash(i, j, HT.k + 23) - .5) * HT.jitter * c;
      return [u, v, Math.max(0, s * c)];
    };
    const th = optSub.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), dots = [];
    const put = (u, v, d) => { if (d >= .5) dots.push([u * cs - v * sn, u * sn + v * cs, d]); };
    // the cells of level n (level 0: the one; deeper: -m/2 … m/2 − 1 each way)
    const m = 2 ** n, lo = n ? -m / 2 : 0, hi = n ? m / 2 : 1;
    for (let i = lo; i < hi; i++) for (let j = lo; j < hi; j++) {
      const P = dot(n, i, j);
      if (fr < 1e-4) { put(...P); continue; }
      // the four quarters, out of the dot's place to their own (straight, as the wheel)
      for (const a of [0, 1]) for (const b of [0, 1]) {
        const Q = n ? dot(n + 1, 2 * i + a, 2 * j + b) : dot(1, a - 1, b - 1);
        put(P[0] + (Q[0] - P[0]) * fr, P[1] + (Q[1] - P[1]) * fr, P[2] + (Q[2] - P[2]) * fr);
      }
    }
    return dots;
  }
  // L (shown as "Option E"): Halftone's own dot, as its Lupa draws each one (PrismSprite.halftone): the disc as the
  // screen, as deep as five halvings (32 cells across), with Halftone's defaults (dark and dense, its holes between the
  // dots), turned by Giro de la grilla. Its time is set by the page from the particle's size on screen, so the cells
  // stay about 3 px there, as in Halftone's loupe: zooming in, the dots split level by level; out, they gather.
  const HT_DEEP = 5;
  function deepHT(u) {
    const o = optSub; optSub = { ...o, levels: HT_DEEP };
    try { const sub = HT_DEEP * (1 - u); return { dots: sub <= 0 ? [[0, 0, 272]] : halftoned(136, sub), mid: 0, flat: 0 }; } finally { optSub = o; }
  }
  function subdivided(r, sub) {
    const top = Math.max(1, optSub.levels); sub = Math.max(0, Math.min(top, sub));
    const n = Math.min(top - 1, Math.floor(sub)), fr = sub - n, P = subLevel(r, n), Q = subLevel(r, n + 1), m = 2 ** n, raw = [];
    // (the room between neighbours and the dots' size come in over the first halving: the disc itself stays whole)
    const w = Math.min(1, sub), gap = (1 - optSub.gap * w) * (1 + (optSub.size - 1) * w), dots = raw;
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
      const o = (i * m + j) * 3;
      if (fr === 0) { if (P[o + 2] * gap >= .5) dots.push([P[o], P[o + 1], P[o + 2] * gap]); continue; } // (whole: the level's own dot)
      for (const a of [0, 1]) for (const b of [0, 1]) {
        const c = ((2 * i + a) * 2 * m + 2 * j + b) * 3;
        const d = P[o + 2] + (Q[c + 2] - P[o + 2]) * fr;
        if (d * gap < .5) continue;
        dots.push([P[o] + (Q[c] - P[o]) * fr, P[o + 1] + (Q[c + 1] - P[o + 1]) * fr, d * gap]);
      }
    }
    // (the grid turned round the middle: the disc is the same any way round, so only the places turn)
    const th = optSub.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
    if (th) for (const q of dots) { const x = q[0], y = q[1]; q[0] = x * cs - y * sn; q[1] = x * sn + y * cs; }
    return dots;
  }
  const ORBIT = [[-88, 0, 64], [0, -88, 64], [88, 0, 64], [0, 88, 64], [-60, -60, 40], [-60, 60, 40], [60, -60, 40], [60, 60, 40]];
  // each option: the radius of its one disc at the end (the particle's own), and where everything is at time u (0–1,
  // the stretch of the Figma timeline where it changes): [[x, y, diameter], …] glossy, then the middle one's diameter,
  // and how much of the flat colour is over it
  // (no curves of their own: within an option everything runs straight, in the order and at the shares of its time that
  // Figma gives each layer; the curve is the timeline's, on its Reveal keys, or the zoom)
  // Option E (Figma 6434:3378, "Zoom Out"): a cluster round a large middle dot. [x, y, diameter, start] from the
  // middle (the frame's centre dot is 2 px above it, so all is shifted that much): the four of 52 next to the middle
  // leave first, the four of 42 on the axes and the four of 47 on the diagonals at a tenth of the way, the eight small
  // ones of 23 at a fifth; each goes straight into the middle, shrinking to 14 % of itself, all arriving at the end,
  // while the middle grows from 68 to 272 (the flat dot). Linear inside, as A–D (the pace is the zoom's).
  const CLUSTER_E = [[-58, 2, 52, 0], [59, 2, 52, 0], [0, -61, 52, 0], [0, 61, 52, 0],
    [0, -118, 42, .1], [-117, 0, 42, .1], [0, 117, 42, .1], [118, 0, 42, .1],
    [-58.5, -58.5, 47, .1], [58.5, -58.5, 47, .1], [-58.5, 58.5, 47, .1], [58.5, 58.5, 47, .1],
    [-58.5, -117.5, 23, .2], [58.5, -117.5, 23, .2], [-117.5, -58.5, 23, .2], [-117.5, 58.5, 23, .2],
    [-58.5, 117.5, 23, .2], [58.5, 117.5, 23, .2], [117.5, -58.5, 23, .2], [117.5, 58.5, 23, .2]];
  // Redondear (optSub.round): the same motion as one metaball. Every dot and the middle carry a field (as Option C's,
  // drawMeta) that comes in gradually over the first stretch (none at the start: the circles as in Figma), so the
  // edges between them round into necks, the dots run into the middle as drops and it all closes into one dot, with
  // no step anywhere.
  function clusterE(u) {
    const mid = 68 + 204 * u, dots = [], balls = [];
    CLUSTER_E.forEach(([x, y, d, s], i) => {
      const t = Math.min(1, Math.max(0, (u - s) / (1 - s))), k = 1 - t;
      const D = d * (1 - .86 * t); dots.push([x * k, y * k, D]);
      // (rounded: a drop the middle has reached melts into it, shrinking from the moment its centre is inside, so no
      // bumps stay standing on the middle's edge)
      const p = sstep((mid / 2 - Math.hypot(x, y) * k) / (D / 2 + 18));
      if (p < 1) balls.push([x * k, y * k, D * (1 - p), sstep(u / .3) * (1 - p), i]);
    });
    if (optSub.round) return { meta: true, core: mid / 2, w: 9, balls, dots: [], mid: 0, flat: 0 };
    return { dots, mid, flat: 0 };
  }
  // J (shown as "Option C"): a radial halftone, as in the reference the user sent (a grid of dots, the largest in the
  // middle and smaller outwards, in a round patch). Going away the dots go one by one: none moves, each scales from
  // 100 % to 0 on a smooth curve (smoothstep) in its own turn, the outermost first and inwards round each ring (by
  // distance, then by angle: a sweep), each turn a little after the one before and overlapping it; zooming in, the
  // same backwards (each grows from 0 to 100 %). Meanwhile the middle one scales up, slowly at first, to the whole
  // disc. The grid is 13 dots a side over a patch a quarter wider than the disc, turned by Giro de la grilla.
  const RADIAL_N = 6, RADIAL_R = 170, RADIAL_END = .85, RADIAL_W = .08;
  let radialBase = null;
  function radialDots() {
    if (radialBase) return radialBase;
    const c = 2 * RADIAL_R / (2 * RADIAL_N + 1), L = [];
    for (let j = -RADIAL_N; j <= RADIAL_N; j++) for (let i = -RADIAL_N; i <= RADIAL_N; i++) {
      if (!i && !j) continue;
      const x = i * c, y = j * c, rho = Math.hypot(x, y) / RADIAL_R; if (rho >= 1) continue;
      L.push({ x, y, d: c * .95 * Math.pow(1 - rho, .9), k: Math.round(rho * 1e4) - Math.atan2(y, x) / 10 });
    }
    L.sort((a, b) => b.k - a.k); // (the turn: outermost first; round a ring by angle)
    L.forEach((p, n) => { p.s = n / L.length * (RADIAL_END - RADIAL_W); });
    return radialBase = { L, m0: c * .95 };
  }
  function radialHT(u) {
    const { L, m0 } = radialDots(), a = (optSub.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), dots = [];
    for (const p of L) {
      const e = sstep((u - p.s) / RADIAL_W); if (e >= 1) continue;
      dots.push([p.x * ca - p.y * sa, p.x * sa + p.y * ca, p.d * (1 - e)]);
    }
    dots.push([0, 0, m0 + (272 - m0) * u * u * u]);
    return { dots, mid: 0, flat: 0 };
  }
  // K (shown as "Option D"): the particle as inks, as a CMYK halftone's rosette, but every ink a tone of the particle's
  // own colour, close to it (the colour, half a brand shade lighter, half and one darker: little contrast, at the user's
  // request). Up close, eight dots of one size: one in the middle and seven round it, a seventh of a turn apart (turned
  // by Giro de la grilla and 15° more, as the screens are), barely over each other and multiplied where they meet, as
  // inks on paper. (A ring of eight with no middle one overlapped so much it read as a dark flower with a hole.)
  // Going away they slide into the middle, grow to the whole disc and turn to the colour itself, and the multiplying
  // goes with them, early ((1 − u)³: with it going evenly, the ones piled up in the middle turned much darker half way
  // and light again after): at the end, the flat dot. (First four of their own sizes, one lighter and two darker shades.)
  const INK4 = [0, .5, -.5, -1, .5, -.5, -1, .5], INK4_R = 90, INK4_D = 91; // (each one's shade step; how far out from the middle, and their size, of 272)
  function inks4(u) {
    const a0 = ((optSub.rot || 0) + 15) * Math.PI / 180, n = INK4.length - 1, r = INK4_R * (1 - u), d = INK4_D + (272 - INK4_D) * u;
    return { inks: INK4.map((step, i) => { if (!i) return [0, 0, d, step]; const a = a0 + i * 2 * Math.PI / n; return [r * Math.cos(a), r * Math.sin(a), d, step]; }), mul: (1 - u) ** 3, u, dots: [], mid: 0, flat: 0 };
  }
  const OPTS = {
    // A: the others shrink where they are (to 0.15), the middle grows from 72 to 272 over them; the flat colour comes in
    // over the last 62.5 %
    oa: { end: 136, gloss: true, at: u => ({ dots: GRID.map(([x, y, d]) => [x, y, d * (1 - .85 * u)]), mid: 72 + 200 * u, flat: win(u, .375, 1) }) },
    // B: each goes to the middle as it shrinks (to 0.14), the ones nearest first (the next ring 10 % later, the outermost
    // 20 %); the middle grows from 68 to 272; the flat colour over the last 62.5 %
    ob: { end: 136, gloss: true, at: u => ({ dots: GRID.map(([x, y, d, ring]) => { const e = win(u, ring * .1, 1); return [x * (1 - e), y * (1 - e), d * (1 - .86 * e)]; }), mid: 68 + 204 * u, flat: win(u, .375, 1) }) },
    // C (Figma 6247:10916, redone): a tight cluster of 20 round the middle, every one going straight into it at once,
    // keeping its size, while the middle grows from 74 to 254 (in Figma all of it over the first half of the timeline)
    oc: { end: 127, gloss: false, at: u => ({ dots: CLUSTER_C.map(([x, y, d]) => [x * (1 - u), y * (1 - u), d]), mid: 74 + 180 * u, flat: 0 }) },
    // E: the particle subdivided, as in Halftone: up close a grid of small dots (four halvings of the disc's square: up
    // to 16 × 16), each as large as the part of the disc its cell holds (by area); going away, every four gather into
    // one, level by level, until one dot is the whole disc. No middle one.
    oe: { end: 136, gloss: false, at: u => ({ dots: subdivided(136, optSub.levels * (1 - u)), mid: 0, flat: 0 }) },
    // F (shown as "Option B"): the same grid flowing into the middle as a liquid. A core grows from the middle at one
    // even pace (its radius r·u) and takes the dots in, the inner ones first, the outermost at the very end; meanwhile
    // every dot swells and drifts toward the middle as fast as it swells (so its outer edge stays put: the outline
    // stays the disc's), and they run into each other and into the core as goo (blurred and cut back to a hard edge:
    // where two come close a neck grows between them). No levels, no steps: one motion from the grid to the disc.
    of: { end: 136, gloss: false, at: u => gathered(136, u) },
    og: { end: 136, gloss: false, at: u => metaballs(136, u) },
    oh: { end: 136, gloss: false, at: u => ({ dots: halftoned(136, optSub.levels * (1 - u)), mid: 0, flat: 0 }) },
    oi: { end: 136, gloss: false, at: u => clusterE(u) },
    oj: { end: 136, gloss: false, at: u => radialHT(u) },
    ok: { end: 136, gloss: false, at: u => inks4(u) },
    ol: { end: 136, gloss: false, at: u => deepHT(u) },
    // D: eight round the middle (four of 64, four of 40) go into it; the middle grows from 96 to 236; the flat colour
    // from 25 % to 75 %
    od: { end: 118, gloss: true, at: u => ({ dots: ORBIT.map(([x, y, d]) => [x * (1 - u), y * (1 - u), d]), mid: 96 + 140 * u, flat: win(u, .25, .75) }) },
  };
  const isOpt = st => st in OPTS;
  const OPT_PAD = 1.3; // (the cluster reaches a little past the one disc, and a ball out of focus further: drawn with that much room round it)
  // A glossy ball, as the brand's shading (Figma 6263:850, "Color": one ball per palette colour): a radial gradient of
  // three tones from a light spot above the middle (10 % left, 51 % up of its radius, out to 1.77 radii) and two inner
  // shadows with no offset, a dark one wide (blur 16 on a ball of 24) and a light one narrow (5.1 on 24), so in
  // proportion to each ball. The tones are the design's for each palette colour; another colour takes its shades.
  const GLOSS = { '#84bfff': ['#84bfff', '#4ca2ff', '#0075f5', '#0075f5', '#84bfff'], '#f5b921': ['#ffd15b', '#f5b921', '#c18d0a', '#c18d0a', '#fecf57'],
    '#7b52d4': ['#a87cfe', '#7b52d4', '#6434ae', '#6434ae', '#a87cfe'], '#b386ff': ['#c6a9ff', '#b386ff', '#895bd0', '#895bd0', '#c6a9ff'],
    '#6bcdae': ['#6bcdae', '#40bf97', '#26735b', '#26735b', '#6bcdae'], '#e3dcfd': ['#f6eeff', '#e3dcfd', '#c2b3fa', '#c2b3fa', '#f6eeff'] };
  const glossOf = m => GLOSS[m] || [shade(m, 1), m, shade(m, -2), shade(m, -2), shade(m, 1)];
  const erfc = x => { const t = 1 / (1 + .3275911 * x); return (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); };
  function innerShadow(x, cx, cy, r, blur, col) {
    // (Figma's inner shadow: half strength at the edge, falling off inward as a gaussian of sigma blur / 2)
    const s = Math.max(.3, blur / 2), g = x.createRadialGradient(cx, cy, 0, cx, cy, r), [R, G, B] = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16));
    for (let i = 0; i <= 8; i++) { const d = 3 * s * i / 8; if (d > r) continue; g.addColorStop(1 - d / r, `rgba(${R},${G},${B},${(.5 * erfc(d / s * Math.SQRT1_2)).toFixed(3)})`); }
    g.addColorStop(0, `rgba(${R},${G},${B},0)`);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  }
  function glossBall(x, cx, cy, r, tones) {
    const [l, m, d, sd, sl] = tones, g = x.createRadialGradient(cx - .1 * r, cy - .512 * r, 0, cx - .1 * r, cy - .512 * r, 1.77 * r);
    g.addColorStop(0, l); g.addColorStop(.5, m); g.addColorStop(1, d);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    innerShadow(x, cx, cy, r, 2 * r * 16 / 24, sd); innerShadow(x, cx, cy, r, 2 * r * 5.1 / 24, sl);
  }
  // A ball, drawn once at its size (to a quarter pixel) and blur and stamped: a drawing has up to 21 of them and many
  // drawings are made every frame. flat: one plain colour (Option C).
  const balls = new Map();
  function ballSprite(m, r, blur, flat) {
    r = Math.max(.25, Math.round(r * 4) / 4); blur = Math.round(blur * 10) / 10; // (a tenth of a pixel: half a pixel left only two or three blurs on a small particle)
    const k = m + '|' + r + '|' + blur + '|' + (flat ? 1 : 0); let b = balls.get(k); if (b) return b;
    if (balls.size > 900) balls.clear();
    const pad = Math.ceil(blur * 2.5) + 2, n = Math.ceil(2 * r) + 2 * pad, c = canvas(n), x = c.getContext('2d'), o = n / 2;
    if (blur > 0) {
      const t = canvas(n), tx = t.getContext('2d');
      if (flat) { tx.fillStyle = m; tx.beginPath(); tx.arc(o, o, r, 0, Math.PI * 2); tx.fill(); } else glossBall(tx, o, o, r, glossOf(m));
      x.filter = `blur(${blur}px)`; x.drawImage(t, 0, 0); x.filter = 'none';
    } else if (flat) { x.fillStyle = m; x.beginPath(); x.arc(o, o, r, 0, Math.PI * 2); x.fill(); }
    else glossBall(x, o, o, r, glossOf(m));
    balls.set(k, b = { c, o }); return b;
  }
  // Desenfoque (a toggle): some of the balls, at random (by the particle's variant: each particle its own), out of
  // focus: share, how many (0–1); amount, how much (in the design's pixels, the most; each one its own, from 6 % to all of it).
  // The middle one never: it is the one that becomes the flat dot.
  let optBlur = { on: false, share: .4, amount: 10 }, optSig = '';
  const hashU = (a, b) => { let h = Math.imul(a * 374761393 + b * 668265263 + 1013904223, 2246822519); h = Math.imul(h ^ h >>> 13, 3266489917); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  // the drawing of an option at g (target: a canvas to draw on again, or a new one)
  function buildOpt(st, m, S, g, target, variant = 0) {
    const out = target && target.width === S ? target : canvas(S), x = out.getContext('2d'), c = S / 2, O = OPTS[st];
    // (all flat, every option: one plain colour, no shading, no inner shadows, at the user's request; glossBall and
    // GLOSS stay, unused)
    const R = (S / 2 - 3 * S / SIZE) / OPT_PAD, k = R / O.end, s = O.at(Math.min(1, Math.max(0, g))), flat = true;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, S, S);
    // (the goo: the dots drawn apart first, then laid blurred and cut back to a hard edge: url(#pgoo), in the page)
    const goo = s.goo * k > .4 && gooReady(), dst = goo ? gooLayer(S) : x;
    // (gooOnly: only the dots marked for it go through the goo; the others are drawn as they are)
    const stamp = (cx, cy, r, blur, inGoo = true) => { if (r < .2) return; const b = ballSprite(m, r, blur, flat); (inGoo || !s.gooOnly ? dst : x).drawImage(b.c, cx - b.o, cy - b.o); };
    const amp = optWarp.on ? optWarp.amount * 24 * (1 - Math.min(1, Math.max(0, g))) : 0; // (design px; none at the flat dot)
    if (s.meta) return drawMeta(out, x, s, m, S, k, c, amp, variant);
    if (s.inks) return drawInks(out, x, s, m, S, k, c, amp, variant);
    s.dots.forEach(([dx, dy, d, inGoo], i) => {
      // (mixed: of the ones out of focus, each its own amount, from barely to all of Cuánto, more of them a little)
      const blur = optBlur.on && hashU(variant * 31 + 7, i) < optBlur.share ? optBlur.amount * (.06 + .94 * Math.pow(hashU(variant * 31 + 9, i), 1.6)) * k : 0;
      if (amp) { const [wx, wy] = wander(variant, i, dx, dy); dx += wx * amp; dy += wy * amp; }
      stamp(c + dx * k, c + dy * k, d / 2 * k, blur, inGoo !== false);
    });
    if (goo && s.mid > 0) { dst.fillStyle = m; dst.beginPath(); dst.arc(c, c, s.mid / 2 * k, 0, Math.PI * 2); dst.fill(); s.mid = 0; } // (the core in the goo too: the dots neck into it)
    if (goo) { x.filter = `blur(${(s.goo * k).toFixed(2)}px) url(#pgoo)`; x.drawImage(dst.canvas, 0, 0); x.filter = 'none'; }
    // (the middle one, growing to the whole particle: drawn as it is, not stamped: it takes every size on the way; it
    // wanders too, a little less)
    const rm = s.mid / 2 * k;
    let mx = c, my = c; if (amp) { const [wx, wy] = wander(variant, 99, 0, 0); mx += wx * amp * .5 * k; my += wy * amp * .5 * k; }
    if (flat) { x.fillStyle = m; x.beginPath(); x.arc(mx, my, rm, 0, Math.PI * 2); x.fill(); } else glossBall(x, mx, my, rm, glossOf(m.toLowerCase()));
    if (s.flat > 0) { x.globalAlpha = s.flat; x.fillStyle = m; x.beginPath(); x.arc(mx, my, rm, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1; }
    return out;
  }
  // Option D's drawing: the four inks laid one over another, their tones going to the colour itself with u; where they
  // meet, multiplied (a second pass of the same dots, multiplied on a layer, laid over by how much: none at the end,
  // where the four are one disc of the colour)
  const rgbHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  // a part of a shade step: the colour mixed with its next shade by that much
  const shadeF = (m, step) => { if (!step) return rgbHex(m); const a = rgbHex(m), z = rgbHex(shade(m, Math.sign(step) * Math.ceil(Math.abs(step)))), f = Math.abs(step) / Math.ceil(Math.abs(step)); return a.map((v, j) => v + (z[j] - v) * f); };
  let inkLayer = null;
  function drawInks(out, x, s, m, S, k, c, amp, variant) {
    const base = rgbHex(m), e = s.u * s.u * (3 - 2 * s.u);
    const dots = s.inks.map(([dx, dy, d, step], i) => {
      const t = shadeF(m, step), col = `rgb(${t.map((v, j) => Math.round(v + (base[j] - v) * e)).join(',')})`;
      if (amp) { const [wx, wy] = wander(variant, i, dx, dy); dx += wx * amp; dy += wy * amp; }
      return [c + dx * k, c + dy * k, d / 2 * k, col];
    });
    const paint = (y, op) => { y.globalCompositeOperation = op; for (const [px, py, r, col] of dots) { if (r < .2) continue; y.fillStyle = col; y.beginPath(); y.arc(px, py, r, 0, Math.PI * 2); y.fill(); } y.globalCompositeOperation = 'source-over'; };
    paint(x, 'source-over');
    if (s.mul > .002) {
      if (!inkLayer || inkLayer.width < S) inkLayer = canvas(S);
      const L = inkLayer.getContext('2d'); L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, S, S); paint(L, 'multiply');
      x.globalAlpha = s.mul; x.drawImage(inkLayer, 0, 0, S, S, 0, 0, S, S); x.globalAlpha = 1;
    }
    return out;
  }
  // Option C's drawing: the fields added on a layer (white, 'lighter'), cut at ½ (url(#pmeta…), its slope set so the
  // edge is about a pixel wide at this size), each dot's own circle over it, then all of it in the particle's colour
  function drawMeta(out, x, s, m, S, k, c, amp, variant) {
    const w = s.w * k, at = (i, dx, dy) => { if (!amp) return [c + dx * k, c + dy * k]; const [wx, wy] = wander(variant, i, dx, dy); return [c + (dx + wx * amp) * k, c + (dy + wy * amp) * k]; };
    let mx = c, my = c; if (amp) { const [wx, wy] = wander(variant, 99, 0, 0); mx += wx * amp * .5 * k; my += wy * amp * .5 * k; }
    const rc = s.core * k;
    if (w > .15 && gooReady()) {
      const L = gooLayer(S); L.globalCompositeOperation = 'lighter';
      for (const [dx, dy, d, a, i] of s.balls) {
        if (a < .004 || d * k < .3) continue;
        const [cx, cy] = at(i, dx, dy), b = fieldSprite(d / 2 * k, w);
        L.globalAlpha = a; L.drawImage(b.c, cx - b.o, cy - b.o);
      }
      if (rc > 0) { L.globalAlpha = 1; L.fillStyle = fieldFill(L, mx, my, rc, w); L.beginPath(); L.arc(mx, my, rc + FIELD_OUT * w, 0, Math.PI * 2); L.fill(); }
      L.globalAlpha = 1; L.globalCompositeOperation = 'source-over';
      x.filter = `url(#${metaCut(2 * w)})`; x.drawImage(L.canvas, 0, 0); x.filter = 'none';
    } else if (rc > 0) { x.fillStyle = '#fff'; x.beginPath(); x.arc(mx, my, rc, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#fff';
    for (const [dx, dy, d, , i] of s.balls) { const r = d / 2 * k; if (r < .2) continue; const [cx, cy] = at(i, dx, dy); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
    x.globalCompositeOperation = 'source-in'; x.fillStyle = m; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'source-over';
    return out;
  }
  // a dot's field, ½·e^(−(d − r)/w), as a radial gradient (1 inside, out to where it is under a 255th): stops close
  // enough that the straight lines between them keep the ½ line where it is
  const FIELD_OUT = Math.log(127.5);
  function fieldFill(x, cx, cy, r, w) {
    const R = r + FIELD_OUT * w, in0 = Math.max(0, r - w * Math.LN2), g = x.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    for (let j = 0; j <= 24; j++) { const d = in0 + (R - in0) * j / 24; g.addColorStop(Math.min(1, d / R), `rgba(255,255,255,${Math.min(1, .5 * Math.exp(-(d - r) / w)).toFixed(4)})`); }
    return g;
  }
  const fields = new Map();
  function fieldSprite(r, w) {
    r = Math.round(r * 4) / 4; w = Math.round(w * 10) / 10;
    const key = r + '|' + w; let b = fields.get(key); if (b) return b;
    if (fields.size > 1500) fields.clear();
    const R = r + FIELD_OUT * w, n = Math.ceil(2 * R) + 2, cv = canvas(n), x = cv.getContext('2d'), o = n / 2;
    x.fillStyle = fieldFill(x, o, o, r, w); x.beginPath(); x.arc(o, o, R, 0, Math.PI * 2); x.fill();
    fields.set(key, b = { c: cv, o }); return b;
  }
  // the cut at ½ with slope K (alpha × K − (K − 1)/2: the field's slope at ½ is 1/(2w) a pixel, so K = 2w makes the edge
  // a pixel wide): one filter in the page per K, K rounded to 3 %
  const cuts = new Set();
  function metaCut(K) {
    K = Math.max(1, K); K = K < 4 ? Math.round(K * 4) / 4 : +Math.exp(Math.round(Math.log(K) * 33) / 33).toFixed(2);
    const id = 'pmeta' + String(K).replace('.', '_');
    if (!cuts.has(id)) {
      cuts.add(id);
      const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      d.innerHTML = `<svg width="0" height="0"><filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 ${K} ${(.5 - .5 * K).toFixed(4)}"/></filter></svg>`;
      document.body.appendChild(d);
    }
    return id;
  }
  // the goo's cut: alpha × 24 − 11 (the edge where the blur is at about half), colour kept; one filter in the page
  let gooOk = null; const gooLayers = new Map();
  function gooReady() {
    if (gooOk !== null) return gooOk;
    gooOk = typeof document !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
    if (gooOk && !document.getElementById('pgoo')) {
      const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      d.innerHTML = '<svg width="0" height="0"><filter id="pgoo" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11"/></filter></svg>';
      document.body.appendChild(d);
    }
    return gooOk;
  }
  function gooLayer(S) { let c = gooLayers.get(S); if (!c) gooLayers.set(S, c = canvas(S)); const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, S, S); return x; }
  // Desplazamiento turbulento (a toggle): every circle moves on its own along a turbulent flow, and stays a circle: its
  // centre is carried by two layers of value noise in space and time (where it is in the cluster, plus a place of its
  // own in the noise, so neighbours don't move together). Desplazamiento: how far (at 1, 24 px of the design); Escala:
  // how fine the turbulence (higher, smaller swirls: neighbours less alike); Velocidad. Less and less as the particle
  // becomes its flat dot (none at it), so the dot stays still.
  let optWarp = { on: false, amount: .3, scale: 1, speed: .5 }, optTime = 0;
  const vh = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  function vnoise3(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
    const l = (a, b, t) => a + (b - a) * t, c = (i, j, k) => vh(X + i, Y + j, Z + k);
    return l(l(l(c(0, 0, 0), c(1, 0, 0), sx), l(c(0, 1, 0), c(1, 1, 0), sx), sy), l(l(c(0, 0, 1), c(1, 0, 1), sx), l(c(0, 1, 1), c(1, 1, 1), sx), sy), sz);
  }
  const turb = (x, y, z) => vnoise3(x, y, z) * .65 + vnoise3(x * 2.03 + 11.7, y * 2.03 + 3.1, z * 1.6) * .35;
  function wander(variant, i, x, y) {
    const f = .006 + optWarp.scale * .012, t = optTime * optWarp.speed * .6, ox = vh(variant, i, 3) * 40, oy = vh(variant, i, 5) * 40;
    return [(turb(x * f + ox, y * f + oy, t) - .5) * 2, (turb(x * f + oy + 17, y * f + ox + 29, t + 7.3) - .5) * 2];
  }
  const optPool = [], oSheets = []; let optUsed = 0; // (this frame's drawings of options part way: canvases used again frame after frame)
  function build(cols, variant, t = 0, move = 0, turb = 1, S = SIZE, style = 'a', seed = 1, g = 0, pool = null) {
    if (isOpt(style)) return buildOpt(style, cols[0], S, g, pool, variant);
    if (style === 'i') return glInit() ? buildPhotoE(cols[0], variant, S, g, t, move) : buildPhoto(cols[0], variant, S);
    if (style === 'g') return buildGlyphs(cols[0], variant, t, move, S, g, seed, pool);
    const balls = layout(cols[0], variant, t, move, turb, style, seed);
    if (style === 'e' && glInit()) return buildE(eDesign(cols[0], cols[1] === 'y', variant, seed), balls, S, g, cols[0]);
    if (cell) return buildGL(cols, balls, S, style); // (into the atlas: nothing to hand back)
    return buildGL(cols, balls, S, style) || build2D(cols, balls, S);
  }
  // the four colours of a prism: A / B the colour and an accent; C the palette mixed (blue, the two violets, and the
  // yellow on the dark or the green on the light); D the colour alone
  const BLUE = '#84bfff', VIOLET = '#7b52d4', LILA = '#b386ff', YELLOW = '#f5b921', GREEN = '#6bcdae';
  function colsOf(m, others, variant, style, palette) {
    if (style === 'c') { const dark = (palette || []).some(x => x.toLowerCase() === YELLOW); return [BLUE, VIOLET, LILA, dark ? YELLOW : GREEN]; }
    if (style === 'd') return [m, m, m, m];
    if (style === 'g' || style === 'i' || isOpt(style)) return [m];
    // E: the colour, and whether its design's yellow touches may show (not on the light background, unless it is yellow)
    if (style === 'e') return [m, m === YELLOW || (palette || []).some(x => x.toLowerCase() === YELLOW) ? 'y' : 'n'];
    const a = accentOf(m, others, variant, style); return [m, a, m, m];
  }
  // the accent of B's small bubbles: a pale tint of the colour itself (the Figma orbs: light, lavender-white spots)
  const accentOf = (m, others, variant, style) => style === 'b' ? shade(m, 2) : others.length ? others[(variant * 3 + 1) % others.length] : shade(m, 2);
  // ---------- the loupe (Pixel's Lupa): a picture seen through Figma's Glass ----------
  // The loupe of "Exploration R5" (Figma 6235:9559): a circle of glass, its Glass effect at refraction 1, depth 18 (of
  // its 85 px radius), dispersion 1, light 10 % at 0°, no splay and no blur. The page draws what is under it,
  // magnified, onto a square canvas; this bends it as Figma's glass does (FS_LOUPE: not the Orbs' glass, whose bending
  // is another), and leaves it on the graphics card's canvas (bottom-left corner, S square) for the page to copy out.
  // Its bending, measured on Figma's own render (the loupe over a grey ramp and over a grid of lines, at 4×): the
  // middle shows what lies behind it unmoved, as far as its depth from the rim (18 of 85 px); across that band what it
  // shows is pulled in, D = depth · f(t) towards the middle (t 0 at the band's inner edge, 1 at the rim), most two
  // thirds of the way across (as much as the depth), then less again at the rim, which shows nearly what lies behind
  // it: what curls the grid's lines into loops there. Each colour a little more or less (±6 %): the dispersion.
  const FS_LOUPE = `precision highp float;
uniform sampler2D uTex; uniform vec2 uRes; uniform float uDepth, uDisp;
float f(float t) { return t < .65 ? 1.03 * (t / .65) * (t / .65) : mix(1.03, .22, smoothstep(.65, .89, t)); }
vec4 pic(vec2 s) { return texture2D(uTex, vec2(s.x, -s.y) * .5 + .5); }
void main() {
  vec2 uv = (gl_FragCoord.xy / uRes) * 2. - 1.; uv.y = -uv.y;
  float r = length(uv), aa = 2. / uRes.x, inside = 1. - smoothstep(1. - aa, 1. + aa, r);
  if (inside <= 0.) { gl_FragColor = vec4(0.); return; }
  vec2 dir = uv / max(r, 1e-5);
  float D = uDepth * f(clamp((r - (1. - uDepth)) / uDepth, 0., 1.)), e = .06 * uDisp;
  vec4 R = pic(uv - dir * D * (1. + e)), G = pic(uv - dir * D), B = pic(uv - dir * D * (1. - e));
  float a = (R.a + G.a + B.a) / 3.;
  vec3 col = vec3(R.a > 0. ? R.r / R.a : 0., G.a > 0. ? G.g / G.a : 0., B.a > 0. ? B.b / B.a : 0.) * a;
  col += vec3(.01) * (1. - a); a += .01 * (1. - a); // (the glass body: Figma's fill, 1 % white)
  gl_FragColor = vec4(col, a) * inside;
}`;
  const LOUPE = { depth: 18 / 85, dispersion: 1 };
  let lensT = null, progL = null, locL = null;
  function lensDraw(src, S) {
    if (!glInit()) return null;
    if (!progL) {
      try {
        const sh = (type, txt) => { const o = gl.createShader(type); gl.shaderSource(o, txt); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
        progL = gl.createProgram(); gl.attachShader(progL, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(progL, sh(gl.FRAGMENT_SHADER, FS_LOUPE)); gl.bindAttribLocation(progL, 0, 'p'); gl.linkProgram(progL);
        if (!gl.getProgramParameter(progL, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(progL));
        locL = {}; for (const n of ['uTex', 'uRes', 'uDepth', 'uDisp', 'uOff']) locL[n] = gl.getUniformLocation(progL, n);
      } catch (e) { console.warn('Lupa: sin vidrio', e); progL = null; return null; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!lensT) {
      lensT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, lensT);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lensT);
    // (as photoTex: bottom row first, colours premultiplied)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const was = cell; cell = null;
    begin(progL, locL, S);
    gl.uniform1i(locL.uTex, 0); gl.uniform2f(locL.uRes, S, S); gl.uniform1f(locL.uDepth, LOUPE.depth); gl.uniform1f(locL.uDisp, LOUPE.dispersion);
    gl.drawArrays(gl.TRIANGLES, 0, 3); cell = was;
    return glCv;
  }
  window.PrismSprite = {
    // how many different drawings of a colour (E, built anew each: more of them)
    get VARIANTS() { return this.style === 'e' ? 16 : this.style === 'i' ? 7 : isOpt(this.style) ? 8 : 6; }, // (Options: 8, each its own random blur and its own part of the turbulence)
    loadPhotos, // (Imágenes: where its pictures are)
    // Pixel's Lupa: a particle of radius r as Halftone's screen, n halvings deep (0: the one dot, the disc), the grid
    // turned rot degrees ([x, y, diameter] from its middle); and the loupe's glass (see lensDraw)
    halftone(r, n, rot = 45) {
      const o = optSub; optSub = { ...o, levels: Math.max(1, Math.ceil(n - 1e-9)), rot }; // (n may be part way: its dots splitting into the next level's)
      try { return n <= 0 ? [[0, 0, 2 * r]] : halftoned(r, n); } finally { optSub = o; }
    },
    lens: lensDraw,
    // The loupe's inner shadow (Figma: white at 25 %, X 0, Y 1, blur 2.8, spread 1), only over a dark background: a
    // faint light rim inside the glass's edge. Drawn on ctx over a loupe S device px across centred at (X, Y), in
    // Figma's units scaled to it (S / 170). Made as the shadow of a frame round the circle (its hole shrunk by the
    // spread), thrown in by the offset and clipped to the circle.
    // The Lupa's drop shadow (10 px at 10 % black in Figma's units, S / 170) for a loupe S device px across centred at
    // (X, Y), on a ctx with no transform. Thrown by a disc drawn far off with the offset bringing the shadow back:
    // the shadow of the glass itself, drawn from the WebGL canvas, came out of exports all but empty.
    loupeShadow(ctx, X, Y, S) {
      const far = 4 * S + 1e3;
      ctx.save(); ctx.shadowColor = 'rgba(0, 0, 0, .1)'; ctx.shadowBlur = 10 * S / 170; ctx.shadowOffsetX = far;
      ctx.beginPath(); ctx.arc(X - far, Y, Math.max(0, S / 2 - .5), 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill(); ctx.restore();
    },
    loupeInner(ctx, X, Y, S, bg) {
      const m = /^#?([0-9a-f]{6})$/i.exec(bg) || null, c = m ? [0, 2, 4].map(i => parseInt(m[1].substr(i, 2), 16)) : (String(bg).match(/[\d.]+/g) || [255, 255, 255]).map(Number);
      if (.2126 * c[0] + .7152 * c[1] + .0722 * c[2] > 128) return; // (light mode: none)
      const k = S / 170, r = S / 2, far = 4 * S;
      ctx.save(); ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.clip();
      ctx.shadowColor = 'rgba(255, 255, 255, .25)'; ctx.shadowBlur = 2.8 * k; ctx.shadowOffsetX = far; ctx.shadowOffsetY = 1 * k;
      ctx.beginPath(); ctx.rect(X - far - 2 * S, Y - 2 * S, 4 * S, 4 * S); ctx.arc(X - far, Y, Math.max(0, r - k), 0, Math.PI * 2, true);
      ctx.fillStyle = '#000'; ctx.fill('evenodd'); ctx.restore();
    },
    // the bubbles' motion as a loop of this many seconds at this speed (0: off), for a video that loops without a seam
    setLoop(seconds, speed) { const v = seconds > 0 ? seconds * speed : 0; if (v !== loopTau) { loopTau = v; live = new Map(); liveKey = ''; } },
    // a frame starts (the page calls it before drawing the prisms): pending tells, after, whether some drawings were
    // left for the next frame
    frame() { this._t0 = performance.now(); this.pending = false; }, frameEnd() { this._t0 = 0; }, _t0: 0, pending: false,
    // Caracteres: how many parallels (lines of characters) a sphere has
    get glyphRows() { return glyphRows; }, set glyphRows(v) { glyphRows = Math.max(3, Math.min(60, Math.round(v) || 15)); },
    // Caracteres: the characters' size (1: as tall as a line's room); smaller, more of them along each line
    get glyphSize() { return glyphSize; }, set glyphSize(v) { glyphSize = Math.max(.2, Math.min(2.5, Math.round((+v || 1) * 100) / 100)); },
    // Caracteres, part way to its flat dot (g, 1 = flat): its drawing (the characters, always the same) is laid with
    // glyphAlpha(g), and the sphere of colour is painted over it here, on the page, every frame: no steps, so the change
    // runs as smooth as the zoom. r: the sphere's radius on the page; the same three ways as in buildGlyphs.
    glyphAlpha(g) { const e = g * g * (3 - 2 * g); return this._trans() === 'core' ? 1 - e : 1; },
    _trans() { return glyphTrans; },
    glyphOverlay(ctx, m, g, x, y, r) {
      if (!(g > 0)) return;
      const glyphTrans = this._trans();
      ctx.save(); ctx.fillStyle = m;
      if (glyphTrans === 'blur') {
        // ease in and out (smoothstep: it starts and lands gently, never faster than 1.5 times the zoom's pace); the blur
        // clears a little sooner than it grows, so it lands sharp
        const e = g * g * (3 - 2 * g), rr = r * e, soft = Math.pow(1 - e, 1.5) * r * .55;
        ctx.globalAlpha *= e;
        if (soft < .3) { ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); }
        else {
          const n = parseInt(m.slice(1), 16), rgb = `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`, r0 = Math.max(0, rr - soft), r1 = Math.min(r, rr + soft);
          const gr = ctx.createRadialGradient(x, y, r0, x, y, Math.max(r0 + .01, r1));
          // (the edge's fall as a blurred disc's: an S, not a straight ramp)
          for (let i = 0; i <= 6; i++) { const t = i / 6; gr.addColorStop(t, `rgba(${rgb},${(1 - t * t * (3 - 2 * t)).toFixed(3)})`); }
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, Math.max(r0 + .01, r1), 0, Math.PI * 2); ctx.fill();
        }
      } else {
        const e = g * g * (3 - 2 * g);
        if (glyphTrans === 'fade') { ctx.globalAlpha *= e; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); ctx.arc(x, y, r * e, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.restore();
    },
    // Caracteres: how the full sphere comes over the characters ('core', 'fade', 'blur'; see buildGlyphs)
    get glyphTrans() { return glyphTrans; }, set glyphTrans(v) { glyphTrans = ['core', 'fade', 'blur'].includes(v) ? v : 'core'; },
    // the nucleus's growth in steps (a drawing per step): fine enough that zooming through it reads as continuous
    G_STEPS: 24,
    eGlass: E_GLASS, // (E's glass bend, fitted to Figma: see E_GLASS)
    shade,
    // which particle: 'a' the prism (glass with sharp bubbles), 'b' the soft glowing orb (Partículas B, Figma 5969:2815)
    style: 'a',
    seed: 1, // (C / D: each seed builds other atoms)
    // how much bigger than the particle a drawing is (B's glow reaches out of its sphere)
    // (E, Caracteres: the sphere as big as the particle's flat dot, so the change from one to the other doesn't jump)
    extent() { return isOpt(this.style) ? OPT_PAD / (1 - 6 / SIZE) : this.style === 'b' ? 1 / B_SPHERE : this.style === 'e' || this.style === 'g' || this.style === 'i' ? 1 / (1 - 6 / SIZE) : 1; },
    // the glass's settings (as the Figma Glass effect: refraction, depth, dispersion, light, and its blur); a change
    // draws every prism again
    setGlass(o) { Object.assign(GLASS, o); const sg = JSON.stringify(GLASS); if (sg !== glassSig) { glassSig = sg; cache.clear(); live = new Map(); liveKey = ''; } },
    // the prism of a colour (accent: another colour of the palette for the small bubbles), one of VARIANTS layouts
    // anim (optional): { t: seconds, move: 0–1, speed, turb } — the bubbles drifting; without it, the still prism
    // px: how big it is drawn (device pixels), so a big prism is drawn finely enough (256, 512 or 1024 across)
    // g (E, Caracteres): how far the nucleus has grown, 1 the flat dot (see buildE)
    get(main, palette, variant = 0, anim = null, px = 0, g = 0) {
      const m = main.toLowerCase(), others = (palette || []).map(x => x.toLowerCase()).filter(x => x !== m);
      const st = this.style, cols = colsOf(m, others, variant, st, palette), sd = st === 'c' || st === 'd' || st === 'e' || st === 'g' ? this.seed : 0;
      if (anim && anim.move > 0) { const [img, , sx, sy, sz] = this.frames(main, palette, variant, anim, px, g)[0]; if (sx === undefined) return img; const c = canvas(sz); c.getContext('2d').drawImage(img, sx, sy, sz, sz, 0, 0, sz, sz); return c; }
      const GS = st === 'ol' ? 160 : this.G_STEPS, gq = st === 'g' || st === 'i' ? 0 : Math.round(g * GS) / GS; // (Option E: 32 steps a level, as Halftone's loupe) // (Caracteres, Imágenes: the change is drawn over it, glyphOverlay)
      const res = px > 600 ? 1024 : px > 300 ? 512 : SIZE, kb = st + '|' + cols.join() + '|' + variant + '|' + sd + '|' + res + '|', tail = st === 'g' ? '|' + glyphRows + glyphTrans + glyphSize : '', k = kb + gq + tail;
      let s = cache.get(k);
      if (!s) {
        // (a frame makes new drawings for BUDGET ms at most; past it, the nearest step already drawn stands in, and
        // the page draws again to go on: zooming through the change keeps its pace instead of stopping for them all)
        if (this._t0 && performance.now() - this._t0 > BUDGET) {
          for (let d = 1; d <= GS && !s; d++) for (const sg of [-1, 1]) { const q2 = Math.round((gq + sg * d / GS) * GS) / GS; if (q2 < 0 || q2 > 1) continue; const f = cache.get(kb + q2 + tail); if (f) { s = f; break; } }
          if (s) { this.pending = true; return s; }
        }
        if (cache.size > 200) cache.clear(); eQ = 1; s = build(cols, variant, 0, 0, 1, res, st, sd, gq); cache.set(k, s);
      }
      return s;
    },
    // What to draw for a prism now: [[sprite, 1, sx, sy, size]] (sx…: its square in an atlas, if it is in one).
    // Moving: the prism drawn again for this moment (30 steps a second, the prisms in use only), never a blend of two
    // drawings (a blend of two semi-transparent glasses is dimmer than either: the prisms pulsed with it).
    frames(main, palette, variant = 0, anim = null, px = 0, g = 0) {
      if (isOpt(this.style)) anim = null; // (Options: still, as in Figma)
      // part way through the change (Imágenes; Orbs standing still): drawn for this frame (prepareChange)
      if (this._changing(anim, g) && glInit()) {
        const q = this._photo(main, palette, variant, px, g); let s = pLive.get(q.k);
        if (!s) { s = [this._drawChange(q, variant), 1]; pLive.set(q.k, s); }
        return [s];
      }
      if (!anim || !(anim.move > 0)) return [[this.get(main, palette, variant, null, px, g), 1]];
      const q = this._live(main, palette, variant, anim, px, g);
      let s = live.get(q.k);
      if (!s) {
        // (Caracteres: drawn again on the canvas it had the step before)
        eQ = .65; const pk = q.st === 'g' ? q.k : null, img = build(q.cols, variant, q.tq, anim.move, anim.turb, q.res, q.st, q.sd, q.gq, pk && gPool.get(pk));
        if (pk) { if (gPool.size > 300) gPool.clear(); gPool.set(pk, img); }
        s = [img, 1]; live.set(q.k, s);
      }
      return [s];
    },
    // the moment's step (30 a second) and the key of a moving prism's drawing; a new step forgets the last one's drawings
    _live(main, palette, variant, anim, px, g = 0) {
      // (as big as it shows, no bigger: the drawing is made again every step)
      const res = LIVE_RES.find(r => r >= px) || LIVE_RES[LIVE_RES.length - 1];
      const m = main.toLowerCase(), others = (palette || []).map(x => x.toLowerCase()).filter(x => x !== m);
      const st = this.style, cols = colsOf(m, others, variant, st, palette), sd = st === 'c' || st === 'd' || st === 'e' || st === 'g' ? this.seed : 0;
      const tq = Math.round(anim.t * 30) / 30 * anim.speed, set = // (30 steps a second of real time: stepped after the speed, a speed under 1 repeated some frames and jumped others)
        [tq, anim.move, anim.turb].join(), gq = st === 'g' ? 0 : Math.round(g * 512) / 512; // (drawn anew every step anyway: as fine as the change itself)
      if (set !== liveKey) { liveKey = set; live = new Map(); atlasUsed = 0; }
      return { k: st + '|' + cols.join() + '|' + variant + '|' + sd + '|' + res + '|' + gq + (st === 'g' ? '|' + glyphRows + glyphTrans + glyphSize : ''), res, cols, st, sd, tq, gq };
    },
    // Before drawing the moving prisms of a frame: all the drawings it needs, made at once on one atlas (one sheet on
    // the graphics card, copied out once), instead of each on a canvas of its own, copied out one by one.
    // reqs: [[main, variant, px, g], …]  (Caracteres is drawn on a 2D canvas, each on its own: no sheet)
    // Drawn for each frame while part way through the change, not from drawings kept by steps: Imágenes always, Orbs
    // standing still (moving, every step of the movement is drawn anew already: _live). With 24 kept steps, and a
    // frame's budget for new ones, the change went in jumps: it read as framed against the smooth zoom.
    _changing(anim, g) { return isOpt(this.style) ? (g > 0 && g < 1) || (optWarp.on && optWarp.amount > 0 && g < 1) : !(anim && anim.move > 0) && (this.style === 'i' ? g > 0 : this.style === 'e' && g > 0 && g < 1); }, // (moving: every step is drawn anew already, _live)
    // a prism in its change: the drawing's size (as big as it shows) and its step (fine: 512 across the change, so it
    // reads as continuous), and its key
    _photo(main, palette, variant, px, g) {
      const res = LIVE_RES.find(r => r >= px) || LIVE_RES[LIVE_RES.length - 1], m = main.toLowerCase(), gq = Math.round(g * 512) / 512, st = this.style;
      const cols = colsOf(m, (palette || []).map(x => x.toLowerCase()).filter(x => x !== m), variant, st, palette), sd = st === 'e' ? this.seed : 0;
      // (Options, warped: its moment too, 30 steps a second, and how they look)
      const tw = isOpt(st) && optWarp.on ? '|' + Math.round(this.time * 30) / 30 + '|' + optSig : isOpt(st) ? '|' + optSig : '';
      return { k: st + '|' + cols.join() + '|' + variant + '|' + sd + '|' + res + '|' + gq + tw, m, cols, sd, res, gq };
    },
    _drawChange(q, variant) { if (isOpt(this.style)) { optTime = this.time; if (optUsed > 400) optUsed = 0; const c = optPool[optUsed] || (optPool[optUsed] = canvas(q.res)); optUsed++; return buildOpt(this.style, q.m, q.res, q.gq, c, variant); } if (this.style === 'i') return buildPhotoE(q.m, variant, q.res, q.gq); eQ = 1; return build(q.cols, variant, 0, 0, 1, q.res, 'e', q.sd, q.gq); },
    // Before drawing a frame: the drawings of the prisms part way through their change, made at once on sheets (each
    // its own square, 2 px apart), copied out once a sheet. Every frame anew: they change with the zoom.
    prepareChange(palette, anim, reqs) {
      pLive = new Map(); optUsed = 0; // (Options: drawn as asked, in frames, on the canvases of the last frame)
      if (isOpt(this.style)) return this._prepareOpt(palette, anim, reqs);
      if (!(this.style === 'i' || this.style === 'e') || !glInit()) return;
      const want = new Map();
      for (const [main, variant, px, g] of reqs) { if (!this._changing(anim, g)) continue; const q = this._photo(main, palette, variant, px, g); if (!want.has(q.k)) want.set(q.k, [q, variant]); }
      if (!want.size) return;
      const GAP = 2, list = [...want.values()].sort((a, b) => b[0].res - a[0].res);
      let used = 0;
      while (list.length) {
        const put = []; let x = 0, y = 0, shelf = 0, w = 0;
        for (let i = 0; i < list.length;) {
          const r = list[i][0].res; if (x + r > ATLAS) { x = 0; y += shelf + GAP; shelf = 0; }
          if (y + r > ATLAS) break;
          put.push([list[i], x, y]); x += r + GAP; shelf = Math.max(shelf, r); w = Math.max(w, x); list.splice(i, 1);
        }
        if (!put.length) break;
        const h = y + shelf;
        if (glCv.width < w || glCv.height < h) { glCv.width = Math.max(glCv.width, w); glCv.height = Math.max(glCv.height, h); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, glCv.width, glCv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        for (const [[q, variant], px0, py0] of put) { cell = [px0, glCv.height - py0 - q.res]; this._drawChange(q, variant); }
        cell = null;
        const sheet = pSheets[used] || (pSheets[used] = canvas(2)); used++;
        if (sheet.width < w || sheet.height < h) { sheet.width = Math.max(sheet.width, w); sheet.height = Math.max(sheet.height, h); }
        const sx = sheet.getContext('2d'); sx.clearRect(0, 0, sheet.width, sheet.height); sx.drawImage(glCv, 0, 0, w, h, 0, 0, w, h);
        for (const [[q], px0, py0] of put) pLive.set(q.k, [sheet, 1, px0, py0, q.res]);
      }
    },
    // Options in a frame: each drawing needed (part way through the change, or wandering) drawn on one 2D sheet.
    _prepareOpt(palette, anim, reqs) {
      const want = new Map();
      for (const [main, variant, px, g] of reqs) { if (!this._changing(anim, g)) continue; const q = this._photo(main, palette, variant, px, g); if (!want.has(q.k)) want.set(q.k, [q, variant]); }
      if (!want.size) return;
      const GAP = 2, list = [...want.values()].sort((a, b) => b[0].res - a[0].res);
      let used = 0;
      optTime = this.time;
      while (list.length) {
        const put = []; let x = 0, y = 0, shelf = 0, w = 0;
        for (let i = 0; i < list.length;) {
          const r = list[i][0].res; if (x + r > ATLAS) { x = 0; y += shelf + GAP; shelf = 0; }
          if (y + r > ATLAS) break;
          put.push([list[i], x, y]); x += r + GAP; shelf = Math.max(shelf, r); w = Math.max(w, x); list.splice(i, 1);
        }
        if (!put.length) break;
        const h = y + shelf, sheet = oSheets[used] || (oSheets[used] = canvas(2)); used++;
        if (sheet.width < w || sheet.height < h) { sheet.width = Math.max(sheet.width, w); sheet.height = Math.max(sheet.height, h); }
        const fx = sheet.getContext('2d'); fx.clearRect(0, 0, sheet.width, sheet.height);
        for (const [[q, variant], px0, py0] of put) { const d = buildOpt(this.style, q.m, q.res, q.gq, optPool[0]?.width === q.res ? optPool[0] : (optPool[0] = canvas(q.res)), variant); fx.drawImage(d, px0, py0); pLive.set(q.k, [sheet, 1, px0, py0, q.res]); }
      }
    },
    // the moment (seconds) the wandering of Options is drawn at (the page sets it every frame)
    time: 0,
    // Options' Desenfoque and Desplazamiento turbulento: { blur: { on, share, amount }, warp: { on, amount, scale, speed } }
    setOpt(o) {
      if (o.blur) optBlur = { ...optBlur, ...o.blur }; if (o.warp) optWarp = { ...optWarp, ...o.warp }; if (o.sub) optSub = { ...optSub, ...o.sub };
      const sg = JSON.stringify([optBlur, optSub]); if (sg !== optSig) { optSig = sg; for (const k of [...cache.keys()]) if (k.startsWith('o')) cache.delete(k); }
    },
    prepare(palette, anim, reqs) {
      if (!anim || !(anim.move > 0) || this.style === 'g' || isOpt(this.style) || !glInit()) return;
      const want = new Map();
      for (const [main, variant, px, g] of reqs) { const q = this._live(main, palette, variant, anim, px, g); if (!live.has(q.k) && !want.has(q.k)) want.set(q.k, [q, variant]); }
      if (want.size < 2) return;
      // shelves, the biggest first, on a sheet up to ATLAS across; what doesn't fit is drawn alone (frames)
      const list = [...want.values()].sort((a, b) => b[0].res - a[0].res), put = [];
      let x = 0, y = 0, shelf = 0, w = 0;
      // (2 px apart: a drawing scaled down reads a little past its square, and must find nothing there; the stale
      // remains of an earlier moment left there drew a 1 px line under the prisms)
      const GAP = 2;
      for (const e of list) {
        const r = e[0].res; if (x + r > ATLAS) { x = 0; y += shelf + GAP; shelf = 0; }
        if (y + r > ATLAS) break;
        put.push([e, x, y]); x += r + GAP; shelf = Math.max(shelf, r); w = Math.max(w, x);
      }
      const h = y + shelf; if (put.length < 2) return;
      if (glCv.width < w || glCv.height < h) { glCv.width = Math.max(glCv.width, w); glCv.height = Math.max(glCv.height, h); }
      gl.viewport(0, 0, glCv.width, glCv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      eQ = .65;
      for (const [[q, variant], px0, py0] of put) { cell = [px0, glCv.height - py0 - q.res]; build(q.cols, variant, q.tq, anim.move, anim.turb, q.res, q.st, q.sd, q.gq); }
      cell = null;
      // the sheet copied out once (a canvas of its own for each sheet of this moment: an earlier one is still in use)
      const sheet = atlases[atlasUsed] || (atlases[atlasUsed] = canvas(2)); atlasUsed++;
      if (sheet.width < w || sheet.height < h) { sheet.width = Math.max(sheet.width, w); sheet.height = Math.max(sheet.height, h); }
      const sx = sheet.getContext('2d'); sx.clearRect(0, 0, sheet.width, sheet.height); sx.drawImage(glCv, 0, 0, w, h, 0, 0, w, h);
      for (const [[q], px0, py0] of put) live.set(q.k, [sheet, 1, px0, py0, q.res]);
    },
  };
})();
