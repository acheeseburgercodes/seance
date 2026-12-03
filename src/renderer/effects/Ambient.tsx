import { useEffect, useRef } from 'react';
import { useApp } from '../stores/app';

/**
 * Atmospheric layer: slow fog blooms and drifting dust on a 2D canvas.
 * Runs at ~24 fps, stops when the window is hidden, and is disabled by reduced-motion, low-performance
 * mode or the individual effect toggles. No WebGL, no continuous GPU load.
 */
export function Ambient() {
  const settings = useApp((s) => s.settings);
  const ref = useRef<HTMLCanvasElement>(null);
  const enabled = !!settings && !settings.lowPerformance && !settings.reducedMotion && settings.animationIntensity > 0 && (settings.effects.fog || settings.effects.particles);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !enabled || !settings) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const k = settings.animationIntensity;
    let w = 0, h = 0, raf = 0, last = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const resize = () => { w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize();
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const dust = settings.effects.particles ? Array.from({ length: Math.round(60 * k) }, () => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(0.4, 1.4), vx: rnd(-0.06, 0.06), vy: rnd(-0.12, -0.02), a: rnd(0.15, 0.6), p: rnd(0, Math.PI * 2) })) : [];
    const fog = settings.effects.fog ? Array.from({ length: 5 }, (_, i) => ({ x: rnd(0, w), y: rnd(h * 0.3, h), r: rnd(220, 420), vx: rnd(-0.08, 0.08) * (i % 2 ? 1 : -1), hue: i % 2 ? 'rgba(85,34,168,' : 'rgba(137,80,230,' })) : [];
    let mx = 0, my = 0;
    const onMove = (e: MouseEvent) => { mx = (e.clientX / w - 0.5) * 2; my = (e.clientY / h - 0.5) * 2; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('resize', resize);

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || t - last < 42) return;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of fog) {
        f.x += f.vx; if (f.x < -f.r) f.x = w + f.r; if (f.x > w + f.r) f.x = -f.r;
        const breath = 0.035 + 0.02 * Math.sin(t / 5000 + f.r);
        const g = ctx.createRadialGradient(f.x + mx * 8, f.y + my * 6, 0, f.x + mx * 8, f.y + my * 6, f.r);
        g.addColorStop(0, `${f.hue}${(breath * k).toFixed(3)})`);
        g.addColorStop(1, `${f.hue}0)`);
        ctx.fillStyle = g;
        ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      for (const d of dust) {
        d.x += d.vx; d.y += d.vy; d.p += 0.02;
        if (d.y < -4) { d.y = h + 4; d.x = rnd(0, w); }
        const alpha = d.a * (0.6 + 0.4 * Math.sin(d.p)) * k;
        ctx.fillStyle = `rgba(213,191,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(d.x + mx * 3 * d.r, d.y + my * 3 * d.r, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('mousemove', onMove); window.removeEventListener('resize', resize); };
  }, [enabled, settings?.animationIntensity, settings?.effects.fog, settings?.effects.particles]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {enabled && <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0 h-full w-full" aria-hidden />}
      {settings?.effects.grain && !settings.lowPerformance && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[1] opacity-[0.035] mix-blend-screen"
          style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")" }} />
      )}
    </>
  );
}

/** Optional cursor trail; off by default. */
export function CursorParticles() {
  const on = useApp((s) => !!s.settings?.effects.cursorParticles && !s.settings.reducedMotion && !s.settings.lowPerformance);
  useEffect(() => {
    if (!on) return;
    let lastT = 0;
    const move = (e: MouseEvent) => {
      const t = performance.now();
      if (t - lastT < 40) return;
      lastT = t;
      const dot = document.createElement('span');
      dot.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:3px;height:3px;border-radius:50%;background:#D5BFFF;pointer-events:none;z-index:90;opacity:.7;transition:transform .9s ease-out,opacity .9s ease-out`;
      document.body.appendChild(dot);
      requestAnimationFrame(() => { dot.style.transform = `translate(${(Math.random() - 0.5) * 14}px, ${-8 - Math.random() * 10}px)`; dot.style.opacity = '0'; });
      setTimeout(() => dot.remove(), 950);
    };
    window.addEventListener('mousemove', move);
    return () => window.removeEventListener('mousemove', move);
  }, [on]);
  return null;
}
