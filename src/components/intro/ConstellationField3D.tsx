import { useEffect, useRef } from 'react';

interface ConstellationField3DProps {
  warpSpeed: number;
  reducedMotion?: boolean;
}

interface StarNode {
  x: number;
  y: number;
  z: number;
  hue: 'violet' | 'coral' | 'white';
  size: number;
}

interface FloatingFacet {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rotX: number;
  spinY: number;
  w: number;
  h: number;
  tint: 'violet' | 'coral';
}

function createSeededScene(nodeCount: number, facetCount: number): {
  nodes: StarNode[];
  facets: FloatingFacet[];
} {
  const nodes: StarNode[] = [];
  const facets: FloatingFacet[] = [];
  let seed = 133791;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < nodeCount; i += 1) {
    const angle = nextRand() * Math.PI * 2;
    const radius = 110 + nextRand() * 540;
    const pick = nextRand();
    nodes.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      z: 90 + nextRand() * 880,
      hue: pick > 0.72 ? 'violet' : pick > 0.45 ? 'coral' : 'white',
      size: 1.0 + nextRand() * 1.9,
    });
  }
  for (let i = 0; i < facetCount; i += 1) {
    const angle = (i / facetCount) * Math.PI * 2 + nextRand() * 0.45;
    const radius = 165 + nextRand() * 210;
    facets.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      z: 240 + nextRand() * 640,
      rotY: nextRand() * Math.PI * 2,
      rotX: (nextRand() - 0.5) * 0.8,
      spinY: (nextRand() - 0.5) * 1.6,
      w: 22 + nextRand() * 18,
      h: 28 + nextRand() * 22,
      tint: i % 2 === 0 ? 'violet' : 'coral',
    });
  }
  return { nodes, facets };
}

/**
 * 3D perspective starfield + rotating wireframe note shards + knowledge-constellation depth canvas.
 * Runs at 60fps with capped DPR and zero external 3D library overhead.
 */
export function ConstellationField3D({
  warpSpeed,
  reducedMotion = false,
}: ConstellationField3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(warpSpeed);
  speedRef.current = warpSpeed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedMotion) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { nodes, facets } = createSeededScene(76, 8);
    const fov = 360;
    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(rect.width, 320);
      height = Math.max(rect.height, 480);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const projected: Array<{ sx: number; sy: number; alpha: number; color: string }> =
      new Array(nodes.length);

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height * 0.45;
      const dz = speedRef.current * dt * 240;

      // 1) Rotating 3D wireframe note facets approaching camera
      for (let i = 0; i < facets.length; i += 1) {
        const f = facets[i];
        f.z -= dz * 0.85;
        f.rotY += f.spinY * dt;
        if (f.z <= 45) f.z = 900;

        const alpha = Math.max(0, Math.min(0.32, (900 - f.z) / 1100));
        if (alpha <= 0.02) continue;

        const cosY = Math.cos(f.rotY);
        const sinY = Math.sin(f.rotY);
        const cosX = Math.cos(f.rotX);
        const sinX = Math.sin(f.rotX);
        const hw = f.w / 2;
        const hh = f.h / 2;
        const corners = [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh],
        ];

        ctx.beginPath();
        for (let c = 0; c < 4; c += 1) {
          const lx = corners[c][0];
          const ly = corners[c][1];
          const rx = lx * cosY;
          const rz = -lx * sinY;
          const ry = ly * cosX - rz * sinX;
          const fz = Math.max(24, f.z + ly * sinX + rz * cosX);
          const sc = fov / fz;
          const px = cx + (f.x + rx) * sc;
          const py = cy + (f.y + ry) * sc;
          if (c === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle =
          f.tint === 'violet'
            ? `rgba(167, 139, 250, ${alpha.toFixed(3)})`
            : `rgba(255, 140, 105, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 2) Star nodes & warp streaks
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        node.z -= dz;
        if (node.z <= 28) {
          node.z = 940;
        }
        const scale = fov / node.z;
        const sx = cx + node.x * scale;
        const sy = cy + node.y * scale;
        const depthAlpha = Math.max(0, Math.min(1, (940 - node.z) / 560));

        const color =
          node.hue === 'violet'
            ? `rgba(167, 139, 250, ${depthAlpha * 0.85})`
            : node.hue === 'coral'
              ? `rgba(255, 140, 105, ${depthAlpha * 0.8})`
              : `rgba(255, 255, 255, ${depthAlpha * 0.65})`;

        projected[i] = { sx, sy, alpha: depthAlpha, color };

        if (speedRef.current > 2.2) {
          const prevScale = fov / (node.z + dz * 1.85);
          const px = cx + node.x * prevScale;
          const py = cy + node.y * prevScale;
          ctx.beginPath();
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(0.7, node.size * scale * 0.75);
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.arc(sx, sy, Math.max(0.8, node.size * scale * 0.9), 0, Math.PI * 2);
        ctx.fill();
      }

      // 3) Connect nearby foreground nodes into knowledge-graph edges
      for (let i = 0; i < nodes.length; i += 1) {
        const a = projected[i];
        if (!a || a.alpha < 0.25) continue;
        for (let j = i + 1; j < Math.min(i + 7, nodes.length); j += 1) {
          const b = projected[j];
          if (!b || b.alpha < 0.25) continue;
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 8500) {
            const lineAlpha = Math.min(a.alpha, b.alpha) * (1 - d2 / 8500) * 0.24;
            ctx.beginPath();
            ctx.strokeStyle = `rgba(167, 139, 250, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 0.7;
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
}
