import React from "react";
import { AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  contractEasing,
  contractFont,
  contractSpring,
  fontWeight,
  getSafeArea,
  glowShadow,
  radius,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned motion timing constants
const COLS_TALL = 20;
const ROWS_TALL = 14;
const COLS_WIDE = 36;
const ROWS_WIDE = 10;
const DOT_WAVE_SECONDS = 0.9;
const LIGHT_AT_FALLBACK_SECONDS = 1.2;
const LIGHT_SPRING = { damping: 8, stiffness: 140 };
const DIM_OPACITY = 0.28;
const RING_PERIOD_SECONDS = 1.2;
const PULL_GAP_SECONDS = 1.5;
const PULL_SECONDS = 1.2;
const PULL_SCALE = 0.17;
const BLOCKS = 5;
const RESULT_SPRING = { damping: 10, stiffness: 150 };

export interface OddsGridData {
  total: number;
  label: string;
  result?: string;
  note?: string;
}

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function formatCompact(n: number): string {
  const trim = (x: number, d: number) => String(Number(x.toFixed(d)));
  if (n >= 1e9) return `${trim(n / 1e9, 2)}B`;
  if (n >= 1e6) return `${trim(n / 1e6, n >= 1e8 ? 0 : 1)}M`;
  if (n >= 1e4) return `${trim(n / 1e3, 1)}K`;
  return Math.round(n).toLocaleString("en-US");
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

export const OddsGrid: React.FC<MotionShotProps<OddsGridData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
  seconds,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const hasPointSlot = slots.has("point");
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const isPortrait = aspect === "9:16";
  const safe = getSafeArea(aspect);

  const label = data?.label || "Probability";
  const total = Math.max(2, Math.round(typeof data?.total === "number" && Number.isFinite(data.total) ? data.total : 100000));
  const resultText = data?.result || `1 in ${formatCompact(total)}`;
  const note = data?.note;

  const labelH = isPortrait ? 120 : 90;
  const textH = isPortrait ? 310 : 250;
  const area = {
    x: safe.x0,
    y: safe.y0 + labelH,
    w: safe.x1 - safe.x0,
    h: safe.y1 - safe.y0 - labelH - textH,
  };

  const maxCols = isPortrait ? COLS_TALL : COLS_WIDE;
  const maxRows = isPortrait ? ROWS_TALL : ROWS_WIDE;
  const fits = total <= maxCols * maxRows;
  const cols = fits ? Math.min(maxCols, Math.max(2, Math.ceil(Math.sqrt((total * area.w) / area.h)))) : maxCols;
  const rows = fits ? Math.ceil(total / cols) : maxRows;
  const n = fits ? total : cols * rows;
  const cell = Math.min(area.w / cols, area.h / rows);
  const gridW = cell * cols;
  const gridH = cell * rows;
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const gx = cx - gridW / 2;
  const gy = cy - gridH / 2;

  const litCol = Math.floor(cols * (0.25 + 0.5 * random(`odds-grid-col-${total}`)));
  const litRow = Math.floor(rows * (0.25 + 0.5 * random(`odds-grid-row-${total}`)));
  const lit = Math.min(n - 1, litRow * cols + litCol);
  const litX = gx + ((lit % cols) + 0.5) * cell;
  const litY = gy + (Math.floor(lit / cols) + 0.5) * cell;

  const lightAt = sentences?.[1]?.start ?? Math.min(LIGHT_AT_FALLBACK_SECONDS, seconds * 0.3);
  const wantPull = sentences?.[2]?.start ?? lightAt + PULL_GAP_SECONDS;
  const pullAt = Math.max(lightAt + 0.6, Math.min(wantPull, seconds - PULL_SECONDS - 0.8));
  const light = spring({
    frame: Math.max(0, Math.round((t - lightAt) * fps)),
    fps,
    config: contractSpring(contract, LIGHT_SPRING),
  });
  const lightOn = t >= lightAt ? 1 : 0;
  const pull = fits
    ? 0
    : interpolate(t, [pullAt, pullAt + PULL_SECONDS], [0, 1], {
        ...CLAMP,
        easing: contractEasing(contract, Easing.inOut(Easing.cubic)),
      });
  const scale = 1 - pull * (1 - PULL_SCALE);
  const resultAt = fits ? lightAt + 0.7 : pullAt + PULL_SECONDS * 0.85;
  const pop = spring({
    frame: Math.max(0, Math.round((t - resultAt) * fps)),
    fps,
    config: contractSpring(contract, RESULT_SPRING),
  });

  const px = cx + (litX - cx) * scale;
  const py = cy + (litY - cy) * scale;
  const ring = (((t - lightAt) % RING_PERIOD_SECONDS) + RING_PERIOD_SECONDS) % RING_PERIOD_SECONDS / RING_PERIOD_SECONDS;
  const dotR = cell * 0.2;
  const blockW = gridW * PULL_SCALE;
  const blockH = gridH * PULL_SCALE;
  const stepX = blockW * 1.14;
  const stepY = blockH * 1.14;
  const screens = Math.ceil(total / n);

  // Inline count-up for screens during zoom-out
  const countStart = pullAt + PULL_SECONDS * 0.3;
  const countDur = Math.max(0.1, PULL_SECONDS * 0.7);
  const countProgress = interpolate(t, [countStart, countStart + countDur], [0, 1], {
    ...CLAMP,
    easing: contractEasing(contract, Easing.out(Easing.cubic)),
  });
  const countedScreens = Math.max(1, Math.round(1 + (screens - 1) * countProgress));

  const sizeScale = isPortrait ? 1 : 0.85;
  const bodyFont = contractFont(contract, palette, "body", language);
  const labelFontSize = Math.min(52 * sizeScale, (area.w * 0.92) / Math.max(4, visualWidth(label)));
  const resultFontSize = Math.min(100 * sizeScale, (area.w * 0.92) / Math.max(4, visualWidth(resultText)));
  const noteFontSize = note
    ? Math.min(38 * sizeScale, (area.w * 0.88) / Math.max(4, visualWidth(note)))
    : 38 * sizeScale;

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont }}>
      <div
        style={{
          position: "absolute",
          left: safe.x0,
          width: area.w,
          top: safe.y0,
          height: labelH,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          fontSize: labelFontSize,
          color: palette.muted,
          letterSpacing: "0.08em",
          opacity: slots.has("caption") ? 1 : interpolate(t, [0, 0.4], [0, 1], CLAMP),
          overflowWrap: "break-word",
          wordBreak: "normal",
          lineHeight: 1.2,
        }}
      >
        {slots.caption({
          text: label,
          fontSize: labelFontSize,
          color: palette.muted,
          palette,
          progress: interpolate(t, [0, 0.4], [0, 1], CLAMP),
          fallback: label,
        })}
      </div>

      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern
            id="odds-grid-mini-dot"
            width={cell * PULL_SCALE}
            height={cell * PULL_SCALE}
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx={(cell * PULL_SCALE) / 2}
              cy={(cell * PULL_SCALE) / 2}
              r={Math.max(1.2, dotR * PULL_SCALE)}
              fill={palette.muted}
            />
          </pattern>
        </defs>

        {pull > 0
          ? Array.from({ length: BLOCKS * BLOCKS }, (_, i) => {
              const bx = (i % BLOCKS) - (BLOCKS - 1) / 2;
              const by = Math.floor(i / BLOCKS) - (BLOCKS - 1) / 2;
              if (bx === 0 && by === 0) return null;
              const far = Math.hypot(bx, by) / Math.hypot((BLOCKS - 1) / 2, (BLOCKS - 1) / 2);
              const o = interpolate(pull, [0.25 + far * 0.45, 0.55 + far * 0.45], [0, DIM_OPACITY * 2], CLAMP);
              return (
                <rect
                  key={i}
                  x={cx + bx * stepX - blockW / 2}
                  y={cy + by * stepY - blockH / 2}
                  width={blockW}
                  height={blockH}
                  rx={4}
                  fill="url(#odds-grid-mini-dot)"
                  opacity={o}
                />
              );
            })
          : null}

        <g transform={`translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`}>
          {Array.from({ length: n }, (_, i) => {
            if (i === lit && lightOn) return null;
            const col = i % cols;
            const row = Math.floor(i / cols);
            const delay = ((col + row) / (cols + rows)) * DOT_WAVE_SECONDS;
            const inK = interpolate(t, [delay, delay + 0.25], [0, 1], CLAMP);
            const dim = interpolate(light, [0, 1], [0.9, DIM_OPACITY], CLAMP);
            const breathe = 0.88 + 0.12 * Math.sin(t * 2 + i * 1.7);
            if (hasPointSlot) {
              return (
                <g key={i} opacity={dim * breathe}>
                  {slots.point({
                    x: gx + (col + 0.5) * cell,
                    y: gy + (row + 0.5) * cell,
                    r: dotR,
                    color: palette.muted,
                    palette,
                    progress: inK,
                    fallback: null,
                  })}
                </g>
              );
            }
            return (
              <circle
                key={i}
                cx={gx + (col + 0.5) * cell}
                cy={gy + (row + 0.5) * cell}
                r={dotR}
                fill={palette.muted}
                opacity={inK * dim * breathe}
              />
            );
          })}
        </g>

        {pull > 0 ? (
          <rect
            x={cx - blockW / 2 - 6}
            y={cy - blockH / 2 - 6}
            width={blockW + 12}
            height={blockH + 12}
            rx={8}
            fill="none"
            stroke={palette.accent}
            strokeWidth={3}
            opacity={interpolate(pull, [0.6, 1], [0, 0.9], CLAMP)}
          />
        ) : null}

        {lightOn ? (
          <g>
            <circle
              cx={px}
              cy={py}
              r={dotR * (1.6 + ring * 4)}
              fill="none"
              stroke={palette.accent}
              strokeWidth={3}
              opacity={(1 - ring) * 0.8}
            />
            {hasPointSlot ? (
              slots.point({
                x: px,
                y: py,
                r: Math.max(7, dotR * scale) * (0.6 + light * 1.2),
                color: palette.accent,
                palette,
                progress: 1,
                active: true,
                fallback: null,
              })
            ) : (
              <circle
                cx={px}
                cy={py}
                r={Math.max(7, dotR * scale) * (0.6 + light * 1.2)}
                fill={palette.accent}
                style={{
                  filter: contract.glow > 0 ? `drop-shadow(0 0 ${cell * 0.5}px ${palette.accent})` : undefined,
                }}
              />
            )}
          </g>
        ) : null}
      </svg>

      <div
        style={{
          position: "absolute",
          left: safe.x0,
          width: area.w,
          top: safe.y1 - textH,
          height: textH,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 14 * sizeScale,
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontSize: 40 * sizeScale,
            color: palette.ink,
            minHeight: 56 * sizeScale,
            opacity: interpolate(t, [lightAt + 0.2, lightAt + 0.6], [0, 1], CLAMP),
            overflowWrap: "break-word",
            wordBreak: "normal",
            lineHeight: 1.25,
          }}
        >
          {fits || t < countStart ? (
            <span>
              <b style={{ color: palette.accent }}>1</b> lit out of {n.toLocaleString("en-US")} dots
            </span>
          ) : (
            <span>
              It takes{" "}
              <span style={{ color: palette.accent, fontWeight: fontWeight(contract, 800), fontVariantNumeric: "tabular-nums" }}>
                {formatCompact(countedScreens)}
              </span>{" "}
              screens like this
            </span>
          )}
        </div>

        <div
          style={{
            fontSize: resultFontSize,
            fontWeight: fontWeight(contract, 900),
            color: palette.accent,
            lineHeight: 1.1,
            transform: `scale(${pop})`,
            opacity: Math.min(1, pop * 1.5),
            textShadow: glowShadow(contract, palette.accent, 40, 0.33),
            whiteSpace: "nowrap",
          }}
        >
          {slots.headline({
            text: resultText,
            fontSize: resultFontSize,
            color: palette.accent,
            palette,
            progress: Math.min(1, pop),
            fallback: resultText,
          })}
        </div>

        {note ? (
          <div
            style={{
              fontSize: noteFontSize,
              fontWeight: fontWeight(contract, 800),
              color: palette.bg,
              background: palette.accent2,
              borderRadius: radius(contract, 12),
              padding: "6px 22px",
              opacity: interpolate(t, [resultAt + 0.4, resultAt + 0.7], [0, 1], CLAMP),
              overflowWrap: "break-word",
              wordBreak: "normal",
              lineHeight: 1.25,
            }}
          >
            {note}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export default OddsGrid;
