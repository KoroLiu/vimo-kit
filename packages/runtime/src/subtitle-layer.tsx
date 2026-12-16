import type React from "react";
import {
  AbsoluteFill,
  Easing,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  type CalculateMetadataFunction,
} from "remotion";
import { resolveContract } from "./contract.js";
import { ensureFonts } from "./fonts.js";
import {
  DEFAULT_PALETTE,
  DIMENSIONS,
  PORTRAIT_SUBTITLE_BOTTOM,
  getFontFamily,
  hexToRgb,
  type AspectRatio,
  type Language,
  type Palette,
  type SentenceCue,
  type StyleContractPatch,
} from "./types.js";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isLatinWordTerm(term: string): boolean {
  return /^[\p{Script=Latin}\p{Nd}]/u.test(term) && /[\p{Script=Latin}\p{Nd}]$/u.test(term);
}

/**
 * Mark the first matching highlight keyword in a subtitle line using `{term}` markup.
 * Uses strict word-boundary matching for Latin/alphanumeric keywords so `"art"` never
 * accidentally highlights inside `"start"` or `"smart"`; uses direct matching for CJK phrases.
 */
export function markSubtitleHighlight(
  text: string,
  highlight: string[] = [],
  _language: Language = "en",
): string {
  const clean = text.replace(/[{}]/g, "");
  for (const rawTerm of highlight) {
    const term = rawTerm.trim();
    if (!term) continue;
    const isWarn = term.startsWith("!");
    const needle = isWarn ? term.slice(1).trim() : term;
    if (!needle) continue;
    if (isLatinWordTerm(needle)) {
      const re = new RegExp(
        `(?<![\\p{Script=Latin}\\p{Nd}_])(${escapeRegex(needle)})(?![\\p{Script=Latin}\\p{Nd}_])`,
        "iu",
      );
      if (re.test(clean)) {
        return clean.replace(re, isWarn ? "{!$1}" : "{$1}");
      }
    } else if (clean.includes(needle)) {
      return clean.replace(needle, isWarn ? `{!${needle}}` : `{${needle}}`);
    }
  }
  return clean;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
    .split(",")
    .map((v) => {
      const s = Number(v) / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function blendHex(a: string, b: string, t: number): string {
  const [x, y] = [hexToRgb(a), hexToRgb(b)].map((s) => s.split(",").map(Number));
  return (
    "#" +
    x
      .map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Ensure accent highlight color reaches at least WCAG 3.0 contrast on light subtitle plates. */
function ensureLegibleAccent(plateHex: string, accentHex: string, inkHex: string): string {
  for (let t = 0; t <= 1.001; t += 0.1) {
    const candidate = blendHex(accentHex, inkHex, Math.min(1, t));
    if (contrastRatio(candidate, plateHex) >= 3) return candidate;
  }
  return inkHex;
}

export interface SubtitleProps {
  text: string;
  secondaryText?: string;
  language?: Language;
  fontFamily?: string;
  durationInFrames?: number;
  accent?: string;
  warn?: string;
  color?: string;
  plate?: string;
}

export const Subtitle: React.FC<SubtitleProps> = ({
  text,
  secondaryText,
  language = "en",
  fontFamily,
  durationInFrames,
  accent = "#E8C27A",
  warn = "#E5484D",
  color = "#F2EDE4",
  plate,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: seqDur } = useVideoConfig();
  const dur = durationInFrames ?? seqDur;
  const fade = Math.min(Math.round(fps * 0.25), Math.max(1, Math.floor(dur / 3)));
  const opacity = interpolate(frame, [0, fade, dur - fade, dur], [0, 1, 1, 0], CLAMP);
  const lift = interpolate(frame, [0, fade * 2], [8, 0], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const parts = text.split(/(\{[^}]+\})/);
  const resolvedFont = fontFamily ?? getFontFamily("sans", language);

  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 70, paddingLeft: 64, paddingRight: 64 }}>
      <div style={{ opacity, transform: `translateY(${lift}px)`, textAlign: "center", maxWidth: "92%" }}>
        <div
          style={{
            fontFamily: resolvedFont,
            fontSize: language === "zh" ? 44 : 40,
            fontWeight: 600,
            lineHeight: 1.32,
            color,
            letterSpacing: language === "zh" ? "0.06em" : "0.01em",
            ...(plate
              ? { display: "inline-block", background: plate, padding: "8px 24px", borderRadius: 8 }
              : { textShadow: "0 2px 12px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.9)" }),
          }}
        >
          {parts.map((part, i) =>
            part.startsWith("{!") && part.endsWith("}") ? (
              <span key={i} style={{ color: warn }}>
                {part.slice(2, -1)}
              </span>
            ) : part.startsWith("{") && part.endsWith("}") ? (
              <span key={i} style={{ color: accent }}>
                {part.slice(1, -1)}
              </span>
            ) : (
              <span key={i}>{part}</span>
            ),
          )}
        </div>
        {secondaryText ? (
          <div
            style={{
              marginTop: 8,
              fontFamily: getFontFamily("serif", "en"),
              fontStyle: "italic",
              fontSize: 22,
              color: plate ? "rgba(35,39,46,0.72)" : "rgba(242,237,228,0.65)",
              letterSpacing: "0.02em",
            }}
          >
            {secondaryText}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export type SubtitleLayerProps = {
  fps: number;
  aspect: AspectRatio;
  seconds: number;
  language?: Language;
  palette: Palette;
  lines: SentenceCue[];
  contract?: StyleContractPatch;
};

function resolveSubtitleColors(palette: Palette, contract?: StyleContractPatch) {
  if (resolveContract(contract, palette).tone === "dark") {
    return { accent: palette.accent, warn: palette.accent3 };
  }
  const plateHex = palette.surface;
  return {
    color: palette.ink,
    plate: `rgba(${hexToRgb(plateHex)},0.92)`,
    accent: ensureLegibleAccent(plateHex, palette.accent, palette.ink),
    warn: ensureLegibleAccent(plateHex, palette.accent3, palette.ink),
  };
}

export const SubtitleLayer: React.FC<SubtitleLayerProps> = ({
  fps,
  aspect,
  language = "en",
  lines,
  palette,
  contract,
}) => {
  const activePalette = palette ?? DEFAULT_PALETTE;
  ensureFonts(activePalette.font, { language });
  const colors = resolveSubtitleColors(activePalette, contract);
  const bottom = aspect === "9:16" ? DIMENSIONS["9:16"].height - PORTRAIT_SUBTITLE_BOTTOM : 0;
  const fontFamily = getFontFamily(activePalette.font, language);

  return (
    <AbsoluteFill style={{ bottom, height: "auto" }}>
      {lines.map((line, i) => {
        const until = Math.min(lines[i + 1]?.start ?? line.end + 0.3, line.end + 0.35);
        const from = Math.round(line.start * fps);
        const frames = Math.max(1, Math.round(until * fps) - from);
        return (
          <Sequence key={i} from={from} durationInFrames={frames} layout="none">
            <Subtitle
              text={markSubtitleHighlight(line.text, line.highlight, language)}
              language={language}
              fontFamily={fontFamily}
              durationInFrames={frames}
              {...colors}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const subtitleLayerMetadata: CalculateMetadataFunction<SubtitleLayerProps> = ({ props }) => {
  const { width, height } = DIMENSIONS[props.aspect];
  return {
    durationInFrames: Math.max(1, Math.round(props.seconds * props.fps)),
    fps: props.fps,
    width,
    height,
  };
};
