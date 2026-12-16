import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  contractEasing,
  contractFont,
  contractSpring,
  fontWeight,
  getSafeArea,
  glowShadow,
  hexToRgb,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
  type Palette,
  type StyleContract,
} from "@vimo-kit/runtime/public";

// Tuned motion timing constants
const HEAD_ROLL_SECONDS = 1.0;
const CHART_AT = 0.3;
const BAR_STAGGER = 0.12;
const BAR_GROW = 0.7;
const LINE_SECONDS = 1.5;
const RING_SECONDS = 1.0;
const FOCUS_FALLBACK = 2.2;
const FOCUS_SECONDS = 0.5;
const DIM = 0.35;
const NOTE_SPRING = { damping: 11, stiffness: 160 };
const PUSH = 1.03;

export interface ChartGrowItem {
  name: string;
  value: number;
}

export interface ChartGrowData {
  title: string;
  value?: number;
  unit?: string;
  chart: "bar" | "line" | "ring";
  items?: ChartGrowItem[];
  points?: number[];
  share?: number;
  highlight?: string;
  note?: string;
}

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function formatNumber(n: number, decimals = 0): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function visualWidth(str: string): number {
  let w = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x2e80) w += 1.0;
    else if (ch === " ") w += 0.35;
    else w += 0.58;
  }
  return w;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type MotionDriver = (start: number, duration: number, easing?: (x: number) => number) => number;

function resolveNoteStyle(contract: StyleContract, palette: Palette): React.CSSProperties {
  switch (contract.emphasis) {
    case "invert":
      return {
        color: palette.bg,
        background: palette.ink,
        borderRadius: radius(contract, 12),
      };
    case "underline":
      return {
        color: palette.ink,
        borderBottom: `${Math.max(2, strokeWidth(contract, 6))}px solid ${palette.accent2}`,
      };
    case "circle":
      return {
        color: palette.ink,
        border: `${Math.max(2, strokeWidth(contract, 4))}px solid ${palette.accent2}`,
        borderRadius: "50%",
        padding: "10px 36px",
      };
    default:
      return {
        color: palette.bg,
        background: palette.accent2,
        borderRadius: radius(contract, 12),
      };
  }
}

export const ChartGrow: React.FC<MotionShotProps<ChartGrowData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();
  const t = frame / fps;
  const isPortrait = aspect === "9:16";
  const safe = getSafeArea(aspect);
  const W = safe.x1 - safe.x0;
  const H = safe.y1 - safe.y0;

  const title = data?.title || "Metric Overview";
  const chartType = data?.chart ?? "bar";
  const value = typeof data?.value === "number" && Number.isFinite(data.value) ? data.value : undefined;
  const unit = data?.unit;
  const items = Array.isArray(data?.items) && data.items.length > 0 ? data.items : [
    { name: "Q1", value: 24 },
    { name: "Q2", value: 42 },
    { name: "Q3", value: 68 },
    { name: "Q4", value: 54 },
  ];
  const points = Array.isArray(data?.points) && data.points.length > 0 ? data.points : [12, 24, 38, 65, 82];
  const share = typeof data?.share === "number" && Number.isFinite(data.share)
    ? Math.max(0, Math.min(1, data.share))
    : 0.72;
  const highlight = data?.highlight;
  const note = data?.note;

  const drive: MotionDriver = (s, d, e = Easing.out(Easing.cubic)) =>
    interpolate(t, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, e),
    });

  const focusAt = sentences?.[1]?.start ?? FOCUS_FALLBACK;
  const focus = drive(focusAt, FOCUS_SECONDS);
  const noteScale = spring({
    frame: Math.max(0, Math.round((t - focusAt - FOCUS_SECONDS * 0.4) * fps)),
    fps,
    config: contractSpring(contract, NOTE_SPRING),
  });
  const push = interpolate(frame, [0, Math.max(1, durationInFrames)], [1, PUSH], CLAMP);

  const bodyFont = contractFont(contract, palette, "body", language);
  const numberFont = contractFont(contract, palette, "number", language);
  const headSize = isPortrait ? 116 : 108;
  const titleSize = Math.min(headSize * 0.3, (W * 0.92) / Math.max(4, visualWidth(title)));
  const headProgress = drive(0, HEAD_ROLL_SECONDS, Easing.out(Easing.poly(4)));

  const chartBox: Box = {
    x: safe.x0,
    y: safe.y0 + H * (isPortrait ? 0.27 : 0.3),
    w: W,
    h: H * (isPortrait ? 0.56 : 0.62),
  };

  const dimOpacity = (lit: boolean) => (lit ? 1 : 1 - focus * (1 - DIM));
  const decimals = value !== undefined && Number.isInteger(value) ? 0 : 1;

  const noteFontSize = note
    ? Math.min(headSize * 0.32, (W * 0.46) / Math.max(3, visualWidth(note)))
    : headSize * 0.32;
  const noteVisualW = note ? visualWidth(note) * noteFontSize + 44 : 0;

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont, transform: `scale(${push})` }}>
      <div
        style={{
          position: "absolute",
          left: safe.x0,
          top: safe.y0,
          maxWidth: W,
          color: palette.muted,
          fontSize: titleSize,
          letterSpacing: "0.06em",
          opacity: slots.has("caption") ? 1 : drive(0, 0.4),
          overflowWrap: "break-word",
          wordBreak: "normal",
          lineHeight: 1.2,
        }}
      >
        {slots.caption({
          text: title,
          fontSize: titleSize,
          color: palette.muted,
          palette,
          progress: drive(0, 0.4),
          fallback: title,
        })}
      </div>

      {value !== undefined ? (
        <div
          style={{
            position: "absolute",
            left: safe.x0,
            top: safe.y0 + headSize * 0.42,
            fontSize: headSize,
            fontWeight: fontWeight(contract, 800),
            fontFamily: numberFont,
            fontVariantNumeric: "tabular-nums",
            color: palette.ink,
            whiteSpace: "nowrap",
            lineHeight: 1.1,
          }}
        >
          {slots.headline({
            text: formatNumber(value, decimals),
            fontSize: headSize,
            color: palette.ink,
            palette,
            progress: headProgress,
            fallback: formatNumber(value * headProgress, decimals),
          })}
          {unit ? (
            <span
              style={{
                fontSize: headSize * 0.34,
                color: palette.muted,
                marginLeft: headSize * 0.12,
                fontWeight: fontWeight(contract, 600),
              }}
            >
              {unit}
            </span>
          ) : null}
        </div>
      ) : null}

      {chartType === "bar" ? (
        <BarChart
          contract={contract}
          palette={palette}
          items={items}
          box={chartBox}
          drive={drive}
          dimOpacity={dimOpacity}
          highlight={highlight}
          fontSize={isPortrait ? 32 : 28}
        />
      ) : null}

      {chartType === "line" ? (
        <LineChart
          contract={contract}
          palette={palette}
          points={points}
          box={chartBox}
          drive={drive}
          fontSize={isPortrait ? 32 : 28}
        />
      ) : null}

      {chartType === "ring" ? (
        <RingChart
          contract={contract}
          palette={palette}
          share={share}
          box={chartBox}
          drive={drive}
          label={highlight}
        />
      ) : null}

      {note ? (
        <div
          style={{
            position: "absolute",
            right: width - safe.x1,
            top: safe.y0 + (isPortrait ? headSize * 1.48 : headSize * 0.5),
            maxWidth: isPortrait ? W : W * 0.48,
            fontSize: noteFontSize,
            fontWeight: fontWeight(contract, 800),
            padding: "6px 22px",
            ...(slots.has("emphasis") ? { color: palette.ink } : resolveNoteStyle(contract, palette)),
            transform: `scale(${noteScale})`,
            opacity: Math.min(1, noteScale * 1.5),
            transformOrigin: "100% 50%",
            whiteSpace: "nowrap",
            lineHeight: 1.3,
          }}
        >
          {note}
          {slots.emphasis({
            width: noteVisualW,
            height: noteFontSize * 1.4 + 12,
            color: palette.accent2,
            palette,
            progress: Math.min(1, noteScale),
            fallback: null,
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

function BarChart({
  contract,
  palette,
  items,
  box,
  drive,
  dimOpacity,
  highlight,
  fontSize,
}: {
  contract: StyleContract;
  palette: Palette;
  items: ChartGrowItem[];
  box: Box;
  drive: MotionDriver;
  dimOpacity: (lit: boolean) => number;
  highlight?: string;
  fontSize: number;
}) {
  const maxVal = Math.max(1, ...items.map((d) => d.value));
  const slotW = box.w / Math.max(1, items.length);
  const barW = slotW * 0.62;
  const baseline = box.y + box.h - fontSize * 1.8;
  const maxBarH = Math.max(40, box.h - fontSize * 3.6);
  const slots = useDrawSlots();
  const axisIn = drive(CHART_AT, 0.5);
  const maxNameVisual = Math.max(2, ...items.map((d) => visualWidth(d.name)));
  const labelFontSize = Math.min(fontSize * 0.85, (slotW * 0.92) / maxNameVisual);

  return (
    <>
      <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
        {slots.axis({
          x1: box.x,
          y1: baseline,
          x2: box.x + box.w,
          y2: baseline,
          ticks: items.map((_, i) => ({ at: (i + 0.5) / Math.max(1, items.length) })),
          fontSize,
          color: palette.ink,
          palette,
          progress: axisIn,
          fallback: (
            <line
              x1={box.x}
              y1={baseline}
              x2={box.x + box.w * axisIn}
              y2={baseline}
              stroke={palette.ink}
              strokeOpacity={0.35}
              strokeWidth={Math.max(1, strokeWidth(contract, 2))}
            />
          ),
        })}
      </svg>
      {items.map((d, i) => {
        const bounceAmt = 1.2 * contract.motion.bounce;
        const p = drive(
          CHART_AT + i * BAR_STAGGER,
          BAR_GROW,
          bounceAmt > 0 ? Easing.out(Easing.back(bounceAmt)) : Easing.out(Easing.cubic),
        );
        const barH = Math.max(0, (d.value / maxVal) * maxBarH * p);
        const left = box.x + i * slotW + (slotW - barW) / 2;
        const lit = highlight ? d.name === highlight : true;
        const opacity = dimOpacity(lit);
        const rad = radius(contract, 6);
        return (
          <React.Fragment key={`${d.name}-${i}`}>
            <div
              style={{
                position: "absolute",
                left,
                top: baseline - barH,
                width: barW,
                height: barH,
                background: lit ? palette.accent : `rgba(${hexToRgb(palette.muted)},0.6)`,
                borderRadius: `${rad}px ${rad}px 0 0`,
                opacity,
                boxShadow:
                  lit && highlight
                    ? glowShadow(contract, palette.accent, 30, 0.35 * (1 - opacity + DIM))
                    : undefined,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: left - slotW * 0.2,
                width: barW + slotW * 0.4,
                top: baseline - barH - fontSize * 1.35,
                textAlign: "center",
                fontSize,
                fontWeight: fontWeight(contract, 700),
                fontVariantNumeric: "tabular-nums",
                color: lit ? palette.ink : palette.muted,
                opacity: Math.min(Math.max(0, p), opacity),
              }}
            >
              {formatNumber(Math.round(d.value * Math.min(1, Math.max(0, p))))}
            </div>
            <div
              style={{
                position: "absolute",
                left: left - slotW * 0.2,
                width: barW + slotW * 0.4,
                top: baseline + fontSize * 0.35,
                textAlign: "center",
                fontSize: labelFontSize,
                fontWeight: fontWeight(contract, 500),
                color: palette.muted,
                opacity,
                overflowWrap: "break-word",
                wordBreak: "normal",
                lineHeight: 1.2,
              }}
            >
              {d.name}
            </div>
          </React.Fragment>
        );
      })}
    </>
  );
}

function LineChart({
  contract,
  palette,
  points,
  box,
  drive,
  fontSize,
}: {
  contract: StyleContract;
  palette: Palette;
  points: number[];
  box: Box;
  drive: MotionDriver;
  fontSize: number;
}) {
  const vals = points.length > 1 ? points : [0, ...points, 0].slice(0, 2);
  const p = drive(CHART_AT, LINE_SECONDS, Easing.inOut(Easing.cubic));
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const top = box.y + fontSize * 1.6;
  const h = Math.max(40, box.h - fontSize * 2.2);
  const w = Math.max(80, box.w - fontSize * 3.2);
  const coords = vals.map(
    (v, i) => [box.x + (i / (vals.length - 1)) * w, top + h - ((v - lo) / (hi - lo || 1)) * h] as const,
  );
  const pathD = coords.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const pos = p * (coords.length - 1);
  const i0 = Math.min(coords.length - 2, Math.floor(pos));
  const frac = pos - i0;
  const hx = coords[i0][0] + (coords[i0 + 1][0] - coords[i0][0]) * frac;
  const hy = coords[i0][1] + (coords[i0 + 1][1] - coords[i0][1]) * frac;
  const currentVal = vals[i0] + (vals[i0 + 1] - vals[i0]) * frac;
  const lineW = Math.max(2, strokeWidth(contract, 6));
  const slots = useDrawSlots();

  return (
    <>
      <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
        {slots.axis({
          x1: box.x,
          y1: top + h,
          x2: box.x + w,
          y2: top + h,
          ticks: vals.map((_, i) => ({ at: i / (vals.length - 1) })),
          fontSize,
          color: palette.ink,
          palette,
          progress: 1,
          fallback: (
            <line
              x1={box.x}
              x2={box.x + w}
              y1={top + h}
              y2={top + h}
              stroke={palette.ink}
              strokeOpacity={0.3}
              strokeWidth={Math.max(1, strokeWidth(contract, 2))}
            />
          ),
        })}
        <clipPath id="chart-grow-area-clip">
          <rect x={box.x} y={top - fontSize} width={Math.max(0, hx - box.x)} height={h + fontSize * 2} />
        </clipPath>
        <path
          d={`${pathD} L${box.x + w},${top + h} L${box.x},${top + h} Z`}
          fill={palette.accent}
          fillOpacity={0.12}
          clipPath="url(#chart-grow-area-clip)"
        />
        <path
          d={pathD}
          pathLength={1}
          fill="none"
          stroke={palette.accent}
          strokeWidth={lineW}
          strokeLinejoin="round"
          strokeDasharray="1 1"
          strokeDashoffset={1 - p}
        />
        {p > 0 ? (
          <circle
            cx={hx}
            cy={hy}
            r={lineW * 1.8}
            fill={palette.accent}
            stroke={palette.bg}
            strokeWidth={lineW * 0.7}
          />
        ) : null}
      </svg>
      {p > 0 ? (
        <div
          style={{
            position: "absolute",
            left: hx + fontSize * 0.6,
            top: hy - fontSize * 1.4,
            fontSize: fontSize * 1.2,
            fontWeight: fontWeight(contract, 700),
            fontVariantNumeric: "tabular-nums",
            color: palette.ink,
            textShadow: glowShadow(contract, palette.accent, 18, 0.4),
            whiteSpace: "nowrap",
          }}
        >
          {formatNumber(Math.round(currentVal))}
        </div>
      ) : null}
    </>
  );
}

function RingChart({
  contract,
  palette,
  share,
  box,
  drive,
  label,
}: {
  contract: StyleContract;
  palette: Palette;
  share: number;
  box: Box;
  drive: MotionDriver;
  label?: string;
}) {
  const p = drive(CHART_AT, RING_SECONDS, Easing.inOut(Easing.cubic));
  const r = Math.min(box.w, box.h) * 0.36;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h * 0.46;
  const stroke = Math.max(6, strokeWidth(contract, r * 0.16));
  const fontSize = r * 0.5;
  const labelSize = label
    ? Math.min(fontSize * 0.5, (r * 3.0) / Math.max(3, visualWidth(label)))
    : fontSize * 0.5;

  return (
    <>
      <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={palette.muted}
          strokeOpacity={0.3}
          strokeWidth={stroke}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={palette.accent}
          strokeWidth={stroke}
          pathLength={1}
          strokeDasharray={`${share * p} 1`}
          transform={`rotate(-90 ${cx} ${cy})`}
          strokeLinecap={contract.shape.radiusScale > 0 ? "round" : "butt"}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          left: cx - r,
          top: cy - fontSize * 0.65,
          width: r * 2,
          textAlign: "center",
          fontSize,
          fontWeight: fontWeight(contract, 800),
          fontVariantNumeric: "tabular-nums",
          color: palette.ink,
        }}
      >
        {Math.round(share * p * 100)}%
      </div>
      {label ? (
        <div
          style={{
            position: "absolute",
            left: cx - r * 1.6,
            top: cy + r + stroke,
            width: r * 3.2,
            textAlign: "center",
            fontSize: labelSize,
            fontWeight: fontWeight(contract, 500),
            color: palette.muted,
            overflowWrap: "break-word",
            wordBreak: "normal",
            lineHeight: 1.25,
          }}
        >
          {label}
        </div>
      ) : null}
    </>
  );
}

export default ChartGrow;
