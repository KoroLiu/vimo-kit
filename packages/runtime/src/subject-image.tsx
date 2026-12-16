import type React from "react";
import { createContext, useContext, type CSSProperties } from "react";
import { Img } from "remotion";
import { useContract } from "./contract.js";
import type { AssetMeta } from "./types.js";

export interface AssetContextValue {
  assets: Record<string, string>;
  meta: Record<string, AssetMeta>;
}

const SAFE_ASSET_URL_RE =
  /^(?:data:image\/(?:png|webp|jpeg);base64,|http:\/\/(?:localhost|127\.0\.0\.1):\d+\/public\/__shot_assets__\/[0-9a-f]{16,64}\/\d+\.(?:png|webp|jpeg)$|\/public\/__shot_assets__\/[0-9a-f]{16,64}\/\d+\.(?:png|webp|jpeg)$)/i;

/** Validate that an image source is an inline base64 image URI or a sandbox-hosted shot asset URL. */
export function isSafeAssetUrl(src: unknown): src is string {
  return typeof src === "string" && SAFE_ASSET_URL_RE.test(src);
}

const AssetContext = createContext<AssetContextValue>({ assets: {}, meta: {} });
export const AssetProvider = AssetContext.Provider;

export function useAssets(): AssetContextValue {
  return useContext(AssetContext);
}

export interface SubjectImageProps {
  /** Key referencing `assets[assetKey]` and `assetsMeta[assetKey]`. */
  assetKey: string;
  assets?: Record<string, string>;
  meta?: Record<string, AssetMeta>;
  width?: number | string;
  height?: number | string;
  /** Auto-apply tone-aware silhouette outline / drop shadow (defaults to false for multiply/screen blends). */
  outline?: boolean;
  /** Blend mode for integrating line art on light paper ("multiply") or wireframes on dark stages ("screen"). */
  blendMode?: "normal" | "multiply" | "screen";
  style?: CSSProperties;
}

/**
 * Aspect-preserving subject image renderer for custom shots.
 * Safely returns null for missing or disallowed URLs instead of throwing during Remotion renders.
 */
export const SubjectImage: React.FC<SubjectImageProps> = ({
  assetKey,
  assets,
  meta,
  width: reqWidth,
  height: reqHeight,
  outline,
  blendMode,
  style,
}) => {
  const ctx = useAssets();
  const contract = useContract();
  const map = assets ?? ctx.assets;
  const metaMap = meta ?? ctx.meta;
  const src = map?.[assetKey];
  if (!isSafeAssetUrl(src)) return null;

  const info = metaMap?.[assetKey];
  let width: number | string | undefined = reqWidth;
  let height: number | string | undefined = reqHeight;
  if (info && info.w > 0 && info.h > 0) {
    if (typeof reqWidth === "number" && reqHeight === undefined) {
      height = Math.round((reqWidth * info.h) / info.w);
    } else if (typeof reqHeight === "number" && reqWidth === undefined) {
      width = Math.round((reqHeight * info.w) / info.h);
    }
  }
  if (width === undefined && height === undefined) {
    width = "100%";
    height = "100%";
  }

  const enableOutline =
    outline ?? (blendMode === "multiply" || blendMode === "screen" ? false : true);
  const autoFilter = !enableOutline
    ? undefined
    : contract.tone === "dark"
      ? "drop-shadow(0 0 1.5px rgba(255,255,255,0.58)) drop-shadow(0 8px 18px rgba(0,0,0,0.45))"
      : "drop-shadow(0 6px 14px rgba(15,23,42,0.16))";
  const mergedFilter = [autoFilter, style?.filter].filter(Boolean).join(" ") || undefined;
  const mixBlendMode =
    style?.mixBlendMode ?? (blendMode && blendMode !== "normal" ? blendMode : undefined);

  return (
    <Img
      src={src}
      style={{
        display: "block",
        ...style,
        width: style?.width ?? width,
        height: style?.height ?? height,
        objectFit: "contain",
        mixBlendMode,
        filter: mergedFilter,
      }}
    />
  );
};
