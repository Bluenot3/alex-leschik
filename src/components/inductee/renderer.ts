import { EDGE, FLOATS, GHOST, GLINT, HATCH, MOTE, RULE, paletteLUT, type Field } from "./field";

/**
 * Inductee hologram renderers.
 *
 * WebGL2 draws the whole plate in one call: every particle's flight, sway,
 * diffraction colour, scan and pointer response is a pure function of a few
 * uniforms, so the CPU does no per-particle work. The 2D renderer paints the
 * same plate, formed and still: it serves reduced motion and browsers without
 * WebGL2.
 */

export interface Stage {
  /** Canvas size in CSS px, and the device pixel ratio it is drawn at. */
  width: number;
  height: number;
  dpr: number;
  /** Type block centre and seal centre, in canvas CSS px. */
  pivotX: number;
  pivotY: number;
  sealX: number;
  sealY: number;
  textW: number;
  textH: number;
}

export interface Frame {
  /** Seconds. */
  time: number;
  yaw: number;
  pitch: number;
  /** 0 = all the light is inside the seal, 1 = the plate is formed. */
  form: number;
  /** Pointer in canvas CSS px, and how strongly it deflects the light (0–1). */
  pointerX: number;
  pointerY: number;
  pointer: number;
  /** Scan band position down the type (0–1) and its strength. */
  scan: number;
  scanAmp: number;
  /** A slice of the type (0–1 down) slipped sideways by `glitchX` px. */
  glitchY0: number;
  glitchY1: number;
  glitchX: number;
  /** Seal hover/focus (0–1). */
  boost: number;
  /** Where the pool of reflected light sits across the plate. */
  sheen: number;
  /** Beam motes (0–1). */
  motes: number;
}

/** The formed plate at rest, turned a touch so its depth reads. */
export const STILL: Frame = {
  time: 0,
  yaw: -0.07,
  pitch: 0.025,
  form: 1,
  pointerX: -1e4,
  pointerY: -1e4,
  pointer: 0,
  scan: 0,
  scanAmp: 0,
  glitchY0: 0,
  glitchY1: 0,
  glitchX: 0,
  boost: 0,
  sheen: -0.2,
  motes: 0,
};

export interface HoloRenderer {
  readonly kind: "webgl2" | "canvas2d";
  setField(field: Field): void;
  setStage(stage: Stage): void;
  render(frame: Frame): void;
  clear(): void;
  /** Rebuild GPU resources after a context restore. */
  restore(): boolean;
  dispose(): void;
}

/* Camera distance in CSS px — the hero cube's own perspective. */
const CAMERA = 1100;

/* ── WebGL2 ─────────────────────────────────────────────── */

const VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_home;
layout(location = 1) in vec4 a_meta;  // kind, seed, order, auxA
layout(location = 2) in float a_auxB;

uniform vec2 u_res;
uniform float u_dpr;
uniform float u_time;
uniform vec2 u_pivot;
uniform vec2 u_seal;
uniform vec2 u_rot;
uniform vec2 u_text;
uniform float u_form;
uniform vec3 u_pointer;
uniform vec2 u_scan;
uniform vec3 u_glitch;
uniform float u_boost;
uniform float u_sheen;
uniform float u_motes;
uniform sampler2D u_lut;

out vec4 v_col;
out float v_glint;
out float v_size;

const float CAMERA = ${CAMERA.toFixed(1)};

vec3 turn(vec3 p) {
  float cy = cos(u_rot.x), sy = sin(u_rot.x);
  float cp = cos(u_rot.y), sp = sin(u_rot.y);
  vec3 r = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  return vec3(r.x, r.y * cp - r.z * sp, r.y * sp + r.z * cp);
}

vec2 bezier(vec2 a, vec2 c, vec2 b, float t) {
  float u = 1.0 - t;
  return u * u * a + 2.0 * u * t * c + t * t * b;
}

void main() {
  float kind = a_meta.x;
  float seed = a_meta.y;
  float order = a_meta.z;
  float t = u_time;

  bool isMote = kind < 0.5;
  bool isGhost = kind > 0.5 && kind < 1.5;
  bool isHatch = kind > 1.5 && kind < 2.5;
  bool isRule = kind > 2.5 && kind < 3.5;
  bool isEdge = kind > 3.5 && kind < 4.5;
  bool isGlint = kind > 4.5;

  /* Home, breathing a little; the ghost drifts more freely. */
  vec3 p = a_home;
  float wob = isGhost ? 1.0 : 0.18;
  p += vec3(sin(t * 0.83 + seed * 6.2832), cos(t * 0.71 + seed * 4.1), 3.0 * sin(t * 0.57 + seed * 9.7)) * 0.6 * wob;
  vec3 r = turn(p);
  float persp = CAMERA / (CAMERA - r.z);
  vec2 home = u_pivot + r.xy * persp;

  /* Formation: each particle leaves the seal on its own clock, left letters
     first, and arcs into place. Scrolling away runs the flight backwards. */
  float lp = 1.0;
  float e = 1.0;
  vec2 pos = home;
  if (!isMote) {
    float delay = order * 0.55 + seed * 0.22;
    lp = clamp(u_form * 1.77 - delay, 0.0, 1.0);
    float k = 1.0 - lp;
    e = 1.0 - k * k * k;
    vec2 ctrl = mix(u_seal, home, 0.5) + vec2((seed - 0.5) * 46.0, -24.0 - seed * 40.0);
    pos = bezier(u_seal, ctrl, home, e);
  }
  float travel = 1.0 - e;

  /* Where this light sits on the plate: -0.5..0.5 across and down. */
  vec2 g = (home - u_pivot) / u_text;
  float down = g.y + 0.5;

  /* Diffraction: hue follows position on the plate and the viewing angle. */
  float view = sin(u_rot.x) * 2.3 - sin(u_rot.y) * 1.5;
  float hue = fract(g.x * 0.85 + g.y * 0.3 + view + t * 0.018 + seed * 0.035);
  vec3 irid = texture(u_lut, vec2(hue, 0.5)).rgb;
  float band = g.x * 0.92 + g.y * 0.42 - u_sheen;
  float sheen = exp(-band * band * 8.0);
  vec3 ink = vec3(0.055, 0.15, 0.32);

  vec3 col;
  float alpha;
  float size;
  if (isEdge) {
    float inner = clamp(a_meta.w / 2.3, 0.0, 1.0); // distance in from the stroke edge
    col = mix(ink, irid, 0.6 + 0.32 * sheen);
    alpha = 0.92 - inner * 0.14;
    size = 1.45;
  } else if (isHatch) {
    col = mix(ink, irid, 0.74 + 0.2 * sheen);
    alpha = 0.5 + 0.18 * sheen;
    size = 1.1;
  } else if (isRule) {
    float taper = smoothstep(0.0, 0.1, order) * smoothstep(1.0, 0.9, order);
    col = mix(ink, irid, 0.62);
    alpha = 0.62 * taper;
    size = 1.05;
  } else if (isGhost) {
    col = mix(irid, vec3(0.5, 0.58, 0.72), 0.35);
    alpha = 0.17;
    size = 1.2;
  } else if (isGlint) {
    float tw = pow(max(0.0, sin(t * a_meta.w + a_auxB)), 16.0);
    col = vec3(1.0);
    alpha = tw * (0.45 + 0.55 * sheen) * (0.8 + 0.7 * u_boost);
    size = 5.0 + seed * 3.5;
  } else {
    /* Motes ride a slow beam from the seal into the letters. */
    float u = fract(t * (0.13 + seed * 0.1) + seed * 7.13);
    vec2 c = mix(u_seal, home, 0.45) + vec2((fract(seed * 31.7) - 0.5) * 34.0, -18.0 - fract(seed * 13.1) * 38.0);
    pos = bezier(u_seal, c, home, u);
    col = mix(vec3(0.05, 0.55, 0.9), irid, 0.35);
    alpha = sin(3.14159 * u) * 0.34 * u_motes * smoothstep(0.9, 1.0, u_form);
    size = 1.25 + fract(seed * 5.3) * 0.9;
  }

  /* Pointer: light bends away from the cursor; the most-pushed turns the
     name's scatter violet. */
  vec2 dp = pos - u_pointer.xy;
  float dl = length(dp);
  float push = pow(clamp(1.0 - dl / 66.0, 0.0, 1.0), 3.0) * u_pointer.z * e;
  pos += (dp / max(dl, 0.001)) * push * 24.0;

  /* Glitch: a slice slips sideways for a few frames. */
  float slip = step(u_glitch.x, down) * step(down, u_glitch.y) * step(0.01, abs(u_glitch.z));
  pos.x += slip * u_glitch.z;

  /* The scan: a band of light running down the plate. */
  float s = exp(-pow((down - u_scan.x) * 6.5, 2.0)) * u_scan.y;
  col = mix(col, vec3(0.1, 0.7, 0.98), s * 0.55);
  alpha = min(1.0, alpha * (1.0 + s * 0.7 + u_boost * 0.16));

  /* In flight the light is beam-coloured and swells mid-way; it fades in as
     it leaves the seal. */
  col = mix(col, vec3(0.08, 0.62, 0.95), travel * 0.75);
  alpha *= smoothstep(0.0, 0.18, lp);
  size *= 1.0 + travel * (1.0 - travel) * 1.4;

  col = mix(col, vec3(0.52, 0.32, 0.95), clamp(push, 0.0, 1.0) * 0.8);
  col = mix(col, vec3(0.85, 0.18, 0.55), slip * 0.3);

  float px = size * persp * u_dpr;
  gl_PointSize = max(px, 1.0);
  float cover = min(1.0, px * px); // sub-pixel points keep their energy
  v_col = vec4(col, alpha * cover);
  v_glint = isGlint ? 1.0 : 0.0;
  v_size = gl_PointSize;
  vec2 clip = pos / u_res * 2.0 - 1.0;
  gl_Position = alpha < 0.002 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `#version 300 es
precision mediump float;
in vec4 v_col;
in float v_glint;
in float v_size;
out vec4 outColor;

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  vec3 c = v_col.rgb;
  float m;
  if (v_glint > 0.5) {
    /* Four-point glint: a white core, cyan-edged arms. */
    vec2 a = abs(q);
    float core = exp(-dot(q, q) * 9.0);
    float arms = max(exp(-a.x * 16.0) * (1.0 - a.y), exp(-a.y * 16.0) * (1.0 - a.x));
    m = max(core, arms * 0.9);
    c = mix(vec3(0.12, 0.7, 1.0), vec3(1.0), clamp(core * 1.6, 0.0, 1.0));
  } else {
    /* Engraved dot: a disc with one device pixel of antialiasing. */
    float aa = 2.0 / max(v_size, 1.0);
    m = 1.0 - smoothstep(1.0 - aa, 1.0, length(q));
  }
  float a = v_col.a * m;
  if (a < 0.002) discard;
  outColor = vec4(c * a, a);
}
`;

const UNIFORMS = [
  "u_res",
  "u_dpr",
  "u_time",
  "u_pivot",
  "u_seal",
  "u_rot",
  "u_text",
  "u_form",
  "u_pointer",
  "u_scan",
  "u_glitch",
  "u_boost",
  "u_sheen",
  "u_motes",
  "u_lut",
] as const;
type UniformName = (typeof UNIFORMS)[number];

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function createGLRenderer(canvas: HTMLCanvasElement): HoloRenderer | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const ctx = gl;

  let program: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let buffer: WebGLBuffer | null = null;
  let lut: WebGLTexture | null = null;
  let loc = {} as Record<UniformName, WebGLUniformLocation | null>;
  let field: Field | null = null;
  let stage: Stage | null = null;

  const build = () => {
    const vs = compile(ctx, ctx.VERTEX_SHADER, VERT);
    const fs = compile(ctx, ctx.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const prog = ctx.createProgram();
    if (!prog) return false;
    ctx.attachShader(prog, vs);
    ctx.attachShader(prog, fs);
    ctx.linkProgram(prog);
    ctx.deleteShader(vs);
    ctx.deleteShader(fs);
    if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
      ctx.deleteProgram(prog);
      return false;
    }
    program = prog;
    loc = Object.fromEntries(UNIFORMS.map((n) => [n, ctx.getUniformLocation(prog, n)])) as typeof loc;

    lut = ctx.createTexture();
    ctx.bindTexture(ctx.TEXTURE_2D, lut);
    ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA8, 256, 1, 0, ctx.RGBA, ctx.UNSIGNED_BYTE, paletteLUT(256));
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.REPEAT);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);

    vao = ctx.createVertexArray();
    buffer = ctx.createBuffer();
    ctx.bindVertexArray(vao);
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buffer);
    const stride = FLOATS * 4;
    ctx.enableVertexAttribArray(0);
    ctx.vertexAttribPointer(0, 3, ctx.FLOAT, false, stride, 0);
    ctx.enableVertexAttribArray(1);
    ctx.vertexAttribPointer(1, 4, ctx.FLOAT, false, stride, 12);
    ctx.enableVertexAttribArray(2);
    ctx.vertexAttribPointer(2, 1, ctx.FLOAT, false, stride, 28);
    ctx.bindVertexArray(null);

    ctx.disable(ctx.DEPTH_TEST);
    ctx.enable(ctx.BLEND);
    ctx.blendFunc(ctx.ONE, ctx.ONE_MINUS_SRC_ALPHA); // premultiplied "over"
    if (field) upload(field);
    return true;
  };

  const upload = (f: Field) => {
    if (!buffer) return;
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buffer);
    ctx.bufferData(ctx.ARRAY_BUFFER, f.data, ctx.STATIC_DRAW);
  };

  const release = () => {
    if (ctx.isContextLost()) return;
    if (buffer) ctx.deleteBuffer(buffer);
    if (vao) ctx.deleteVertexArray(vao);
    if (lut) ctx.deleteTexture(lut);
    if (program) ctx.deleteProgram(program);
    buffer = vao = lut = program = null;
  };

  if (!build()) {
    release();
    return null;
  }

  return {
    kind: "webgl2",
    setField(f) {
      field = f;
      upload(f);
    },
    setStage(s) {
      stage = s;
      const w = Math.max(1, Math.round(s.width * s.dpr));
      const h = Math.max(1, Math.round(s.height * s.dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    },
    render(fr) {
      if (!program || !vao || !field || !stage || ctx.isContextLost()) return;
      const s = stage;
      ctx.viewport(0, 0, canvas.width, canvas.height);
      ctx.clearColor(0, 0, 0, 0);
      ctx.clear(ctx.COLOR_BUFFER_BIT);
      ctx.useProgram(program);
      ctx.uniform2f(loc.u_res, s.width, s.height);
      ctx.uniform1f(loc.u_dpr, s.dpr);
      ctx.uniform1f(loc.u_time, fr.time);
      ctx.uniform2f(loc.u_pivot, s.pivotX, s.pivotY);
      ctx.uniform2f(loc.u_seal, s.sealX, s.sealY);
      ctx.uniform2f(loc.u_rot, fr.yaw, fr.pitch);
      ctx.uniform2f(loc.u_text, s.textW, s.textH);
      ctx.uniform1f(loc.u_form, fr.form);
      ctx.uniform3f(loc.u_pointer, fr.pointerX, fr.pointerY, fr.pointer);
      ctx.uniform2f(loc.u_scan, fr.scan, fr.scanAmp);
      ctx.uniform3f(loc.u_glitch, fr.glitchY0, fr.glitchY1, fr.glitchX);
      ctx.uniform1f(loc.u_boost, fr.boost);
      ctx.uniform1f(loc.u_sheen, fr.sheen);
      ctx.uniform1f(loc.u_motes, fr.motes);
      ctx.activeTexture(ctx.TEXTURE0);
      ctx.bindTexture(ctx.TEXTURE_2D, lut);
      ctx.uniform1i(loc.u_lut, 0);
      ctx.bindVertexArray(vao);
      ctx.drawArrays(ctx.POINTS, 0, field.count);
      ctx.bindVertexArray(null);
    },
    clear() {
      if (ctx.isContextLost()) return;
      ctx.viewport(0, 0, canvas.width, canvas.height);
      ctx.clearColor(0, 0, 0, 0);
      ctx.clear(ctx.COLOR_BUFFER_BIT);
    },
    restore() {
      buffer = vao = lut = program = null;
      return build();
    },
    dispose() {
      release();
      field = null;
      // Hand the context back now rather than at garbage collection.
      ctx.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

/* ── 2D still ───────────────────────────────────────────── */

/**
 * The formed plate, painted once: the same homes, turn, perspective and
 * diffraction colour as the shader at rest — no flight, scan or motes.
 */
export function createStillRenderer(canvas: HTMLCanvasElement): HoloRenderer | null {
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }
  if (!ctx) return null;
  const c2d = ctx;
  const lut = paletteLUT(256);
  let field: Field | null = null;
  let stage: Stage | null = null;
  const styles = new Map<number, string>();
  /* The shader draws antialiased discs; squares of the same size cover more,
     so the still is set lighter to match the live plate's weight. */
  const COVER = 0.68;

  const lutAt = (h: number, out: number[]) => {
    const x = (((h % 1) + 1) % 1) * 256;
    const i0 = Math.floor(x) % 256;
    const i1 = (i0 + 1) % 256;
    const f = x - Math.floor(x);
    for (let k = 0; k < 3; k++) out[k] = (lut[i0 * 4 + k] * (1 - f) + lut[i1 * 4 + k] * f) / 255;
  };

  const style = (r: number, g: number, b: number, a: number) => {
    const key = ((r * 31) | 0) * 1048576 + ((g * 31) | 0) * 32768 + ((b * 31) | 0) * 1024 + ((a * 50) | 0);
    let s = styles.get(key);
    if (!s) {
      s = `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${(Math.round(a * 50) / 50).toFixed(2)})`;
      styles.set(key, s);
    }
    return s;
  };

  return {
    kind: "canvas2d",
    setField(f) {
      field = f;
    },
    setStage(s) {
      stage = s;
      const w = Math.max(1, Math.round(s.width * s.dpr));
      const h = Math.max(1, Math.round(s.height * s.dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    },
    render(fr) {
      if (!field || !stage) return;
      const s = stage;
      const d = field.data;
      c2d.setTransform(1, 0, 0, 1, 0, 0);
      c2d.clearRect(0, 0, canvas.width, canvas.height);
      c2d.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      const cy = Math.cos(fr.yaw);
      const sy = Math.sin(fr.yaw);
      const cp = Math.cos(fr.pitch);
      const sp = Math.sin(fr.pitch);
      const view = sy * 2.3 - sp * 1.5;
      const irid = [0, 0, 0];
      const ink = [0.055, 0.15, 0.32];
      for (let i = 0; i < field.count; i++) {
        const o = i * FLOATS;
        const kind = d[o + 3];
        if (kind === MOTE || kind === GLINT) continue;
        const x = d[o];
        const y = d[o + 1];
        const z = d[o + 2];
        const seed = d[o + 4];
        const order = d[o + 5];
        const rx = x * cy + z * sy;
        const rz0 = -x * sy + z * cy;
        const ry = y * cp - rz0 * sp;
        const rz = y * sp + rz0 * cp;
        const persp = CAMERA / (CAMERA - rz);
        const px = s.pivotX + rx * persp;
        const py = s.pivotY + ry * persp;
        const gx = (px - s.pivotX) / s.textW;
        const gy = (py - s.pivotY) / s.textH;
        lutAt(gx * 0.85 + gy * 0.3 + view + seed * 0.035, irid);
        const band = gx * 0.92 + gy * 0.42 - fr.sheen;
        const sheen = Math.exp(-band * band * 8);
        let mixK: number;
        let alpha: number;
        let size: number;
        if (kind === EDGE) {
          mixK = 0.6 + 0.32 * sheen;
          alpha = 0.92 - Math.min(1, d[o + 6] / 2.3) * 0.14;
          size = 1.45;
        } else if (kind === HATCH) {
          mixK = 0.74 + 0.2 * sheen;
          alpha = 0.5 + 0.18 * sheen;
          size = 1.1;
        } else if (kind === RULE) {
          const a = Math.min(1, order / 0.1);
          const b = Math.min(1, (1 - order) / 0.1);
          mixK = 0.62;
          alpha = 0.62 * a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
          size = 1.05;
        } else if (kind === GHOST) {
          c2d.fillStyle = style(
            irid[0] * 0.65 + 0.5 * 0.35,
            irid[1] * 0.65 + 0.58 * 0.35,
            irid[2] * 0.65 + 0.72 * 0.35,
            0.17 * COVER,
          );
          const sz = 1.2 * persp;
          c2d.fillRect(px - sz / 2, py - sz / 2, sz, sz);
          continue;
        } else continue;
        c2d.fillStyle = style(
          ink[0] + (irid[0] - ink[0]) * mixK,
          ink[1] + (irid[1] - ink[1]) * mixK,
          ink[2] + (irid[2] - ink[2]) * mixK,
          alpha * COVER,
        );
        const sz = size * persp;
        c2d.fillRect(px - sz / 2, py - sz / 2, sz, sz);
      }
    },
    clear() {
      c2d.setTransform(1, 0, 0, 1, 0, 0);
      c2d.clearRect(0, 0, canvas.width, canvas.height);
    },
    restore() {
      return true;
    },
    dispose() {
      field = null;
      styles.clear();
    },
  };
}

export const KINDS = { MOTE, GHOST, HATCH, RULE, EDGE, GLINT } as const;
