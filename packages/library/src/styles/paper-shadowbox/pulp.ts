// Adapted from paper-lantern/demo/src/paper.js (makeCloud / makeGrain). Seamless toroidal tile.
import { random } from "remotion";

const tileCache = new Map<string, string>();

export function generatePulpTexture(darkColor: string, lightColor: string): string {
  const key = `${darkColor}|${lightColor}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const size = 320;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  let step = 0;
  const nextRand = () => random(`lantern-pulp-${++step}`);

  for (const [count, minR, maxR, opacity] of [
    [46, 23, 60, 0.24],
    [140, 8, 22, 0.17],
    [420, 2, 7, 0.14],
  ]) {
    for (let i = 0; i < count; i++) {
      const x = nextRand() * size;
      const y = nextRand() * size;
      const rad = minR + nextRand() * (maxR - minR);
      const color = nextRand() < 0.48 ? darkColor : lightColor;
      ctx.globalAlpha = opacity;
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx + rad < 0 || xx - rad > size || yy + rad < 0 || yy - rad > size) continue;
          const grad = ctx.createRadialGradient(xx, yy, 0, xx, yy, rad);
          grad.addColorStop(0, color);
          grad.addColorStop(1, "transparent");
          ctx.fillStyle = grad;
          ctx.fillRect(xx - rad, yy - rad, rad * 2, rad * 2);
        }
      }
    }
  }

  ctx.lineCap = "round";
  for (let i = 0; i < size * 3; i++) {
    const x = nextRand() * size;
    const y = nextRand() * size;
    const angle = nextRand() * Math.PI * 2;
    const len = 2 + nextRand() * 19;
    ctx.strokeStyle = nextRand() < 0.5 ? darkColor : lightColor;
    ctx.globalAlpha = 0.15 + nextRand() * 0.26;
    ctx.lineWidth = 0.4 + nextRand();
    for (const dx of [0, x < 20 ? size : -size]) {
      for (const dy of [0, y < 20 ? size : -size]) {
        const xx = x + dx;
        const yy = y + dy;
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.quadraticCurveTo(
          xx + Math.cos(angle + 0.55) * len * 0.5,
          yy + Math.sin(angle + 0.55) * len * 0.5,
          xx + Math.cos(angle) * len,
          yy + Math.sin(angle) * len,
        );
        ctx.stroke();
      }
    }
  }

  const url = canvas.toDataURL();
  tileCache.set(key, url);
  return url;
}
