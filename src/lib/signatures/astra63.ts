// The Split Zenith — authored by openai/gpt-6.3-astra through Lovable AI Gateway, 2026.12.15.
// Finite 2D reveal; all lifecycle and DPR handling belongs to the ledger host.
export function drawAstra63(
  ctx: CanvasRenderingContext2D, w: number, h: number, t: number
): void {
  const c = ctx, css = getComputedStyle(c.canvas);
  const token = (name: string, fallback: string) =>
    css.getPropertyValue(`--${name}`).trim() || fallback;
  const fg = token("foreground", "216 25% 18%");
  const signal = token("forward-signal", "187 94% 47%");
  const pearl = token("holo-pearl", "210 35% 96%");
  const carbon = token("holo-carbon", "218 28% 13%");
  const cool = token("holo-pearl-cool", "207 32% 78%");
  const H = (v: string, a = 1) => `hsl(${v} / ${a})`;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const ease = (a: number, b: number) => {
    const x = clamp((t - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
  const grad = (x: number, y: number, X: number, Y: number,
                stops: [number, string][]) => {
    const g = c.createLinearGradient(x, y, X, Y);
    stops.forEach(([p, color]) => g.addColorStop(p, color));
    return g;
  };
  const path = (d: string) => new Path2D(d);
  const fill = (p: Path2D, color: string | CanvasGradient) => {
    c.fillStyle = color; c.fill(p, "evenodd");
  };
  const stroke = (p: Path2D, color: string | CanvasGradient, width: number) => {
    c.strokeStyle = color; c.lineWidth = width; c.stroke(p);
  };
  const glint = (x: number, y: number, size: number, alpha: number) => {
    c.save(); c.translate(x, y); c.scale(size, size);
    fill(path("M-1 0 L-.09 -.055 L0 -.62 L.09 -.055 L1 0 L.09 .055 L0 .62 L-.09 .055Z"),
      `rgba(255,255,255,${clamp(alpha)})`);
    c.restore();
  };

  c.save();
  const s = Math.min(w / 250, h / 100);
  c.translate((w - 250 * s) / 2, (h - 100 * s) / 2);
  c.scale(s, s);
  c.lineJoin = "miter"; c.miterLimit = 4;
  t = clamp(t);

  const seat = ease(.055, .39), ignite = ease(.55, .77);
  const polish = ease(.68, .97);
  const pulse = Math.sin(Math.PI * ease(.61, .94));
  const metal = grad(0, 30, 0, 70, [
    [0, H(cool)], [.055, H(fg)], [.31, H(carbon)],
    [.54, H(fg)], [.58, H(carbon)], [.92, H(fg)], [1, H(carbon)]
  ]);
  const platinum = grad(0, 31, 0, 69, [
    [0, H(pearl)], [.29, H(cool, .66)], [.49, H(fg, .4)],
    [.72, H(cool, .84)], [1, H(pearl, .9)]
  ]);

  // A split, faceted optical crystal; its two halves seat independently.
  const star = path("M34 10 L41 41 L63 50 L41 57 L34 90 L27 59 L5 50 L27 43Z");
  const facets: [string, string][] = [
    ["M34 10 L34 50 L27 43Z", H(cool, .78)],
    ["M34 10 L41 41 L34 50Z", H(fg)],
    ["M41 41 L63 50 L34 50Z", H(pearl, .83)],
    ["M63 50 L41 57 L34 50Z", H(carbon)],
    ["M34 90 L41 57 L34 50Z", H(cool, .56)],
    ["M34 90 L27 59 L34 50Z", H(carbon)],
    ["M5 50 L27 59 L34 50Z", H(fg)],
    ["M5 50 L27 43 L34 50Z", H(cool, .46)]
  ];
  for (const side of [-1, 1]) {
    c.save();
    c.globalAlpha *= ease(0, .16);
    c.translate(side * (1 - seat) * 5.5, side * (1 - seat) * 12);
    c.translate(34, 50); c.rotate(side * (1 - seat) * .14); c.translate(-34, -50);
    c.clip(path(side < 0
      ? "M-10 0 H78 V33.2 L-10 64Z"
      : "M-10 67 L78 36.2 V100 H-10Z"));
    c.shadowColor = "rgba(0,0,0,.23)";
    c.shadowBlur = 3 * s; c.shadowOffsetY = 1.8 * s;
    fill(star, H(carbon));
    c.shadowColor = "transparent";
    facets.forEach(([d, color]) => fill(path(d), color));
    stroke(star, platinum, .8);
    stroke(path("M34 11 L34 89 M6 50 H62"), H(pearl, .38), .55);
    c.restore();
  }

  // Bespoke angular glyphs, cut as solid contours rather than drawn text.
  const A = "M0 68 L13 32 H22 L35 68 H27 L24.5 60 H10.5 L8 68Z " +
            "M12.8 53.5 H22.2 L17.5 39.5Z";
  const glyphs: [number, string][] = [
    [68, A],
    [106, "M31 32 H7 L0 39 V47 L6 53 H23 V61 H0 V68 H25 L31 62 V52 L25 46 H8 V39 H31Z"],
    [140, "M0 32 H32 V39 H20 V68 H12 V39 H0Z"],
    [176, "M0 68 V32 H25 L32 39 V49 L25 56 L34 68 H24 L16 56 H8 V68Z M8 39 V49 H22 L24 47 V41 L22 39Z"],
    [211, A]
  ];
  glyphs.forEach(([x, d], i) => {
    const start = .22 + i * .066;
    const k = ease(start, start + .255);
    if (!k) return;
    c.save();
    c.translate(x, (1 - k) * 5);
    c.globalAlpha *= k;
    const mask = new Path2D();
    mask.rect(-3, 27, 42 * k, 47);
    c.clip(mask);
    const p = path(d);
    c.save(); c.translate(0, 1.45);
    c.shadowColor = "rgba(0,0,0,.2)";
    c.shadowBlur = 2.3 * s; c.shadowOffsetY = 1.1 * s;
    fill(p, H(carbon)); c.restore();
    fill(p, metal);
    stroke(p, platinum, .85);
    c.clip(p, "evenodd");
    c.translate(-x, 0);
    stroke(path("M65 54 L248 46"), H(carbon, .85), 1.65);
    stroke(path("M65 53.5 L248 45.5"), H(cool, .58), .58);
    if (ignite > 0) {
      const end = 65 + 183 * ignite;
      stroke(path(`M65 53.5 L${end} ${53.5 - 8 * ignite}`),
        H(signal, .46 + .38 * pulse), .72);
    }
    if (polish > 0 && polish < 1) {
      const q = 25 + 270 * polish;
      c.fillStyle = grad(q - 19, 30, q + 19, 21, [
        [0, H(pearl, 0)], [.45, H(pearl, .08)],
        [.53, H(pearl, .52)], [1, H(pearl, 0)]
      ]);
      c.fillRect(60, 28, 190, 45);
    }
    c.restore();
  });

  // The fracture remains luminous after the moving reflection disappears.
  c.save();
  c.globalAlpha *= ignite;
  const seam = path("M13 57.9 L55 43.2");
  c.shadowColor = H(signal, .55);
  c.shadowBlur = (2.2 + pulse * 3) * s;
  stroke(seam, H(signal, .94), 1.45);
  c.shadowColor = "transparent";
  stroke(seam, H(pearl, .9), .45);
  glint(34, 50.55, 3.8 + pulse * 5, .86);
  glint(41, 41, 2.4, .72);
  c.restore();
  c.restore();
}
