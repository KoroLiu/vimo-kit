import React, { createContext, useContext } from "react";
import { AbsoluteFill, Easing, useCurrentFrame, useVideoConfig } from "remotion";
import {
  blurPx,
  contractEasing,
  glowStrength,
  hexToRgb,
  useContract,
  type Palette,
} from "@vimo-kit/runtime/public";

export type StageCameraMode =
  | "dolly-through"
  | "pan-across"
  | "crane-down"
  | "depth-rack"
  | "subtle-depth";

export type PlaneDepth = "far" | "mid-far" | "main" | "near" | "foreground" | number;
export type FloorMaterial = "solid" | "slate" | "wood" | "dark-mirror" | "grid";

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
}

interface StageSpace {
  perspective: number;
  width: number;
  height: number;
  portrait: boolean;
  ox: number;
  oy: number;
  floorY: number;
  camX: number;
  camY: number;
  camZ: number;
}

const StageSpaceContext = createContext<StageSpace>({
  perspective: 1050,
  width: 1920,
  height: 1080,
  portrait: false,
  ox: 960,
  oy: 486,
  floorY: 800,
  camX: 0,
  camY: 0,
  camZ: 0,
});

const clampRange = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const DEPTH_PRESETS: Record<Exclude<PlaneDepth, number>, number> = {
  far: -680,
  "mid-far": -300,
  main: 0,
  near: 95,
  foreground: 210,
};

function resolveDepth(z: PlaneDepth | undefined): number {
  if (typeof z === "number" && Number.isFinite(z)) return clampRange(z, -900, 320);
  if (typeof z === "string" && z in DEPTH_PRESETS) {
    return DEPTH_PRESETS[z as Exclude<PlaneDepth, number>];
  }
  return 0;
}

function flattenChildren(nodes: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  for (const ch of React.Children.toArray(nodes)) {
    if (React.isValidElement<{ children?: React.ReactNode }>(ch) && ch.type === React.Fragment) {
      out.push(...flattenChildren(ch.props.children));
    } else {
      out.push(ch);
    }
  }
  return out;
}

export interface MultiplaneStageProps {
  camera?: StageCameraMode;
  start?: number;
  duration?: number;
  intensity?: number;
  perspective?: number;
  /** Eye-level vanishing point height ratio (0.28..0.66). */
  horizon?: number;
  /** Floor height ratio (at least horizon + 0.14). */
  floorHeight?: number;
  /** Perspective origin [xRatio, yRatio]. */
  center?: [number, number];
  /** Subtle ambient camera breathing after the main move settles. */
  breathe?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

function MultiplaneStageRoot({
  camera = "dolly-through",
  start = 0,
  duration,
  intensity: rawIntensity = 1,
  perspective: rawPerspective = 1050,
  horizon: rawHorizon,
  floorHeight: rawFloorHeight,
  center,
  breathe = false,
  style,
  children,
}: MultiplaneStageProps) {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const portrait = height > width;
  const t = frame / fps;
  const totalSec = durationInFrames / fps;
  const moveDuration = Math.max(0.4, duration ?? Math.max(1.2, totalSec - start - 1.1));
  const rawProgress = clampRange((t - start) / moveDuration, 0, 1);
  const easeInOut = contractEasing(contract, Easing.inOut(Easing.cubic))(rawProgress);
  const easeOut = contractEasing(contract, Easing.out(Easing.cubic))(rawProgress);
  const intensity = clampRange(Number.isFinite(rawIntensity) ? rawIntensity : 1, 0.3, 1.6);
  const perspective = Math.round(
    clampRange(Number.isFinite(rawPerspective) ? rawPerspective : 1050, 700, 2200),
  );

  const horizonRatio = clampRange(
    Number.isFinite(rawHorizon) ? (rawHorizon as number) : center ? center[1] : portrait ? 0.48 : 0.45,
    0.28,
    0.66,
  );
  const floorRatio = clampRange(
    Number.isFinite(rawFloorHeight) ? (rawFloorHeight as number) : portrait ? 0.78 : 0.74,
    horizonRatio + 0.14,
    0.88,
  );
  const ox = width * clampRange(center ? center[0] : 0.5, 0.2, 0.8);
  const oy = height * horizonRatio;
  const floorY = Math.round(height * floorRatio);

  const panScale = (portrait ? 0.45 : 1) * intensity;
  const depthScale = (portrait ? 0.65 : 1) * intensity;
  const bounceFactor = contract.motion.curve === "linear" ? 0 : contract.motion.bounce * 0.035;
  const microBounce = bounceFactor * Math.sin(rawProgress * Math.PI) * (1 - rawProgress);

  let camX = 0;
  let camY = 0;
  let camZ = 0;

  switch (camera) {
    case "dolly-through": {
      camX = lerp(-46, 46, easeInOut) * panScale;
      camZ = lerp(-16, 140, easeInOut) * depthScale + microBounce * 60;
      break;
    }
    case "pan-across": {
      camX = lerp(-115, 115, easeInOut) * panScale;
      camZ = lerp(0, 42, easeInOut) * depthScale;
      break;
    }
    case "crane-down": {
      camY = lerp(-108, 0, easeOut) * (portrait ? 0.7 : 1) * intensity;
      camZ = lerp(-24, 108, easeOut) * depthScale + microBounce * 65;
      break;
    }
    case "depth-rack": {
      camX = lerp(-34, 34, easeInOut) * panScale;
      camY = lerp(14, -10, easeInOut) * (portrait ? 0.7 : 1) * intensity;
      camZ = lerp(-18, 122, easeInOut) * depthScale;
      break;
    }
    case "subtle-depth": {
      camZ = lerp(0, 52, easeInOut) * depthScale;
      break;
    }
  }

  if (breathe && rawProgress >= 1) {
    const extra = t - (start + moveDuration);
    camX += Math.sin(extra * 1.1) * 5 * panScale;
    camY += Math.cos(extra * 0.85) * 3 * intensity;
  }

  const camTransform = `translate3d(${(-camX).toFixed(2)}px, ${(-camY).toFixed(2)}px, ${camZ.toFixed(2)}px)`;
  const camLayerStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    transformStyle: "preserve-3d",
    transform: camTransform,
  };

  const farNodes: React.ReactNode[] = [];
  const floorNodes: React.ReactNode[] = [];
  const mainNodes: React.ReactNode[] = [];
  const overlayNodes: React.ReactNode[] = [];
  let floorPalette: Palette | undefined;

  for (const ch of flattenChildren(children)) {
    if (React.isValidElement<{ z?: PlaneDepth; palette?: Palette }>(ch)) {
      if (ch.type === StageOverlay) {
        overlayNodes.push(ch);
        continue;
      }
      if (ch.type === StageFloor) {
        floorNodes.push(ch);
        if (!floorPalette && ch.props.palette) floorPalette = ch.props.palette;
        continue;
      }
      if (ch.type === StagePlane && resolveDepth(ch.props.z) <= -600) {
        farNodes.push(ch);
        continue;
      }
    }
    mainNodes.push(ch);
  }

  const farFloorY =
    oy + (floorY - camY - oy) * (perspective / Math.max(80, perspective - (-1250 + camZ)));
  const fogBandHeight = Math.round(height * 0.16);
  const bgRgb = floorPalette ? hexToRgb(floorPalette.bg) : "";

  return (
    <StageSpaceContext.Provider
      value={{ perspective, width, height, portrait, ox, oy, floorY, camX, camY, camZ }}
    >
      <AbsoluteFill style={style}>
        <AbsoluteFill
          data-stage-viewport="1"
          style={{
            overflow: "hidden",
            perspective: `${perspective}px`,
            perspectiveOrigin: `${ox.toFixed(1)}px ${oy.toFixed(1)}px`,
          }}
        >
          {farNodes.length > 0 && <div style={camLayerStyle}>{farNodes}</div>}
          {floorNodes.length > 0 && <div style={camLayerStyle}>{floorNodes}</div>}
          {floorNodes.length > 0 && bgRgb && (
            <div
              data-stage-decor="1"
              aria-hidden
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: Math.round(farFloorY - fogBandHeight * 0.42),
                height: fogBandHeight,
                pointerEvents: "none",
                background: `linear-gradient(180deg, transparent 0%, rgba(${bgRgb}, 0.92) 40%, rgba(${bgRgb}, 0.62) 64%, transparent 100%)`,
              }}
            />
          )}
          <div style={camLayerStyle}>{mainNodes}</div>
        </AbsoluteFill>
        {overlayNodes}
      </AbsoluteFill>
    </StageSpaceContext.Provider>
  );
}

/** Closed-form 3D-to-2D projection hook for pinning 2D Overlay annotations to 3D plane anchors. */
function useProject(x: number, y: number, z: PlaneDepth = "main"): ProjectedPoint {
  const { perspective, ox, oy, camX, camY, camZ } = useContext(StageSpaceContext);
  const zPx = resolveDepth(z);
  const dist = Math.max(80, perspective - (zPx + camZ));
  const scale = perspective / dist;
  return {
    x: ox + (x - camX - ox) * scale,
    y: oy + (y - camY - oy) * scale,
    scale,
  };
}

export interface StageOverlayProps {
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/** Native 2D foreground overlay outside the 3D perspective viewport for crisp labels and callouts. */
function StageOverlay({ style, children }: StageOverlayProps) {
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
}

export interface StagePlaneProps {
  z?: PlaneDepth;
  autoBleed?: boolean;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  /** Pin the bottom edge of this plane to the shared stage floorY. */
  grounded?: boolean;
  rotateX?: number;
  rotateY?: number;
  /** Render a 2D elliptical contact shadow beneath a grounded subject. */
  contactShadow?: boolean;
  /** Static depth-of-field blur (clamped to 4.5px and governed by contract.motion.blur). */
  softFocus?: number;
  decor?: boolean;
  palette?: Palette;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

function StagePlane({
  z = "main",
  autoBleed,
  x,
  y,
  width,
  height,
  grounded = false,
  rotateX = 0,
  rotateY = 0,
  contactShadow = false,
  softFocus = 0,
  decor,
  palette,
  style,
  children,
}: StagePlaneProps) {
  const contract = useContract();
  const { perspective, height: stageHeight, floorY } = useContext(StageSpaceContext);
  const zPx = resolveDepth(z);
  const shouldBleed = autoBleed ?? (!grounded && zPx < 0);
  const bleedScale = shouldBleed && zPx < 0 ? 1 + (Math.abs(zPx) / perspective) * 1.48 : 1;
  const rx = clampRange(Number.isFinite(rotateX) ? rotateX : 0, -22, 22);
  const ry = clampRange(Number.isFinite(rotateY) ? rotateY : 0, -22, 22);
  const blurVal = blurPx(contract, clampRange(Number.isFinite(softFocus) ? softFocus : 0, 0, 4.5));
  const isDecor = decor ?? (z === "far" || z === "foreground");
  const fullBleed =
    !grounded && x === undefined && y === undefined && width === undefined && height === undefined;

  const transforms = [`translate3d(0px, 0px, ${zPx}px)`];
  if (bleedScale !== 1) transforms.push(`scale(${bleedScale.toFixed(4)})`);
  if (rx !== 0) transforms.push(`rotateX(${rx.toFixed(2)}deg)`);
  if (ry !== 0) transforms.push(`rotateY(${ry.toFixed(2)}deg)`);

  const showContactShadow = contactShadow && contract.shape.shadow !== "none" && Boolean(palette);
  const shadowRgb = palette ? hexToRgb(contract.tone === "light" ? palette.ink : palette.bg) : "";
  const shadowAlpha = contract.tone === "light" ? 0.24 : 0.68;

  const posStyle: React.CSSProperties = fullBleed
    ? { inset: 0 }
    : grounded
      ? {
          left: x ?? 0,
          bottom: Math.round(stageHeight - floorY),
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
        }
      : {
          left: x ?? 0,
          top: y ?? 0,
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
        };

  return (
    <div
      data-stage-decor={isDecor ? "1" : undefined}
      style={{
        position: "absolute",
        ...posStyle,
        transform: transforms.join(" "),
        transformOrigin: grounded ? "50% 100%" : "50% 50%",
        filter: blurVal > 0.05 ? `blur(${blurVal.toFixed(2)}px)` : undefined,
        ...style,
      }}
    >
      {showContactShadow && (
        <div
          data-stage-decor="1"
          aria-hidden
          style={{
            position: "absolute",
            left: "8%",
            right: "8%",
            bottom: -14,
            height: 30,
            borderRadius: "50%",
            pointerEvents: "none",
            background: `radial-gradient(ellipse at 50% 50%, rgba(${shadowRgb}, ${shadowAlpha}) 0%, rgba(${shadowRgb}, ${(shadowAlpha * 0.32).toFixed(3)}) 56%, transparent 78%)`,
          }}
        />
      )}
      {children}
    </div>
  );
}

export interface StageFloorProps {
  palette: Palette;
  material?: FloorMaterial;
  spotlight?: boolean;
  style?: React.CSSProperties;
}

function StageFloor({ palette, material = "solid", spotlight = true, style }: StageFloorProps) {
  const contract = useContract();
  const { width, floorY } = useContext(StageSpaceContext);
  const effectiveMaterial: FloorMaterial =
    material === "dark-mirror" && contract.tone === "light" ? "solid" : material;

  const ink = hexToRgb(palette.ink);
  const muted = hexToRgb(palette.muted);
  const surface = hexToRgb(palette.surface);
  const bg = hexToRgb(palette.bg);
  const accent = hexToRgb(palette.accent);
  const accent2 = hexToRgb(palette.accent2);

  const spotAlpha = spotlight
    ? contract.glow > 0
      ? glowStrength(contract, contract.tone === "dark" ? 0.22 : 0.12)
      : contract.tone === "dark"
        ? 0.07
        : 0.04
    : 0;
  const spotLayer =
    spotAlpha > 0.005
      ? `radial-gradient(ellipse 38% 22% at 50% 77%, rgba(${accent}, ${spotAlpha.toFixed(3)}) 0%, transparent 72%)`
      : "";
  const farFadeLayer = `linear-gradient(180deg, rgba(${bg}, 0.98) 0%, rgba(${bg}, 0.65) 26%, transparent 56%)`;

  let backgroundColor = "transparent";
  let backgroundImage = "";

  switch (effectiveMaterial) {
    case "solid": {
      backgroundColor = `rgba(${bg}, 0.94)`;
      backgroundImage = [
        farFadeLayer,
        spotLayer,
        `linear-gradient(180deg, rgba(${bg}, 0.92) 0%, rgba(${surface}, 0.88) 58%, rgba(${bg}, 0.96) 100%)`,
      ]
        .filter(Boolean)
        .join(", ");
      break;
    }
    case "slate": {
      backgroundColor = `rgba(${surface}, 0.94)`;
      const seam = contract.tone === "dark" ? bg : muted;
      backgroundImage = [
        farFadeLayer,
        spotLayer,
        `repeating-linear-gradient(90deg, rgba(${seam}, 0.3) 0 3px, transparent 3px 170px)`,
        `repeating-linear-gradient(0deg, rgba(${seam}, 0.26) 0 3px, transparent 3px 120px)`,
        `linear-gradient(180deg, rgba(${bg}, 0.9) 0%, rgba(${surface}, 0.94) 52%, rgba(${bg}, 0.96) 100%)`,
      ]
        .filter(Boolean)
        .join(", ");
      break;
    }
    case "wood": {
      backgroundColor = `rgba(${surface}, 0.92)`;
      const grain = contract.tone === "dark" ? bg : ink;
      backgroundImage = [
        farFadeLayer,
        spotLayer,
        `repeating-linear-gradient(0deg, rgba(${grain}, 0.18) 0 2px, transparent 2px 48px)`,
        `repeating-linear-gradient(90deg, rgba(${grain}, 0.1) 0 2px, transparent 2px 260px)`,
        `linear-gradient(180deg, rgba(${bg}, 0.9) 0%, rgba(${surface}, 0.92) 55%, rgba(${bg}, 0.95) 100%)`,
      ]
        .filter(Boolean)
        .join(", ");
      break;
    }
    case "dark-mirror": {
      backgroundColor = `rgba(${bg}, 0.96)`;
      const sheen = contract.glow > 0 ? glowStrength(contract, 0.2) : 0.08;
      backgroundImage = [
        farFadeLayer,
        spotLayer,
        `linear-gradient(125deg, transparent 25%, rgba(${accent}, ${sheen.toFixed(3)}) 48%, transparent 66%)`,
        `linear-gradient(180deg, rgba(${bg}, 0.94) 0%, rgba(${surface}, 0.62) 60%, rgba(${bg}, 0.98) 100%)`,
      ]
        .filter(Boolean)
        .join(", ");
      break;
    }
    case "grid": {
      const lineAlpha = contract.tone === "dark" ? 0.24 : 0.22;
      const gridColor = contract.tone === "dark" ? accent2 : muted;
      backgroundImage = [
        farFadeLayer,
        spotLayer,
        `repeating-linear-gradient(90deg, rgba(${gridColor}, ${lineAlpha}) 0 2px, transparent 2px 110px)`,
        `repeating-linear-gradient(0deg, rgba(${gridColor}, ${lineAlpha}) 0 2px, transparent 2px 110px)`,
        `linear-gradient(180deg, transparent 0%, rgba(${surface}, ${contract.tone === "dark" ? 0.34 : 0.18}) 55%, rgba(${bg}, 0.65) 100%)`,
      ]
        .filter(Boolean)
        .join(", ");
      break;
    }
  }

  const floorWidth = Math.min(3400, Math.round(width * 1.8));
  const floorDepth = 1650;

  return (
    <div
      data-stage-decor="1"
      aria-hidden
      style={{
        position: "absolute",
        left: Math.round((width - floorWidth) / 2),
        top: floorY,
        width: floorWidth,
        height: floorDepth,
        transformOrigin: "50% 0%",
        transform: "translate3d(0px, 0px, -1250px) rotateX(90deg)",
        backgroundColor,
        backgroundImage,
        ...style,
      }}
    />
  );
}

export interface StageFogProps {
  palette: Palette;
  z?: number;
  density?: number;
  style?: React.CSSProperties;
}

function StageFog({ palette, z = -420, density = 0.5, style }: StageFogProps) {
  const { perspective, width, height } = useContext(StageSpaceContext);
  const zPx = clampRange(Number.isFinite(z) ? z : -420, -850, 160);
  const bleedScale = zPx < 0 ? 1 + (Math.abs(zPx) / perspective) * 1.65 : 1;
  const alpha = clampRange(Number.isFinite(density) ? density : 0.5, 0.1, 0.9);
  const fogRgb = hexToRgb(palette.surface);
  const bgRgb = hexToRgb(palette.bg);

  return (
    <div
      data-stage-decor="1"
      aria-hidden
      style={{
        position: "absolute",
        left: Math.round(-width * 0.22),
        top: Math.round(height * 0.16),
        width: Math.round(width * 1.44),
        height: Math.round(height * 0.78),
        pointerEvents: "none",
        transform: `translate3d(0px, 0px, ${zPx}px) scale(${bleedScale.toFixed(4)})`,
        transformOrigin: "50% 50%",
        background: `linear-gradient(180deg, transparent 0%, rgba(${fogRgb}, ${(0.24 * alpha).toFixed(3)}) 52%, rgba(${bgRgb}, ${(0.56 * alpha).toFixed(3)}) 100%)`,
        ...style,
      }}
    />
  );
}

export interface StageLightBeamProps {
  palette: Palette;
  z?: number;
  angle?: number;
  intensity?: number;
  style?: React.CSSProperties;
}

function StageLightBeam({
  palette,
  z = -180,
  angle = -24,
  intensity = 1,
  style,
}: StageLightBeamProps) {
  const contract = useContract();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { perspective } = useContext(StageSpaceContext);

  if (contract.tone === "light" && contract.glow === 0) return null;

  const t = frame / fps;
  const zPx = clampRange(Number.isFinite(z) ? z : -180, -760, 180);
  const bleedScale = zPx < 0 ? 1 + (Math.abs(zPx) / perspective) * 1.65 : 1;
  const deg = clampRange(Number.isFinite(angle) ? angle : -24, -55, 55);
  const gradAngle = Math.round(90 - deg);
  const strength = clampRange(Number.isFinite(intensity) ? intensity : 1, 0.2, 1.8);
  const mainAlpha = contract.glow > 0 ? glowStrength(contract, 0.13 * strength) : 0.045 * strength;
  const subAlpha = mainAlpha * 0.45;
  const drift = Math.sin(t * 0.7) * 2.5;
  const accentRgb = hexToRgb(palette.accent);

  return (
    <div
      data-stage-decor="1"
      aria-hidden
      style={{
        position: "absolute",
        inset: "-18%",
        pointerEvents: "none",
        transform: `translate3d(0px, 0px, ${zPx}px) scale(${bleedScale.toFixed(4)})`,
        transformOrigin: "50% 50%",
        background: `linear-gradient(${gradAngle}deg, transparent ${(26 + drift).toFixed(1)}%, rgba(${accentRgb}, ${mainAlpha.toFixed(3)}) ${(42 + drift).toFixed(1)}%, rgba(${accentRgb}, ${subAlpha.toFixed(3)}) ${(52 + drift).toFixed(1)}%, transparent ${(68 + drift).toFixed(1)}%)`,
        ...style,
      }}
    />
  );
}

/**
 * 2.5D multiplane stage with pure-translation virtual camera and compound subcomponents:
 * `MultiplaneStage.Plane`, `.Floor`, `.Fog`, `.LightBeam`, `.Overlay`, and `.useProject`.
 */
export const MultiplaneStage = Object.assign(MultiplaneStageRoot, {
  Plane: StagePlane,
  Floor: StageFloor,
  Fog: StageFog,
  LightBeam: StageLightBeam,
  Overlay: StageOverlay,
  useProject,
});
