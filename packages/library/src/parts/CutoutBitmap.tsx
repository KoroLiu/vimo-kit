import React from "react";
import { Img, staticFile } from "remotion";

/** Monochrome white silhouettes (transparent PNGs) tinted to any palette color via SVG feFlood. */
export const silhouetteSvg = {
  desk: "silhouettes/desk.png",
  sofaLie: "silhouettes/sofa-lie.png",
  sofaSit: "silhouettes/sofa-sit.png",
  armsCrossed: "silhouettes/coach-arms.png",
  thumbsUp: "silhouettes/coach-thumb.png",
  shouting: "silhouettes/coach-yell.png",
  plane: "silhouettes/plane.png",
  trophy: "silhouettes/rookie.png",
  laptop: "silhouettes/laptop.png",
  closeLaptop: "silhouettes/close.png",
  drilling: "silhouettes/miner.png",
  beamCarriers: "silhouettes/helpers.png",
  basket: "silhouettes/basket.png",
  shove: "silhouettes/shove.png",
  deskWriting: "silhouettes/manager.png",
  chalkHand: "silhouettes/hand.png",
} as const;

/** Vintage engraving paper-cutout illustrations with white paper borders. */
export const collageBitmap = {
  handCoin: "collage/hand.png",
  coffeeCup: "collage/cup.png",
  whistleOfficer: "collage/cop.png",
  nobleTip: "collage/noble.png",
  gentleman: "collage/rich.png",
  hatCoins: "collage/hat.png",
  steamship: "collage/ship.png",
  cruiseShip: "collage/boat.png",
  teaServer: "collage/server.png",
  lutePlayer: "collage/lute.png",
  redSilk: "collage/silk.png",
  posTablet: "collage/tablet.png",
  woodPlaque: "collage/sign.png",
  telegraph: "collage/telegraph.png",
  fullMoon: "collage/moon.png",
} as const;

/** Torn paper scraps, cardboard backing, and masking tape strips for collage layouts. */
export const paperScrap = {
  cardboard1: "scraps/board-1.png",
  square1: "scraps/sq-1.png",
  rect1: "scraps/rect-1.png",
  strip1: "scraps/strip-1.png",
  strip2: "scraps/strip-2.png",
  tape1: "scraps/tape-1.png",
  tape2: "scraps/tape-2.png",
  cardboard2: "scraps/board-2.png",
  square2: "scraps/sq-2.png",
  square3: "scraps/sq-3.png",
  square4: "scraps/sq-4.png",
  square5: "scraps/sq-5.png",
  rect2: "scraps/rect-2.png",
  rect3: "scraps/rect-3.png",
  rect4: "scraps/rect-4.png",
  rect5: "scraps/rect-5.png",
  strip3: "scraps/strip-3.png",
  strip4: "scraps/strip-4.png",
  strip5: "scraps/strip-5.png",
  strip6: "scraps/strip-6.png",
  tape3: "scraps/tape-3.png",
  tape4: "scraps/tape-4.png",
  tape5: "scraps/tape-5.png",
  tape6: "scraps/tape-6.png",
  tape7: "scraps/tape-7.png",
  tape8: "scraps/tape-8.png",
} as const;

/** Ransom-note uppercase newspaper cutout letters for decorative collage accents. */
export const clippedLetter = {
  F: "letters/F.png",
  G: "letters/G.png",
  K: "letters/K1.png",
  K2: "letters/K2.png",
  M: "letters/M.png",
  N: "letters/N.png",
  O: "letters/O1.png",
  O2: "letters/O2.png",
  O3: "letters/O3.png",
  P: "letters/P.png",
  S: "letters/S.png",
  W: "letters/W.png",
} as const;

const resolveAssetPath = (rel: string, basePath = "assets"): string =>
  staticFile(`${basePath}/${rel}`);

export interface SilhouetteProps {
  name: keyof typeof silhouetteSvg;
  width: number;
  height: number;
  color: string;
  opacity?: number;
  basePath?: string;
  style?: React.CSSProperties;
}

/**
 * Renders a white transparent-background silhouette tinted to `color` via an SVG feFlood filter.
 * Grounded to the bottom center of its container box.
 */
export function Silhouette({
  name,
  width,
  height,
  color,
  opacity = 1,
  basePath = "assets",
  style,
}: SilhouetteProps) {
  const filterId = `silhouette-tint-${String(color).replace(/[^0-9a-zA-Z]/g, "")}`;
  return (
    <div style={{ position: "relative", width, height, ...style }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <filter id={filterId} colorInterpolationFilters="sRGB">
          <feFlood floodColor={color} result="tint" />
          <feComposite in="tint" in2="SourceAlpha" operator="in" />
        </filter>
      </svg>
      <Img
        src={resolveAssetPath(silhouetteSvg[name], basePath)}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "contain",
          objectPosition: "center bottom",
          filter: `url(#${filterId})`,
          opacity,
        }}
      />
    </div>
  );
}

export type StickerCutoutName =
  | keyof typeof collageBitmap
  | keyof typeof paperScrap
  | keyof typeof clippedLetter;

export interface StickerCutoutProps {
  name: StickerCutoutName;
  width: number;
  height: number;
  rotate?: number;
  basePath?: string;
  style?: React.CSSProperties;
}

/** Renders a pre-styled collage engraving, paper scrap, or clipped letter cutout as-is. */
export function StickerCutout({
  name,
  width,
  height,
  rotate = 0,
  basePath = "assets",
  style,
}: StickerCutoutProps) {
  const rel =
    (collageBitmap as Record<string, string>)[name] ??
    (paperScrap as Record<string, string>)[name] ??
    (clippedLetter as Record<string, string>)[name];
  return (
    <Img
      src={resolveAssetPath(rel, basePath)}
      style={{
        width,
        height,
        objectFit: "contain",
        transform: `rotate(${rotate}deg)`,
        ...style,
      }}
    />
  );
}
