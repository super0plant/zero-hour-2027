/* ==========================================================================
   ZERO HOUR / 2027 — real-time fireworks engine
   No dependencies. Everything below runs locally in the browser.
   ========================================================================== */

(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const rand = (min = 0, max = 1) => min + Math.random() * (max - min);

  /* ------------------------------------------------------------------------
     Colour + emission palettes
     ------------------------------------------------------------------------ */

  const C = {
    ember: [1.25, 0.3, 0.075],
    orange: [1.3, 0.56, 0.145],
    gold: [1.3, 0.86, 0.38],
    champagne: [1.25, 0.98, 0.75],
    white: [1.25, 1.1, 1.0],
    silver: [0.88, 1.0, 1.16],
    acid: [0.82, 1.15, 0.52],
    cyan: [0.26, 0.9, 1.0],
    blue: [0.28, 0.5, 1.0],
    red: [1.3, 0.2, 0.12],
    pink: [1.25, 0.5, 0.58]
  };

  const PALETTES = {
    signal: {
      label: "烽火",
      css: { accent: "#ff5a2b", rgb: "255, 90, 43", soft: "#ffb671" },
      groups: {
        main: [[C.orange, 4], [C.gold, 6], [C.ember, 1], [C.champagne, 2]],
        cool: [[C.white, 5], [C.champagne, 4], [C.gold, 2]],
        glyph: [[C.gold, 5], [C.champagne, 4], [C.white, 1], [C.orange, 1]],
        willow: [[C.gold, 6], [C.champagne, 4], [C.orange, 1]],
        accent: [[C.champagne, 5], [C.white, 3], [C.gold, 2]]
      },
      rare: C.acid,
      horizon: [1.0, 0.22, 0.05]
    },
    aurora: {
      label: "极光",
      css: { accent: "#9dff5b", rgb: "157, 255, 91", soft: "#7ae7ff" },
      groups: {
        main: [[C.cyan, 4], [C.blue, 2], [C.acid, 3], [C.silver, 2]],
        cool: [[C.white, 4], [C.silver, 3], [C.cyan, 2]],
        glyph: [[C.cyan, 3], [C.white, 3], [C.acid, 2], [C.silver, 2]],
        willow: [[C.silver, 5], [C.cyan, 2], [C.champagne, 2], [C.blue, 1]],
        accent: [[C.acid, 3], [C.champagne, 3], [C.white, 2]]
      },
      rare: C.gold,
      horizon: [0.05, 0.28, 0.3]
    },
    cinnabar: {
      label: "朱砂",
      css: { accent: "#ff3d2e", rgb: "255, 61, 46", soft: "#ff8c6e" },
      groups: {
        main: [[C.red, 4], [C.orange, 3], [C.pink, 3], [C.champagne, 1]],
        cool: [[C.white, 4], [C.champagne, 3], [C.pink, 2]],
        glyph: [[C.champagne, 4], [C.white, 3], [C.pink, 2], [C.red, 1]],
        willow: [[C.champagne, 5], [C.gold, 3], [C.pink, 2]],
        accent: [[C.gold, 3], [C.champagne, 3], [C.white, 2]]
      },
      rare: C.gold,
      horizon: [0.45, 0.05, 0.04]
    }
  };

  const ENERGY = {
    peony: 0.55,
    ring: 0.52,
    willow: 0.55,
    crossette: 0.6,
    crackle: 0.28,
    glyph: 0.82
  };

  /* ------------------------------------------------------------------------
     "2027" → target points
     Rasterises the word with the bundled Bebas Neue face (with a hard fallback),
     weighs edges higher than fill, and returns points normalised into a
     [-0.5, 0.5] × [-aspect/2, aspect/2] box (y is up).
     ------------------------------------------------------------------------ */

  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function sampleGlyphShape(text) {
    text = text || "2027";
    const width = 1280;
    const height = 520;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function draw(font, y) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = font;
      try {
        ctx.letterSpacing = "10px";
      } catch (err) {
        /* letterSpacing is a progressive enhancement */
      }
      ctx.fillText(text, width / 2, y);
    }

    draw('400 390px "Bebas Neue", "Arial Narrow", Impact, sans-serif', 258);
    let pixels = ctx.getImageData(0, 0, width, height).data;

    function build() {
      const step = 2;
      const fill = [];
      const edge = [];
      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;
      const isSet = (x, y) =>
        x >= 0 && x < width && y >= 0 && y < height && pixels[(y * width + x) * 4 + 3] > 120;

      for (let y = 8; y < height - 8; y += step) {
        for (let x = 8; x < width - 8; x += step) {
          if (!isSet(x, y)) continue;
          fill.push([x, y]);
          if (
            !isSet(x - step, y) ||
            !isSet(x + step, y) ||
            !isSet(x, y - step) ||
            !isSet(x, y + step)
          ) {
            edge.push([x, y]);
          }
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      return { fill, edge, minX, minY, maxX, maxY };
    }

    let raw = build();
    if (raw.fill.length < 120) {
      /* extremely defensive fallback: a system face always exists */
      draw('900 340px Impact, "Arial Black", sans-serif', 258);
      pixels = ctx.getImageData(0, 0, width, height).data;
      raw = build();
    }

    const bw = Math.max(1, raw.maxX - raw.minX);
    const bh = Math.max(1, raw.maxY - raw.minY);
    const cx = (raw.minX + raw.maxX) / 2;
    const cy = (raw.minY + raw.maxY) / 2;

    function normalise([px, py]) {
      return {
        x: (px - cx) / bw,
        y: -(py - cy) / bw,
        nx: clamp((px - raw.minX) / bw, 0, 1)
      };
    }

    const edge = shuffleInPlace(raw.edge.map(normalise));
    const fill = shuffleInPlace(raw.fill.map(normalise));

    return {
      edge,
      fill,
      aspect: bh / bw,
      count: edge.length + fill.length
    };
  }

  function pickGlyphTargets(shape, count) {
    count = Math.max(120, Math.floor(count));
    const edgeTake = Math.min(shape.edge.length, Math.round(count * 0.64));
    const fillTake = Math.min(shape.fill.length, count - edgeTake);
    const result = shape.edge.slice(0, edgeTake).concat(shape.fill.slice(0, fillTake));
    if (result.length < count) {
      const extra = shape.edge.slice(edgeTake).concat(shape.fill.slice(fillTake));
      const n = Math.min(extra.length, count - result.length);
      for (let i = 0; i < n; i++) result.push(extra[i]);
    }
    return result;
  }

  /* ------------------------------------------------------------------------
     Particle look-dev (shared by WebGL and Canvas2D)
     ------------------------------------------------------------------------ */

  function particleLook(p) {
    const u = clamp(p.age / p.life, 0, 1);
    let tw = 1;
    if (p.twinkle > 0) {
      tw = 1 - p.twinkle + p.twinkle * (0.5 + 0.5 * Math.sin(p.age * p.twinkleFreq + p.twinklePhase));
    }
    let alpha;
    if (p.guided) {
      alpha = p.bright * Math.min(1, p.age / 0.05) * (0.88 + 0.12 * tw);
    } else {
      alpha = p.bright * Math.min(1, p.age / 0.04) * Math.pow(1 - u, 0.92) * tw;
    }
    const heat = p.hot
      ? clamp(1 - p.age / Math.max(0.12, p.life * 0.44), 0, 1) * p.hot
      : 0;
    const size = p.size * (p.shrink ? Math.pow(1 - u, 0.42) : 1);
    return {
      alpha: clamp(alpha, 0, 1),
      r: p.r + (1 - p.r) * heat,
      g: p.g + (1 - p.g) * heat,
      b: p.b + (1 - p.b) * heat,
      size,
      u
    };
  }

  /* ------------------------------------------------------------------------
     WebGL2 renderer — instanced soft sprites, additive light, shader sky.
     No framebuffers, no external textures, no postprocessing downloads.
     ------------------------------------------------------------------------ */

  class WebGLRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance"
      });
      if (!gl) throw new Error("WebGL2 is not available");
      this.gl = gl;
      this.kind = "webgl2";
      this.maxInstances = 46000;
      this.instanceData = new Float32Array(this.maxInstances * 10);
      this.instanceCount = 0;
      this.width = 0;
      this.height = 0;
      this.cssWidth = 1;
      this.cssHeight = 1;
      this._init();
    }

    _compile(type, source) {
      const gl = this.gl;
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error("Shader compile failed: " + log);
      }
      return shader;
    }

    _program(vertexSource, fragmentSource) {
      const gl = this.gl;
      const program = gl.createProgram();
      const vs = this._compile(gl.VERTEX_SHADER, vertexSource);
      const fs = this._compile(gl.FRAGMENT_SHADER, fragmentSource);
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error("Program link failed: " + gl.getProgramInfoLog(program));
      }
      return program;
    }

    _init() {
      const gl = this.gl;

      const bgVS = `#version 300 es
        precision highp float;
        out vec2 vUv;
        void main() {
          vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
          vUv = p;
          gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
        }`;
      const bgFS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        out vec4 outColor;
        uniform vec2 uRes;
        uniform float uAspect;
        uniform float uTime;
        uniform vec3 uHorizon;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec2 uv = vUv;
          vec3 col = mix(vec3(0.018, 0.016, 0.014), vec3(0.009, 0.010, 0.012), smoothstep(0.0, 1.0, uv.y));

          /* low ember haze sitting on the horizon */
          vec2 gp = vec2((uv.x - 0.52) * uAspect, uv.y * 1.55);
          float haze = exp(-dot(gp, gp) * 1.9);
          col += uHorizon * haze * 0.12;

          /* thin glowing runway line */
          float q = (uv.y - 0.052) / 0.022;
          float line = exp(-q * q);
          float lineMask = 1.0 - smoothstep(0.24, 0.76, abs(uv.x - 0.5));
          col += uHorizon * line * lineMask * 0.24;

          /* sparse cold stars, just enough to make the black feel deep */
          vec2 sp = vec2(uv.x * uAspect, uv.y);
          vec2 g1 = sp * 61.0;
          vec2 id1 = floor(g1);
          vec2 f1 = fract(g1) - 0.5;
          float h1 = hash21(id1);
          float star = step(0.986, h1);
          vec2 off1 = (vec2(hash21(id1 + 11.1), hash21(id1 + 27.3)) - 0.5) * 0.56;
          star *= smoothstep(0.115, 0.0, length(f1 - off1));
          star *= 0.24 + 0.62 * smoothstep(0.0, 0.75, uv.y);
          float tw = 0.62 + 0.38 * sin(uTime * (0.55 + h1 * 3.0) + h1 * 44.0);
          col += vec3(0.84, 0.81, 0.73) * star * tw * 0.86;

          vec2 g2 = sp * 37.0 + 13.7;
          vec2 id2 = floor(g2);
          vec2 f2 = fract(g2) - 0.5;
          float h2 = hash21(id2 + 5.0);
          float star2 = step(0.996, h2);
          vec2 off2 = (vec2(hash21(id2 + 2.0), hash21(id2 + 4.0)) - 0.5) * 0.5;
          star2 *= smoothstep(0.07, 0.0, length(f2 - off2));
          col += vec3(0.62, 0.76, 1.0) * star2 * (0.6 + 0.4 * sin(uTime * 1.7 + h2 * 30.0));

          /* vignette + dither against banding */
          vec2 c = uv - 0.5;
          col *= 1.0 - smoothstep(0.36, 0.92, length(c)) * 0.34;
          col += (hash21(gl_FragCoord.xy + uTime) - 0.5) / 255.0 * 1.8;
          outColor = vec4(max(col, 0.0), 1.0);
        }`;

      const particleVS = `#version 300 es
        precision highp float;
        layout(location = 0) in vec2 aCorner;
        layout(location = 1) in vec3 aPosSize;
        layout(location = 2) in vec4 aColor;
        layout(location = 3) in vec3 aOrient;
        uniform float uAspect;
        out vec2 vLocal;
        out vec4 vColor;
        void main() {
          vec2 local = aCorner * vec2(aPosSize.z * aOrient.z, aPosSize.z);
          vec2 rotated = vec2(
            local.x * aOrient.x - local.y * aOrient.y,
            local.x * aOrient.y + local.y * aOrient.x
          );
          vec2 w = aPosSize.xy + rotated;
          gl_Position = vec4(w.x / uAspect, w.y, 0.0, 1.0);
          vLocal = aCorner;
          vColor = aColor;
        }`;

      const particleFS = `#version 300 es
        precision highp float;
        in vec2 vLocal;
        in vec4 vColor;
        out vec4 outColor;
        void main() {
          float d = dot(vLocal, vLocal);
          if (d > 1.0) discard;
          float a = exp(-d * 4.4) * (1.0 - smoothstep(0.7, 1.0, sqrt(d)));
          outColor = vec4(vColor.rgb * vColor.a * a, 1.0);
        }`;

      this.bgProgram = this._program(bgVS, bgFS);
      this.particleProgram = this._program(particleVS, particleFS);
      this.bgUniforms = {
        res: gl.getUniformLocation(this.bgProgram, "uRes"),
        aspect: gl.getUniformLocation(this.bgProgram, "uAspect"),
        time: gl.getUniformLocation(this.bgProgram, "uTime"),
        horizon: gl.getUniformLocation(this.bgProgram, "uHorizon")
      };
      this.particleAspect = gl.getUniformLocation(this.particleProgram, "uAspect");

      this.emptyVao = gl.createVertexArray();

      this.particleVao = gl.createVertexArray();
      gl.bindVertexArray(this.particleVao);

      const cornerBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      const indexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(
        gl.ELEMENT_ARRAY_BUFFER,
        new Uint16Array([0, 1, 2, 2, 1, 3]),
        gl.STATIC_DRAW
      );

      this.instanceBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);

      const stride = 10 * 4;
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 3 * 4);
      gl.vertexAttribDivisor(2, 1);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 7 * 4);
      gl.vertexAttribDivisor(3, 1);

      gl.bindVertexArray(null);

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    }

    resize(cssWidth, cssHeight, dpr) {
      const w = Math.max(2, Math.round(cssWidth * dpr));
      const h = Math.max(2, Math.round(cssHeight * dpr));
      this.cssWidth = cssWidth;
      this.cssHeight = cssHeight;
      if (this.width === w && this.height === h) return;
      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }

    draw(particles, rockets, params, time, palette) {
      const gl = this.gl;
      const data = this.instanceData;
      const limit = this.maxInstances - 2;
      const glow = params.glow;
      let count = 0;

      function put(x, y, size, r, g, b, a, cos, sin, stretch) {
        if (count > limit) return;
        const o = count * 10;
        data[o] = x;
        data[o + 1] = y;
        data[o + 2] = size;
        data[o + 3] = r;
        data[o + 4] = g;
        data[o + 5] = b;
        data[o + 6] = a;
        data[o + 7] = cos;
        data[o + 8] = sin;
        data[o + 9] = stretch;
        count++;
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const look = particleLook(p);
        if (look.alpha < 0.004 || look.size <= 0) continue;
        const speed = Math.hypot(p.vx, p.vy);
        const stretch =
          p.stretchOverride != null
            ? p.stretchOverride
            : 1 + Math.min(8.5, speed * (p.stretchK || 8));
        let cos = 1;
        let sin = 0;
        if (speed > 0.0001 && stretch > 1.02) {
          cos = p.vx / speed;
          sin = p.vy / speed;
        }
        const coreAlpha = look.alpha;
        put(
          p.x, p.y, look.size,
          look.r, look.g, look.b,
          coreAlpha, cos, sin, stretch
        );
        put(
          p.x, p.y, look.size * 4.0,
          look.r * 0.92, look.g * 0.88, look.b * 0.84,
          coreAlpha * 0.18 * glow, 1, 0, 1
        );
      }

      for (let i = 0; i < rockets.length; i++) {
        const r = rockets[i];
        const head = r.size || 0.0052;
        const flick = 0.86 + 0.14 * Math.sin(time * 38 + i);
        put(r.x, r.y, head, 1.0, 0.94, 0.8, 0.95 * flick, 1, 0, 1.6);
        put(r.x, r.y, head * 4.8, 1.0, 0.52, 0.22, 0.115 * glow, 1, 0, 1);
      }

      this.instanceCount = count;
      gl.viewport(0, 0, this.width, this.height);
      gl.disable(gl.BLEND);
      gl.useProgram(this.bgProgram);
      gl.uniform2f(this.bgUniforms.res, this.width, this.height);
      gl.uniform1f(this.bgUniforms.aspect, this.cssWidth / this.cssHeight);
      gl.uniform1f(this.bgUniforms.time, time);
      const horizon = palette.horizon;
      gl.uniform3f(this.bgUniforms.horizon, horizon[0], horizon[1], horizon[2]);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (count > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(this.particleProgram);
        gl.uniform1f(this.particleAspect, this.cssWidth / this.cssHeight);
        gl.bindVertexArray(this.particleVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * 10);
        gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, count);
      }
      gl.bindVertexArray(null);
    }

    capture() {
      return this.canvas.toDataURL("image/jpeg", 0.92);
    }
  }

  /* ------------------------------------------------------------------------
     Canvas2D fallback — lower-fi, same simulation and composition.
     ------------------------------------------------------------------------ */

  class CanvasRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas2D is not available");
      this.ctx = ctx;
      this.kind = "canvas2d";
      this.width = 0;
      this.height = 0;
      this.cssWidth = 1;
      this.cssHeight = 1;
      this.stars = Array.from({ length: 170 }, () => ({
        x: Math.random(),
        y: Math.random(),
        s: Math.random() < 0.16 ? 1.6 : 1,
        a: rand(0.14, 0.55),
        p: rand(0, TAU)
      }));
    }

    resize(cssWidth, cssHeight, dpr) {
      const w = Math.max(2, Math.round(cssWidth * dpr));
      const h = Math.max(2, Math.round(cssHeight * dpr));
      this.cssWidth = cssWidth;
      this.cssHeight = cssHeight;
      if (this.width === w && this.height === h) return;
      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
    }

    draw(particles, rockets, params, time, palette) {
      const ctx = this.ctx;
      const W = this.width;
      const H = this.height;
      const aspect = this.cssWidth / this.cssHeight;
      const glow = params.glow;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#050505");
      bg.addColorStop(0.7, "#080706");
      bg.addColorStop(1, "#0d0907");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const glowR = ctx.createRadialGradient(W * 0.52, H * 0.98, 0, W * 0.52, H * 0.98, H * 0.62);
      const h = palette.horizon;
      glowR.addColorStop(0, `rgba(${Math.round(h[0] * 255)},${Math.round(h[1] * 255)},${Math.round(h[2] * 255)},0.14)`);
      glowR.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glowR;
      ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = "lighter";
      for (const st of this.stars) {
        const a = st.a * (0.68 + 0.32 * Math.sin(time * 0.8 + st.p));
        ctx.fillStyle = `rgba(232,228,214,${a})`;
        ctx.fillRect(st.x * W, (1 - st.y) * H * 0.86, st.s, st.s);
      }

      const pxPerWorld = H / 2;
      const toX = (x) => (x / aspect * 0.5 + 0.5) * W;
      const toY = (y) => (1 - (y * 0.5 + 0.5)) * H;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const look = particleLook(p);
        if (look.alpha < 0.01) continue;
        const x = toX(p.x);
        const y = toY(p.y);
        const r = Math.max(0.45, look.size * pxPerWorld * 0.82);
        ctx.fillStyle = `rgba(${Math.round(clamp(look.r, 0, 1) * 255)},${Math.round(clamp(look.g, 0, 1) * 255)},${Math.round(clamp(look.b, 0, 1) * 255)},${clamp(look.alpha, 0, 1)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();

        if (glow > 0 && !p.guided) {
          ctx.fillStyle = `rgba(${Math.round(clamp(look.r, 0, 1) * 255)},${Math.round(clamp(look.g, 0, 1) * 255)},${Math.round(clamp(look.b, 0, 1) * 255)},${clamp(look.alpha * 0.045 * glow, 0, 1)})`;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1, r * 2.6), 0, TAU);
          ctx.fill();
        }
      }

      for (const r of rockets) {
        const x = toX(r.x);
        const y = toY(r.y);
        const rr = Math.max(1.2, (r.size || 0.0052) * pxPerWorld * 1.2);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr * 4.4);
        g.addColorStop(0, "rgba(255,246,222,0.95)");
        g.addColorStop(0.28, "rgba(255,160,80,0.5)");
        g.addColorStop(1, "rgba(255,80,20,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rr * 4.4, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }

    capture() {
      return this.canvas.toDataURL("image/jpeg", 0.92);
    }
  }

  /* ------------------------------------------------------------------------
     Engine
     ------------------------------------------------------------------------ */

  class FireworkEngine {
    constructor(renderer, options) {
      options = options || {};
      this.renderer = renderer;
      this.audio = options.audio || null;
      this.hooks = {
        onPhase: options.onPhase || function () {},
        onCapture: options.onCapture || function () {},
        onDone: options.onDone || function () {}
      };
      this.reducedMotion = !!options.reducedMotion;
      this.params = {
        gravity: 0.14,
        wind: 0.06,
        timeScale: 1,
        load: 1,
        glow: 1,
        palette: "signal"
      };
      this.particles = [];
      this.rockets = [];
      this.events = [];
      this.maxParticles = 16000;
      this.autoLoad = this.reducedMotion ? 0.8 : 1;
      this.simTime = 0;
      this.aspect = 1;
      this.layout = {
        wide: false,
        centerX: 0,
        centerY: 0.16,
        targetW: 0.75,
        burstScale: 0.6
      };
      this.gen = 0;
      this.shotCount = 0;
      this.soloIndex = 0;
      this.showActive = false;
      this.glyphShape = sampleGlyphShape("2027");
    }

    resize(cssWidth, cssHeight, dpr) {
      this.renderer.resize(cssWidth, cssHeight, dpr);
      this.aspect = cssWidth / Math.max(1, cssHeight);
      this.layout = this._computeLayout();
    }

    _computeLayout() {
      const a = this.aspect;
      const wide = a > 0.95;
      const targetW = wide ? Math.min(a * 0.68, 1.5) : a * 1.68;
      return {
        wide,
        centerX: wide ? a * 0.405 : 0,
        centerY: wide ? 0.13 : 0.16,
        targetW,
        burstScale: clamp(a / 0.8, 0.62, 1)
      };
    }

    palette() {
      return PALETTES[this.params.palette] || PALETTES.signal;
    }

    setPalette(key) {
      if (PALETTES[key]) this.params.palette = key;
    }

    effectiveLoad() {
      return this.params.load * this.autoLoad * (this.reducedMotion ? 0.76 : 1);
    }

    setAutoLoad(value) {
      this.autoLoad = clamp(value, 0.55, 1);
    }

    activeCount() {
      return this.particles.length + this.rockets.length;
    }

    pickColor(group) {
      const pal = this.palette();
      const list = pal.groups[group] || pal.groups.main;
      let total = 0;
      for (let i = 0; i < list.length; i++) total += list[i][1];
      let roll = Math.random() * total;
      for (let i = 0; i < list.length; i++) {
        roll -= list[i][1];
        if (roll <= 0) return list[i][0];
      }
      return list[0][0];
    }

    /* -------- scheduling -------------------------------------------------- */

    schedule(delay, fn) {
      const ev = { at: this.simTime + Math.max(0, delay), fn, gen: this.gen };
      if (!this.events.length || this.events[this.events.length - 1].at <= ev.at) {
        this.events.push(ev);
      } else {
        this.events.push(ev);
        this.events.sort((a, b) => a.at - b.at);
      }
      return ev;
    }

    clearSky() {
      this.gen++;
      this.events.length = 0;
      this.rockets.length = 0;
      this.particles.length = 0;
      this.showActive = false;
    }

    /* -------- particle spawning ------------------------------------------ */

    _spawn(p) {
      if (this.particles.length >= this.maxParticles) return null;
      p.age = 0;
      p.twinkle = p.twinkle == null ? 0 : p.twinkle;
      p.twinkleFreq = p.twinkleFreq == null ? rand(8, 22) : p.twinkleFreq;
      p.twinklePhase = p.twinklePhase == null ? rand(0, TAU) : p.twinklePhase;
      p.bright = p.bright == null ? 1.0 : p.bright;
      p.hot = p.hot == null ? 0.7 : p.hot;
      p.stretchK = p.stretchK == null ? 8 : p.stretchK;
      p.stretchOverride = null;
      p.guided = false;
      p.guideStart = 0;
      p.guideDur = 0;
      p.guideAccel = 38;
      p.guideDamp = 12;
      p.releaseAt = 0;
      p.locked = false;
      p.trailAcc = 0;
      p.trailRate = p.trailRate || 0;
      p.trailUntil = p.trailUntil == null ? 0 : p.trailUntil;
      p.trailLife = p.trailLife == null ? 0.42 : p.trailLife;
      p.trailSize = p.trailSize == null ? 0.6 : p.trailSize;
      p.gravityScale = p.gravityScale == null ? 1 : p.gravityScale;
      p.windScale = p.windScale == null ? 1 : p.windScale;
      p.drag = p.drag == null ? 1 : p.drag;
      p.life = p.life == null ? 2 : p.life;
      p.shrink = p.shrink == null ? true : p.shrink;
      this.particles.push(p);
      return p;
    }

    _spawnTrail(parent) {
      if (this.particles.length >= this.maxParticles * 0.93) return;
      const life = parent.trailLife * rand(0.65, 1.2);
      this._spawn({
        x: parent.x + rand(-0.004, 0.004),
        y: parent.y + rand(-0.004, 0.004),
        vx: parent.vx * 0.055 + rand(-0.032, 0.032),
        vy: parent.vy * 0.055 + rand(-0.026, 0.026),
        life,
        size: parent.size * parent.trailSize * rand(0.62, 1.02),
        r: parent.r * 0.94,
        g: parent.g * 0.86,
        b: parent.b * 0.74,
        drag: 2.2,
        gravityScale: 0.72,
        twinkle: 0.55,
        twinkleFreq: rand(16, 36),
        bright: 0.72,
        hot: 0.28,
        shrink: true,
        stretchK: 4.2
      });
    }

    _spawnRocketTrail(rocket, fast) {
      if (this.particles.length >= this.maxParticles * 0.94) return;
      const tc = rocket.trailColor || [1.0, 0.8, 0.52];
      const life = rand(0.36, 0.72) * (rocket.trailLife || 1);
      this._spawn({
        x: rocket.x + rand(-0.004, 0.004),
        y: rocket.y + rand(-0.004, 0.004),
        vx: rand(-0.024, 0.024),
        vy: rand(-0.07, -0.006),
        life,
        size: (rocket.trailSize || 0.004) * rand(0.6, 1.05),
        r: tc[0],
        g: tc[1],
        b: tc[2],
        drag: 1.7,
        gravityScale: 0.32,
        twinkle: 0.42,
        twinkleFreq: rand(12, 30),
        bright: fast ? 0.86 : 0.78,
        hot: 0.46,
        shrink: true,
        stretchK: 5.2
      });
    }

    /* -------- burst vocabulary ------------------------------------------- */

    _makePeony(x, y, o) {
      const bs = this.layout.burstScale;
      const count = Math.max(6, Math.round((o.count == null ? 160 : o.count) * this.effectiveLoad()));
      const speed = (o.speed == null ? 0.42 : o.speed) * bs;
      const baseLife = o.life == null ? 2.2 : o.life;
      const group = o.group || "main";
      const sizeBase = o.size == null ? 0.005 : o.size;
      const dragBase = o.drag == null ? 1.1 : o.drag;
      const trailChance = o.trailChance == null ? 0.28 : o.trailChance;
      const pal = this.palette();

      for (let i = 0; i < count; i++) {
        const angle = rand(0, TAU);
        const rr = 0.3 + 0.7 * Math.sqrt(Math.random());
        const sp = speed * (0.25 + 0.75 * rr) * rand(0.88, 1.1);
        let col = this.pickColor(group);
        if (Math.random() < 0.1) col = pal.rare;
        else if (o.accent && Math.random() < 0.14) col = this.pickColor("accent");
        const life = baseLife * rand(0.72, 1.06);
        const hasTrail = Math.random() < trailChance;
        this._spawn({
          x: x + rand(-0.004, 0.004),
          y: y + rand(-0.004, 0.004),
          vx: Math.cos(angle) * sp,
          vy: Math.sin(angle) * sp,
          life,
          size: sizeBase * rand(0.7, 1.16),
          r: col[0],
          g: col[1],
          b: col[2],
          drag: dragBase * rand(0.86, 1.16),
          gravityScale: o.gravityScale == null ? 1 : o.gravityScale,
          twinkle: o.twinkle == null ? 0.34 : o.twinkle,
          twinkleFreq: rand(8, 22),
          bright: 0.98,
          hot: o.hot == null ? (hasTrail ? 0.84 : 0.74) : o.hot,
          trailRate: hasTrail ? rand(6, 10) : 0,
          trailUntil: life * rand(0.6, 0.88),
          trailLife: rand(0.34, 0.5),
          trailSize: 0.66,
          stretchK: 8
        });
      }
      return count;
    }

    _makeRing(x, y, o) {
      const bs = this.layout.burstScale;
      const group = o.group || "main";
      const ell = o.ell == null ? 0.42 : o.ell;
      const rot = o.angle == null ? rand(-0.18, 0.18) : o.angle;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const baseCount = o.count == null ? 100 : o.count;
      const baseSpeed = (o.speed == null ? 0.4 : o.speed) * bs;
      const lifeBase = o.life == null ? 2.15 : o.life;
      const sizeBase = o.size == null ? 0.005 : o.size;
      const passes = [{ group, factor: 1, mul: 1 }];
      if (o.double) passes.push({ group: "accent", factor: 0.62, mul: 0.66 });
      const pal = this.palette();

      for (const pass of passes) {
        const count = Math.max(5, Math.round(baseCount * pass.factor * this.effectiveLoad()));
        for (let i = 0; i < count; i++) {
          const a = ((i + rand(-0.28, 0.28)) / count) * TAU;
          const ux = Math.cos(a);
          const uy = Math.sin(a) * ell * (pass.mul === 1 ? 1 : 0.9);
          const sp = baseSpeed * pass.mul * rand(0.975, 1.03);
          const vx = (ux * ca - uy * sa) * sp;
          const vy = (ux * sa + uy * ca) * sp;
          let col = this.pickColor(pass.group);
          if (Math.random() < 0.07) col = pal.rare;
          const life = lifeBase * rand(0.82, 1.04);
          const hasTrail = Math.random() < (o.trailChance == null ? 0.22 : o.trailChance);
          this._spawn({
            x: x + rand(-0.003, 0.003),
            y: y + rand(-0.003, 0.003),
            vx,
            vy,
            life,
            size: sizeBase * rand(0.76, 1.12),
            r: col[0],
            g: col[1],
            b: col[2],
            drag: (o.drag == null ? 1.02 : o.drag) * rand(0.9, 1.1),
            gravityScale: o.gravityScale == null ? 1 : o.gravityScale,
            twinkle: 0.28,
            twinkleFreq: rand(8, 20),
            bright: 0.98,
            hot: 0.78,
            trailRate: hasTrail ? rand(6, 9) : 0,
            trailUntil: life * 0.68,
            trailLife: rand(0.32, 0.46),
            trailSize: 0.64,
            stretchK: 8
          });
        }
      }
    }

    _makeWillow(x, y, o) {
      const bs = this.layout.burstScale;
      const count = Math.max(6, Math.round((o.count == null ? 145 : o.count) * this.effectiveLoad()));
      const speed = (o.speed == null ? 0.33 : o.speed) * bs;
      const lifeBase = o.life == null ? 3.7 : o.life;
      const group = o.group || "willow";
      const sizeBase = o.size == null ? 0.0043 : o.size;
      const trailChance = o.trailChance == null ? 0.7 : o.trailChance;
      const pal = this.palette();

      for (let i = 0; i < count; i++) {
        const angle = rand(0, TAU);
        const rr = 0.24 + 0.76 * Math.sqrt(Math.random());
        const sp = speed * (0.28 + 0.72 * rr) * rand(0.88, 1.08);
        let col = this.pickColor(group);
        if (Math.random() < 0.06) col = pal.rare;
        const life = lifeBase * rand(0.7, 1.05);
        const hasTrail = Math.random() < trailChance;
        this._spawn({
          x: x + rand(-0.005, 0.005),
          y: y + rand(-0.005, 0.005),
          vx: Math.cos(angle) * sp,
          vy: Math.sin(angle) * sp * 0.92 + 0.02,
          life,
          size: sizeBase * rand(0.72, 1.15),
          r: col[0],
          g: col[1],
          b: col[2],
          drag: rand(0.24, 0.36),
          gravityScale: 1.58,
          twinkle: 0.42,
          twinkleFreq: rand(9, 23),
          bright: 0.96,
          hot: 0.8,
          trailRate: hasTrail ? rand(8, 12) : 0,
          trailUntil: life * rand(0.66, 0.92),
          trailLife: rand(0.42, 0.64),
          trailSize: 0.7,
          stretchK: 7
        });
      }
    }

    _makeCrackle(x, y, o) {
      const bs = this.layout.burstScale;
      const count = Math.max(4, Math.round((o.count == null ? 46 : o.count) * this.effectiveLoad()));
      const radius = (o.radius == null ? 0.24 : o.radius) * bs;
      for (let i = 0; i < count; i++) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * radius;
        const col = this.pickColor(o.group || "accent");
        this._spawn({
          x: x + Math.cos(a) * r,
          y: y + Math.sin(a) * r,
          vx: Math.cos(a) * rand(0.01, 0.07),
          vy: Math.sin(a) * rand(0.01, 0.07) + 0.015,
          life: rand(0.24, 0.68),
          size: rand(0.0024, 0.004),
          r: col[0],
          g: col[1],
          b: col[2],
          drag: 2.0,
          gravityScale: 0.7,
          twinkle: 0.94,
          twinkleFreq: rand(24, 50),
          bright: 1.0,
          hot: 0.62,
          shrink: true,
          stretchK: 3
        });
      }
    }

    _makeCrossette(x, y, o) {
      const bs = this.layout.burstScale;
      const count = Math.max(4, Math.round((o.count == null ? 7 : o.count) * Math.sqrt(this.effectiveLoad())));
      const speed = (o.speed == null ? 0.3 : o.speed) * bs;
      const group = o.group || "main";
      const miniGroup = o.miniGroup || "accent";
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * TAU + rand(-0.11, 0.11);
        const sp = speed * rand(0.92, 1.05);
        const vx = Math.cos(angle) * sp;
        const vy = Math.sin(angle) * sp;
        const col = this.pickColor(group);
        const life = 1.1;
        this._spawn({
          x,
          y,
          vx,
          vy,
          life,
          size: 0.0064,
          r: col[0],
          g: col[1],
          b: col[2],
          drag: 0.65,
          gravityScale: 0.85,
          twinkle: 0.2,
          twinkleFreq: 11,
          bright: 0.96,
          hot: 0.8,
          trailRate: 20,
          trailUntil: 1.05,
          trailLife: 0.42,
          trailSize: 0.7,
          stretchK: 8
        });
        const delay = rand(0.32, 0.44);
        const px = x + vx * delay * 0.9;
        const py = y + vy * delay * 0.9 - 0.02;
        this.schedule(delay, () => {
          this.explode(px, py, "peony", {
            count: 13,
            speed: 0.17,
            life: 0.95,
            group: miniGroup,
            size: 0.0025,
            drag: 1.9,
            twinkle: 0.5,
            trailChance: 0.18,
            energy: 0.2,
            silent: true
          });
        });
      }
    }

    _startGlyph(x, y) {
      const shape = this.glyphShape;
      if (!shape) return;
      const L = this.layout;
      const a = this.aspect;
      const count = Math.max(
        420,
        Math.round((L.wide ? 1680 : 1380) * this.effectiveLoad())
      );
      const targets = pickGlyphTargets(shape, count);
      const releaseDelay = 2.76;
      const pal = this.palette();
      const start = this.simTime;
      const bs = L.burstScale;

      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const tx = x + t.x * L.targetW;
        const ty = y + t.y * L.targetW;
        const angle = rand(0, TAU);
        const sp = rand(0.22, 0.72) * bs;
        let col = this.pickColor("glyph");
        if (Math.random() < 0.055) col = pal.rare;
        const guideStart = 0.18 + t.nx * 0.34 + rand(0, 0.1);
        const hasTrail = Math.random() < 0.32;
        const p = this._spawn({
          x: x + rand(-0.006, 0.006),
          y: y + rand(-0.006, 0.006),
          vx: Math.cos(angle) * sp,
          vy: Math.sin(angle) * sp,
          life: 30,
          size: rand(0.0042, 0.0068),
          r: col[0],
          g: col[1],
          b: col[2],
          drag: 1.62,
          gravityScale: 0,
          twinkle: 0.2,
          twinkleFreq: rand(9, 22),
          bright: 1.0,
          hot: 0.88,
          shrink: false,
          trailRate: hasTrail ? rand(7, 11) : 0,
          trailUntil: guideStart + 0.02,
          trailLife: rand(0.26, 0.42),
          trailSize: 0.6,
          stretchK: 8
        });
        if (!p) continue;
        p.guided = true;
        p.guideStart = guideStart;
        p.guideDur = rand(0.46, 0.62);
        p.guideAccel = rand(36, 44);
        p.guideDamp = rand(11.5, 13.2);
        p.targetX = tx;
        p.targetY = ty;
        p.releaseAt = releaseDelay;
        p.originX = x;
        p.originY = y;
        p.glyphNx = t.nx;
      }

      this.hooks.onPhase("writing", "WRITING / 粒子书写");

      this.schedule(1.26, () => {
        this.hooks.onPhase("lock", "LOCK / 字形锁定");
        if (this.audio && this.audio.chime) this.audio.chime(clamp(x / Math.max(0.001, a), -1, 1));
      });
      this.schedule(1.84, () => {
        this.hooks.onCapture();
      });
    }

    explode(x, y, type, o) {
      o = o || {};
      if (type === "peony") {
        this._makePeony(x, y, o);
      } else if (type === "ring") {
        this._makeRing(x, y, o);
      } else if (type === "willow") {
        this._makeWillow(x, y, o);
      } else if (type === "crackle") {
        this._makeCrackle(x, y, o);
      } else if (type === "crossette") {
        this._makeCrossette(x, y, o);
      } else if (type === "glyph") {
        this._startGlyph(x, y);
      }

      const pan = clamp(x / Math.max(0.001, this.aspect), -1, 1) * 0.62;
      if (!o.silent && this.audio && this.audio.boom) {
        this.audio.boom(pan, o.energy == null ? (ENERGY[type] || 0.5) : o.energy, type);
      }
      if (o.crackle) {
        const delay = o.crackleDelay == null ? 0.38 : o.crackleDelay;
        const cc = o.crackleCount == null ? 38 : o.crackleCount;
        this.schedule(delay, () => {
          this.explode(x + rand(-0.03, 0.03), y + rand(-0.03, 0.03), "crackle", {
            count: cc,
            radius: o.crackleRadius == null ? 0.25 : o.crackleRadius,
            group: o.crackleGroup || "accent",
            silent: true
          });
        });
        if (!o.silent && this.audio && this.audio.crackle) {
          this.audio.crackle(pan, delay, (o.energy == null ? 0.55 : o.energy) * 0.75);
        }
      }
    }

    /* -------- rockets ----------------------------------------------------- */

    launch(targetX, targetY, duration, burst, opts) {
      opts = opts || {};
      const lim = this.aspect * 0.92;
      const x = clamp(targetX, -lim, lim);
      const y = clamp(targetY, -0.78, 0.74);
      const jitter = opts.jitterX == null ? rand(-0.036, 0.036) : opts.jitterX;
      const x0 = clamp(x + jitter, -lim, lim);
      const r = {
        x0,
        y0: -1.08,
        x1: x,
        y1: y,
        x: x0,
        y: -1.08,
        time: 0,
        duration: Math.max(0.25, duration),
        burst,
        size: opts.size == null ? 0.006 : opts.size,
        trailRate: opts.trailRate == null ? 72 : opts.trailRate,
        trailColor: opts.trailColor || null,
        trailSize: opts.trailSize == null ? 0.0036 : opts.trailSize,
        trailLife: opts.trailLife == null ? 1 : opts.trailLife,
        trailAcc: 0,
        charge: opts.charge == null ? 1 : opts.charge
      };
      this.rockets.push(r);
      this.shotCount++;
      if (this.audio && this.audio.launch) {
        this.audio.launch(clamp(x / Math.max(0.001, this.aspect), -1, 1) * 0.6, r.charge);
      }
      return r;
    }

    /* -------- main show --------------------------------------------------- */

    beginShow(firstX) {
      this.clearSky();
      this.showActive = true;
      this.shotCount = 0;
      this.soloIndex = 0;
      const L = this.layout;
      const a = this.aspect;
      const cx = L.centerX;
      const cy = L.centerY;
      const w = L.targetW;
      const side = Math.min(w * 0.62, a * 0.64);
      const xL = clamp(cx - side, -a * 0.84, a * 0.84);
      const xR = clamp(cx + side, -a * 0.84, a * 0.84);
      const first = firstX == null ? cx : clamp(firstX, -a * 0.84, a * 0.84);
      const sideMidL = clamp(cx - side * 0.52, -a * 0.84, a * 0.84);
      const sideMidR = clamp(cx + side * 0.48, -a * 0.84, a * 0.84);
      const sideFarL = clamp(cx - side * 1.08, -a * 0.84, a * 0.84);
      const sideFarR = clamp(cx + side * 1.08, -a * 0.84, a * 0.84);

      this.hooks.onPhase("signal", "SIGNAL / 信号弹");

      /* 01 — one white signal shell */
      this.launch(
        first,
        cy + 0.4,
        1.06,
        {
          type: "peony",
          options: {
            count: 112,
            speed: 0.4,
            life: 2,
            group: "cool",
            size: 0.0043,
            trailChance: 0.42,
            drag: 1.36,
            crackle: true,
            crackleCount: 48,
            energy: 0.58,
            accent: true
          }
        },
        { trailRate: 78, trailColor: [1.0, 0.82, 0.56], charge: 1 }
      );

      /* 02 — answer from both flanks */
      this.schedule(1.18, () => {
        this.hooks.onPhase("buildup", "BUILD / 两翼齐射");
        this.launch(
          xL,
          cy + 0.06,
          1.02,
          {
            type: "peony",
            options: {
              count: 150,
              speed: 0.46,
              life: 2.2,
              group: "main",
              crackle: true,
              crackleCount: 30,
              energy: 0.54
            }
          },
          { trailRate: 72 }
        );
        this.launch(
          xR,
          cy,
          1.08,
          {
            type: "ring",
            options: {
              count: 100,
              speed: 0.36,
              ell: 0.8,
              angle: -0.18,
              life: 2.1,
              group: "cool",
              accent: true,
              energy: 0.48
            }
          },
          { trailRate: 72 }
        );
      });

      /* 03 — a cool crown to clear the room for the hero shell */
      this.schedule(2.3, () => {
        this.launch(
          cx,
          cy + 0.37,
          0.94,
          {
            type: "ring",
            options: {
              count: 110,
              speed: 0.5,
              ell: 0.64,
              angle: 0.12,
              group: "cool",
              accent: true,
              double: true,
              life: 2.08,
              crackle: true,
              crackleCount: 24,
              energy: 0.55
            }
          },
          { trailRate: 82 }
        );
      });

      /* 04 — the hero shell. It writes 2027 with its own embers. */
      const glyphLaunch = 3.38;
      const glyphDuration = 1.26;
      const burstAt = glyphLaunch + glyphDuration;
      const releaseDelay = 2.76;
      const releaseAt = burstAt + releaseDelay;

      this.schedule(glyphLaunch, () => {
        this.hooks.onPhase("ascent", "ASCENT / 主弹升空");
        this.launch(
          cx,
          cy,
          glyphDuration,
          { type: "glyph", options: {} },
          {
            trailRate: 108,
            trailColor: [1.0, 0.88, 0.66],
            trailSize: 0.0038,
            trailLife: 1.12,
            size: 0.0064,
            charge: 1
          }
        );
      });

      this.schedule(releaseAt, () => {
        this.hooks.onPhase("finale", "FINALE / 终章");
      });

      /* 05 — the room catches fire again */
      this.schedule(releaseAt + 0.18, () => {
        this.launch(
          xL,
          cy + 0.12,
          0.98,
          {
            type: "peony",
            options: {
              count: 220,
              speed: 0.54,
              life: 2.5,
              group: "main",
              accent: true,
              crackle: true,
              crackleCount: 42,
              energy: 0.72
            }
          },
          { trailRate: 86 }
        );
        this.launch(
          xR,
          cy + 0.09,
          0.93,
          {
            type: "peony",
            options: {
              count: 190,
              speed: 0.5,
              life: 2.38,
              group: "cool",
              crackle: true,
              crackleCount: 30,
              energy: 0.66
            }
          },
          { trailRate: 86 }
        );
      });

      this.schedule(releaseAt + 0.55, () => {
        this.launch(
          cx,
          cy + 0.44,
          0.96,
          {
            type: "ring",
            options: {
              count: 125,
              speed: 0.58,
              ell: 0.78,
              angle: -0.1,
              group: "main",
              accent: true,
              double: true,
              life: 2.25,
              crackle: true,
              crackleCount: 32,
              energy: 0.68
            }
          },
          { trailRate: 86 }
        );
      });

      this.schedule(releaseAt + 0.8, () => {
        this.launch(
          sideMidL,
          cy + 0.2,
          0.93,
          {
            type: "crossette",
            options: {
              count: 8,
              speed: 0.33,
              group: "main",
              energy: 0.5
            }
          },
          { trailRate: 80 }
        );
        this.launch(
          sideMidR,
          cy + 0.25,
          0.97,
          {
            type: "peony",
            options: {
              count: 120,
              speed: 0.41,
              life: 2.05,
              group: "main",
              accent: true,
              energy: 0.46
            }
          },
          { trailRate: 74 }
        );
      });

      /* 06 — gold willows, the long exhale */
      this.schedule(releaseAt + 1.1, () => {
        this.launch(
          xL,
          cy + 0.4,
          1.05,
          { type: "willow", options: { count: 150, speed: 0.38, life: 3.9, energy: 0.54 } },
          { trailRate: 68, trailColor: [1.0, 0.72, 0.36] }
        );
        this.launch(
          cx,
          cy + 0.52,
          1.12,
          { type: "willow", options: { count: 170, speed: 0.42, life: 4.3, energy: 0.6 } },
          { trailRate: 68, trailColor: [1.0, 0.76, 0.4] }
        );
        this.launch(
          xR,
          cy + 0.37,
          1.03,
          { type: "willow", options: { count: 150, speed: 0.38, life: 3.9, energy: 0.54 } },
          { trailRate: 68, trailColor: [1.0, 0.72, 0.36] }
        );
      });

      /* 07 — the big crown */
      this.schedule(releaseAt + 1.58, () => {
        this.launch(
          cx,
          cy + 0.44,
          0.93,
          {
            type: "peony",
            options: {
              count: 250,
              speed: 0.6,
              life: 2.5,
              group: "main",
              accent: true,
              crackle: true,
              crackleCount: 50,
              energy: 0.9
            }
          },
          { trailRate: 86 }
        );
        this.schedule(0.87, () => {
          this.launch(
            cx,
            cy + 0.47,
            0.72,
            {
              type: "ring",
              options: {
                count: 92,
                speed: 0.68,
                ell: 0.8,
                group: "cool",
                life: 2,
                energy: 0.68
              }
            },
            { trailRate: 86 }
          );
        });
        this.launch(
          sideFarL,
          cy + 0.3,
          1,
          { type: "crossette", options: { count: 7, speed: 0.32, energy: 0.42 } },
          { trailRate: 72 }
        );
        this.launch(
          sideFarR,
          cy + 0.26,
          1.04,
          { type: "crossette", options: { count: 7, speed: 0.32, energy: 0.42 } },
          { trailRate: 72 }
        );
      });

      /* 08 — afterglow + last kiss */
      this.schedule(releaseAt + 2.1, () => {
        this.launch(
          xL,
          cy + 0.32,
          0.83,
          { type: "willow", options: { count: 105, speed: 0.33, life: 3.35, energy: 0.42 } },
          { trailRate: 64, trailColor: [1.0, 0.74, 0.4] }
        );
        this.launch(
          xR,
          cy + 0.31,
          0.87,
          { type: "willow", options: { count: 105, speed: 0.33, life: 3.35, energy: 0.42 } },
          { trailRate: 64, trailColor: [1.0, 0.74, 0.4] }
        );
      });

      this.schedule(releaseAt + 2.55, () => {
        this.launch(
          cx,
          cy + 0.42,
          0.8,
          {
            type: "ring",
            options: {
              count: 112,
              speed: 0.64,
              ell: 0.84,
              group: "cool",
              accent: true,
              double: true,
              life: 2.04,
              crackle: true,
              crackleCount: 36,
              energy: 0.78
            }
          },
          { trailRate: 88 }
        );
      });

      /* 09 — arrival */
      this.schedule(releaseAt + 3.62, () => {
        this.showActive = false;
        this.hooks.onPhase("done", "COMPLETE / 2027 已抵达");
        this.hooks.onDone();
      });
    }

    launchSolo(charge, worldX) {
      charge = clamp(charge == null ? 0.7 : charge, 0.34, 1);
      const L = this.layout;
      const a = this.aspect;
      const x = clamp(worldX == null ? L.centerX : worldX, -a * 0.85, a * 0.85);
      const index = this.soloIndex++ % 4;
      const y = clamp(-0.1 + charge * 0.52, -0.08, 0.52);
      const energy = 0.35 + charge * 0.25;
      let burst;
      let duration = 0.78 + charge * 0.35;
      let opts = { trailRate: 78, charge };

      if (index === 0) {
        burst = {
          type: "peony",
          options: {
            count: 85 + Math.round(65 * charge),
            speed: 0.3 + 0.18 * charge,
            life: 1.7 + 0.5 * charge,
            group: "main",
            size: 0.0043,
            trailChance: 0.38,
            crackle: charge > 0.72,
            crackleCount: 24,
            energy,
            accent: true
          }
        };
      } else if (index === 1) {
        burst = {
          type: "ring",
          options: {
            count: 55 + Math.round(35 * charge),
            speed: 0.29 + 0.15 * charge,
            ell: 0.76,
            angle: rand(-0.35, 0.35),
            group: "cool",
            accent: true,
            double: charge > 0.7,
            life: 1.9,
            energy,
            crackle: charge > 0.82,
            crackleCount: 22
          }
        };
      } else if (index === 2) {
        burst = {
          type: "willow",
          options: {
            count: 68 + Math.round(46 * charge),
            speed: 0.27 + 0.13 * charge,
            life: 2.65 + 0.8 * charge,
            energy
          }
        };
        opts.trailColor = [1.0, 0.74, 0.4];
      } else {
        burst = {
          type: "crossette",
          options: {
            count: 6 + (charge > 0.72 ? 2 : 0),
            speed: 0.28 + 0.11 * charge,
            group: "main",
            accent: true,
            energy: energy + 0.08
          }
        };
      }

      this.launch(x, y, duration, burst, opts);
    }

    /* -------- frame update ------------------------------------------------ */

    tick(dt, wallTime) {
      const scaled = Math.min(dt, 0.065) * this.params.timeScale;
      let remaining = scaled;
      let guard = 0;
      while (remaining > 0.00001 && guard < 4) {
        const step = Math.min(remaining, 0.021);
        this._step(step);
        remaining -= step;
        guard++;
      }
      this.renderer.draw(
        this.particles,
        this.rockets,
        this.params,
        wallTime,
        this.palette()
      );
    }

    _step(dt) {
      this.simTime += dt;

      while (this.events.length && this.events[0].at <= this.simTime) {
        const ev = this.events.shift();
        if (ev.gen === this.gen) {
          try {
            ev.fn();
          } catch (err) {
            console.error("[ZERO HOUR] scheduled event failed", err);
          }
        }
      }

      const gravity = this.params.gravity;
      const wind = this.params.wind;

      /* rockets */
      for (let i = this.rockets.length - 1; i >= 0; i--) {
        const r = this.rockets[i];
        r.time += dt;
        const u = clamp(r.time / r.duration, 0, 1);
        r.x = r.x0 + (r.x1 - r.x0) * (1 - Math.pow(1 - u, 1.72));
        r.y = r.y0 + (r.y1 - r.y0) * (1 - Math.pow(1 - u, 2.16));
        r.y += Math.sin(u * 31 + r.x0 * 19) * 0.004 * (1 - u);

        r.trailAcc += dt * r.trailRate;
        let guard = 0;
        while (r.trailAcc >= 1 && guard < 10) {
          r.trailAcc -= 1;
          guard++;
          this._spawnRocketTrail(r, u > 0.55);
        }

        if (u >= 1) {
          const burst = r.burst;
          this.rockets.splice(i, 1);
          this.explode(r.x1, r.y1, burst.type, burst.options);
        }
      }

      /* particles */
      const particles = this.particles;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles[i] = particles[particles.length - 1];
          particles.pop();
          continue;
        }

        if (p.guided) {
          if (p.age < p.guideStart) {
            /* free outward flight before the attractor wakes up */
            p.vx *= Math.exp(-p.drag * dt);
            p.vy *= Math.exp(-p.drag * dt);
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.stretchOverride = null;
            if (p.trailRate > 0 && p.age < p.trailUntil) {
              p.trailAcc += dt * p.trailRate;
              let guard = 0;
              while (p.trailAcc >= 1 && guard < 3) {
                p.trailAcc -= 1;
                guard++;
                this._spawnTrail(p);
              }
            }
          } else {
            const gx = p.targetX - p.x;
            const gy = p.targetY - p.y;
            const k = p.guideAccel;
            const c = p.guideDamp;
            p.vx += (gx * k - p.vx * c) * dt;
            p.vy += (gy * k - p.vy * c) * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            const gu = clamp((p.age - p.guideStart) / p.guideDur, 0, 1);
            p.stretchOverride = Math.max(1, 1 + 2.2 * (1 - gu));

            if (p.age >= p.releaseAt) {
              p.guided = false;
              p.locked = true;
              p.stretchOverride = null;
              p.life = p.age + rand(2.3, 3.25);
              p.vx = rand(-0.075, 0.075);
              p.vy = rand(-0.105, 0.025);
              p.gravityScale = 0.82;
              p.drag = 0.26;
              p.hot = 0.42;
              p.twinkle = 0.34;
              p.twinkleFreq = rand(10, 22);
              p.trailRate = rand(4.5, 7.5);
              p.trailUntil = p.age + rand(0.95, 1.6);
              p.trailLife = rand(0.38, 0.58);
              p.trailSize = 0.62;
            }
          }
        } else {
          p.vy += gravity * p.gravityScale * dt;
          p.vx += wind * p.windScale * dt;
          const damping = Math.exp(-p.drag * dt);
          p.vx *= damping;
          p.vy *= damping;
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          if (p.trailRate > 0 && p.age < p.trailUntil) {
            p.trailAcc += dt * p.trailRate;
            let guard = 0;
            while (p.trailAcc >= 1 && guard < 3) {
              p.trailAcc -= 1;
              guard++;
              this._spawnTrail(p);
            }
          }
        }
      }

      /* hard cap just in case a deck user pushes the load to 150% */
      if (particles.length > this.maxParticles) {
        particles.length = this.maxParticles;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Export
     ------------------------------------------------------------------------ */

  window.ZeroHour = {
    TAU,
    clamp,
    rand,
    PALETTES,
    WebGLRenderer,
    CanvasRenderer,
    FireworkEngine,
    sampleGlyphShape,
    pickGlyphTargets,
    particleLook
  };
})();
