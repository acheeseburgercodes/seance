// Force-directed layout off the UI thread. Clusters by group, then relaxes along edges.
interface In { nodes: Array<{ id: string; group: string; type: string }>; edges: Array<{ source: string; target: string }>; prev: Record<string, { x: number; y: number }> }

self.onmessage = (e: MessageEvent<In>) => {
  const { nodes, edges, prev } = e.data;
  const groups = [...new Set(nodes.map((n) => n.group))];
  const R = 180 + groups.length * 40;
  const center = new Map(groups.map((g, i) => [g, { x: Math.cos((i / groups.length) * Math.PI * 2) * R, y: Math.sin((i / groups.length) * Math.PI * 2) * R }]));
  const P = nodes.map((n, i) => {
    const p = prev[n.id];
    const c = center.get(n.group)!;
    return { id: n.id, x: p?.x ?? c.x + Math.cos(i * 2.39) * (20 + (i % 17) * 6), y: p?.y ?? c.y + Math.sin(i * 2.39) * (20 + (i % 17) * 6), vx: 0, vy: 0, g: n.group };
  });
  const idx = new Map(P.map((p, i) => [p.id, i]));
  const E = edges.map((ed) => [idx.get(ed.source), idx.get(ed.target)]).filter((x): x is [number, number] => x[0] !== undefined && x[1] !== undefined);
  const iters = nodes.length > 800 ? 60 : 160;
  const cell = 90;
  for (let it = 0; it < iters; it++) {
    const alpha = 1 - it / iters;
    // repulsion via a coarse grid (approximate, O(n))
    const grid = new Map<string, number[]>();
    P.forEach((p, i) => { const k = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`; const a = grid.get(k); if (a) a.push(i); else grid.set(k, [i]); });
    P.forEach((p, i) => {
      const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const j of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
          if (j === i) continue;
          const q = P[j]!;
          let ddx = p.x - q.x, ddy = p.y - q.y;
          let d2 = ddx * ddx + ddy * ddy;
          if (d2 < 0.01) { ddx = Math.random() - 0.5; ddy = Math.random() - 0.5; d2 = 0.25; }
          if (d2 < cell * cell) { const f = (1400 / d2) * alpha; p.vx += ddx * f * 0.01; p.vy += ddy * f * 0.01; }
        }
      }
      const c = center.get(p.g)!;
      p.vx += (c.x - p.x) * 0.004 * alpha;
      p.vy += (c.y - p.y) * 0.004 * alpha;
    });
    for (const [a, b] of E) {
      const p = P[a]!, q = P[b]!;
      const dx = q.x - p.x, dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - 70) / d) * 0.02 * alpha;
      p.vx += dx * f; p.vy += dy * f; q.vx -= dx * f; q.vy -= dy * f;
    }
    for (const p of P) { p.vx *= 0.7; p.vy *= 0.7; p.x += Math.max(-20, Math.min(20, p.vx)); p.y += Math.max(-20, Math.min(20, p.vy)); }
  }
  (self as unknown as Worker).postMessage(Object.fromEntries(P.map((p) => [p.id, { x: p.x, y: p.y }])));
};
