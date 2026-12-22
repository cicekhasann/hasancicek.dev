/* ============================================================================
   hasancicek.dev — Full-Screen Interactive WebGL Fluid Background
   ----------------------------------------------------------------------------
   Pure WebGL2 / WebGL1 Eulerian Navier-Stokes fluid solver (no dependencies).
   - Fixed full-viewport backdrop with pointer-events: none (window listeners)
   - Transparent compositing over theme-aware aurora gradients
   - Respects prefers-reduced-motion, visibilityState, and mobile GPU budgets
   - Exposes window.FluidBackground.mount() / .destroy() for clean lifecycle
   ========================================================================== */
(function (global) {
  'use strict';

  var DESKTOP_CONFIG = {
    DYE_RESOLUTION: 1024,
    SIM_RESOLUTION: 256,
    DENSITY_DISSIPATION: 2.4,
    VELOCITY_DISSIPATION: 2.45,
    PRESSURE: 0.8,
    PRESSURE_ITERATIONS: 20,
    CURL: 34,
    SPLAT_RADIUS: 0.36,
    SPLAT_FORCE: 6000,
    SHADING: true,
    COLORFUL: true,
    COLOR_UPDATE_SPEED: 10,
    PAUSED: false,
    TRANSPARENT: true
  };

  function isMobileDevice() {
    var narrow = global.innerWidth <= 768;
    var coarse = global.matchMedia && global.matchMedia('(pointer: coarse)').matches;
    return Boolean(narrow || coarse);
  }

  function prefersReducedMotion() {
    return Boolean(
      global.matchMedia &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function hsvToRgb(h, s, v) {
    var i = Math.floor(h * 6);
    var f = h * 6 - i;
    var p = v * (1 - s);
    var q = v * (1 - f * s);
    var t = v * (1 - (1 - f) * s);
    var r = 0, g = 0, b = 0;

    switch (i % 6) {
      case 0: r = v; g = t; b = p; break;
      case 1: r = q; g = v; b = p; break;
      case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break;
      case 4: r = t; g = p; b = v; break;
      case 5: r = v; g = p; b = q; break;
    }
    return { r: r, g: g, b: b };
  }

  function nextVibrantColor(intensity) {
    var scale = intensity == null ? 0.65 : intensity;
    var rgb = hsvToRgb(Math.random(), 0.95, 1.0);
    return {
      r: rgb.r * scale,
      g: rgb.g * scale,
      b: rgb.b * scale
    };
  }

  /* --------------------------------------------------------------------------
     GLSL Shader Sources (WebGL1 & WebGL2 compatible)
     -------------------------------------------------------------------------- */
  var VERTEX_FULLSCREEN = [
    'precision highp float;',
    'attribute vec2 aPos;',
    'varying vec2 vUv;',
    'varying vec2 vLeft;',
    'varying vec2 vRight;',
    'varying vec2 vTop;',
    'varying vec2 vBottom;',
    'uniform vec2 uTexel;',
    'void main () {',
    '  vUv = aPos * 0.5 + 0.5;',
    '  vLeft   = vUv - vec2(uTexel.x, 0.0);',
    '  vRight  = vUv + vec2(uTexel.x, 0.0);',
    '  vTop    = vUv + vec2(0.0, uTexel.y);',
    '  vBottom = vUv - vec2(0.0, uTexel.y);',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_SCALE_CLEAR = [
    'precision mediump float;',
    'precision mediump sampler2D;',
    'varying highp vec2 vUv;',
    'uniform sampler2D uSource;',
    'uniform float uDecay;',
    'void main () {',
    '  gl_FragColor = uDecay * texture2D(uSource, vUv);',
    '}'
  ].join('\n');

  var FRAG_IMPULSE = [
    'precision highp float;',
    'precision highp sampler2D;',
    'varying vec2 vUv;',
    'uniform sampler2D uTarget;',
    'uniform float uAspect;',
    'uniform vec3 uColor;',
    'uniform vec2 uOrigin;',
    'uniform float uRadius;',
    'void main () {',
    '  vec2 delta = vUv - uOrigin;',
    '  delta.x *= uAspect;',
    '  vec3 impulse = exp(-dot(delta, delta) / uRadius) * uColor;',
    '  vec3 existing = texture2D(uTarget, vUv).xyz;',
    '  gl_FragColor = vec4(existing + impulse, 1.0);',
    '}'
  ].join('\n');

  function buildAdvectionFrag(manualBilerp) {
    var lines = [
      'precision highp float;',
      'precision highp sampler2D;',
      'varying vec2 vUv;',
      'uniform sampler2D uVelocity;',
      'uniform sampler2D uField;',
      'uniform vec2 uTexel;',
      'uniform vec2 uFieldTexel;',
      'uniform float uDt;',
      'uniform float uDissipation;'
    ];

    if (manualBilerp) {
      lines.push(
        'vec4 sampleBilinear (sampler2D tex, vec2 uv, vec2 tsize) {',
        '  vec2 st = uv / tsize - 0.5;',
        '  vec2 base = floor(st);',
        '  vec2 frac = fract(st);',
        '  vec4 s00 = texture2D(tex, (base + vec2(0.5, 0.5)) * tsize);',
        '  vec4 s10 = texture2D(tex, (base + vec2(1.5, 0.5)) * tsize);',
        '  vec4 s01 = texture2D(tex, (base + vec2(0.5, 1.5)) * tsize);',
        '  vec4 s11 = texture2D(tex, (base + vec2(1.5, 1.5)) * tsize);',
        '  return mix(mix(s00, s10, frac.x), mix(s01, s11, frac.x), frac.y);',
        '}'
      );
    }

    lines.push(
      'void main () {',
      '  vec2 prev = vUv - uDt * texture2D(uVelocity, vUv).xy * uTexel;',
      manualBilerp
        ? '  vec4 advected = sampleBilinear(uField, prev, uFieldTexel);'
        : '  vec4 advected = texture2D(uField, prev);',
      '  float factor = 1.0 + uDissipation * uDt;',
      '  gl_FragColor = advected / factor;',
      '}'
    );
    return lines.join('\n');
  }

  var FRAG_DIVERGENCE = [
    'precision mediump float;',
    'precision mediump sampler2D;',
    'varying highp vec2 vUv;',
    'varying highp vec2 vLeft;',
    'varying highp vec2 vRight;',
    'varying highp vec2 vTop;',
    'varying highp vec2 vBottom;',
    'uniform sampler2D uVelocity;',
    'void main () {',
    '  float l = texture2D(uVelocity, vLeft).x;',
    '  float r = texture2D(uVelocity, vRight).x;',
    '  float t = texture2D(uVelocity, vTop).y;',
    '  float b = texture2D(uVelocity, vBottom).y;',
    '  vec2 c = texture2D(uVelocity, vUv).xy;',
    '  if (vLeft.x   < 0.0) l = -c.x;',
    '  if (vRight.x  > 1.0) r = -c.x;',
    '  if (vTop.y    > 1.0) t = -c.y;',
    '  if (vBottom.y < 0.0) b = -c.y;',
    '  float div = 0.5 * (r - l + t - b);',
    '  gl_FragColor = vec4(div, 0.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_CURL = [
    'precision mediump float;',
    'precision mediump sampler2D;',
    'varying highp vec2 vUv;',
    'varying highp vec2 vLeft;',
    'varying highp vec2 vRight;',
    'varying highp vec2 vTop;',
    'varying highp vec2 vBottom;',
    'uniform sampler2D uVelocity;',
    'void main () {',
    '  float l = texture2D(uVelocity, vLeft).y;',
    '  float r = texture2D(uVelocity, vRight).y;',
    '  float t = texture2D(uVelocity, vTop).x;',
    '  float b = texture2D(uVelocity, vBottom).x;',
    '  float vorticity = r - l - t + b;',
    '  gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_VORTICITY = [
    'precision highp float;',
    'precision highp sampler2D;',
    'varying vec2 vUv;',
    'varying vec2 vLeft;',
    'varying vec2 vRight;',
    'varying vec2 vTop;',
    'varying vec2 vBottom;',
    'uniform sampler2D uVelocity;',
    'uniform sampler2D uCurl;',
    'uniform float uStrength;',
    'uniform float uDt;',
    'void main () {',
    '  float l = texture2D(uCurl, vLeft).x;',
    '  float r = texture2D(uCurl, vRight).x;',
    '  float t = texture2D(uCurl, vTop).x;',
    '  float b = texture2D(uCurl, vBottom).x;',
    '  float c = texture2D(uCurl, vUv).x;',
    '  vec2 grad = 0.5 * vec2(abs(t) - abs(b), abs(l) - abs(r));',
    '  grad /= length(grad) + 0.0001;',
    '  grad *= uStrength * c;',
    '  grad.y *= -1.0;',
    '  vec2 vel = texture2D(uVelocity, vUv).xy;',
    '  vel += grad * uDt;',
    '  vel = clamp(vel, vec2(-1000.0), vec2(1000.0));',
    '  gl_FragColor = vec4(vel, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_PRESSURE = [
    'precision mediump float;',
    'precision mediump sampler2D;',
    'varying highp vec2 vUv;',
    'varying highp vec2 vLeft;',
    'varying highp vec2 vRight;',
    'varying highp vec2 vTop;',
    'varying highp vec2 vBottom;',
    'uniform sampler2D uPressure;',
    'uniform sampler2D uDivergence;',
    'void main () {',
    '  float l = texture2D(uPressure, vLeft).x;',
    '  float r = texture2D(uPressure, vRight).x;',
    '  float t = texture2D(uPressure, vTop).x;',
    '  float b = texture2D(uPressure, vBottom).x;',
    '  float div = texture2D(uDivergence, vUv).x;',
    '  float p = (l + r + b + t - div) * 0.25;',
    '  gl_FragColor = vec4(p, 0.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_GRADIENT = [
    'precision mediump float;',
    'precision mediump sampler2D;',
    'varying highp vec2 vUv;',
    'varying highp vec2 vLeft;',
    'varying highp vec2 vRight;',
    'varying highp vec2 vTop;',
    'varying highp vec2 vBottom;',
    'uniform sampler2D uPressure;',
    'uniform sampler2D uVelocity;',
    'void main () {',
    '  float l = texture2D(uPressure, vLeft).x;',
    '  float r = texture2D(uPressure, vRight).x;',
    '  float t = texture2D(uPressure, vTop).x;',
    '  float b = texture2D(uPressure, vBottom).x;',
    '  vec2 vel = texture2D(uVelocity, vUv).xy;',
    '  vel -= vec2(r - l, t - b);',
    '  gl_FragColor = vec4(vel, 0.0, 1.0);',
    '}'
  ].join('\n');

  function buildDisplayFrag(enableShading, isTransparent) {
    var lines = [
      'precision highp float;',
      'precision highp sampler2D;',
      'varying vec2 vUv;',
      'varying vec2 vLeft;',
      'varying vec2 vRight;',
      'varying vec2 vTop;',
      'varying vec2 vBottom;',
      'uniform sampler2D uDye;',
      'uniform vec2 uTexel;',
      'void main () {',
      '  vec3 col = texture2D(uDye, vUv).rgb;'
    ];

    if (enableShading) {
      lines.push(
        '  vec3 lc = texture2D(uDye, vLeft).rgb;',
        '  vec3 rc = texture2D(uDye, vRight).rgb;',
        '  vec3 tc = texture2D(uDye, vTop).rgb;',
        '  vec3 bc = texture2D(uDye, vBottom).rgb;',
        '  float dx = length(rc) - length(lc);',
        '  float dy = length(tc) - length(bc);',
        '  vec3 n = normalize(vec3(dx, dy, length(uTexel)));',
        '  vec3 lightDir = vec3(0.0, 0.0, 1.0);',
        '  float diffuse = clamp(dot(n, lightDir) + 0.65, 0.55, 1.05);',
        '  col *= diffuse;'
      );
    }

    if (isTransparent) {
      lines.push(
        '  vec3 mapped = col / (1.0 + col * 0.35);',
        '  float peak = max(mapped.r, max(mapped.g, mapped.b));',
        '  float alpha = clamp(peak * 1.45, 0.0, 0.96);',
        '  gl_FragColor = vec4(mapped, alpha);'
      );
    } else {
      lines.push('  gl_FragColor = vec4(col, 1.0);');
    }

    lines.push('}');
    return lines.join('\n');
  }

  /* --------------------------------------------------------------------------
     WebGL Context & Capability Detection
     -------------------------------------------------------------------------- */
  function createFluidContext(canvas, transparent) {
    var attrs = {
      alpha: Boolean(transparent),
      depth: false,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default'
    };

    var gl = null;
    var isWebGL2 = false;
    try {
      gl = canvas.getContext('webgl2', attrs);
      isWebGL2 = Boolean(gl);
      if (!gl) {
        gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
      }
    } catch (err) {
      return null;
    }
    if (!gl) return null;

    var halfFloatTexType;
    var linearFiltering = false;

    if (isWebGL2) {
      gl.getExtension('EXT_color_buffer_float');
      linearFiltering = Boolean(gl.getExtension('OES_texture_float_linear'));
      halfFloatTexType = gl.HALF_FLOAT;
    } else {
      var halfFloatExt = gl.getExtension('OES_texture_half_float');
      if (!halfFloatExt) return null;
      linearFiltering = Boolean(gl.getExtension('OES_texture_half_float_linear'));
      halfFloatTexType = halfFloatExt.HALF_FLOAT_OES;
    }

    function isFormatRenderable(internalFormat, format, type) {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

      var fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      var status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return status === gl.FRAMEBUFFER_COMPLETE;
    }

    function resolveFormat(internalFormat, format, type) {
      if (isFormatRenderable(internalFormat, format, type)) {
        return { internalFormat: internalFormat, format: format };
      }
      if (isWebGL2) {
        if (internalFormat === gl.R16F) return resolveFormat(gl.RG16F, gl.RG, type);
        if (internalFormat === gl.RG16F) return resolveFormat(gl.RGBA16F, gl.RGBA, type);
      }
      return null;
    }

    var formatRGBA, formatRG, formatR;
    if (isWebGL2) {
      formatRGBA = resolveFormat(gl.RGBA16F, gl.RGBA, halfFloatTexType);
      formatRG = resolveFormat(gl.RG16F, gl.RG, halfFloatTexType);
      formatR = resolveFormat(gl.R16F, gl.RED, halfFloatTexType);
    } else {
      formatRGBA = resolveFormat(gl.RGBA, gl.RGBA, halfFloatTexType);
      formatRG = formatRGBA;
      formatR = formatRGBA;
    }

    if (!formatRGBA || !formatRG || !formatR) return null;

    gl.clearColor(0.0, 0.0, 0.0, 0.0);

    return {
      gl: gl,
      isWebGL2: isWebGL2,
      halfFloatTexType: halfFloatTexType,
      linearFiltering: linearFiltering,
      formatRGBA: formatRGBA,
      formatRG: formatRG,
      formatR: formatR
    };
  }

  /* --------------------------------------------------------------------------
     Fluid Engine Instance
     -------------------------------------------------------------------------- */
  function createFluidInstance(canvas, overrides) {
    if (!canvas || prefersReducedMotion()) return null;

    var mobile = isMobileDevice();
    var cfg = Object.assign({}, DESKTOP_CONFIG, overrides || {});
    if (mobile) {
      cfg.SIM_RESOLUTION = 128;
      cfg.DYE_RESOLUTION = 512;
      cfg.PRESSURE_ITERATIONS = 10;
    } else {
      cfg.PRESSURE_ITERATIONS = 16;
    }

    var env = createFluidContext(canvas, cfg.TRANSPARENT);
    if (!env) {
      canvas.style.display = 'none';
      return null;
    }

    var gl = env.gl;
    var destroyed = false;
    var rafId = 0;
    var lastTimestamp = performance.now();
    var lastActivity = lastTimestamp;
    var IDLE_TIMEOUT_MS = 4500;
    var colorPhase = 0;
    var activePointers = new Map();
    var pendingTimers = [];
    var loaderObserver = null;
    var hasanEl = document.getElementById('hasan-showcase');
    var hasanTop = 999999;
    var hasanBottom = 999999;

    function measureHasanSection() {
      if (!hasanEl || global.innerWidth <= 768) {
        hasanTop = 999999;
        hasanBottom = 999999;
        return;
      }
      var r = hasanEl.getBoundingClientRect();
      var sy = global.scrollY || 0;
      hasanTop = r.top + sy;
      hasanBottom = r.bottom + sy;
    }
    measureHasanSection();

    function wakeLoop() {
      lastActivity = performance.now();
      if (!destroyed && !rafId && !cfg.PAUSED && document.visibilityState !== 'hidden') {
        lastTimestamp = lastActivity;
        rafId = global.requestAnimationFrame(tick);
      }
    }

    // Track allocated GPU resources for thorough unmount cleanup
    var gpuResources = {
      programs: [],
      shaders: [],
      buffers: [],
      fbos: [],
      textures: []
    };

    function compileShader(type, source) {
      var shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      gpuResources.shaders.push(shader);
      return shader;
    }

    function createProgram(vertShader, fragSource) {
      var fragShader = compileShader(gl.FRAGMENT_SHADER, fragSource);
      if (!fragShader) return null;

      var program = gl.createProgram();
      gl.attachShader(program, vertShader);
      gl.attachShader(program, fragShader);
      gl.bindAttribLocation(program, 0, 'aPos');
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }

      var uniforms = {};
      var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < count; i++) {
        var info = gl.getActiveUniform(program, i);
        if (info) {
          uniforms[info.name] = gl.getUniformLocation(program, info.name);
        }
      }

      gpuResources.programs.push(program);
      return { program: program, uniforms: uniforms };
    }

    var baseVert = compileShader(gl.VERTEX_SHADER, VERTEX_FULLSCREEN);
    if (!baseVert) return null;

    var progClear = createProgram(baseVert, FRAG_SCALE_CLEAR);
    var progSplat = createProgram(baseVert, FRAG_IMPULSE);
    var progAdvect = createProgram(baseVert, buildAdvectionFrag(!env.linearFiltering));
    var progDiv = createProgram(baseVert, FRAG_DIVERGENCE);
    var progCurl = createProgram(baseVert, FRAG_CURL);
    var progVorticity = createProgram(baseVert, FRAG_VORTICITY);
    var progPressure = createProgram(baseVert, FRAG_PRESSURE);
    var progGradient = createProgram(baseVert, FRAG_GRADIENT);
    var progDisplay = createProgram(baseVert, buildDisplayFrag(cfg.SHADING, cfg.TRANSPARENT));

    if (
      !progClear || !progSplat || !progAdvect || !progDiv ||
      !progCurl || !progVorticity || !progPressure || !progGradient || !progDisplay
    ) {
      return null;
    }

    // Full-screen quad geometry
    var quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    gpuResources.buffers.push(quadVbo);

    var quadIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quadIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gpuResources.buffers.push(quadIbo);

    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    function drawToTarget(target) {
      if (target == null) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        gl.viewport(0, 0, target.width, target.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      }
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    function createRenderTarget(w, h, internalFormat, format, type, filter) {
      gl.activeTexture(gl.TEXTURE0);
      var texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

      var fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gpuResources.textures.push(texture);
      gpuResources.fbos.push(fbo);

      return {
        texture: texture,
        fbo: fbo,
        width: w,
        height: h,
        texelX: 1.0 / w,
        texelY: 1.0 / h,
        bindUnit: function (unit) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          return unit;
        }
      };
    }

    function disposeTarget(rt) {
      if (!rt) return;
      gl.deleteFramebuffer(rt.fbo);
      gl.deleteTexture(rt.texture);
      var fIdx = gpuResources.fbos.indexOf(rt.fbo);
      if (fIdx !== -1) gpuResources.fbos.splice(fIdx, 1);
      var tIdx = gpuResources.textures.indexOf(rt.texture);
      if (tIdx !== -1) gpuResources.textures.splice(tIdx, 1);
    }

    function createPingPong(w, h, internalFormat, format, type, filter) {
      var a = createRenderTarget(w, h, internalFormat, format, type, filter);
      var b = createRenderTarget(w, h, internalFormat, format, type, filter);
      return {
        width: w,
        height: h,
        texelX: a.texelX,
        texelY: a.texelY,
        read: a,
        write: b,
        swap: function () {
          var tmp = this.read;
          this.read = this.write;
          this.write = tmp;
        },
        dispose: function () {
          disposeTarget(this.read);
          disposeTarget(this.write);
        }
      };
    }

    function computeGridSize(baseRes) {
      var w = Math.max(1, gl.drawingBufferWidth);
      var h = Math.max(1, gl.drawingBufferHeight);
      var aspect = w / h;
      if (aspect < 1) aspect = 1 / aspect;
      var minDim = Math.round(baseRes);
      var maxDim = Math.round(baseRes * aspect);
      return w > h ? { width: maxDim, height: minDim } : { width: minDim, height: maxDim };
    }

    var dye = null;
    var velocity = null;
    var divergence = null;
    var curl = null;
    var pressure = null;

    function allocateFramebuffers() {
      var simSize = computeGridSize(cfg.SIM_RESOLUTION);
      var dyeSize = computeGridSize(cfg.DYE_RESOLUTION);
      var filterMode = env.linearFiltering ? gl.LINEAR : gl.NEAREST;

      gl.disable(gl.BLEND);

      if (dye) dye.dispose();
      if (velocity) velocity.dispose();
      if (divergence) disposeTarget(divergence);
      if (curl) disposeTarget(curl);
      if (pressure) pressure.dispose();

      dye = createPingPong(
        dyeSize.width, dyeSize.height,
        env.formatRGBA.internalFormat, env.formatRGBA.format,
        env.halfFloatTexType, filterMode
      );
      velocity = createPingPong(
        simSize.width, simSize.height,
        env.formatRG.internalFormat, env.formatRG.format,
        env.halfFloatTexType, filterMode
      );
      divergence = createRenderTarget(
        simSize.width, simSize.height,
        env.formatR.internalFormat, env.formatR.format,
        env.halfFloatTexType, gl.NEAREST
      );
      curl = createRenderTarget(
        simSize.width, simSize.height,
        env.formatR.internalFormat, env.formatR.format,
        env.halfFloatTexType, gl.NEAREST
      );
      pressure = createPingPong(
        simSize.width, simSize.height,
        env.formatR.internalFormat, env.formatR.format,
        env.halfFloatTexType, gl.NEAREST
      );
    }

    function syncCanvasSize() {
      var dpr = mobile ? 1 : Math.min(global.devicePixelRatio || 1, 1.25);
      var targetW = Math.max(1, Math.floor(global.innerWidth * dpr));
      var targetH = Math.max(1, Math.floor(global.innerHeight * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        return true;
      }
      return false;
    }

    syncCanvasSize();
    allocateFramebuffers();

    /* ------------------------------------------------------------------------
       Fluid Simulation Passes
       ------------------------------------------------------------------------ */
    function scaleRadius(radius) {
      var aspect = canvas.width / Math.max(1, canvas.height);
      var adjusted = aspect > 1 ? radius * aspect : radius;
      return adjusted / 100.0;
    }

    function injectSplat(x, y, dx, dy, color) {
      if (destroyed) return;
      wakeLoop();
      gl.disable(gl.BLEND);
      gl.useProgram(progSplat.program);
      gl.uniform1i(progSplat.uniforms.uTarget, velocity.read.bindUnit(0));
      gl.uniform1f(progSplat.uniforms.uAspect, canvas.width / Math.max(1, canvas.height));
      gl.uniform2f(progSplat.uniforms.uOrigin, x, y);
      gl.uniform3f(progSplat.uniforms.uColor, dx, dy, 0.0);
      gl.uniform1f(progSplat.uniforms.uRadius, scaleRadius(cfg.SPLAT_RADIUS));
      drawToTarget(velocity.write);
      velocity.swap();

      gl.uniform1i(progSplat.uniforms.uTarget, dye.read.bindUnit(0));
      gl.uniform3f(progSplat.uniforms.uColor, color.r, color.g, color.b);
      drawToTarget(dye.write);
      dye.swap();
    }

    function stepSimulation(dt) {
      gl.disable(gl.BLEND);

      // 1. Curl
      gl.useProgram(progCurl.program);
      gl.uniform2f(progCurl.uniforms.uTexel, velocity.texelX, velocity.texelY);
      gl.uniform1i(progCurl.uniforms.uVelocity, velocity.read.bindUnit(0));
      drawToTarget(curl);

      // 2. Vorticity confinement
      gl.useProgram(progVorticity.program);
      gl.uniform2f(progVorticity.uniforms.uTexel, velocity.texelX, velocity.texelY);
      gl.uniform1i(progVorticity.uniforms.uVelocity, velocity.read.bindUnit(0));
      gl.uniform1i(progVorticity.uniforms.uCurl, curl.bindUnit(1));
      gl.uniform1f(progVorticity.uniforms.uStrength, cfg.CURL);
      gl.uniform1f(progVorticity.uniforms.uDt, dt);
      drawToTarget(velocity.write);
      velocity.swap();

      // 3. Divergence
      gl.useProgram(progDiv.program);
      gl.uniform2f(progDiv.uniforms.uTexel, velocity.texelX, velocity.texelY);
      gl.uniform1i(progDiv.uniforms.uVelocity, velocity.read.bindUnit(0));
      drawToTarget(divergence);

      // 4. Pressure decay
      gl.useProgram(progClear.program);
      gl.uniform1i(progClear.uniforms.uSource, pressure.read.bindUnit(0));
      gl.uniform1f(progClear.uniforms.uDecay, cfg.PRESSURE);
      drawToTarget(pressure.write);
      pressure.swap();

      // 5. Pressure Poisson solve (Jacobi iterations)
      gl.useProgram(progPressure.program);
      gl.uniform2f(progPressure.uniforms.uTexel, velocity.texelX, velocity.texelY);
      gl.uniform1i(progPressure.uniforms.uDivergence, divergence.bindUnit(0));
      for (var i = 0; i < cfg.PRESSURE_ITERATIONS; i++) {
        gl.uniform1i(progPressure.uniforms.uPressure, pressure.read.bindUnit(1));
        drawToTarget(pressure.write);
        pressure.swap();
      }

      // 6. Subtract pressure gradient
      gl.useProgram(progGradient.program);
      gl.uniform2f(progGradient.uniforms.uTexel, velocity.texelX, velocity.texelY);
      gl.uniform1i(progGradient.uniforms.uPressure, pressure.read.bindUnit(0));
      gl.uniform1i(progGradient.uniforms.uVelocity, velocity.read.bindUnit(1));
      drawToTarget(velocity.write);
      velocity.swap();

      // 7. Advect velocity
      gl.useProgram(progAdvect.program);
      gl.uniform2f(progAdvect.uniforms.uTexel, velocity.texelX, velocity.texelY);
      if (!env.linearFiltering) {
        gl.uniform2f(progAdvect.uniforms.uFieldTexel, velocity.texelX, velocity.texelY);
      }
      var velUnit = velocity.read.bindUnit(0);
      gl.uniform1i(progAdvect.uniforms.uVelocity, velUnit);
      gl.uniform1i(progAdvect.uniforms.uField, velUnit);
      gl.uniform1f(progAdvect.uniforms.uDt, dt);
      gl.uniform1f(progAdvect.uniforms.uDissipation, cfg.VELOCITY_DISSIPATION);
      drawToTarget(velocity.write);
      velocity.swap();

      // 8. Advect dye
      if (!env.linearFiltering) {
        gl.uniform2f(progAdvect.uniforms.uFieldTexel, dye.texelX, dye.texelY);
      }
      gl.uniform1i(progAdvect.uniforms.uVelocity, velocity.read.bindUnit(0));
      gl.uniform1i(progAdvect.uniforms.uField, dye.read.bindUnit(1));
      gl.uniform1f(progAdvect.uniforms.uDissipation, cfg.DENSITY_DISSIPATION);
      drawToTarget(dye.write);
      dye.swap();
    }

    function renderDisplay() {
      if (cfg.TRANSPARENT) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0.0, 0.0, 0.0, 0.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.disable(gl.BLEND);
      }

      gl.useProgram(progDisplay.program);
      if (cfg.SHADING) {
        gl.uniform2f(
          progDisplay.uniforms.uTexel,
          1.0 / Math.max(1, gl.drawingBufferWidth),
          1.0 / Math.max(1, gl.drawingBufferHeight)
        );
      }
      gl.uniform1i(progDisplay.uniforms.uDye, dye.read.bindUnit(0));
      drawToTarget(null);
    }

    /* ------------------------------------------------------------------------
       Initial Gentle Ambient Splats (2–3 soft waves on entry)
       ------------------------------------------------------------------------ */
    function triggerInitialWaves() {
      if (destroyed) return;
      var count = 3;
      for (var i = 0; i < count; i++) {
        (function (idx) {
          var timer = global.setTimeout(function () {
            if (destroyed || document.visibilityState === 'hidden') return;
            var angle = Math.random() * Math.PI * 2;
            var speed = 620 + Math.random() * 480;
            var x = 0.2 + Math.random() * 0.6;
            var y = 0.2 + Math.random() * 0.6;
            var color = nextVibrantColor(0.95);
            injectSplat(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, color);
          }, idx * 280 + 120);
          pendingTimers.push(timer);
        })(i);
      }
    }

    // Wait for preloader overlay if active so initial splats are visible on reveal
    if (document.documentElement.classList.contains('is-loading') && global.MutationObserver) {
      var fired = false;
      var fireOnce = function () {
        if (fired || destroyed) return;
        fired = true;
        if (loaderObserver) {
          loaderObserver.disconnect();
          loaderObserver = null;
        }
        triggerInitialWaves();
      };
      loaderObserver = new MutationObserver(function () {
        if (!document.documentElement.classList.contains('is-loading')) {
          fireOnce();
        }
      });
      loaderObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class']
      });
      pendingTimers.push(global.setTimeout(fireOnce, 2200));
    } else {
      triggerInitialWaves();
    }

    /* ------------------------------------------------------------------------
       Window Pointer & Touch Tracking (canvas has pointer-events: none)
       ------------------------------------------------------------------------ */
    function getOrCreatePointer(id) {
      var p = activePointers.get(id);
      if (!p) {
        p = {
          x: 0,
          y: 0,
          prevX: 0,
          prevY: 0,
          dx: 0,
          dy: 0,
          moved: false,
          initialized: false,
          color: nextVibrantColor(0.65)
        };
        activePointers.set(id, p);
      }
      return p;
    }

    function normalizeCoord(clientX, clientY) {
      var w = Math.max(1, global.innerWidth);
      var h = Math.max(1, global.innerHeight);
      return {
        nx: clientX / w,
        ny: 1.0 - clientY / h
      };
    }

    function updatePointerPosition(pointer, clientX, clientY) {
      var pos = normalizeCoord(clientX, clientY);
      if (!pointer.initialized) {
        pointer.prevX = pos.nx;
        pointer.prevY = pos.ny;
        pointer.x = pos.nx;
        pointer.y = pos.ny;
        pointer.dx = 0;
        pointer.dy = 0;
        pointer.initialized = true;
        pointer.moved = false;
        return;
      }

      pointer.prevX = pointer.x;
      pointer.prevY = pointer.y;
      pointer.x = pos.nx;
      pointer.y = pos.ny;

      var aspect = canvas.width / Math.max(1, canvas.height);
      var dx = pointer.x - pointer.prevX;
      var dy = pointer.y - pointer.prevY;
      if (aspect < 1) dx *= aspect;
      if (aspect > 1) dy /= aspect;

      pointer.dx = dx;
      pointer.dy = dy;
      pointer.moved = Math.abs(dx) > 0.00001 || Math.abs(dy) > 0.00001;
    }

    function onMouseMove(e) {
      var p = getOrCreatePointer('mouse');
      updatePointerPosition(p, e.clientX, e.clientY);
      if (p.moved) wakeLoop();
    }

    function onMouseDown(e) {
      var p = getOrCreatePointer('mouse');
      p.color = nextVibrantColor(0.85);
      var pos = normalizeCoord(e.clientX, e.clientY);
      p.x = pos.nx;
      p.y = pos.ny;
      p.prevX = pos.nx;
      p.prevY = pos.ny;
      p.initialized = true;
      var angle = Math.random() * Math.PI * 2;
      injectSplat(pos.nx, pos.ny, Math.cos(angle) * 480, Math.sin(angle) * 480, p.color);
    }

    function onTouchStart(e) {
      var touches = e.targetTouches;
      for (var i = 0; i < touches.length; i++) {
        var t = touches[i];
        var p = getOrCreatePointer('touch-' + t.identifier);
        p.color = nextVibrantColor(0.75);
        p.initialized = false;
        updatePointerPosition(p, t.clientX, t.clientY);
      }
      wakeLoop();
    }

    function onTouchMove(e) {
      var touches = e.targetTouches;
      for (var i = 0; i < touches.length; i++) {
        var t = touches[i];
        var p = getOrCreatePointer('touch-' + t.identifier);
        updatePointerPosition(p, t.clientX, t.clientY);
      }
      wakeLoop();
    }

    function onTouchEnd(e) {
      var touches = e.changedTouches;
      for (var i = 0; i < touches.length; i++) {
        activePointers.delete('touch-' + touches[i].identifier);
      }
    }

    function onResize() {
      if (destroyed) return;
      var nowMobile = isMobileDevice();
      var resized = syncCanvasSize();
      measureHasanSection();
      if (nowMobile !== mobile) {
        mobile = nowMobile;
        cfg.SIM_RESOLUTION = mobile ? 128 : DESKTOP_CONFIG.SIM_RESOLUTION;
        cfg.DYE_RESOLUTION = mobile ? 512 : DESKTOP_CONFIG.DYE_RESOLUTION;
        cfg.PRESSURE_ITERATIONS = mobile ? 10 : 16;
        allocateFramebuffers();
      } else if (resized) {
        allocateFramebuffers();
      }
    }

    function onVisibilityChange() {
      if (destroyed) return;
      if (document.visibilityState === 'hidden') {
        if (rafId) {
          global.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId && !cfg.PAUSED) {
        lastTimestamp = performance.now();
        rafId = global.requestAnimationFrame(tick);
      }
    }

    var motionQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function onMotionChange(e) {
      if (e.matches) {
        destroy();
      }
    }

    function onContextLost(e) {
      e.preventDefault();
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    /* ------------------------------------------------------------------------
       Animation Loop
       ------------------------------------------------------------------------ */
    function tick(now) {
      if (destroyed || document.visibilityState === 'hidden') {
        rafId = 0;
        return;
      }

      // Skip fluid GPU work while full-screen 3D HASAN WebGL showcase covers viewport
      var sy = global.scrollY || 0;
      if (
        document.documentElement.getAttribute('data-view') !== 'os' &&
        sy > hasanTop + 80 &&
        sy + global.innerHeight < hasanBottom - 80
      ) {
        lastTimestamp = now;
        rafId = global.requestAnimationFrame(tick);
        return;
      }

      // Auto-sleep when fluid has fully dissipated (0% GPU/CPU at rest)
      if (now - lastActivity > IDLE_TIMEOUT_MS) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0.0, 0.0, 0.0, 0.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        rafId = 0;
        return;
      }

      var dt = Math.min((now - lastTimestamp) / 1000, 0.016667);
      lastTimestamp = now;

      if (syncCanvasSize()) {
        allocateFramebuffers();
      }

      if (cfg.COLORFUL) {
        colorPhase += dt * cfg.COLOR_UPDATE_SPEED;
        if (colorPhase >= 1) {
          colorPhase = colorPhase - Math.floor(colorPhase);
          activePointers.forEach(function (p) {
            p.color = nextVibrantColor(0.65);
          });
        }
      }

      activePointers.forEach(function (p) {
        if (p.moved) {
          p.moved = false;
          injectSplat(p.x, p.y, p.dx * cfg.SPLAT_FORCE, p.dy * cfg.SPLAT_FORCE, p.color);
        }
      });

      if (!cfg.PAUSED) {
        stepSimulation(dt);
      }
      renderDisplay();

      rafId = global.requestAnimationFrame(tick);
    }

    global.addEventListener('mousemove', onMouseMove, { passive: true });
    global.addEventListener('mousedown', onMouseDown, { passive: true });
    global.addEventListener('touchstart', onTouchStart, { passive: true });
    global.addEventListener('touchmove', onTouchMove, { passive: true });
    global.addEventListener('touchend', onTouchEnd, { passive: true });
    global.addEventListener('touchcancel', onTouchEnd, { passive: true });
    global.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    if (motionQuery) {
      if (motionQuery.addEventListener) {
        motionQuery.addEventListener('change', onMotionChange);
      } else if (motionQuery.addListener) {
        motionQuery.addListener(onMotionChange);
      }
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;

      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }

      for (var i = 0; i < pendingTimers.length; i++) {
        global.clearTimeout(pendingTimers[i]);
      }
      pendingTimers.length = 0;

      if (loaderObserver) {
        loaderObserver.disconnect();
        loaderObserver = null;
      }

      global.removeEventListener('mousemove', onMouseMove);
      global.removeEventListener('mousedown', onMouseDown);
      global.removeEventListener('touchstart', onTouchStart);
      global.removeEventListener('touchmove', onTouchMove);
      global.removeEventListener('touchend', onTouchEnd);
      global.removeEventListener('touchcancel', onTouchEnd);
      global.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);

      if (motionQuery) {
        if (motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange);
        } else if (motionQuery.removeListener) {
          motionQuery.removeListener(onMotionChange);
        }
      }

      activePointers.clear();

      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0.0, 0.0, 0.0, 0.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (var f = 0; f < gpuResources.fbos.length; f++) gl.deleteFramebuffer(gpuResources.fbos[f]);
        for (var t = 0; t < gpuResources.textures.length; t++) gl.deleteTexture(gpuResources.textures[t]);
        for (var b = 0; b < gpuResources.buffers.length; b++) gl.deleteBuffer(gpuResources.buffers[b]);
        for (var p = 0; p < gpuResources.programs.length; p++) gl.deleteProgram(gpuResources.programs[p]);
        for (var s = 0; s < gpuResources.shaders.length; s++) gl.deleteShader(gpuResources.shaders[s]);
      } catch (err) {
        // Silent cleanup fallback
      }

      gpuResources.fbos.length = 0;
      gpuResources.textures.length = 0;
      gpuResources.buffers.length = 0;
      gpuResources.programs.length = 0;
      gpuResources.shaders.length = 0;
    }

    global.addEventListener('pagehide', destroy, { once: true });

    if (document.visibilityState !== 'hidden' && !cfg.PAUSED) {
      lastTimestamp = performance.now();
      rafId = global.requestAnimationFrame(tick);
    }

    return {
      destroy: destroy,
      splat: injectSplat,
      config: cfg
    };
  }

  /* --------------------------------------------------------------------------
     Public Module API & Auto-Mount
     -------------------------------------------------------------------------- */
  var activeInstance = null;

  function mount(targetCanvas, options) {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
    var el = targetCanvas || document.querySelector('canvas.fluid-bg');
    if (!el) return null;
    activeInstance = createFluidInstance(el, options);
    return activeInstance;
  }

  function unmount() {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
  }

  global.FluidBackground = {
    mount: mount,
    destroy: unmount,
    getInstance: function () { return activeInstance; }
  };

  function scheduleAutoMount() {
    var mounted = false;
    var timerId = 0;

    function cleanupTriggers() {
      if (timerId) {
        global.clearTimeout(timerId);
        timerId = 0;
      }
      global.removeEventListener('pointerdown', triggerNow);
      global.removeEventListener('touchstart', triggerNow);
      global.removeEventListener('mousemove', triggerNow);
      global.removeEventListener('scroll', triggerNow);
      global.removeEventListener('keydown', triggerNow);
    }

    function triggerNow() {
      if (mounted) return;
      mounted = true;
      cleanupTriggers();
      mount();
    }

    // Defer WebGL shader compilation off the critical load window (0ms initial TBT
    // on both Mobile and Desktop). Wakes immediately on first user interaction or
    // after a 6.5s idle fallback.
    global.addEventListener('pointerdown', triggerNow, { passive: true, once: true });
    global.addEventListener('touchstart', triggerNow, { passive: true, once: true });
    global.addEventListener('mousemove', triggerNow, { passive: true, once: true });
    global.addEventListener('scroll', triggerNow, { passive: true, once: true });
    global.addEventListener('keydown', triggerNow, { passive: true, once: true });
    timerId = global.setTimeout(triggerNow, 6500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleAutoMount, { once: true });
  } else {
    scheduleAutoMount();
  }
})(window);
