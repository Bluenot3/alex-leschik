// The World Foundry — designed by openai/gpt-6.3-astra through Lovable AI Gateway, 2026.12.15.
// Finite isometric world reveal; lifecycle and DPR handling belong to the ledger host.
export function drawAstra63(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number
): void {
  if (w <= 0 || h <= 0) return;

  type P = [number, number];
  type Paint = string | CanvasGradient;
  type Block = [number, number, number, number, number, number, number?];

  const css = getComputedStyle(ctx.canvas);
  const token = (name: string, fallback: string): string => {
    const v = css.getPropertyValue(name).trim() || fallback;
    return `hsl(${v.replace(/,\s*/g, " ")})`;
  };

  const fg = token("--foreground", "210 22% 91%");
  const ice = token("--forward-signal", "187 94% 67%");
  const pearl = token("--holo-pearl", "205 35% 96%");
  const carbon = token("--holo-carbon", "213 24% 13%");
  const cool = token("--holo-pearl-cool", "202 28% 76%");

  const black = "#070d14";
  const deep = "#101b26";
  const steel = "#435563";
  const edge = "#849aa9";
  const cyan = "#83efff";
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const smooth = (x: number) => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
  const phase = (a: number, b: number) => smooth((t - a) / (b - a));
  const rise = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
  const add = (p: P, x: number, y: number): P => [p[0] + x, p[1] + y];

  t = clamp(t);
  ctx.save();

  try {
    const scale = Math.min(w / 330, h / 180);
    ctx.translate((w - 330 * scale) / 2, (h - 180 * scale) / 2);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    ctx.shadowColor = "transparent";
    ctx.setLineDash([]);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.filter = "none";

    function path(points: P[], close = true): Path2D {
      const p = new Path2D();
      p.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) p.lineTo(...points[i]);
      if (close) p.closePath();
      return p;
    }

    function draw(
      p: Path2D, fill?: Paint, stroke?: Paint, width = 0.6, alpha = 1
    ): void {
      if (alpha <= 0) return;
      const old = ctx.globalAlpha;
      ctx.globalAlpha = old * clamp(alpha);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill(p, "evenodd");
      }
      if (stroke) {
        ctx.lineWidth = width;
        ctx.strokeStyle = stroke;
        ctx.stroke(p);
      }
      ctx.globalAlpha = old;
    }

    const poly = (a: P[], f: Paint, s?: Paint, lw = 0.6, opacity = 1) =>
      draw(path(a), f, s, lw, opacity);

    const line = (a: P[], s: Paint, lw = 0.7, opacity = 1) =>
      draw(path(a, false), undefined, s, lw, opacity);

    function grad(
      x: number, y: number, X: number, Y: number,
      stops: [number, string][]
    ): CanvasGradient {
      const g = ctx.createLinearGradient(x, y, X, Y);
      for (const [k, c] of stops) g.addColorStop(k, c);
      return g;
    }

    function glow(p: P, radius: number, opacity: number): void {
      if (opacity <= 0) return;
      const g = ctx.createRadialGradient(...p, 0, ...p, radius);
      g.addColorStop(0, "rgba(153,247,255,.85)");
      g.addColorStop(0.33, "rgba(62,219,255,.32)");
      g.addColorStop(1, "rgba(20,180,255,0)");
      const circle = new Path2D();
      circle.arc(...p, radius, 0, Math.PI * 2);
      draw(circle, g, undefined, 0, opacity);
    }

    // Orthographic isometric axes. Positive p and q travel away
    // from the viewer; z is architectural height.
    const U = 17.6;
    const V = U / Math.sqrt(3);
    const iso = (p: number, q: number, z = 0): P =>
      [165 + U * (q - p), 168.4 - V * (p + q) - z];

    const foundation = phase(0.13, 0.35);
    const drafting = phase(0.015, 0.18) * (1 - phase(0.38, 0.61));
    const finish = phase(0.68, 0.87);

    // Clipped diamond foundation, with an engraved perimeter.
    const footprint: P[] = [
      iso(0, 0), iso(9, 0), iso(9, 3.6),
      iso(3.6, 9), iso(0, 9)
    ];
    const basePath = path(footprint);
    const F = footprint[0], L = footprint[1], R = footprint[4];
    const depth = 9.3 * foundation;
    const lower = (p: P): P => add(p, 0, depth);

    if (foundation > 0) {
      poly([L, F, lower(F), lower(L)],
        grad(15, 84, 162, 176, [[0, steel], [0.5, carbon], [1, deep]]),
        black, 0.8, foundation);
      poly([F, R, lower(R), lower(F)],
        grad(165, 170, 320, 85, [[0, black], [0.65, deep], [1, steel]]),
        black, 0.8, foundation);
      draw(basePath,
        grad(48, 104, 246, 147, [
          [0, "#354753"], [0.4, carbon], [0.76, "#243643"], [1, deep]
        ]), edge, 0.85, foundation);
      line([add(L, 0, depth * 0.6), add(F, 0, depth * 0.6),
        add(R, 0, depth * 0.6)], cool, 0.55, foundation * 0.57);
      line([L, F, R], pearl, 0.85, foundation * 0.78);
    }

    draw(basePath, undefined, ice, 0.85, drafting);

    ctx.save();
    ctx.clip(basePath);
    for (let i = 1; i < 9; i++) {
      const a: P[] = [iso(i, 0), iso(i, 9)];
      const b: P[] = [iso(0, i), iso(9, i)];
      line(a, cool, 0.45, foundation * 0.24);
      line(b, cool, 0.45, foundation * 0.24);
      line(a, ice, 0.65, drafting * phase(0.02 + i * 0.009, 0.21));
      line(b, ice, 0.65, drafting * phase(0.03 + i * 0.009, 0.22));
    }
    ctx.restore();

    // p, q, width along p, width along q, height, material, base z.
    // Sorted into back-to-front architectural terraces.
    const rear: Block[] = [
      [7.05, 4.55, 0.97, 0.96, 21, 2],
      [8.02, 3.5, 0.72, 1.05, 11, 0],
      [6.05, 4.55, 1, 1.0, 13, 1],
      [5.15, 5.55, 1.55, 0.91, 9, 0],
      [4.22, 6.46, 1.65, 0.88, 14, 1],
      [3.5, 7.34, 1.22, 1.02, 16, 2],
      [2.52, 8.36, 1.04, 0.64, 7, 0],
      [7.05, 3.15, 1.55, 1.4, 14, 0],
      [5.55, 3.55, 1.5, 1.0, 10, 2],
      [3.65, 4.8, 1.5, 1.66, 11, 0],
      [2.2, 6.55, 1.3, 1.81, 12, 1],
      [7.95, 1.7, 1.05, 1.45, 17, 1],
      [6.65, 1.7, 1.3, 1.45, 10, 0],
      [1.0, 7.05, 1.2, 1.95, 15, 0],
      [7.65, 0.45, 1.35, 1.25, 11, 2],
      [0.15, 7.7, 0.85, 1.3, 9, 1],
      [6.05, 0.1, 1.6, 1.6, 8, 0],
      [0.2, 6.0, 0.8, 1.7, 7, 2]
    ];

    const near: Block[] = [
      [4.55, 0.12, 1.5, 1.16, 6.4, 0],
      [3.05, 1.13, 1.36, 0.81, 5.8, 1],
      [0.08, 4.82, 1.26, 1.18, 7.2, 0],
      [1.34, 3.67, 0.84, 1.15, 5.4, 1],
      [0.12, 3.67, 1.22, 1.15, 4.2, 2],
      [1.19, 1.12, 1.62, 1.42, 5.3, 0],
      [1.48, 1.36, 1.06, 0.91, 5.1, 2, 5.3],
      [1.69, 1.52, 0.53, 0.52, 3.1, 1, 10.4]
    ];

    function block(b: Block): void {
      const [p, q, a, d, H, m, z0 = 0] = b;
      const delay = 0.175 + (p + q) * 0.014 + z0 * 0.003;
      const k = rise((t - delay) / 0.255);
      const wire = phase(delay - 0.15, delay - 0.025) * (1 - k);
      if (wire + k <= 0) return;

      const z = (H + z0) * k;
      const bottom = z0 * k;
      const A = iso(p, q, z), B = iso(p + a, q, z);
      const C = iso(p + a, q + d, z), D = iso(p, q + d, z);
      const a0 = iso(p, q, bottom), b0 = iso(p + a, q, bottom);
      const d0 = iso(p, q + d, bottom);

      if (wire > 0) {
        const Z = z0 + H;
        const roof: P[] = [
          iso(p, q, Z), iso(p + a, q, Z),
          iso(p + a, q + d, Z), iso(p, q + d, Z)
        ];
        draw(path(roof), undefined, ice, 0.7, wire * 0.89);
        line([roof[1], b0, a0, d0, roof[3]], ice, 0.55, wire * 0.65);
        line([roof[0], a0], ice, 0.55, wire * 0.8);
      }

      if (k <= 0) return;
      const alpha = Math.min(1, k * 2.2);
      const top = m === 2
        ? grad(...B, ...D, [[0, steel], [0.55, cool], [1, "#536c7d"]])
        : grad(...B, ...D, [
            [0, m ? "#617684" : "#354853"],
            [0.6, m ? "#425767" : "#233440"], [1, carbon]
          ]);

      poly([B, A, a0, b0],
        grad(...A, ...a0, [[0, "#405565"], [1, "#172530"]]),
        black, 0.65, alpha);
      poly([A, D, d0, a0],
        grad(...A, ...a0, [[0, "#1c303f"], [1, black]]),
        black, 0.65, alpha);
      poly([A, B, C, D], top, deep, 0.7, alpha);
      line([B, C, D], edge, 0.65, alpha * 0.85);
      line([B, A, D], m === 2 ? pearl : cool, 0.9, alpha * 0.91);
      line([A, a0], edge, 0.6, alpha * 0.61);

      if (H >= 9) {
        const inset = Math.min(3.1, H * 0.18) * k;
        line([add(B, 0, inset), add(A, 0, inset), add(D, 0, inset)],
          black, 1.15, alpha);
        line([add(A, 0, inset), add(D, 0, inset)],
          m === 2 ? ice : cool, 0.55, alpha * 0.85);
      }
      if (m === 1 && H > 8) {
        const slit = iso(p + a * 0.24, q, z);
        line([add(slit, 0, 3.5), add(slit, 0, H * k * 0.83)],
          cyan, 0.9, alpha * k);
      }
      if (m === 2 && a > 0.8) {
        line([iso(p + a * 0.2, q + d * 0.19, z),
          iso(p + a * 0.79, q + d * 0.19, z)],
          deep, 0.65, alpha * 0.85);
      }
    }

    for (const b of rear) block(b);

    // A horizontal cut through the world forms the letter bed.
    const bed = phase(0.32, 0.53);
    const bedTop: P[] = [
      [16, 86], [35, 75], [295, 75], [314, 86],
      [281, 105], [49, 105]
    ];
    if (bed > 0) {
      poly([[16, 86], [49, 105], [49, 111], [16, 92]],
        steel, black, 0.7, bed);
      poly([[49, 105], [281, 105], [281, 111], [49, 111]],
        grad(0, 105, 0, 111, [[0, steel], [0.23, deep], [1, black]]),
        black, 0.7, bed);
      poly([[281, 105], [314, 86], [314, 92], [281, 111]],
        carbon, black, 0.7, bed);
      poly(bedTop,
        grad(0, 76, 0, 105, [[0, steel], [0.58, deep], [1, carbon]]),
        edge, 0.75, bed);
      line([[16, 86], [49, 105], [281, 105], [314, 86]],
        cool, 0.95, bed);
      line([[56, 108], [274, 108]], edge, 0.6, bed * 0.52);
    }

    for (const b of near) block(b);

    // One physical ribbon, inset into the floor, climbing the bed.
    const route: P[] = [
      iso(3.84, 0.54), iso(0.98, 0.54), iso(0.64, 0.88),
      iso(0.64, 2.73), iso(0.97, 3.06), [174, 111],
      [174, 105], [164, 99.23]
    ];
    const lengths = [0];
    for (let i = 1; i < route.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(
        route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]
      ));
    }
    const total = lengths[lengths.length - 1];

    function trace(progress: number): P[] {
      const distance = clamp(progress) * total;
      const result: P[] = [route[0]];
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1], b = route[i];
        const f = clamp((distance - lengths[i - 1]) /
          (lengths[i] - lengths[i - 1]));
        result.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        if (f < 1) break;
      }
      return result;
    }

    const travel = phase(0.025, 0.58);
    const ribbon = trace(travel);
    const tip = ribbon[ribbon.length - 1];
    line(route, black, 6.1, foundation);
    line(route, steel, 4.4, foundation);
    line(route, deep, 3.2, foundation);
    if (travel > 0) {
      line(ribbon, ice, 4.8, 0.16);
      line(ribbon, ice, 2.35, 0.94);
      line(ribbon, pearl, 0.7, 0.94);
      glow(tip, 10, 1 - phase(0.53, 0.66));
    }

    const seed = route[0];
    glow(seed, 15, 0.94 - finish * 0.43);
    const diamond = (r: number): P[] => [
      add(seed, -r, 0), add(seed, 0, -r * 0.577),
      add(seed, r, 0), add(seed, 0, r * 0.577)
    ];
    poly(diamond(6.2), deep, ice, 1);
    poly(diamond(3.5), ice, pearl, 0.75);
    line([add(seed, -1.5, 0), add(seed, 1.5, 0)], "#ffffff", 1.5);

    // Custom architectural outlines, clockwise outer contours.
    // The holes have reversed winding for the extrusion walls.
    const A: P[][] = [
      [[0,58],[17,0],[37,0],[54,58],[39,58],[36,47],[18,47],[15,58]],
      [[21,35],[33,35],[27,13]]
    ];
    const S: P[][] = [[
      [9,0],[37,0],[46,9],[46,17],[32,17],[32,12],[14,12],
      [14,22],[37,22],[46,31],[46,49],[37,58],[9,58],
      [0,49],[0,41],[14,41],[14,46],[32,46],[32,34],
      [9,34],[0,25],[0,9]
    ]];
    const T: P[][] = [[
      [0,0],[48,0],[48,13],[31,13],[31,58],
      [17,58],[17,13],[0,13]
    ]];
    const Rg: P[][] = [
      [[0,0],[38,0],[48,10],[48,29],[39,38],
       [50,58],[33,58],[23,39],[14,39],[14,58],[0,58]],
      [[14,12],[14,27],[31,27],[34,24],[34,15],[31,12]]
    ];
    const glyphs: [number, P[][]][] = [
      [25,A], [84,S], [135,T], [188,Rg], [243,A]
    ];

    const metal = grad(0, 42, 0, 102, [
      [0, "#ffffff"], [0.13, pearl], [0.44, "#d3e0e8"],
      [0.66, cool], [0.79, "#91a8b8"], [0.94, "#d8e6ed"], [1, fg]
    ]);

    function letter(index: number): void {
      const [x, contours] = glyphs[index];
      const start = 0.435 + index * 0.043;
      const k = rise((t - start) / 0.215);
      const wire = phase(start - 0.09, start + 0.015) * (1 - k);
      if (k + wire <= 0) return;

      const project = (v: P, f: number): P =>
        [x + v[0], 101 - (58 - v[1]) * f];

      if (wire > 0) {
        for (const c of contours) {
          draw(path(c.map(v => project(v, 1))),
            undefined, ice, 0.85, wire * 0.9);
        }
      }
      if (k <= 0) return;

      const dx = 8.6 * k, dy = -dx / Math.sqrt(3);
      const face = new Path2D();
      const outlines = contours.map(c => c.map(v => project(v, k)));
      for (const c of outlines) face.addPath(path(c));

      ctx.save();
      ctx.globalAlpha *= Math.min(1, k * 3);
      ctx.save();
      ctx.translate(-1.2, 2.3);
      draw(face, black, black, 2.8, 0.77);
      ctx.restore();

      for (const c of outlines) {
        for (let i = 0; i < c.length; i++) {
          const a = c[i], b = c[(i + 1) % c.length];
          const vx = b[0] - a[0], vy = b[1] - a[1];
          if (vy * dx - vx * dy <= 0.001) continue;
          const u = add(a, dx, dy), v = add(b, dx, dy);
          const roof = Math.abs(vx) > Math.abs(vy) * 1.4;
          const side = roof
            ? grad(...a, ...u, [[0, "#536e80"], [0.65, cool], [1, pearl]])
            : grad(...a, ...u, [[0, deep], [0.64, steel], [1, "#7895a8"]]);
          poly([a, b, v, u], side, black, 0.65);
          line([u, v], roof ? pearl : edge, 0.75, 0.9);
          if (!roof) line([a, u], cool, 0.55, 0.72);
        }
      }

      draw(face, metal, black, 1.55);
      ctx.save();
      ctx.clip(face, "evenodd");
      draw(face, undefined, "#526a7a", 3.2, 0.84);

      for (const c of outlines) {
        for (let i = 0; i < c.length; i++) {
          const a = c[i], b = c[(i + 1) % c.length];
          const vx = b[0] - a[0], vy = b[1] - a[1];
          const light = (vx - vy) / (Math.hypot(vx, vy) || 1);
          line([a, b], light > 0 ? "#ffffff" : "#597181",
            light > 0 ? 2.25 : 1.5, 0.96);
        }
      }

      // A single finite specular pass, absent from the final frame.
      const sweep = (t - 0.76) / 0.225;
      if (sweep > 0 && sweep < 1) {
        const sx = -72 + 480 * sweep;
        const reflection = grad(sx - 29, 40, sx + 28, 56, [
          [0, "rgba(255,255,255,0)"],
          [0.35, "rgba(171,237,255,.12)"],
          [0.54, "rgba(255,255,255,.91)"],
          [0.7, "rgba(187,243,255,.26)"],
          [1, "rgba(255,255,255,0)"]
        ]);
        draw(face, reflection);
      }
      ctx.restore();
      draw(face, undefined, "#e6f3fa", 0.49, 0.88);
      ctx.restore();
    }

    // Rightmost extrusion is farther from the viewer at shared edges.
    for (let i = glyphs.length - 1; i >= 0; i--) letter(i);

    // Grounded reflections at the two cut edges and the ribbon landing.
    if (finish > 0) {
      line([[49, 105], [80, 105]], cyan, 0.83, finish * 0.85);
      line([[249, 105], [281, 105]], cool, 0.85, finish * 0.9);
      line([iso(0, 0.18), iso(0, 1.5)], ice, 0.8, finish * 0.79);
      line([iso(1.4, 0), iso(0, 0)], pearl, 0.8, finish * 0.8);
      glow([174, 105], 7.5, finish * 0.39);
      line([[168, 105], [180, 105]], cyan, 0.9, finish);
    }
  } finally {
    ctx.restore();
  }
}
