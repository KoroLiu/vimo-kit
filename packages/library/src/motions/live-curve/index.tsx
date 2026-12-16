import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  contractEasing,
  contractFont,
  fontWeight,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

// Tuned motion timing constants (calibrated at 30fps)
const HEAD_AT = 0.86;
const SPEED = 8;
const SPIKE_W = 176;
const BRAKE = 14;
const HOLD_FRAMES = 3;

export interface LiveCurveData {
  label: string;
  unit?: string;
  base: number;
  swing: number;
  peak: number;
  max: number;
  event?: string;
}

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  over: Easing.bezier(0.34, 1.56, 0.64, 1),
};

const LAYOUT = {
  "16:9": { px: 200, pw: 1580, py: 340, ph: 460, readX: 200, readY: 120, readSize: 128, labelSize: 34, tick: 26 },
  "9:16": { px: 170, pw: 800, py: 560, ph: 560, readX: 110, readY: 250, readSize: 120, labelSize: 34, tick: 26 },
} as const;

const HISTORY_OFFSET = 1400;

function gauss(x: number, center: number, width: number): number {
  return Math.exp(-Math.pow((x - center) / width, 2));
}

function wave(x: number): number {
  return (
    0.34 * Math.sin(x * 0.019) +
    0.27 * Math.sin(x * 0.047 + 1.7) +
    0.18 * Math.sin(x * 0.011 + 4.2) +
    0.11 * Math.sin(x * 0.083 + 2.3)
  );
}

function formatInt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export const LiveCurve: React.FC<MotionShotProps<LiveCurveData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const slots = useDrawSlots();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const k30 = fps / 30;
  const f = (n: number) => n * k30;

  const seg = (start: number, dur: number, easing: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [start, start + Math.max(1e-6, dur)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: contractEasing(contract, easing),
    });

  const label = data?.label || "Live Metric";
  const unit = data?.unit;
  const baseVal = typeof data?.base === "number" && Number.isFinite(data.base) ? data.base : 72;
  const swingVal = typeof data?.swing === "number" && Number.isFinite(data.swing) ? Math.max(0, data.swing) : 8;
  const peakVal = typeof data?.peak === "number" && Number.isFinite(data.peak) ? data.peak : 168;
  const maxVal =
    typeof data?.max === "number" && Number.isFinite(data.max) && data.max > 0
      ? data.max
      : Math.max(1, peakVal * 1.2, baseVal * 1.5);
  const eventLabel = data?.event;

  const L = LAYOUT[aspect];
  const bodyFont = contractFont(contract, palette, "body", language);
  const numberFont = contractFont(contract, palette, "number", language);
  const headX = Math.round(L.pw * HEAD_AT);

  const spikeFrame = Math.max(
    f(30),
    Math.min(
      sentences?.[1] ? sentences[1].start * fps + f(4) : durationInFrames * 0.4,
      durationInFrames - f(80),
    ),
  );
  const freezeStart = Math.max(spikeFrame + f(30), durationInFrames - f(50));

  const worldAt = (fr: number) => {
    const t = fr / k30;
    const t0 = freezeStart / k30;
    if (t <= t0) return HISTORY_OFFSET + t * SPEED;
    const brakeDist = (SPEED * BRAKE) / 3;
    const k = Math.min(1, (t - t0) / BRAKE);
    return HISTORY_OFFSET + t0 * SPEED + brakeDist * (1 - Math.pow(1 - k, 3));
  };

  const spikeCenter = HISTORY_OFFSET + (spikeFrame / k30) * SPEED;
  const spikeStart = spikeCenter - SPIKE_W / 2;
  const bump = (x: number) =>
    2.2 * gauss(x, spikeCenter, 26) +
    0.45 * gauss(x, spikeCenter - 62, 18) +
    0.6 * gauss(x, spikeCenter + 48, 20);
  const burstK = (x: number) => Math.min(1, bump(x) / 2.2);
  const signal = (x: number) => wave(x) * (1 + 0.6 * gauss(x, spikeCenter, SPIKE_W * 0.45));
  const valueAt = (x: number) => baseVal + signal(x) * swingVal + (bump(x) / 2.2) * (peakVal - baseVal);
  const yAt = (x: number) => L.ph - Math.max(0, Math.min(1.05, valueAt(x) / maxVal)) * L.ph;

  const worldNow = worldAt(frame);
  const worldForPx = (px: number) => worldNow - (headX - px);
  const pts: Array<[number, number, number]> = [];
  for (let px = 0; px <= headX; px += 4) {
    const w = worldForPx(px);
    pts.push([px, yAt(w), w]);
  }
  const toPath = (arr: Array<[number, number, number]>) =>
    arr.map(([x, yy], i) => `${i ? "L" : "M"}${x.toFixed(1)},${yy.toFixed(1)}`).join(" ");
  const lineD = toPath(pts);
  const areaD = `${lineD} L${headX},${L.ph} L0,${L.ph} Z`;
  const spikePts = pts.filter(([, , w]) => w >= spikeStart + 10 && w <= Math.min(worldNow, spikeStart + SPIKE_W - 10));
  const spikeD = spikePts.length > 1 ? toPath(spikePts) : "";
  const headY = yAt(worldNow);

  const heldWorld = worldAt(Math.floor(frame / f(HOLD_FRAMES)) * f(HOLD_FRAMES));
  const spikeK = Math.max(burstK(worldNow), 0.8 * burstK(worldNow - 30), 0.5 * burstK(worldNow - 60));
  const isHot = Math.min(1, spikeK * 1.6) > 0.5;
  const readout = formatInt(valueAt(heldWorld));
  const live = 1 - seg(freezeStart, f(BRAKE), Easing.out(Easing.cubic));
  const peakPx = headX - (worldNow - spikeCenter);
  const peakY = yAt(spikeCenter);
  const tagIn = seg(spikeFrame + f(3), f(14), EASE.over);
  const on = seg(0, f(16));
  const pushP = seg(freezeStart + f(BRAKE), Math.max(1, durationInFrames - freezeStart - f(BRAKE)), EASE.smooth);
  const pushScale = 1 + 0.03 * pushP;
  const origin = `${L.px + peakPx}px ${L.py + peakY}px`;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => ({ at: k, label: formatInt(maxVal * k) }));

  return (
    <AbsoluteFill style={{ fontFamily: bodyFont, transform: `scale(${pushScale})`, transformOrigin: origin }}>
      <div style={{ position: "absolute", left: L.readX, top: L.readY, opacity: on }}>
        <div style={{ fontSize: L.labelSize, fontWeight: fontWeight(contract, 640), color: palette.muted, letterSpacing: "0.06em" }}>
          {slots.caption({
            text: label,
            fontSize: L.labelSize,
            color: palette.muted,
            palette,
            progress: on,
            fallback: label,
          })}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 14,
            transform: `scale(${1 + 0.08 * spikeK})`,
            transformOrigin: "left center",
          }}
        >
          <div
            style={{
              fontSize: L.readSize,
              fontFamily: numberFont,
              fontWeight: fontWeight(contract, 800),
              color: isHot ? palette.accent2 : palette.ink,
              lineHeight: 1.05,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {slots.headline({
              text: readout,
              fontSize: L.readSize,
              color: isHot ? palette.accent2 : palette.ink,
              palette,
              progress: on,
              fallback: readout,
            })}
          </div>
          {unit ? (
            <div style={{ fontSize: L.labelSize, fontWeight: fontWeight(contract, 600), color: palette.muted }}>
              {slots.caption({
                text: unit,
                fontSize: L.labelSize,
                color: palette.muted,
                palette,
                progress: on,
                fallback: unit,
              })}
            </div>
          ) : null}
        </div>
      </div>

      <svg
        style={{ position: "absolute", left: L.px, top: L.py, overflow: "visible", opacity: on }}
        width={L.pw}
        height={L.ph}
      >
        {ticks.map((tk, i) => (
          <line
            key={`h${i}`}
            x1={0}
            x2={L.pw}
            y1={L.ph * (1 - tk.at)}
            y2={L.ph * (1 - tk.at)}
            stroke={palette.muted}
            strokeOpacity={0.18}
            strokeWidth={Math.max(0.5, strokeWidth(contract, 1))}
          />
        ))}
        {Array.from({ length: 9 }, (_, i) => (
          <line
            key={`v${i}`}
            x1={(L.pw * (i + 1)) / 10}
            x2={(L.pw * (i + 1)) / 10}
            y1={0}
            y2={L.ph}
            stroke={palette.muted}
            strokeOpacity={0.1}
            strokeWidth={Math.max(0.5, strokeWidth(contract, 1))}
            strokeDasharray="2 10"
          />
        ))}

        {slots.axis({
          x1: 0,
          y1: L.ph,
          x2: 0,
          y2: 0,
          ticks,
          fontSize: L.tick,
          color: palette.muted,
          palette,
          progress: on,
          fallback: (
            <g>
              <line x1={0} y1={L.ph} x2={0} y2={0} stroke={palette.muted} strokeWidth={Math.max(1, strokeWidth(contract, 2))} />
              {ticks.map((tk, i) => (
                <g key={i}>
                  <line
                    x1={-10}
                    x2={0}
                    y1={L.ph * (1 - tk.at)}
                    y2={L.ph * (1 - tk.at)}
                    stroke={palette.muted}
                    strokeWidth={Math.max(1, strokeWidth(contract, 2))}
                  />
                  <text
                    x={-18}
                    y={L.ph * (1 - tk.at) + L.tick * 0.35}
                    textAnchor="end"
                    fontSize={L.tick}
                    fill={palette.muted}
                    fontFamily={bodyFont}
                  >
                    {tk.label}
                  </text>
                </g>
              ))}
            </g>
          ),
        })}

        {slots.axis({
          x1: 0,
          y1: L.ph,
          x2: L.pw,
          y2: L.ph,
          ticks: [],
          fontSize: L.tick,
          color: palette.muted,
          palette,
          progress: on,
          fallback: (
            <line x1={0} y1={L.ph} x2={L.pw} y2={L.ph} stroke={palette.muted} strokeWidth={Math.max(1, strokeWidth(contract, 2))} />
          ),
        })}

        <path d={areaD} fill={palette.accent} fillOpacity={0.1} />
        <path
          d={lineD}
          fill="none"
          stroke={palette.accent}
          strokeWidth={Math.max(2, strokeWidth(contract, 4))}
          strokeLinejoin="round"
        />
        {spikeD ? (
          <path
            d={spikeD}
            fill="none"
            stroke={palette.accent2}
            strokeWidth={Math.max(3, strokeWidth(contract, 6))}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        <line
          x1={headX}
          x2={headX}
          y1={0}
          y2={L.ph}
          stroke={palette.accent}
          strokeOpacity={0.35 * live}
          strokeWidth={Math.max(1, strokeWidth(contract, 2))}
        />
        {slots.point({
          x: headX,
          y: headY,
          r: 9,
          color: isHot ? palette.accent2 : palette.accent,
          palette,
          progress: live,
          active: true,
          fallback: (
            <circle cx={headX} cy={headY} r={9} fill={isHot ? palette.accent2 : palette.accent} opacity={live} />
          ),
        })}

        {eventLabel && tagIn > 0 && peakPx > 0 ? (
          <g transform={`translate(${peakPx}, ${peakY - 30})`} opacity={Math.min(1, tagIn)}>
            <line x1={0} x2={0} y1={0} y2={30} stroke={palette.accent2} strokeWidth={Math.max(1, strokeWidth(contract, 2))} />
            <g transform={`scale(${tagIn})`}>
              <foreignObject x={-180} y={-70} width={360} height={64} style={{ overflow: "visible" }}>
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <div
                    style={{
                      padding: "8px 22px",
                      borderRadius: radius(contract, 32),
                      background: palette.accent2,
                      color: palette.bg,
                      fontSize: 30,
                      fontWeight: fontWeight(contract, 720),
                      whiteSpace: "nowrap",
                      fontFamily: bodyFont,
                    }}
                  >
                    {eventLabel}
                  </div>
                </div>
              </foreignObject>
            </g>
          </g>
        ) : null}
      </svg>
    </AbsoluteFill>
  );
};

export default LiveCurve;
