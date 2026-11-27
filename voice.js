// 声の光：中心の録音から話題の枝が広がる背景（WebGPU / WGSL）
// Figmaのシェーダー「まとまるん 声の光」を移植したもの。
// 追加した引数: params.portrait（縦長の配置を使うか）、params.stage（枝の先を置く範囲 {x, y, width}、単位はピクセル）
// 呼び出し方は runtime.js を参照。
window.Matomarun = window.Matomarun || {};
window.Matomarun.voiceShader = (() => {
  "use strict";

  function setup(device, frame) {
    const common = `diagnostic(off,derivative_uniformity);
    struct U {
      res: vec4f,
      ctr: vec4f,
      opt: vec4f,
      ext: vec4f,
      misc: vec4f,
      look: vec4f,
      tips: array<vec4f, 8>,
    };
    @group(0) @binding(0) var<uniform> u: U;
    const PI: f32 = 3.14159265;
    const TOPICS: u32 = 7u;
    const BRANCHES: u32 = 43u;
    fn sq(x: f32) -> f32 { return x * x; }
    fn ss(a: f32, b: f32, x: f32) -> f32 {
      let t = clamp((x - a) / (b - a), 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }
    fn tc(i: u32) -> vec3f {
      var c = array<vec3f, 7>(vec3f(1.0, 0.62, 0.16), vec3f(1.0, 0.24, 0.62), vec3f(0.12, 1.0, 0.60), vec3f(0.62, 0.30, 1.0), vec3f(0.06, 0.82, 1.0), vec3f(1.0, 0.34, 0.26), vec3f(0.26, 0.48, 1.0));
      return c[i % 7u];
    }
    fn h11(n: f32) -> f32 {
      var x = fract(n * 0.1031);
      x = x * (x + 33.33);
      x = x * (x + x);
      return fract(x);
    }
    fn h21(p: vec2f) -> f32 {
      var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
      p3 = p3 + dot(p3, vec3f(p3.y, p3.z, p3.x) + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    fn noise2(p: vec2f) -> f32 {
      let i = floor(p);
      let f = fract(p);
      let w = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2f(1.0, 0.0)), w.x), mix(h21(i + vec2f(0.0, 1.0)), h21(i + vec2f(1.0, 1.0)), w.x), w.y);
    }
    fn fbm(p0: vec2f) -> f32 {
      var p = p0;
      var a = 0.5;
      var s = 0.0;
      for (var i = 0; i < 5; i = i + 1) {
        s = s + a * noise2(p);
        p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + vec2f(3.1, 1.7);
        a = a * 0.5;
      }
      return s;
    }
    fn rot(a: f32) -> mat2x2f {
      return mat2x2f(cos(a), sin(a), -sin(a), cos(a));
    }
    fn project(p: vec3f) -> vec3f {
      let f = u.res.w * 2.2;
      let k = f / max(f + p.z, f * 0.35);
      return vec3f(u.ctr.xy + p.xy * k, k);
    }
    fn toClip(s: vec2f) -> vec4f {
      return vec4f(s.x / u.res.x * 2.0 - 1.0, 1.0 - s.y / u.res.y * 2.0, 0.0, 1.0);
    }
    fn bez(a: vec3f, b: vec3f, c: vec3f, d: vec3f, t: f32) -> vec3f {
      let m = 1.0 - t;
      return a * (m * m * m) + b * (3.0 * m * m * t) + c * (3.0 * m * t * t) + d * (t * t * t);
    }
    fn perpOf(d: vec3f) -> vec3f {
      let v = vec2f(-d.y, d.x);
      return vec3f(v / max(length(v), 0.0001), 0.0);
    }
    struct Br { a: vec3f, b: vec3f, c: vec3f, d: vec3f, len: f32, ph: f32 };
    fn mainDef(i: u32) -> Br {
      let fi = f32(i);
      let unit = u.res.w;
      var end = vec3f(0.0);
      if (i < TOPICS) {
        let tip = u.tips[i];
        end = vec3f(tip.xy - u.ctr.xy, 0.0);
      } else {
        let k = f32(i - TOPICS);
        let ang = k * 2.399963 + 0.35;
        let r = 0.52 + 0.74 * h11(fi * 3.7 + 1.0);
        end = vec3f(cos(ang) * r * u.ext.x * 0.62, sin(ang) * r * u.ext.y * 0.62, (h11(fi * 5.3) - 0.5) * 0.95) * unit;
      }
      let flat2 = end.xy / max(length(end.xy), 0.001);
      let root = vec3f(flat2 * u.ctr.z * 0.9, 0.0);
      let d = end - root;
      let len = length(d);
      let side = perpOf(d);
      let curl = 0.20 + (h11(fi * 9.1) - 0.5) * 0.22;
      var br: Br;
      br.a = root;
      br.b = root + d * 0.26 + side * len * curl + vec3f(0.0, 0.0, (h11(fi * 2.2) - 0.5) * len * 0.7);
      br.c = root + d * 0.70 + side * len * curl * 0.55 + vec3f(0.0, 0.0, (h11(fi * 4.4) - 0.5) * len * 0.5);
      br.d = end;
      br.len = len;
      br.ph = h11(fi * 13.7) * 6.2831;
      return br;
    }
    fn mainPos(br: Br, t: f32) -> vec3f {
      let time = u.res.z;
      var p = bez(br.a, br.b, br.c, br.d, t);
      let side = perpOf(br.d - br.a);
      let w = sin(PI * clamp(t, 0.0, 1.0));
      p = p + side * w * br.len * (0.024 * sin(t * 5.2 - time * 0.60 + br.ph) + 0.004 * sin(t * 12.0 - time * 1.0 + br.ph * 2.0));
      p.z = p.z + w * br.len * 0.06 * sin(t * 4.0 - time * 0.45 + br.ph * 3.0);
      return p;
    }
    fn forkDef(origin: vec3f, tangent: vec3f, plen: f32, seed: f32, sideSign: f32) -> Br {
      let ang = sideSign * (0.30 + 0.45 * h11(seed * 1.9));
      let xy = rot(ang) * tangent.xy;
      var dir = vec3f(xy, tangent.z * 0.4 + (h11(seed * 2.7) - 0.5) * 0.7);
      dir = normalize(dir);
      let len = plen * (0.24 + 0.24 * h11(seed * 3.3));
      var br: Br;
      br.a = origin;
      br.d = origin + dir * len;
      br.b = origin + tangent * len * 0.45;
      br.c = br.d - dir * len * 0.40 - perpOf(dir) * len * sideSign * 0.16;
      br.len = len;
      br.ph = h11(seed * 7.7) * 6.2831;
      return br;
    }
    fn subDef(i: u32, j: u32) -> Br {
      let parent = mainDef(i);
      let seed = f32(i) * 17.0 + f32(j) * 3.1 + 5.0;
      let ts = 0.26 + 0.21 * f32(j) + 0.12 * h11(seed);
      let o = mainPos(parent, ts);
      let tg = normalize(mainPos(parent, ts + 0.02) - mainPos(parent, ts - 0.02));
      var s = 1.0;
      if ((i + j) % 2u == 1u) { s = -1.0; }
      return forkDef(o, tg, parent.len * (1.0 - ts * 0.25), seed, s);
    }
    fn smallPos(br: Br, t: f32) -> vec3f {
      var p = bez(br.a, br.b, br.c, br.d, t);
      let side = perpOf(br.d - br.a);
      p = p + side * sin(PI * clamp(t, 0.0, 1.0)) * br.len * 0.018 * sin(t * 6.0 - u.res.z * 0.8 + br.ph);
      return p;
    }
    fn growth(bi: u32) -> vec2f {
      if (bi < TOPICS) { return vec2f(1.0, 0.0); }
      let h = f32(bi) * 4.37;
      let cyc = fract(u.res.z / (7.5 + 7.0 * h11(h + 1.0)) + h11(h + 2.0));
      return vec2f(smoothstep(0.0, 0.34, cyc), smoothstep(0.84, 1.0, cyc));
    }
    fn ramp(t: f32, v: f32) -> vec3f {
      let ice = vec3f(0.62, 0.86, 1.0);
      let azure = vec3f(0.12, 0.46, 1.0);
      let cobalt = vec3f(0.10, 0.20, 0.95);
      let violet = vec3f(0.40, 0.22, 1.0);
      let cyan = vec3f(0.08, 0.78, 1.0);
      var c = mix(ice, azure, smoothstep(0.0, 0.32, t));
      c = mix(c, cobalt, smoothstep(0.32, 0.68, t));
      var endc = violet;
      if (v > 0.62) { endc = cyan; }
      return mix(c, endc, smoothstep(0.62, 1.0, t));
    }
    fn voice() -> f32 {
      let t = u.res.z;
      let phrase = 0.55 + 0.45 * smoothstep(-0.5, 0.7, sin(t * 1.3) + 0.5 * sin(t * 2.9 + 1.0));
      let syl = 0.62 + 0.38 * sin(t * 8.1) * sin(t * 5.3 + 2.0);
      return clamp(phrase * syl, 0.0, 1.0);
    }
  `;
    const bgCode = common + `
    struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
    @vertex fn vs_main(@builtin(vertex_index) vi: u32) -> O {
      var o: O;
      let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
      o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
      o.uv = vec2f(p.x, 1.0 - p.y);
      return o;
    }
    @fragment fn fs_main(in: O) -> @location(0) vec4f {
      let unit = u.res.w;
      let time = u.res.z;
      let px = in.uv * u.res.xy;
      let p = (px - u.ctr.xy) / unit;
      let q0 = vec2f(p.x / max(u.ext.x, 1.0) * 1.25, p.y * 1.12);
      let r = length(q0);
      let sw = rot(2.4 * exp(-r * 1.7) - r * 1.3 + time * 0.018) * p;
      let q = vec2f(fbm(sw * 2.1 + vec2f(time * 0.025, 0.0)), fbm(sw * 2.1 + vec2f(5.2, 1.3 - time * 0.02)));
      let n = fbm(sw * 2.4 + q * 2.2);
      let fil = pow(clamp(1.0 - abs(fbm(sw * 3.4 + q * 2.8 + vec2f(1.7, time * 0.03)) * 2.0 - 1.05), 0.0, 1.0), 7.0);
      let fall = exp(-r * r * 2.3);
      var col = vec3f(0.002, 0.004, 0.012);
      col = col + vec3f(0.004, 0.030, 0.22) * pow(smoothstep(0.34, 0.84, n), 2.0) * (fall * 0.95 + 0.03);
      col = col + vec3f(0.14, 0.018, 0.28) * pow(smoothstep(0.46, 0.84, q.x), 2.0) * (fall * 0.70 + 0.05);
      col = col + vec3f(0.0, 0.14, 0.20) * pow(smoothstep(0.50, 0.86, q.y), 2.2) * (fall * 0.62 + 0.012);
      col = col + vec3f(0.05, 0.22, 0.70) * fil * (fall * 0.34 + 0.012);
      let cf = u.look.w;
      let wm = u.misc.w;
      col = col + vec3f(0.62, 0.03, 0.30) * pow(smoothstep(0.44, 0.86, q.y), 2.0) * smoothstep(-0.1, 0.8, p.x) * cf * (fall * 0.5 + 0.10);
      col = col + vec3f(0.46, 0.20, 0.0) * pow(smoothstep(0.44, 0.84, q.x), 2.0) * smoothstep(-0.05, 0.6, p.y) * max(cf * 0.7, wm) * (fall * 0.4 + 0.10);
      col = col + vec3f(0.0, 0.34, 0.20) * pow(smoothstep(0.42, 0.84, q.y), 2.0) * smoothstep(0.0, 0.8, -p.x) * cf * (fall * 0.5 + 0.08);
      let ax = (in.uv.x - 0.5) * u.res.x / unit;
      let ay = (in.uv.y * u.res.y - u.ctr.y) / unit;
      col = col + vec3f(0.0, 0.20, 0.19) * exp(-sq((ax + 0.66) * 2.1) - sq((ay + 0.08) * 2.9)) * cf * (0.35 + 0.65 * fbm(vec2f(ax * 4.0, ay * 7.0 + time * 0.05)));
      col = col + vec3f(0.34, 0.12, 0.02) * exp(-sq((ax - 0.64) * 2.3) - sq((ay - 0.20) * 3.4)) * max(cf, wm) * (0.20 + 0.60 * fbm(vec2f(ax * 5.0 + 3.0, ay * 6.0 - time * 0.04)));
      for (var k = 0; k < 3; k = k + 1) {
        let fk = f32(k);
        let x = ax * (1.0 - 0.12 * fk);
        let wave = 0.13 * sin(x * (2.1 + 0.7 * fk) + time * (0.10 + 0.03 * fk) + fk * 2.4) + 0.20 * (fbm(vec2f(x * 1.5 + fk * 7.0, time * 0.035)) - 0.5);
        var y0 = -0.22 + 0.09 * fk - x * (0.17 - 0.05 * fk);
        if (k == 2) { y0 = 0.17 + x * 0.20; }
        let dy = p.y - (y0 + wave);
        var band = exp(dy * (6.2 + 1.8 * fk));
        if (dy > 0.0) { band = exp(-dy * dy * 1900.0); }
        let fold = noise2(vec2f(x * 26.0 + wave * 30.0 + fk * 11.0, time * 0.14));
        let fold2 = noise2(vec2f(x * 71.0 - time * 0.18, fk * 5.0));
        let patchy = smoothstep(0.28, 0.80, fbm(vec2f(x * 1.9 - time * 0.04 + fk * 3.0, fk * 9.0)));
        let mixx = clamp(x * 0.62 + 0.5 + 0.12 * fk, 0.0, 1.0);
        var tone = mix(vec3f(0.0, 0.52, 0.66), vec3f(0.06, 0.22, 0.95), smoothstep(0.0, 0.52, mixx));
        tone = mix(tone, vec3f(0.46, 0.10, 0.82), smoothstep(0.52, 1.0, mixx));
        tone = mix(tone, vec3f(0.92, 0.10, 0.46), smoothstep(0.70, 1.0, mixx) * cf);
        tone = mix(tone, vec3f(0.0, 0.80, 0.46), (1.0 - smoothstep(0.0, 0.34, mixx)) * cf * 0.8);
        tone = mix(tone, mix(vec3f(0.98, 0.52, 0.08), vec3f(0.90, 0.10, 0.50), mixx), wm * (1.0 - 0.3 * fk));
        var amt = 0.62 - 0.12 * fk;
        if (k == 2) { amt = 0.22; }
        col = col + tone * band * patchy * (0.14 + 1.25 * pow(fold, 2.4) + 0.45 * fold2 * fold2) * amt * u.look.y;
      }
      let a = atan2(p.y, p.x);
      let ray = noise2(vec2f(a * 11.0 + time * 0.07, time * 0.11)) * noise2(vec2f(a * 27.0 - time * 0.09, 3.0));
      let cp = u.ctr.z / unit;
      col = col + vec3f(0.05, 0.18, 0.70) * pow(ray, 2.0) * exp(-max(r - cp, 0.0) * 3.8) * 0.85 * u.opt.y;
      col = col + vec3f(0.02, 0.11, 0.62) * exp(-r * 5.2) * 0.42 * (0.8 + 0.2 * voice()) * (0.35 + 0.65 * u.opt.y);
      return vec4f(col * u.ctr.w * 0.82, 1.0);
    }
  `;
    const blitCode = `diagnostic(off,derivative_uniformity);
    @group(0) @binding(0) var src: texture_2d<f32>;
    @group(0) @binding(1) var smp: sampler;
    struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
    @vertex fn vs_main(@builtin(vertex_index) vi: u32) -> O {
      var o: O;
      let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
      o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
      o.uv = vec2f(p.x, 1.0 - p.y);
      return o;
    }
    @fragment fn fs_main(in: O) -> @location(0) vec4f {
      return textureSampleLevel(src, smp, in.uv, 0.0);
    }
    @fragment fn fs_down(in: O) -> @location(0) vec4f {
      let d = 1.0 / vec2f(textureDimensions(src));
      var c = textureSampleLevel(src, smp, in.uv, 0.0).rgb * 4.0;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(-d.x, -d.y), 0.0).rgb;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(d.x, -d.y), 0.0).rgb;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(-d.x, d.y), 0.0).rgb;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(d.x, d.y), 0.0).rgb;
      return vec4f(c / 8.0, 1.0);
    }
    @fragment fn fs_up(in: O) -> @location(0) vec4f {
      let d = 1.0 / vec2f(textureDimensions(src));
      var c = textureSampleLevel(src, smp, in.uv + vec2f(-d.x, 0.0), 0.0).rgb * 2.0;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(d.x, 0.0), 0.0).rgb * 2.0;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(0.0, -d.y), 0.0).rgb * 2.0;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(0.0, d.y), 0.0).rgb * 2.0;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(-d.x, -d.y), 0.0).rgb;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(d.x, -d.y), 0.0).rgb;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(-d.x, d.y), 0.0).rgb;
      c = c + textureSampleLevel(src, smp, in.uv + vec2f(d.x, d.y), 0.0).rgb;
      return vec4f(c / 12.0, 1.0);
    }
  `;
    const ribbonCode = common + `
    struct O { @builtin(position) pos: vec4f, @location(0) across: f32, @location(1) col: vec3f };
    fn fiberOffset(p: vec3f, tg: vec3f, t: f32, k: f32, count: f32, width: f32, ph: f32) -> vec3f {
      if (k < 0.5) { return p; }
      let n = perpOf(tg);
      let th = 6.2831 * k / count + t * (2.4 + 2.6 * h11(k * 3.3 + ph)) + ph - u.res.z * (0.22 + 0.28 * h11(k * 5.1));
      let spread = 0.12 + 0.88 * sin(PI * pow(clamp(t, 0.0, 1.0), 0.62));
      let r = width * spread * (0.30 + 0.70 * h11(k * 7.3 + ph));
      return p + n * cos(th) * r + vec3f(0.0, 0.0, 1.0) * sin(th) * r;
    }
    @vertex fn vs_main(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
      var cls = 0u;
      var id = ii;
      var nseg = 64u;
      var bi = 0u;
      var sj = 0u;
      var tw = 0u;
      var fk = 0u;
      var seg = 0u;
      if (id < 5376u) {
        cls = 0u; nseg = 64u; seg = id % 64u; fk = (id / 64u) % 12u; bi = id / 768u;
      } else if (id < 14016u) {
        id = id - 5376u; cls = 1u; nseg = 48u; seg = id % 48u; fk = (id / 48u) % 5u; bi = TOPICS + id / 240u;
      } else if (id < 26400u) {
        id = id - 14016u; cls = 2u; nseg = 32u; seg = id % 32u; fk = (id / 32u) % 3u; sj = (id / 96u) % 3u; bi = id / 288u;
      } else {
        id = id - 26400u; cls = 3u; nseg = 16u; seg = id % 16u; tw = (id / 16u) % 2u; sj = (id / 32u) % 3u; bi = id / 96u;
      }
      var ends = array<f32, 6>(0.0, 1.0, 0.0, 0.0, 1.0, 1.0);
      var sides = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
      let side = sides[vi];
      let t = (f32(seg) + ends[vi]) / f32(nseg);
      let dt = 0.5 / f32(nseg);
      let time = u.res.z;
      let pt = u.ext.w;
      let unit = u.res.w;
      var br: Br;
      var pa: vec3f;
      var pm: vec3f;
      var pb: vec3f;
      var width = 1.0;
      var alpha = 0.0;
      var ct = t;
      let bseed = h11(f32(bi) * 21.7 + 2.0);
      let life = growth(bi);
      var tip = 0.0;
      if (cls <= 1u) {
        br = mainDef(bi);
        let tm = t * life.x;
        ct = tm;
        pm = mainPos(br, tm);
        pa = mainPos(br, tm - dt);
        pb = mainPos(br, tm + dt);
        tip = exp(-sq((1.0 - t) * 22.0)) * (1.0 - smoothstep(0.86, 1.0, life.x)) * step(0.02, life.x);
        let tg = pb - pa;
        var cnt = 12.0;
        var w = unit * 0.026;
        if (cls == 1u) { cnt = 5.0; w = unit * 0.016; }
        let k = f32(fk);
        pm = fiberOffset(pm, tg, tm, k, cnt, w, br.ph);
        pa = fiberOffset(pa, tg, tm - dt, k, cnt, w, br.ph);
        pb = fiberOffset(pb, tg, tm + dt, k, cnt, w, br.ph);
        if (cls == 0u) {
          if (fk == 0u) { width = mix(3.0, 1.4, t); alpha = mix(0.80, 0.80, t); }
          else { width = 0.8; alpha = mix(0.30, 0.28, t) * (0.5 + h11(k * 11.0 + br.ph)); }
        } else {
          if (fk == 0u) { width = mix(1.7, 0.8, t); alpha = 0.30; }
          else { width = 0.7; alpha = 0.12; }
          alpha = alpha * ss(1.0, 0.45, t);
          alpha = alpha * (0.55 + 0.9 * h11(f32(bi) * 8.3)) * (1.0 - life.y) * step(0.001, life.x);
        }
      } else {
        var sb = subDef(bi, sj);
        let seed = f32(bi) * 17.0 + f32(sj) * 3.1 + 5.0;
        let period = 8.0 + 8.0 * h11(seed * 4.1);
        let cyc = fract(time / period + h11(seed * 6.7));
        let grow = smoothstep(0.0, 0.30, cyc);
        let gone = smoothstep(0.82, 1.0, cyc);
        var reach = grow;
        if (cls == 3u) {
          let ts = 0.34 + 0.32 * f32(tw);
          let o = smallPos(sb, ts);
          let tg0 = normalize(smallPos(sb, ts + 0.03) - smallPos(sb, ts - 0.03));
          var s = 1.0;
          if (tw == 0u) { s = -1.0; }
          br = forkDef(o, tg0, sb.len * 1.7, seed * 2.0 + f32(tw) * 9.0, s);
          reach = clamp((grow - ts) / max(1.0 - ts, 0.01), 0.0, 1.0);
        } else {
          br = sb;
        }
        let tt = t * reach;
        pm = smallPos(br, tt);
        pa = smallPos(br, tt - dt);
        pb = smallPos(br, tt + dt);
        ct = 0.28 + 0.72 * t;
        if (cls == 2u) {
          let tg = pb - pa;
          let k = f32(fk);
          pm = fiberOffset(pm, tg, tt, k, 3.0, unit * 0.008, br.ph);
          pa = fiberOffset(pa, tg, tt - dt, k, 3.0, unit * 0.008, br.ph);
          pb = fiberOffset(pb, tg, tt + dt, k, 3.0, unit * 0.008, br.ph);
          if (fk == 0u) { width = mix(1.3, 0.6, t); alpha = 0.34; } else { width = 0.6; alpha = 0.14; }
        } else {
          width = 0.6; alpha = 0.15;
        }
        alpha = alpha * (1.0 - t * 0.65) * (1.0 - gone) * step(0.001, reach);
        let pts = 0.26 + 0.21 * f32(sj) + 0.12 * h11(seed);
        alpha = alpha * clamp((life.x - pts) / 0.12, 0.0, 1.0) * (1.0 - life.y);
      }
      let s0 = project(pm);
      let s1 = project(pb);
      let s2 = project(pa);
      var dir = s1.xy - s2.xy;
      dir = dir / max(length(dir), 0.0001);
      let nrm = vec2f(-dir.y, dir.x);
      let depth = clamp(1.0 - pm.z / unit * 1.1, 0.30, 1.6);
      let wpx = width * pt * s0.z;
      let hw = max(wpx * 1.35, 1.1);
      alpha = alpha * clamp(wpx / max(hw / 1.35, 0.001), 0.35, 1.0);
      let screen = s0.xy + nrm * side * hw;
      let isTopic = bi < TOPICS;
      if (isTopic) { alpha = alpha * u.opt.x; }
      let ph2 = h11(f32(bi) * 31.0 + f32(sj));
      let pulseAt = fract(time * (0.14 + 0.10 * bseed) + ph2) * 1.6 - 0.3;
      var dp = ct - pulseAt;
      var boost = exp(-dp * dp * 700.0) * 3.2;
      if (dp < 0.0) { boost = boost + exp(-dp * dp * 45.0) * 0.8; }
      if (isTopic) {
        let pulse2 = fract(time * (0.14 + 0.10 * bseed) + ph2 + 0.5) * 1.6 - 0.3;
        dp = ct - pulse2;
        boost = boost + exp(-dp * dp * 900.0) * 2.4;
      }
      let dist = length(s0.xy - u.ctr.xy) / unit;
      let wf = fract(time / 5.5) * 1.45;
      let wave = exp(-sq((dist - wf) * 11.0)) * (1.0 - wf / 1.45) * 1.7;
      boost = boost + tip * 5.0;
      var col = ramp(ct, bseed);
      var share = 0.90;
      if (isTopic) { share = 1.0; }
      col = mix(col, tc(bi) * 1.3, u.look.w * share * ss(0.01, 0.40, ct));
      col = mix(col, mix(vec3f(1.0, 0.60, 0.22), vec3f(0.95, 0.22, 0.62), bseed), u.misc.w * 0.85 * ss(0.0, 0.5, ct));
      col = mix(col, mix(vec3f(0.70, 0.90, 1.0), mix(tc(bi), vec3f(1.0), 0.40), u.look.w), clamp(boost * 0.28, 0.0, 0.8));
      alpha = alpha * (1.0 + boost + wave) * depth;
      if (cls == 0u && bi == u32(u.misc.x)) {
        let br2 = smoothstep(0.52, 0.96, t);
        let dash = smoothstep(0.42, 0.62, noise2(vec2f(t * 55.0 - time * 2.4, f32(fk) * 3.7)));
        alpha = alpha * mix(1.0, dash * 0.85, br2);
      }
      alpha = alpha * smoothstep(0.0, 0.035, ct) ;
      var o: O;
      o.pos = toClip(screen);
      o.across = side;
      o.col = col * alpha * u.ctr.w * u.look.x;
      return o;
    }
    @fragment fn fs_main(in: O) -> @location(0) vec4f {
      let x = in.across;
      let prof = exp(-x * x * 5.0) + 0.10 * (1.0 - x * x);
      return vec4f(in.col * prof, 1.0);
    }
  `;
    const dotCode = common + `
    struct O { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) col: vec3f, @location(2) shape: f32 };
    @vertex fn vs_main(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
      var corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
      let c = corners[vi];
      let time = u.res.z;
      let pt = u.ext.w;
      let unit = u.res.w;
      var screen = vec2f(-100.0);
      var size = 1.0;
      var col = vec3f(0.0);
      var shape = 0.0;
      let fi = f32(ii);
      let r1 = h11(fi * 1.13 + 0.7);
      let r2 = h11(fi * 2.31 + 4.1);
      let r3 = h11(fi * 3.71 + 9.2);
      let r4 = h11(fi * 5.17 + 2.9);
      let r5 = h11(fi * 7.93 + 6.3);
      let r6 = h11(fi * 11.3 + 8.8);
      if (ii < 1600u) {
        screen = vec2f(r1, r2) * u.res.xy;
        let tw = 0.65 + 0.35 * sin(time * (0.6 + 2.0 * r4) + r5 * 40.0);
        let b = pow(r3, 5.0);
        size = (0.9 + 2.4 * b) * pt;
        col = mix(vec3f(0.30, 0.50, 1.0), vec3f(0.85, 0.93, 1.0), r6) * (0.10 + 1.3 * b) * tw;
      } else if (ii < 10600u) {
        let r = 0.14 + pow(r1, 0.8) * 1.25;
        let arm = floor(r2 * 3.0);
        let a = arm * 2.0944 + r * 3.8 + (r3 - 0.5) * (r4 + 0.2) * 1.5 + time * 0.035 / (0.35 + r);
        var q = vec3f(cos(a) * r * u.ext.x * 0.60, sin(a) * r * 0.33, sin(a) * r * 0.55);
        q.y = q.y + (r5 - 0.5) * 0.07;
        let tq = rot(-0.20) * q.xy;
        let s = project(vec3f(tq, q.z) * unit);
        screen = s.xy;
        size = (0.8 + 2.0 * pow(r6, 3.0)) * pt * s.z;
        let inner = smoothstep(u.ctr.z * 1.2, u.ctr.z * 2.4, length(screen - u.ctr.xy));
        let tw = 0.7 + 0.3 * sin(time * (1.0 + 2.0 * r4) + r5 * 30.0);
        col = mix(vec3f(0.18, 0.40, 1.0), vec3f(0.55, 0.30, 1.0), smoothstep(0.3, 1.1, r)) * (0.14 + 0.55 * pow(r6, 2.0)) * tw * inner * ss(1.45, 0.5, r);
        if (r5 > 0.93) { col = col * 2.6; }
      } else if (ii < 23600u) {
        let b = u32(floor(r1 * 43.0)) % 43u;
        let t = fract(r2 + time * (0.012 + 0.045 * r3));
        let br = mainDef(b);
        var p = mainPos(br, t);
        let spread = (0.006 + 0.055 * sin(PI * t)) * unit * r4 * r4;
        let dir = normalize(vec3f(r5 - 0.5, r6 - 0.5, h11(fi * 13.1) - 0.5) + vec3f(0.0001));
        p = p + dir * spread + vec3f(sin(time * 0.7 + fi), cos(time * 0.6 + fi * 1.7), 0.0) * unit * 0.004;
        let s = project(p);
        screen = s.xy;
        let depth = clamp(1.0 - p.z / unit * 1.1, 0.30, 1.6);
        size = (0.8 + 2.6 * pow(r3, 4.0)) * pt * s.z;
        let tw = 0.55 + 0.45 * sin(time * (1.5 + 4.0 * r5) + r6 * 50.0);
        var a = sqrt(max(sin(PI * t), 0.0)) * tw * (0.28 + 1.4 * pow(r6, 6.0)) * depth;
        if (b < TOPICS) { a = a * 1.35 * u.opt.x; }
        a = a * u.look.x;
        let gl = growth(b);
        a = a * mix(0.22, 1.0, smoothstep(t - 0.08, t + 0.08, gl.x)) * (1.0 - 0.7 * gl.y);
        var base = mix(ramp(t, h11(f32(b) * 21.7 + 2.0)), tc(b), u.look.w * 0.85 * ss(0.05, 0.5, t));
        base = mix(base, vec3f(1.0, 0.55, 0.35), u.misc.w * 0.8);
        col = mix(base, vec3f(0.8, 0.93, 1.0), pow(r5, 4.0)) * a;
      } else if (ii < 29000u) {
        col = vec3f(0.0);
      } else if (ii < 30200u) {
        let di = u32(u.misc.x);
        let br = mainDef(di);
        let life = fract(r1 + time * (0.09 + 0.10 * r2));
        let t = 0.56 + 0.44 * pow(r3, 0.6);
        var p = mainPos(br, t);
        let outward = normalize(br.d.xy - br.a.xy);
        let vel = vec3f(outward.x * (0.03 + 0.17 * r4) + (r5 - 0.5) * 0.09, -(0.02 + 0.20 * r6 * r6) + (r4 - 0.5) * 0.05, (r2 - 0.5) * 0.2) * unit;
        p = p + vel * life + vec3f(sin(life * 9.0 + fi), cos(life * 7.0 + fi * 2.0), 0.0) * unit * 0.012 * life;
        let s = project(p);
        screen = s.xy;
        size = (0.9 + 3.2 * pow(r5, 3.0)) * pt * (1.0 - life * 0.5);
        var tone = vec3f(0.70, 0.92, 1.0);
        if (r6 > 0.80) { tone = vec3f(1.0, 0.78, 0.46); }
        tone = mix(tone, mix(tc(di), vec3f(1.0, 0.92, 0.55), step(0.62, r6)), u.look.w);
        let tw = 0.6 + 0.4 * sin(time * 9.0 * r5 + fi);
        col = tone * pow(max(sin(PI * life), 0.0), 0.8) * (0.35 + 1.3 * pow(r4, 3.0)) * tw * u.opt.x;
      } else if (ii < 30221u) {
        let k = ii - 30200u;
        let n = k / 3u;
        let lay = k % 3u;
        let br = mainDef(n);
        let s = project(br.d);
        screen = s.xy;
        let beat = fract(time * 0.45 + f32(n) * 0.37);
        var warm = vec3f(0.35, 0.68, 1.0);
        if (n == u32(u.misc.x)) { warm = vec3f(0.62, 0.90, 1.0); }
        warm = mix(warm, tc(n), u.look.w);
        if (lay == 0u) { size = 9.0 * pt; col = vec3f(0.80, 0.94, 1.0) * 2.6; }
        else if (lay == 1u) { size = 54.0 * pt; col = warm * 0.34; shape = 3.0; }
        else { size = (10.0 + 30.0 * beat) * pt; col = warm * (1.0 - beat) * 0.75; shape = 2.0; }
        col = col * u.opt.x;
      } else {
        let base = vec2f(r1, r2 * 0.96);
        let drift = vec2f(sin(time * (0.05 + 0.06 * r3) + r4 * 20.0), cos(time * (0.04 + 0.05 * r5) + r6 * 20.0)) * 26.0 * pt;
        screen = base * u.res.xy + drift;
        size = (7.0 + 40.0 * pow(r3, 2.5)) * pt;
        let away = smoothstep(0.18, 0.55, length((screen - u.ctr.xy) / unit * vec2f(0.75, 1.0)));
        var tone = mix(vec3f(0.10, 0.36, 1.0), vec3f(0.45, 0.22, 1.0), r4);
        tone = mix(tone, tc(u32(r6 * 6.99)), u.look.w * 0.75);
        tone = mix(tone, mix(vec3f(1.0, 0.55, 0.15), vec3f(0.90, 0.20, 0.60), r4), u.misc.w);
        col = tone * (0.085 + 0.13 * r5) * away * (0.7 + 0.3 * sin(time * 0.5 + r6 * 30.0));
        shape = 1.0;
      }
      var o: O;
      let sz = max(size, 1.0);
      o.pos = toClip(screen + c * sz);
      o.q = c;
      o.col = col * u.ctr.w * u.opt.w * min(size / sz, 1.0);
      o.shape = shape;
      return o;
    }
    @fragment fn fs_main(in: O) -> @location(0) vec4f {
      let d = length(in.q);
      var a = exp(-d * d * 4.5) * ss(1.0, 0.7, d);
      if (in.shape > 2.5) { a = exp(-d * d * 5.5) * ss(1.0, 0.5, d); }
      else if (in.shape > 1.5) { a = exp(-sq((d - 0.82) * 15.0)); }
      else if (in.shape > 0.5) { a = ss(1.0, 0.84, d) * (0.55 + 0.45 * d * d); }
      return vec4f(in.col * a, 1.0);
    }
  `;
    const coreCode = common + `
    struct O { @builtin(position) pos: vec4f, @location(0) s: vec2f };
    @vertex fn vs_main(@builtin(vertex_index) vi: u32) -> O {
      var corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
      let c = corners[vi] * 4.4;
      var o: O;
      o.pos = toClip(u.ctr.xy + c * u.ctr.z);
      o.s = c;
      return o;
    }
    fn h31(p: vec3f) -> f32 {
      var q = fract(p * 0.1031);
      q = q + dot(q, vec3f(q.z, q.y, q.x) + 31.32);
      return fract((q.x + q.y) * q.z);
    }
    fn noise3(p: vec3f) -> f32 {
      let i = floor(p);
      let f = fract(p);
      let w = f * f * (3.0 - 2.0 * f);
      let a = mix(mix(h31(i), h31(i + vec3f(1.0, 0.0, 0.0)), w.x), mix(h31(i + vec3f(0.0, 1.0, 0.0)), h31(i + vec3f(1.0, 1.0, 0.0)), w.x), w.y);
      let b = mix(mix(h31(i + vec3f(0.0, 0.0, 1.0)), h31(i + vec3f(1.0, 0.0, 1.0)), w.x), mix(h31(i + vec3f(0.0, 1.0, 1.0)), h31(i + vec3f(1.0, 1.0, 1.0)), w.x), w.y);
      return mix(a, b, w.z);
    }
    @fragment fn fs_main(in: O) -> @location(0) vec4f {
      let time = u.res.z;
      let d = length(in.s);
      let v = voice();
      let aa = 1.3 / max(u.ctr.z, 1.0);
      let m = ss(1.0 + aa, 1.0 - aa, d);
      let nz = sqrt(max(1.0 - d * d, 0.0));
      var p3 = vec3f(in.s, nz);
      let xz = rot(time * 0.22) * vec2f(p3.x, p3.z);
      p3 = vec3f(xz.x, p3.y, xz.y);
      let w = noise3(p3 * 1.15 + vec3f(0.0, -time * 0.16, 0.0));
      let n = noise3(p3 * 1.45 + vec3f(w * 1.7, time * 0.11, w * 1.2));
      let n2 = noise3(p3 * 1.9 + vec3f(n * 1.9 - time * 0.09, w * 1.4, time * 0.07));
      let band1 = exp(-sq((n - 0.52) * 17.0));
      let band2 = exp(-sq((n2 - 0.46) * 22.0));
      var sph = vec3f(0.001, 0.004, 0.030);
      sph = sph + vec3f(0.006, 0.040, 0.26) * smoothstep(0.15, 0.95, w);
      sph = sph + vec3f(0.18, 0.06, 0.50) * smoothstep(0.40, 0.95, n) * 0.26;
      sph = sph + vec3f(0.10, 0.52, 1.0) * band1 * (0.16 + 0.30 * v) * (0.25 + 0.75 * nz);
      sph = sph + vec3f(0.48, 0.34, 1.0) * band2 * (0.10 + 0.22 * v) * (0.25 + 0.75 * nz);
      sph = sph + vec3f(0.08, 0.40, 1.0) * pow(1.0 - nz, 2.2) * 1.75;
      sph = sph + vec3f(0.45, 0.80, 1.0) * pow(1.0 - nz, 9.0) * 1.8;
      let hl = in.s - vec2f(-0.46, -0.55);
      sph = sph + vec3f(0.65, 0.84, 1.0) * exp(-dot(hl, hl) * 15.0) * 0.40;
      sph = sph + vec3f(0.10, 0.30, 1.0) * exp(-d * d * 5.5) * (0.18 + 0.36 * v);
      let out1 = max(d - 1.0, 0.0);
      var glow = vec3f(0.08, 0.38, 1.0) * exp(-out1 * 7.5) * (0.42 + 0.42 * v);
      glow = glow + vec3f(0.06, 0.13, 0.75) * exp(-out1 * 1.5) * 0.12;
      glow = glow + vec3f(0.55, 0.85, 1.0) * exp(-sq((d - 1.0) * 32.0)) * 0.75;
      let ang = atan2(in.s.y, in.s.x) / 6.2831 + 0.5;
      let cnt = 132.0;
      let idx = floor(ang * cnt);
      let fr = fract(ang * cnt) - 0.5;
      let thick = abs(fr) * 6.2831 / cnt * d * u.ctr.z;
      let ln = 1.0 - smoothstep(0.55 * u.ext.w, 1.5 * u.ext.w, thick);
      let amp = 0.035 + 0.38 * v * pow(noise2(vec2f(idx * 0.23, time * 2.4)), 1.7) + 0.07 * noise2(vec2f(idx * 0.71, time * 4.0));
      let inner = 1.14;
      let spike = ln * smoothstep(inner - aa, inner + aa, d) * ss(inner + amp + aa, inner + amp - aa, d);
      glow = glow + vec3f(0.42, 0.80, 1.0) * spike * 1.25 * (1.0 - (d - inner) / (amp + 0.02) * 0.55);
      let ripple = fract(time * 0.38);
      glow = glow + vec3f(0.20, 0.55, 1.0) * exp(-sq((d - 1.2 - ripple * 2.4) * 26.0)) * (1.0 - ripple) * 0.55;
      glow = glow * ss(4.3, 2.6, d);
      var rings = vec3f(0.0);
      for (var k = 0; k < 3; k = k + 1) {
        let fk = f32(k);
        let rad = 1.62 + 0.44 * fk;
        var dirSign = 1.0;
        if (k == 1) { dirSign = -1.0; }
        let tilt = 1.20 - 0.10 * fk;
        let ry = rad * cos(tilt);
        let roll = (fk - 1.0) * 0.58 + 0.16 * sin(time * 0.11 + fk) - 0.12;
        let q0 = rot(-roll) * in.s;
        let q = vec2f(q0.x / rad, q0.y / ry);
        let l = max(length(q), 0.001);
        let grad = length(vec2f(q.x / rad, q.y / ry)) / l;
        let dist = abs(l - 1.0) / max(grad, 0.001) * u.ctr.z / u.ext.w;
        let a = atan2(q.y, q.x);
        let head = fract((a * dirSign - time * (0.55 - 0.08 * fk) - fk * 2.1) / 6.2831);
        let comet = pow(head, 5.0);
        var br = 0.07 + 0.85 * comet;
        if (sin(a) > 0.0 && d < 1.03) { br = br * 0.0; }
        let ln2 = exp(-sq(dist / (0.65 + 0.9 * comet))) + 0.16 * exp(-sq(dist / (4.0 + 5.0 * comet)));
        rings = rings + mix(vec3f(0.16, 0.42, 1.0), vec3f(0.72, 0.90, 1.0), comet) * ln2 * br;
        let hp = vec2f(cos(time * (0.55 - 0.08 * fk) * dirSign + fk * 2.1 * dirSign) , sin(time * (0.55 - 0.08 * fk) * dirSign + fk * 2.1 * dirSign));
        let hs = rot(roll) * vec2f(hp.x * rad, hp.y * ry);
        var spark = exp(-sq(length(in.s - hs) * u.ctr.z / u.ext.w / 2.6));
        if (hp.y > 0.0 && length(hs) < 1.03) { spark = 0.0; }
        rings = rings + vec3f(0.80, 0.93, 1.0) * spark * 1.4;
      }
      let k = u.opt.y;
      let col = (sph * m + glow * (1.0 - m) + rings) * k * u.ctr.w;
      return vec4f(col, m * 0.96 * k);
    }
  `;
    const compCode = common + `
    @group(0) @binding(1) var sceneTex: texture_2d<f32>;
    @group(0) @binding(2) var bloomTex: texture_2d<f32>;
    @group(0) @binding(3) var smp: sampler;
    struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
    @vertex fn vs_main(@builtin(vertex_index) vi: u32) -> O {
      var o: O;
      let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
      o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
      o.uv = vec2f(p.x, 1.0 - p.y);
      return o;
    }
    @fragment fn fs_main(in: O) -> @location(0) vec4f {
      let scene = textureSampleLevel(sceneTex, smp, in.uv, 0.0).rgb;
      let bloom = textureSampleLevel(bloomTex, smp, in.uv, 0.0).rgb;
      var c = scene + bloom * 0.24;
      let rel = (in.uv * u.res.xy - u.ctr.xy) / u.res.w;
      let streak = exp(-abs(rel.y) * 150.0) * exp(-abs(rel.x) * 2.6) + 0.22 * exp(-abs(rel.y) * 26.0) * exp(-abs(rel.x) * 3.4);
      c = c + vec3f(0.08, 0.28, 0.90) * streak * 0.38 * smoothstep(u.ctr.z * 0.9, u.ctr.z * 1.6, abs(in.uv.x * u.res.x - u.ctr.x)) * u.opt.y;
      let hole = vec2f(rel.x * 1.5, rel.y * 2.6);
      c = c * (1.0 - u.look.z * 0.82 * exp(-dot(hole, hole) * 1.6));
      c = vec3f(1.0) - exp(-c * 1.12);
      c = pow(max(c, vec3f(0.0)), vec3f(1.22));
      let px = in.uv * u.res.xy;
      let base = vec3f(0.0118, 0.0196, 0.0392);
      let wob = (in.uv.x - 0.5) * (in.uv.x - 0.5);
      var startY = 0.60;
      if (u.ext.z > 0.5) { startY = 0.55; }
      let low = smoothstep(startY, startY + 0.24, in.uv.y + wob * 0.10 * (1.0 - u.ext.z));
      let center = 1.0 - smoothstep(0.18, 0.52, abs(in.uv.x - 0.5));
      c = c * (1.0 - low * u.opt.z * mix(0.45, 0.82, max(center, u.ext.z)));
      c = c * (1.0 - ss(0.13, 0.0, in.uv.y) * 0.45 * u.opt.z);
      let vg = (in.uv - vec2f(0.5)) * vec2f(1.0, 1.0);
      c = c * (1.0 - dot(vg, vg) * 0.55);
      c = base + c * (vec3f(1.0) - base);
      let edge = smoothstep(0.90, 1.0, in.uv.y) * u.misc.y;
      c = mix(c, base, edge);
      let top = ss(0.12, 0.0, in.uv.y) * u.misc.z;
      c = mix(c, base, top);
      c = c + vec3f((h21(px + vec2f(fract(u.res.z) * 91.0, 0.0)) - 0.5) / 190.0);
      return vec4f(c, 1.0);
    }
  `;
    const make = (code) => device.createShaderModule({ code });
    frame.state.mods = {
      bg: make(bgCode),
      blit: make(blitCode),
      ribbon: make(ribbonCode),
      dot: make(dotCode),
      core: make(coreCode),
      comp: make(compCode)
    };
    frame.state.ub = device.createBuffer({ size: 14 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    frame.state.smp = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    frame.state.fixed = null;
    frame.state.size = "";
    frame.state.compFormat = null;
  }
  function render(device, frame) {
    const st = frame.state;
    const hdr = "rgba16float";
    const W = frame.output.width;
    const H = frame.output.height;
    if (!st.fixed) {
      const add = { color: { srcFactor: "one", dstFactor: "one", operation: "add" }, alpha: { srcFactor: "one", dstFactor: "one", operation: "add" } };
      const over = { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" } };
      const pipe = (mod, fs, blend) => device.createRenderPipeline({
        layout: "auto",
        vertex: { module: mod, entryPoint: "vs_main" },
        fragment: { module: mod, entryPoint: fs, targets: [blend ? { format: hdr, blend } : { format: hdr }] },
        primitive: { topology: "triangle-list" }
      });
      st.fixed = {
        bg: pipe(st.mods.bg, "fs_main", null),
        blit: pipe(st.mods.blit, "fs_main", null),
        down: pipe(st.mods.blit, "fs_down", null),
        up: pipe(st.mods.blit, "fs_up", add),
        ribbon: pipe(st.mods.ribbon, "fs_main", add),
        dot: pipe(st.mods.dot, "fs_main", add),
        core: pipe(st.mods.core, "fs_main", over)
      };
    }
    if (st.compFormat !== frame.output.format) {
      st.comp = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: st.mods.comp, entryPoint: "vs_main" },
        fragment: { module: st.mods.comp, entryPoint: "fs_main", targets: [{ format: frame.output.format }] },
        primitive: { topology: "triangle-list" }
      });
      st.compFormat = frame.output.format;
    }
    const key = W + "x" + H;
    if (st.size !== key) {
      if (st.textures) st.textures.forEach((t) => t.destroy());
      const tex = (w2, h2) => device.createTexture({
        size: [Math.max(1, w2), Math.max(1, h2)],
        format: hdr,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      });
      st.bgTex = tex(Math.ceil(W / 2), Math.ceil(H / 2));
      st.scene = tex(W, H);
      st.mips = [];
      let w = W;
      let h = H;
      for (let i = 0; i < 6; i++) {
        w = Math.max(1, Math.floor(w / 2));
        h = Math.max(1, Math.floor(h / 2));
        st.mips.push(tex(w, h));
      }
      st.textures = [st.bgTex, st.scene].concat(st.mips);
      st.size = key;
    }
    const params = frame.params || {};
    const num = (v, d) => Number.isFinite(Number(v)) && v !== null && v !== void 0 ? Number(v) : d;
    const flag = (v, d) => typeof v === "boolean" ? v : d;
    const portrait = typeof params.portrait === "boolean" ? params.portrait : H > W * 1.15;
    const stage = params.stage || { x: 0, y: 0, width: W };
    const unit = Math.min(W, H);
    const cp = params.center || {};
    const cx = num(cp.x, 50) / 100 * W;
    const cy = num(cp.y, 41) / 100 * H;
    const coreR = unit * (portrait ? 0.128 : 0.083) * num(params.coreSize, 1);
    const sx = Math.min(2, Math.max(1, W / unit));
    const sy = Math.min(1.35, Math.max(1, H / unit));
    const pt = portrait ? unit / 520 : unit / 900;
    const time = num(frame.time, 0) * 1e-3 % 3600 * num(params.speed, 1) + num(params.phase, 12);
    const desk = [[720, 128], [1042, 205], [1128, 428], [968, 578], [470, 578], [312, 424], [402, 200]];
    const phone = [[205, 128], [306, 198], [284, 404], [240, 478], [88, 432], [50, 300], [96, 172]];
    const table = portrait ? phone : desk;
    const refW = portrait ? 390 : 1440;
    const data = new Float32Array(14 * 4);
    data.set([W, H, time, unit], 0);
    data.set([cx, cy, coreR, num(params.intensity, 1)], 4);
    data.set([flag(params.topics, true) ? 1 : 0, flag(params.core, true) ? 1 : 0, num(params.textShade, 1), num(params.particles, 1)], 8);
    data.set([sx, sy, portrait ? 1 : 0, pt], 12);
    const showTopics = flag(params.topics, true);
    const showCore = flag(params.core, true);
    const branches = num(params.branches, 1);
    data.set([2, num(params.fadeBottom, 1), num(params.fadeTop, 0), num(params.warmth, 0)], 16);
    data.set([branches, num(params.aurora, 1), num(params.centerShade, 0), num(params.colorful, 0)], 20);
    for (let i = 0; i < 7; i++) {
      data.set([stage.x + table[i][0] / refW * stage.width, stage.y + table[i][1] / refW * stage.width, 0, 0], 24 + i * 4);
    }
    device.queue.writeBuffer(st.ub, 0, data);
    const enc = device.createCommandEncoder();
    const begin = (view, load) => enc.beginRenderPass({
      colorAttachments: [{ view, loadOp: load, clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: "store" }]
    });
    const ubGroup = (p) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: st.ub } }] });
    const texGroup = (p, t) => device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: t.createView() }, { binding: 1, resource: st.smp }]
    });
    let pass = begin(st.bgTex.createView(), "clear");
    pass.setPipeline(st.fixed.bg);
    pass.setBindGroup(0, ubGroup(st.fixed.bg));
    pass.draw(3);
    pass.end();
    pass = begin(st.scene.createView(), "clear");
    pass.setPipeline(st.fixed.blit);
    pass.setBindGroup(0, texGroup(st.fixed.blit, st.bgTex));
    pass.draw(3);
    if (branches > 0) {
      pass.setPipeline(st.fixed.ribbon);
      pass.setBindGroup(0, ubGroup(st.fixed.ribbon));
      pass.draw(6, 30528);
    }
    pass.setPipeline(st.fixed.dot);
    const dots = ubGroup(st.fixed.dot);
    pass.setBindGroup(0, dots);
    pass.draw(6, branches > 0 ? 23600 : 10600, 0, 0);
    if (showCore) {
      pass.setPipeline(st.fixed.core);
      pass.setBindGroup(0, ubGroup(st.fixed.core));
      pass.draw(6);
    }
    pass.setPipeline(st.fixed.dot);
    pass.setBindGroup(0, dots);
    if (showTopics) pass.draw(6, 1275, 0, 29e3);
    else pass.draw(6, 54, 0, 30221);
    pass.end();
    for (let i = 0; i < st.mips.length; i++) {
      pass = begin(st.mips[i].createView(), "clear");
      pass.setPipeline(st.fixed.down);
      pass.setBindGroup(0, texGroup(st.fixed.down, i === 0 ? st.scene : st.mips[i - 1]));
      pass.draw(3);
      pass.end();
    }
    for (let i = st.mips.length - 2; i >= 0; i--) {
      pass = begin(st.mips[i].createView(), "load");
      pass.setPipeline(st.fixed.up);
      pass.setBindGroup(0, texGroup(st.fixed.up, st.mips[i + 1]));
      pass.draw(3);
      pass.end();
    }
    pass = begin(frame.output.createView(), "clear");
    pass.setPipeline(st.comp);
    pass.setBindGroup(0, device.createBindGroup({
      layout: st.comp.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: st.ub } },
        { binding: 1, resource: st.scene.createView() },
        { binding: 2, resource: st.mips[0].createView() },
        { binding: 3, resource: st.smp }
      ]
    }));
    pass.draw(3);
    pass.end();
    device.queue.submit([enc.finish()]);
  }

  return { setup, render };
})();
