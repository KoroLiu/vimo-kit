// Adapted from LemoLab styles/teardown (MIT): studio lighting, layered separation, distance wavefront, and projected leader callouts.
import type { ReactNode } from "react";
import { AbsoluteFill } from "remotion";
import {
  FONT_STACKS,
  useDrawSlots,
  useTimeSeconds,
  withAlpha,
  type BackdropSlotProps,
  type HeadlineSlotProps,
  type Palette,
  type RoleColors,
  type StageProps,
  type StyleDrawSlots,
  type StyleStage,
  type VectorShape,
} from "@vimo-kit/runtime/public";
import {
  ExtrudedSolid,
  clamp01,
  createOrthoCamera,
  smoothstep,
  type ExtrudedSolidProps,
  type OrthoProjection,
  type Point2D,
} from "./projection";

export { createOrthoCamera, clamp01, smoothstep, type OrthoProjection, type Point2D, type ExtrudedSolidProps };

function renderTeardownShape(shape: VectorShape, width: number, height: number, progress: number, palette: Palette) {
  const colors: RoleColors = {
    ink: palette.ink,
    stroke: palette.muted,
    fill: palette.surface,
    light: palette.accent3,
    accent: palette.accent,
  };
  const sw = shape.strokeWidth ?? 2;
  const fillOpacity = Math.max(0, Math.min(1, (progress - 0.35) / 0.5));
  return (
    <svg
      width={width}
      height={height}
      viewBox={shape.viewBox.join(" ")}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <g>
        {shape.layers.map((layer, idx) => {
          const c = colors[layer.role];
          if (!c || c === "none") return null;
          const common = {
            key: idx,
            d: layer.d,
            transform: layer.transform ? `matrix(${layer.transform.join(" ")})` : undefined,
            fillRule: layer.evenOdd ? ("evenodd" as const) : undefined,
          };
          if (layer.role === "stroke") {
            return (
              <path
                {...common}
                fill="none"
                stroke={c}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - Math.min(1, progress * 1.3)}
              />
            );
          }
          return <path {...common} fill={c} opacity={fillOpacity} />;
        })}
      </g>
    </svg>
  );
}

export function StudioBackdrop({ width, height, palette }: BackdropSlotProps) {
  const portrait = height > width;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse ${portrait ? "84% 55% at 36% 51%" : "64% 78% at 43% 52%"}, ${palette.surface}, ${palette.bg} 92%)`,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: portrait ? "4%" : "15%",
          top: portrait ? "67%" : "74%",
          width: portrait ? "72%" : "59%",
          height: "10%",
          background: `radial-gradient(ellipse, ${withAlpha(palette.bg, 0.88)}, transparent 66%)`,
        }}
      />
    </AbsoluteFill>
  );
}

function StudioStage({ width, height, palette, children, coverage }: StageProps) {
  return (
    <AbsoluteFill>
      {coverage === "subject" && <StudioBackdrop width={width} height={height} palette={palette} />}
      {children}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: `radial-gradient(ellipse at ${height > width ? "42% 49%" : "48% 48%"}, transparent 58%, ${withAlpha(palette.bg, 0.36)})`,
        }}
      />
    </AbsoluteFill>
  );
}

export const stage: StyleStage = {
  wrap: StudioStage,
  portrait: StudioStage,
};

export function ProjectedSolid(props: ExtrudedSolidProps) {
  return <ExtrudedSolid {...props} />;
}

export function EngravedLabel({ text, color, fontSize, progress, palette }: Omit<HeadlineSlotProps, "fallback">) {
  return (
    <span
      style={{
        color,
        fontSize,
        fontFamily: FONT_STACKS[palette.font],
        fontWeight: 650,
        letterSpacing: "0.02em",
        opacity: clamp01(progress),
      }}
    >
      {text}
    </span>
  );
}

export interface TeardownLayer {
  name: string;
  spec: string;
  baseHeight: number;
  liftDistance: number;
  anchor: Point2D;
  anchorHeight?: number;
  anchorWaveRank?: number;
  render: (camera: OrthoProjection, heightAt: (waveRank?: number) => number) => ReactNode;
}

export interface ExplodedRigProps {
  palette: Palette;
  width: number;
  height: number;
  layers: TeardownLayer[];
  guidePins: Point2D[];
  pitch?: number;
  planeScale?: number;
}

/**
 * Layers are ordered bottom-to-top. Pop-out curve ports `1 - (1 - smoothstep)^3`;
 * per-part wave rank staggers departure across a layer. Inspection gap settles by 3.6s.
 */
export function ExplodedRig({
  palette,
  width,
  height,
  layers,
  guidePins,
  pitch = 0.39,
  planeScale = 1,
}: ExplodedRigProps) {
  const time = useTimeSeconds();
  const slots = useDrawSlots();
  const portrait = height > width;
  const n = layers.length;
  if (!n) return null;

  const spin = smoothstep(time / 3.05);
  const spread = smoothstep((time - 0.24) / 1.65);
  const camera = createOrthoCamera(
    -0.27 + 0.39 * spin,
    pitch - (portrait ? 0 : 0.12) + 0.1 * (1 - spin),
    portrait ? 4.65 : 5.7,
    planeScale,
  );
  const ox = portrait ? 396 : 910;
  const oy = (portrait ? 1110 : 670) + (portrait ? 220 : 109) * spread;

  const heightAt = (i: number, rank = 0) => {
    const part = layers[i];
    const start = 0.15 + (0.68 * (n - i - 1)) / Math.max(1, n - 1) + 0.42 * clamp01(rank);
    const u = 1 - Math.pow(1 - smoothstep((time - start) / 1.2), 3);
    const gap = i >= Math.ceil(n / 2) ? smoothstep((time - 2.05) / 0.92) * (portrait ? 9 : 5) : 0;
    return part.baseHeight + part.liftDistance * (portrait ? 1.47 : 0.79) * u + gap;
  };

  const labels = layers
    .map((layer, i) => {
      const [x, y] = camera.project(layer.anchor, heightAt(i, layer.anchorWaveRank) + (layer.anchorHeight ?? 0));
      return { layer, index: i, x: x + ox, y: y + oy };
    })
    .reverse();

  const labelY = labels.map((p) => p.y);
  const minPitch = portrait ? 105 : 76;
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < n; i++) {
      if (labelY[i] - labelY[i - 1] >= minPitch) continue;
      const mid = (labelY[i] + labelY[i - 1]) / 2;
      labelY[i - 1] = mid - minPitch / 2;
      labelY[i] = mid + minPitch / 2;
    }
  }
  const lx = portrait ? 778 : 1420;

  return (
    <>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <g transform={`translate(${ox} ${oy})`}>
          {guidePins.map((pin, i) => {
            const [x, y] = camera.project(pin, heightAt(0));
            const [, y2] = camera.project(pin, heightAt(n - 1));
            return (
              <line
                key={i}
                x1={x}
                x2={x}
                y1={y}
                y2={y2}
                stroke={palette.muted}
                strokeWidth={1.1}
                strokeDasharray="5 7"
                opacity={0.48 * spread}
              />
            );
          })}
          {layers.map((layer, i) => (
            <g key={layer.name}>{layer.render(camera, (rank = 0) => heightAt(i, rank))}</g>
          ))}
        </g>
        {labels.map(({ x, y, layer }, i) => {
          const u = 1 - Math.pow(1 - clamp01((time - 0.9 - i * 0.13) / 0.44), 3);
          return (
            <g key={layer.name} opacity={u}>
              <circle cx={x} cy={y} r={3.3} fill={palette.ink} />
              <circle cx={x} cy={y} r={3.3 + 5 * u} fill="none" stroke={palette.muted} />
              <path
                d={`M${x} ${y} L${lx - 40} ${labelY[i]} H${lx - 14}`}
                fill="none"
                stroke={palette.muted}
                strokeWidth={1.4}
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - u}
              />
            </g>
          );
        })}
      </svg>
      {labels.map(({ layer }, i) => {
        const u = smoothstep((time - 1.08 - i * 0.13) / 0.36);
        const renderText = (text: string, fontSize: number, color: string) =>
          slots.caption({ text, fontSize, color, palette, progress: u, fallback: null });
        return (
          <div
            key={layer.name}
            style={{
              position: "absolute",
              top: labelY[i] - 20,
              left: lx + 10 * (1 - u),
              whiteSpace: "nowrap",
              lineHeight: 1.25,
            }}
          >
            {renderText(String(i + 1).padStart(2, "0"), portrait ? 21 : 18, palette.accent)}{" "}
            {renderText(layer.name, portrait ? 34 : 32, palette.ink)}
            <div style={{ paddingTop: 5 }}>{renderText(layer.spec, portrait ? 23 : 21, palette.muted)}</div>
          </div>
        );
      })}
    </>
  );
}

export const drawSlots: StyleDrawSlots = {
  backdrop: StudioBackdrop,
  headline: (p) => <EngravedLabel {...p} />,
  caption: ({ text, fontSize, color, progress, palette }) => (
    <span
      style={{
        fontFamily: FONT_STACKS[palette.font],
        fontWeight: 500,
        fontSize,
        color,
        opacity: clamp01(progress),
      }}
    >
      {text}
    </span>
  ),
  card: ({ progress, palette }) => (
    <AbsoluteFill
      style={{
        opacity: progress,
        background: palette.surface,
        border: `1px solid ${withAlpha(palette.ink, 0.32)}`,
        boxShadow: `inset 0 2px ${withAlpha(palette.ink, 0.14)}, 3px 8px 14px ${withAlpha(palette.bg, 0.55)}`,
      }}
    />
  ),
  emphasis: ({ width, height, color, progress }) => (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      <path d={`M0 ${height - 5} H${width * progress} m-4 -4 4 4 -4 4`} fill="none" stroke={color} strokeWidth={2} />
    </svg>
  ),
  point: ({ x, y, r, active, progress, color, palette }) => (
    <g opacity={progress}>
      <circle cx={x} cy={y} r={r} fill={color} />
      <circle cx={x} cy={y} r={r + 3} fill="none" stroke={active ? palette.accent : palette.muted} />
    </g>
  ),
  axis: ({ x1, y1, x2, y2, ticks, fontSize, color, progress, palette }) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    return (
      <g stroke={color}>
        <line x1={x1} y1={y1} x2={x1 + dx * progress} y2={y1 + dy * progress} />
        {ticks
          .filter((k) => k.at <= progress)
          .map((k, i) => {
            const x = x1 + k.at * dx;
            const y = y1 + k.at * dy;
            return (
              <g key={i}>
                <path d={`M${x} ${y} l${nx * 8} ${ny * 8}`} />
                {k.label && (
                  <text
                    x={x + nx * (fontSize + 9)}
                    y={y + ny * (fontSize + 9)}
                    fontFamily={FONT_STACKS[palette.font]}
                    fontSize={fontSize}
                    fill={palette.muted}
                    stroke="none"
                    textAnchor="middle"
                  >
                    {k.label}
                  </text>
                )}
              </g>
            );
          })}
      </g>
    );
  },
  graphic: ({ shape, width, height, palette, progress }) =>
    renderTeardownShape(shape, width, height, progress, palette),
};
