// Briefing Board layered exploded diagram component.
// Consumes decomposed transparent layers (`<group>_layer1..N` + `assetsMeta.box/z/label`):
// - progress=0: layers align flush into the assembled cutaway using normalized bounding boxes;
// - progress=0..1: smoothly separates into non-overlapping showcase, axial, or radial slots;
// - gracefully falls back to a single `<SubjectImage assetKey={group} />` when unlayered.
import type { CSSProperties } from "react";
import {
  FONT_STACKS,
  SubjectImage,
  useAssets,
  useContract,
  withAlpha,
  type AssetMeta,
  type Palette,
} from "@vimo-kit/runtime/public";
import { betaEase, clamp } from "./physics";

export type ExplodedLayout = "showcase" | "axial" | "radial";

export interface ExplodedDiagramProps {
  /** Asset group prefix matching `<group>_layer1..N` (falls back to single `<group>` asset). */
  group: string;
  width: number;
  height: number;
  /** Separation progress from 0 (assembled) to 1 (exploded), default 1. */
  progress?: number;
  /** Layout preset: "showcase" (hero + magnified detail cards), "axial" (linear CAD pull), or "radial" (orbit ring). */
  layout?: ExplodedLayout;
  palette: Palette;
  style?: CSSProperties;
}

interface LayerItem {
  key: string;
  z: number;
  w: number;
  h: number;
  box: [number, number, number, number];
  label: string;
  area: number;
  cx: number;
  cy: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const lerpNum = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({
  x: lerpNum(a.x, b.x, t),
  y: lerpNum(a.y, b.y, t),
  w: lerpNum(a.w, b.w, t),
  h: lerpNum(a.h, b.h, t),
});

function fitContainRect(container: Rect, iw: number, ih: number, pad = 0): Rect {
  const aw = Math.max(8, container.w - pad * 2);
  const ah = Math.max(8, container.h - pad * 2);
  const ratio = iw > 0 && ih > 0 ? iw / ih : 1;
  let rw = aw;
  let rh = rw / ratio;
  if (rh > ah) {
    rh = ah;
    rw = rh * ratio;
  }
  return { x: container.x + (container.w - rw) / 2, y: container.y + (container.h - rh) / 2, w: rw, h: rh };
}

function PartDisplayFrame({
  rect,
  figCode,
  label,
  palette,
  opacity,
}: {
  rect: Rect;
  figCode: string;
  label: string;
  palette: Palette;
  opacity: number;
}) {
  if (opacity <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        opacity,
        borderRadius: 3,
        background: `linear-gradient(155deg, ${withAlpha(palette.surface, 0.9)} 0%, ${withAlpha(palette.bg, 0.65)} 100%)`,
        border: `1.5px solid ${withAlpha(palette.muted, 0.55)}`,
        boxShadow: `inset 0 1px 0 ${withAlpha(palette.surface, 0.85)}, 2px 4px 10px ${withAlpha(palette.ink, 0.08)}`,
        boxSizing: "border-box",
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      <svg width={rect.w} height={rect.h} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <path
          d={`M 6 14 V 6 H 14 M ${rect.w - 14} 6 H ${rect.w - 6} V 14 M 6 ${rect.h - 14} V ${rect.h - 6} H 14 M ${rect.w - 14} ${rect.h - 6} H ${rect.w - 6} V ${rect.h - 14}`}
          fill="none"
          stroke={withAlpha(palette.ink, 0.42)}
          strokeWidth="1.4"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          left: 12,
          right: 12,
          top: 7,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: Math.max(13, Math.min(17, Math.round(rect.h * 0.06))),
          fontWeight: 700,
        }}
      >
        <span style={{ fontFamily: FONT_STACKS.mono, color: palette.accent2 }}>{figCode}</span>
        <span style={{ color: palette.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "68%" }}>
          {label}
        </span>
      </div>
    </div>
  );
}

function collectLayers(group: string, assets: Record<string, string>, meta: Record<string, AssetMeta>): LayerItem[] {
  const prefixes = [`${group}_layer`, `${group}_L`];
  const list: LayerItem[] = [];
  for (const [key, src] of Object.entries(assets)) {
    const matchedPrefix = prefixes.find((p) => key.startsWith(p));
    if (!matchedPrefix || !src) continue;
    const m = meta[key];
    const rawBox = m?.box;
    const box: [number, number, number, number] =
      Array.isArray(rawBox) && rawBox.length === 4 ? [rawBox[0], rawBox[1], rawBox[2], rawBox[3]] : [0, 0, 1, 1];
    const z = typeof m?.z === "number" ? m.z : Number(key.slice(matchedPrefix.length)) || list.length + 1;
    const bw = Math.max(0.01, box[2] - box[0]);
    const bh = Math.max(0.01, box[3] - box[1]);
    list.push({
      key,
      z,
      w: m?.w ?? 512,
      h: m?.h ?? 512,
      box,
      label: m?.label || `Part ${list.length + 1}`,
      area: bw * bh,
      cx: (box[0] + box[2]) / 2,
      cy: (box[1] + box[3]) / 2,
    });
  }
  return list.sort((a, b) => a.z - b.z);
}

function inferAssembledAspect(layers: LayerItem[]): number {
  const ratios: number[] = [];
  for (const l of layers) {
    const bw = l.box[2] - l.box[0];
    const bh = l.box[3] - l.box[1];
    if (bw > 0.1 && bh > 0.1 && l.w > 0 && l.h > 0) {
      ratios.push((l.w / l.h) * (bh / bw));
    }
  }
  if (!ratios.length) return 4 / 3;
  ratios.sort((a, b) => a - b);
  return Math.max(0.5, Math.min(2.2, ratios[Math.floor(ratios.length / 2)]));
}

export function ExplodedDiagram({
  group,
  width,
  height,
  progress = 1,
  layout = "showcase",
  palette,
  style,
}: ExplodedDiagramProps) {
  const { assets, meta } = useAssets();
  const contract = useContract();
  const blendMode: "multiply" | "normal" = contract.tone === "light" ? "multiply" : "normal";
  const layers = collectLayers(group, assets, meta);

  if (layers.length < 2) {
    if (!assets[group]) return null;
    return (
      <div
        style={{
          position: "relative",
          width,
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ...style,
        }}
      >
        <SubjectImage assetKey={group} width={width} height={height} blendMode={blendMode} outline={false} />
      </div>
    );
  }

  const u = betaEase(clamp(progress), 1.8, 2.2);
  const chromeOp = clamp((u - 0.18) / 0.6);
  const portrait = height > width;
  const baseRatio = inferAssembledAspect(layers);

  const hero = layers.reduce((best, cur) => (cur.area > best.area ? cur : best), layers[0]);
  const others = layers.filter((l) => l.key !== hero.key);

  const startRects = new Map<string, Rect>();
  const endRects = new Map<string, Rect>();
  const cardFrames: Array<{ key: string; rect: Rect; figCode: string; label: string }> = [];
  const labelDrops: Array<{
    key: string;
    x: number;
    y: number;
    w: number;
    code: string;
    label: string;
    lineFrom?: [number, number];
    lineTo?: [number, number];
  }> = [];
  const guidePaths: Array<{ key: string; d: string; dot?: [number, number] }> = [];
  let axisLine: [number, number, number, number] | null = null;

  const setAssembledBase = (anchorArea: Rect) => {
    const pad = Math.min(anchorArea.w, anchorArea.h) * 0.08;
    const base = fitContainRect(anchorArea, baseRatio, 1, pad);
    for (const l of layers) {
      startRects.set(l.key, {
        x: base.x + l.box[0] * base.w,
        y: base.y + l.box[1] * base.h,
        w: Math.max(16, (l.box[2] - l.box[0]) * base.w),
        h: Math.max(16, (l.box[3] - l.box[1]) * base.h),
      });
    }
    return base;
  };

  if (layout === "showcase") {
    const gap = Math.round(Math.min(width, height) * 0.028);
    const heroCard: Rect = portrait
      ? { x: 0, y: 0, w: width, h: Math.round(height * 0.42) }
      : { x: 0, y: 0, w: Math.round(width * 0.43), h: height };
    const base = setAssembledBase({
      x: heroCard.x + 12,
      y: heroCard.y + 34,
      w: heroCard.w - 24,
      h: heroCard.h - 46,
    });
    cardFrames.push({ key: hero.key, rect: heroCard, figCode: "ASSY.00", label: hero.label });
    endRects.set(hero.key, startRects.get(hero.key)!);

    const gridArea: Rect = portrait
      ? { x: 0, y: heroCard.h + gap * 2, w: width, h: height - heroCard.h - gap * 2 }
      : { x: heroCard.w + gap * 2.2, y: 0, w: width - heroCard.w - gap * 2.2, h: height };
    const m = others.length;
    const cols = portrait ? (m <= 2 ? m : 2) : m <= 2 ? 1 : 2;
    const rows = Math.ceil(m / cols);
    const cw = (gridArea.w - gap * (cols - 1)) / cols;
    const ch = (gridArea.h - gap * (rows - 1)) / rows;

    others.forEach((p, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const card: Rect = {
        x: gridArea.x + col * (cw + gap),
        y: gridArea.y + row * (ch + gap),
        w: cw,
        h: ch,
      };
      cardFrames.push({ key: p.key, rect: card, figCode: `PART.0${i + 1}`, label: p.label });
      const inner: Rect = { x: card.x + 14, y: card.y + 34, w: card.w - 28, h: card.h - 46 };
      endRects.set(p.key, fitContainRect(inner, p.w, p.h, 4));

      const ax = base.x + p.cx * base.w;
      const ay = base.y + p.cy * base.h;
      if (!portrait) {
        const gutterX = heroCard.w + gap * (0.65 + (i % 3) * 0.35);
        if (col === 0) {
          const ty = card.y + card.h * 0.5;
          guidePaths.push({
            key: p.key,
            dot: [ax, ay],
            d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} H ${gutterX.toFixed(1)} V ${ty.toFixed(1)} H ${card.x.toFixed(1)}`,
          });
        } else {
          const laneY = row === 0 ? Math.max(4, card.y - 4) : card.y - gap / 2;
          const tx = card.x + card.w * 0.5;
          guidePaths.push({
            key: p.key,
            dot: [ax, ay],
            d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} H ${gutterX.toFixed(1)} V ${laneY.toFixed(1)} H ${tx.toFixed(1)} V ${card.y.toFixed(1)}`,
          });
        }
      } else {
        const gutterY = heroCard.h + gap * (0.55 + (i % 3) * 0.32);
        const tx = card.x + card.w * 0.5;
        if (row === 0) {
          guidePaths.push({
            key: p.key,
            dot: [ax, ay],
            d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} V ${gutterY.toFixed(1)} H ${tx.toFixed(1)} V ${card.y.toFixed(1)}`,
          });
        } else {
          const laneX = cols >= 2 ? gridArea.x + cw + gap * (col === 0 ? 0.35 : 0.65) : Math.max(4, card.x - 6);
          const laneY = card.y - gap * 0.5;
          guidePaths.push({
            key: p.key,
            dot: [ax, ay],
            d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} V ${gutterY.toFixed(1)} H ${laneX.toFixed(1)} V ${laneY.toFixed(1)} H ${tx.toFixed(1)} V ${card.y.toFixed(1)}`,
          });
        }
      }
    });
  } else if (layout === "axial") {
    const centerBox: Rect = { x: width * 0.2, y: height * 0.1, w: width * 0.6, h: height * 0.66 };
    setAssembledBase(centerBox);
    const ordered = [...layers].sort((a, b) => (portrait ? a.cy - b.cy : a.cx - b.cx));
    const weights = ordered.map((l) => (l.key === hero.key ? 1.45 : 1.0));
    const totalW = weights.reduce((a, b) => a + b, 0);
    const gap = 18;

    if (!portrait) {
      const labelBand = Math.max(76, Math.round(height * 0.17));
      const usableH = height - labelBand - 24;
      const availW = width - gap * (ordered.length - 1);
      axisLine = [20, usableH * 0.52, width - 20, usableH * 0.52];
      let cursor = 0;
      ordered.forEach((l, i) => {
        const sw = (availW * weights[i]) / totalW;
        const slot: Rect = { x: cursor, y: 12, w: sw, h: usableH };
        const fit = fitContainRect(slot, l.w, l.h, 8);
        endRects.set(l.key, fit);
        const cx = cursor + sw / 2;
        labelDrops.push({
          key: l.key,
          x: cursor,
          y: usableH + 34,
          w: sw,
          code: `PART 0${i + 1}`,
          label: l.label,
          lineFrom: [cx, fit.y + fit.h + 6],
          lineTo: [cx, usableH + 26],
        });
        cursor += sw + gap;
      });
    } else {
      const availH = height - gap * (ordered.length - 1);
      const artW = Math.round(width * 0.66);
      axisLine = [artW * 0.5, 16, artW * 0.5, height - 16];
      let cursor = 0;
      ordered.forEach((l, i) => {
        const sh = (availH * weights[i]) / totalW;
        const slot: Rect = { x: 12, y: cursor, w: artW - 24, h: sh };
        const fit = fitContainRect(slot, l.w, l.h, 6);
        endRects.set(l.key, fit);
        labelDrops.push({
          key: l.key,
          x: artW + 10,
          y: cursor + sh / 2 - 22,
          w: width - artW - 16,
          code: `PART 0${i + 1}`,
          label: l.label,
          lineFrom: [fit.x + fit.w + 6, cursor + sh / 2],
          lineTo: [artW + 4, cursor + sh / 2],
        });
        cursor += sh + gap;
      });
    }
  } else {
    const centerBox: Rect = { x: width * 0.28, y: height * 0.24, w: width * 0.44, h: height * 0.52 };
    const base = setAssembledBase(centerBox);
    const heroSlot: Rect = { x: width * 0.31, y: height * 0.26, w: width * 0.38, h: height * 0.48 };
    endRects.set(hero.key, fitContainRect(heroSlot, hero.w, hero.h, 4));

    const sortedOthers = [...others].sort(
      (a, b) => Math.atan2(a.cy - hero.cy, a.cx - hero.cx) - Math.atan2(b.cy - hero.cy, b.cx - hero.cx),
    );
    const m = sortedOthers.length;
    const cardW = Math.min(width * 0.26, 300);
    const cardH = Math.min(height * 0.34, 230);
    const rx = Math.max(width * 0.33, (width - cardW) * 0.45);
    const ry = Math.max(height * 0.32, (height - cardH) * 0.43);
    const cx0 = width / 2;
    const cy0 = height / 2;

    sortedOthers.forEach((p, i) => {
      const ang = -Math.PI + (i / m) * Math.PI * 2 + Math.PI / m;
      const tx = Math.max(cardW / 2 + 4, Math.min(width - cardW / 2 - 4, cx0 + Math.cos(ang) * rx));
      const ty = Math.max(cardH / 2 + 4, Math.min(height - cardH / 2 - 4, cy0 + Math.sin(ang) * ry));
      const card: Rect = { x: tx - cardW / 2, y: ty - cardH / 2, w: cardW, h: cardH };
      cardFrames.push({ key: p.key, rect: card, figCode: `0${i + 1}`, label: p.label });
      const inner: Rect = { x: card.x + 10, y: card.y + 30, w: card.w - 20, h: card.h - 38 };
      endRects.set(p.key, fitContainRect(inner, p.w, p.h, 4));

      const ax = base.x + p.cx * base.w;
      const ay = base.y + p.cy * base.h;
      const dx = tx - ax;
      const dy = ty - ay;
      let ex = tx;
      let ey = ty;
      if (Math.abs(dx) * card.h >= Math.abs(dy) * card.w && Math.abs(dx) > 1) {
        ex = dx > 0 ? card.x : card.x + card.w;
        ey = ty - ((tx - ex) * dy) / dx;
      } else if (Math.abs(dy) > 1) {
        ey = dy > 0 ? card.y : card.y + card.h;
        ex = tx - ((ty - ey) * dx) / dy;
      }
      guidePaths.push({ key: p.key, dot: [ax, ay], d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}` });
    });
  }

  return (
    <div style={{ position: "relative", width, height, fontFamily: FONT_STACKS.sans, ...style }}>
      {cardFrames.map((cf) => (
        <PartDisplayFrame
          key={cf.key}
          rect={cf.rect}
          figCode={cf.figCode}
          label={cf.label}
          palette={palette}
          opacity={cf.key === hero.key && layout === "showcase" ? 1 : chromeOp}
        />
      ))}

      <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: chromeOp }} aria-hidden>
        {axisLine && (
          <line
            x1={axisLine[0]}
            y1={axisLine[1]}
            x2={axisLine[2]}
            y2={axisLine[3]}
            stroke={palette.accent2}
            strokeWidth={2}
            strokeDasharray="10 8"
            opacity={0.45}
          />
        )}
        {guidePaths.map((g) => (
          <g key={g.key} opacity={0.74}>
            <path d={g.d} fill="none" stroke={palette.accent2} strokeWidth={1.8} strokeDasharray="6 5" />
            {g.dot && (
              <>
                <circle cx={g.dot[0]} cy={g.dot[1]} r={5} fill={palette.accent} />
                <circle cx={g.dot[0]} cy={g.dot[1]} r={9.5} fill="none" stroke={palette.accent} strokeWidth={1.5} />
              </>
            )}
          </g>
        ))}
        {labelDrops.map((d) =>
          d.lineFrom && d.lineTo ? (
            <g key={d.key} opacity={0.62}>
              <line x1={d.lineFrom[0]} y1={d.lineFrom[1]} x2={d.lineTo[0]} y2={d.lineTo[1]} stroke={palette.muted} strokeWidth={1.5} strokeDasharray="4 4" />
              <circle cx={d.lineTo[0]} cy={d.lineTo[1]} r={3.5} fill={palette.accent2} />
            </g>
          ) : null,
        )}
      </svg>

      {layers.map((l) => {
        const s = startRects.get(l.key)!;
        const e = endRects.get(l.key)!;
        const cur = lerpRect(s, e, u);
        return (
          <div
            key={l.key}
            style={{
              position: "absolute",
              left: cur.x,
              top: cur.y,
              width: cur.w,
              height: cur.h,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SubjectImage assetKey={l.key} width="100%" height="100%" blendMode={blendMode} outline={false} />
          </div>
        );
      })}

      {labelDrops.map((d) => (
        <div
          key={d.key}
          style={{
            position: "absolute",
            left: d.x,
            top: d.y,
            width: d.w,
            textAlign: portrait ? "left" : "center",
            opacity: chromeOp,
            pointerEvents: "none",
          }}
        >
          <div style={{ fontFamily: FONT_STACKS.mono, fontSize: 15, fontWeight: 800, color: palette.accent2 }}>{d.code}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: palette.ink, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {d.label}
          </div>
        </div>
      ))}
    </div>
  );
}
