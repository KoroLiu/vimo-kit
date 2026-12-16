// Briefing Board physical enamel whiteboard stage, adapted from Lemo-Opuscar styles/briefing-board/demo/kit/board.js (MIT).
// Stage invariants:
//   1. Zero text nodes inside stage chrome;
//   2. When coverage === "fullscreen", only wrap foreground window sheen/vignette;
//   3. When hasCameraMove === true, suppress stage breathing; breathing settles by 3.2s;
//   4. All colors derive strictly from palette.
import type React from "react";
import { useId, type CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { mixHex, withAlpha, type Palette, type StageProps } from "@vimo-kit/runtime/public";
import { betaEase, createPrng, spanProgress, stageMicroBreath } from "./physics";

const FILL_NONE: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };

/** Ghost residue from previous meetings (lines, boxes, circles, eraser smudges), deterministic SVG. */
const GhostResidueLayer: React.FC<{ width: number; height: number; palette: Palette; frameInset: number }> = ({
  width,
  height,
  palette,
  frameInset,
}) => {
  const r = createPrng(37);
  const inks = [palette.ink, palette.accent2, palette.accent];
  const marks: React.ReactNode[] = [];
  const innerW = Math.max(200, width - frameInset * 2);
  const innerH = Math.max(200, height - frameInset * 2);

  for (let i = 0; i < 24; i++) {
    const x = frameInset + r() * innerW * 0.85;
    const y = frameInset + r() * innerH * 0.85;
    const rot = (r() - 0.5) * 8;
    const col = inks[r() < 0.65 ? 0 : r() < 0.62 ? 1 : 2];
    const alpha = 0.024 + r() * 0.028;
    const kind = r();
    if (kind < 0.42) {
      const len = 110 + r() * 260;
      marks.push(
        <line
          key={`g${i}`}
          x1={x}
          y1={y}
          x2={x + len}
          y2={y + (r() - 0.5) * 26}
          stroke={withAlpha(col, alpha)}
          strokeWidth={3.2}
          strokeLinecap="round"
        />,
      );
    } else if (kind < 0.68) {
      const rw = 80 + r() * 160;
      const rh = 44 + r() * 90;
      marks.push(
        <rect
          key={`g${i}`}
          x={x}
          y={y}
          width={rw}
          height={rh}
          transform={`rotate(${rot.toFixed(1)} ${x.toFixed(0)} ${y.toFixed(0)})`}
          fill="none"
          stroke={withAlpha(col, alpha * 0.9)}
          strokeWidth={2.4}
        />,
      );
    } else if (kind < 0.86) {
      const rad = 24 + r() * 58;
      marks.push(
        <circle
          key={`g${i}`}
          cx={x}
          cy={y}
          r={rad}
          fill="none"
          stroke={withAlpha(col, alpha * 0.85)}
          strokeWidth={2.4}
        />,
      );
    } else {
      const ew = 160 + r() * 280;
      const eh = 36 + r() * 64;
      marks.push(
        <ellipse
          key={`g${i}`}
          cx={x}
          cy={y}
          rx={ew / 2}
          ry={eh / 2}
          transform={`rotate(${((r() - 0.5) * 20).toFixed(1)} ${x.toFixed(0)} ${y.toFixed(0)})`}
          fill={withAlpha(palette.muted, 0.026)}
        />,
      );
    }
  }
  return <g>{marks}</g>;
};

/** Bottom brushed aluminum marker tray with dry-erase markers and felt eraser. */
const MarkerTrayLayer: React.FC<{ width: number; height: number; palette: Palette; portrait: boolean }> = ({
  width,
  height,
  palette,
  portrait,
}) => {
  const id = useId();
  const trayH = portrait ? 30 : 38;
  const y0 = height - trayH;
  const aluLight = mixHex(palette.surface, palette.muted, 0.14);
  const aluMid = mixHex(palette.muted, palette.surface, 0.42);
  const aluDark = mixHex(palette.muted, palette.ink, 0.24);
  const markerLen = portrait ? 118 : 148;
  const markerDia = portrait ? 12 : 15;
  const markers: Array<{ x: number; col: string; rot: number }> = portrait
    ? [
        { x: width * 0.2, col: palette.ink, rot: -0.8 },
        { x: width * 0.36, col: palette.accent2, rot: 0.7 },
        { x: width * 0.52, col: palette.accent, rot: -0.4 },
      ]
    : [
        { x: width * 0.24, col: palette.ink, rot: -0.7 },
        { x: width * 0.33, col: palette.accent2, rot: 0.8 },
        { x: width * 0.42, col: palette.accent, rot: -0.4 },
        { x: width * 0.82, col: palette.ink, rot: 0.6 },
      ];
  const eraserX = portrait ? width * 0.76 : width * 0.69;
  const eraserW = portrait ? 96 : 126;

  return (
    <g>
      <defs>
        <linearGradient id={`${id}-tray`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={aluLight} />
          <stop offset="28%" stopColor={aluMid} />
          <stop offset="72%" stopColor={mixHex(aluMid, aluDark, 0.5)} />
          <stop offset="100%" stopColor={aluDark} />
        </linearGradient>
        <linearGradient id={`${id}-barrel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.surface} />
          <stop offset="52%" stopColor={mixHex(palette.surface, palette.muted, 0.18)} />
          <stop offset="100%" stopColor={mixHex(palette.muted, palette.surface, 0.35)} />
        </linearGradient>
      </defs>
      <rect x={0} y={y0 - 4} width={width} height={5} fill={withAlpha(palette.ink, 0.18)} />
      <rect x={0} y={y0} width={width} height={trayH} fill={`url(#${id}-tray)`} />
      <rect x={0} y={y0 + 2} width={width} height={2.5} fill={withAlpha(palette.surface, 0.62)} />
      {markers.map((mk, idx) => (
        <g
          key={idx}
          transform={`translate(${mk.x.toFixed(1)}, ${(y0 + trayH * 0.46).toFixed(1)}) rotate(${mk.rot})`}
        >
          <rect
            x={-markerLen / 2 + 2}
            y={-markerDia / 2 + 4}
            width={markerLen}
            height={markerDia}
            rx={markerDia * 0.4}
            fill={withAlpha(palette.ink, 0.25)}
          />
          <rect
            x={-markerLen / 2}
            y={-markerDia / 2}
            width={markerLen * 0.72}
            height={markerDia}
            rx={markerDia * 0.38}
            fill={`url(#${id}-barrel)`}
            stroke={withAlpha(palette.ink, 0.18)}
            strokeWidth={0.8}
          />
          <rect
            x={-markerLen / 2 + markerLen * 0.3}
            y={-markerDia * 0.34}
            width={markerLen * 0.2}
            height={markerDia * 0.68}
            fill={mk.col}
          />
          <rect
            x={-markerLen / 2 + markerLen * 0.69}
            y={-markerDia * 0.54}
            width={markerLen * 0.31}
            height={markerDia * 1.08}
            rx={markerDia * 0.32}
            fill={mk.col}
          />
          <rect
            x={-markerLen / 2 + 4}
            y={-markerDia * 0.34}
            width={markerLen * 0.62}
            height={2}
            fill={withAlpha(palette.surface, 0.55)}
          />
        </g>
      ))}
      <g transform={`translate(${eraserX.toFixed(1)}, ${(y0 + trayH * 0.46).toFixed(1)})`}>
        <rect x={-eraserW / 2 + 3} y={-11} width={eraserW} height={24} rx={4} fill={withAlpha(palette.ink, 0.28)} />
        <rect x={-eraserW / 2} y={-13} width={eraserW} height={22} rx={4} fill={mixHex(palette.ink, palette.muted, 0.14)} />
        <rect x={-eraserW / 2 + 2} y={-13} width={eraserW - 4} height={5} rx={2} fill={mixHex(palette.muted, palette.ink, 0.32)} />
        <rect x={-eraserW / 2 + 3} y={5} width={eraserW - 6} height={5} rx={1} fill={mixHex(palette.bg, palette.muted, 0.16)} />
      </g>
    </g>
  );
};

/** Back layer of the whiteboard: wall trim, brushed aluminum frame, enamel surface, ghost residue, and marker tray. */
export const WhiteboardBackLayer: React.FC<{ width: number; height: number; palette: Palette; portrait: boolean }> = ({
  width,
  height,
  palette,
  portrait,
}) => {
  const id = useId();
  const warmBoard = mixHex(palette.bg, palette.surface, 0.35);

  if (width < 520 || height < 360) {
    return (
      <svg width={width} height={height} style={FILL_NONE} aria-hidden>
        <defs>
          <linearGradient id={`${id}-mini-enamel`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={warmBoard} />
            <stop offset="100%" stopColor={mixHex(palette.bg, palette.muted, 0.1)} />
          </linearGradient>
          <pattern id={`${id}-mini-grid`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke={withAlpha(palette.accent2, 0.1)} strokeWidth="0.8" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill={`url(#${id}-mini-enamel)`} />
        <rect width={width} height={height} fill={`url(#${id}-mini-grid)`} />
        <rect
          x="1"
          y="1"
          width={Math.max(0, width - 2)}
          height={Math.max(0, height - 2)}
          fill="none"
          stroke={withAlpha(palette.muted, 0.28)}
          strokeWidth="1.2"
        />
      </svg>
    );
  }

  const wallTrim = portrait ? 12 : 22;
  const aluFrame = portrait ? 16 : 24;
  const frameInset = wallTrim + aluFrame;
  const trayH = portrait ? 30 : 38;
  const wallColor = mixHex(palette.accent3, palette.ink, 0.16);
  const aluLight = mixHex(palette.surface, palette.muted, 0.18);
  const aluMid = mixHex(palette.muted, palette.surface, 0.42);
  const aluDark = mixHex(palette.muted, palette.ink, 0.26);

  return (
    <svg width={width} height={height} style={FILL_NONE} aria-hidden>
      <defs>
        <linearGradient id={`${id}-enamel`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={warmBoard} />
          <stop offset="55%" stopColor={palette.bg} />
          <stop offset="100%" stopColor={mixHex(palette.bg, palette.muted, 0.12)} />
        </linearGradient>
        <linearGradient id={`${id}-frame-v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={aluLight} />
          <stop offset="50%" stopColor={aluMid} />
          <stop offset="100%" stopColor={aluDark} />
        </linearGradient>
        <linearGradient id={`${id}-frame-h`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={aluLight} />
          <stop offset="50%" stopColor={aluMid} />
          <stop offset="100%" stopColor={aluDark} />
        </linearGradient>
        <pattern id={`${id}-dot`} width="40" height="40" patternUnits="userSpaceOnUse">
          <circle cx="20" cy="20" r="0.9" fill={withAlpha(palette.muted, 0.09)} />
        </pattern>
      </defs>

      <rect width={width} height={height} fill={wallColor} />
      <rect
        x={wallTrim + 6}
        y={wallTrim + 8}
        width={width - wallTrim * 2}
        height={height - wallTrim - trayH + 4}
        fill={withAlpha(palette.ink, 0.32)}
      />

      <rect x={wallTrim} y={wallTrim} width={width - wallTrim * 2} height={aluFrame} fill={`url(#${id}-frame-v)`} />
      <rect x={wallTrim} y={wallTrim} width={aluFrame} height={height - wallTrim - trayH} fill={`url(#${id}-frame-h)`} />
      <rect
        x={width - frameInset}
        y={wallTrim}
        width={aluFrame}
        height={height - wallTrim - trayH}
        fill={`url(#${id}-frame-h)`}
      />
      <rect
        x={wallTrim + 1}
        y={wallTrim + 1}
        width={width - wallTrim * 2 - 2}
        height={height - wallTrim - trayH - 2}
        fill="none"
        stroke={withAlpha(palette.surface, 0.42)}
        strokeWidth={1.2}
      />

      <rect
        x={frameInset}
        y={frameInset}
        width={width - frameInset * 2}
        height={height - frameInset - trayH}
        fill={`url(#${id}-enamel)`}
      />
      <rect
        x={frameInset}
        y={frameInset}
        width={width - frameInset * 2}
        height={height - frameInset - trayH}
        fill={`url(#${id}-dot)`}
      />
      <GhostResidueLayer width={width} height={height - trayH} palette={palette} frameInset={frameInset} />

      <rect x={frameInset} y={frameInset} width={width - frameInset * 2} height={4} fill={withAlpha(palette.ink, 0.14)} />
      <rect x={frameInset} y={frameInset} width={4} height={height - frameInset - trayH} fill={withAlpha(palette.ink, 0.12)} />

      <MarkerTrayLayer width={width} height={height} palette={palette} portrait={portrait} />
    </svg>
  );
};

/** Foreground bezel overlay with hollow center so physical frame and marker tray always stay crisp above content. */
export const WhiteboardFrameOverlay: React.FC<{ width: number; height: number; palette: Palette; portrait: boolean }> = ({
  width,
  height,
  palette,
  portrait,
}) => {
  const id = useId();
  if (width < 420) return null;
  const wallTrim = portrait ? 12 : 22;
  const aluFrame = portrait ? 16 : 24;
  const frameInset = wallTrim + aluFrame;
  const trayH = portrait ? 30 : 38;
  const wallColor = mixHex(palette.accent3, palette.ink, 0.16);
  const aluLight = mixHex(palette.surface, palette.muted, 0.18);
  const aluMid = mixHex(palette.muted, palette.surface, 0.42);
  const aluDark = mixHex(palette.muted, palette.ink, 0.26);

  return (
    <svg width={width} height={height} style={FILL_NONE} aria-hidden>
      <defs>
        <linearGradient id={`${id}-fg-frame-v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={aluLight} />
          <stop offset="50%" stopColor={aluMid} />
          <stop offset="100%" stopColor={aluDark} />
        </linearGradient>
        <linearGradient id={`${id}-fg-frame-h`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={aluLight} />
          <stop offset="50%" stopColor={aluMid} />
          <stop offset="100%" stopColor={aluDark} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={width} height={wallTrim} fill={wallColor} />
      <rect x={0} y={wallTrim} width={wallTrim} height={height - wallTrim} fill={wallColor} />
      <rect x={width - wallTrim} y={wallTrim} width={wallTrim} height={height - wallTrim} fill={wallColor} />
      <rect x={wallTrim} y={height - trayH} width={width - wallTrim * 2} height={trayH} fill={wallColor} />

      <rect x={wallTrim} y={wallTrim} width={width - wallTrim * 2} height={aluFrame} fill={`url(#${id}-fg-frame-v)`} />
      <rect x={wallTrim} y={wallTrim} width={aluFrame} height={height - wallTrim - trayH} fill={`url(#${id}-fg-frame-h)`} />
      <rect x={width - frameInset} y={wallTrim} width={aluFrame} height={height - wallTrim - trayH} fill={`url(#${id}-fg-frame-h)`} />
      <rect
        x={wallTrim + 1}
        y={wallTrim + 1}
        width={width - wallTrim * 2 - 2}
        height={height - wallTrim - trayH - 2}
        fill="none"
        stroke={withAlpha(palette.surface, 0.42)}
        strokeWidth={1.2}
      />
      <rect x={frameInset} y={frameInset} width={width - frameInset * 2} height={4} fill={withAlpha(palette.ink, 0.14)} />
      <rect x={frameInset} y={frameInset} width={4} height={height - frameInset - trayH} fill={withAlpha(palette.ink, 0.12)} />
      <MarkerTrayLayer width={width} height={height} palette={palette} portrait={portrait} />
    </svg>
  );
};

/** Foreground soft window light vignette and subtle diagonal glare sweep settling by 3.1s. */
export const WhiteboardFrontSheen: React.FC<{ width: number; height: number; palette: Palette; t: number }> = ({
  width,
  height,
  palette,
  t,
}) => {
  const id = useId();
  const drift = betaEase(spanProgress(t, 0, 3.1), 1.8, 2.2);
  const sheenX = width * (0.58 - drift * 0.08);
  return (
    <svg width={width} height={height} style={FILL_NONE} aria-hidden>
      <defs>
        <radialGradient id={`${id}-win`} cx="22%" cy="16%" r="92%">
          <stop offset="0%" stopColor={palette.surface} stopOpacity="0" />
          <stop offset="68%" stopColor={palette.muted} stopOpacity="0.045" />
          <stop offset="100%" stopColor={palette.ink} stopOpacity="0.14" />
        </radialGradient>
        <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={palette.surface} stopOpacity="0" />
          <stop offset="50%" stopColor={palette.surface} stopOpacity="0.11" />
          <stop offset="100%" stopColor={palette.surface} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width={width} height={height} fill={`url(#${id}-win)`} />
      <g transform={`translate(${sheenX.toFixed(1)}, ${(height * 0.42).toFixed(1)}) rotate(-24)`}>
        <rect
          x={-width * 0.24}
          y={-height * 1.1}
          width={width * 0.48}
          height={height * 2.2}
          fill={`url(#${id}-sheen)`}
        />
      </g>
    </svg>
  );
};

/** Unified physical stage wrapper for briefing-board. */
export const BriefingBoardStageContainer: React.FC<StageProps & { forcePortrait?: boolean }> = ({
  width,
  height,
  aspect,
  palette,
  hasCameraMove,
  coverage,
  children,
  forcePortrait,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const portrait = forcePortrait ?? aspect === "9:16";
  const breath = hasCameraMove || coverage === "fullscreen" ? { dx: 0, dy: 0, roll: 0 } : stageMicroBreath(t, 3.2, 0.75);
  const transform =
    breath.dx || breath.dy || breath.roll
      ? `translate(${breath.dx.toFixed(2)}px, ${breath.dy.toFixed(2)}px) rotate(${breath.roll.toFixed(3)}deg)`
      : undefined;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={transform ? { transform } : undefined}>
        {coverage === "fullscreen" ? null : (
          <WhiteboardBackLayer width={width} height={height} palette={palette} portrait={portrait} />
        )}
        {children}
        {coverage === "fullscreen" ? null : (
          <WhiteboardFrameOverlay width={width} height={height} palette={palette} portrait={portrait} />
        )}
      </AbsoluteFill>
      <WhiteboardFrontSheen width={width} height={height} palette={palette} t={t} />
    </AbsoluteFill>
  );
};
