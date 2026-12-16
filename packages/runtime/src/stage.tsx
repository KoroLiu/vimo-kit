import { createElement, type ReactNode } from "react";
import { getSafeArea, type AspectRatio, type Palette, type ShotSpec } from "./types.js";

/** DOM attribute marking the physical stage wrapper root (used by layout measurement). */
export const STAGE_ROOT_ATTR = "data-stage-root";

/** DOM attribute marking purely decorative stage elements excluded from layout collision checks. */
export const STAGE_DECOR_ATTR = "data-stage-decor";

export interface StageProps {
  width: number;
  height: number;
  aspect: AspectRatio;
  palette: Palette;
  /** Safe subject frame computed from aspect ratio and subtitle clearance. */
  subjectBox: { x: number; y: number; w: number; h: number };
  /** True when the shot itself performs camera motion; stage should suppress camera breathing. */
  hasCameraMove: boolean;
  /** "subject": wrap back and front layers; "fullscreen": subject owns backdrop, only wrap foreground atmosphere. */
  coverage: "subject" | "fullscreen";
  children: ReactNode;
}

export interface StyleStage {
  /** Wrap the shot subject with physical stage back-layer, perspective/lighting, and foreground atmosphere. */
  wrap: (props: StageProps) => ReactNode;
  /** Optional dedicated 9:16 portrait composition; falls back to `wrap` when omitted. */
  portrait?: (props: StageProps) => ReactNode;
}

export function getSubjectBox(aspect: AspectRatio): StageProps["subjectBox"] {
  const safe = getSafeArea(aspect);
  return { x: safe.x0, y: safe.y0, w: safe.x1 - safe.x0, h: safe.y1 - safe.y0 };
}

/**
 * Detect whether custom shot TSX code uses `<CameraMove>` or `<MultiplaneStage>` (including aliased imports)
 * so the physical stage avoids conflicting camera breathing.
 */
export function detectCameraMove(shot: Pick<ShotSpec, "source" | "code">): boolean {
  if (shot.source !== "code" || !shot.code) return false;
  const stripped = shot.code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const names = new Set(["CameraMove", "MultiplaneStage"]);
  for (const m of stripped.matchAll(
    /import\s*\{([^}]*)\}\s*from\s*["'](?:vimo-kit\/primitives|@vimo-kit\/library\/primitives)["']/g,
  )) {
    for (const item of m[1].split(",")) {
      const alias = item.trim().match(/^(?:CameraMove|MultiplaneStage)\s+as\s+([A-Za-z_$][\w$]*)$/);
      if (alias) names.add(alias[1]);
    }
  }
  return [...names].some((name) => new RegExp(`<${name}[\\s/>]`).test(stripped));
}

export function extractStage(styleModule: Record<string, unknown> | undefined): StyleStage | undefined {
  const candidate = styleModule?.stage as Partial<StyleStage> | undefined;
  return typeof candidate?.wrap === "function" ? (candidate as StyleStage) : undefined;
}

export function wrapWithStage(options: {
  stage?: StyleStage;
  disabled?: boolean;
  backdrop: ReactNode | (() => ReactNode);
  subject: ReactNode;
  stageProps: Omit<StageProps, "children">;
}): ReactNode {
  if (!options.stage || options.disabled) {
    const backdropNode =
      typeof options.backdrop === "function" ? options.backdrop() : options.backdrop;
    return (
      <>
        {backdropNode}
        {options.subject}
      </>
    );
  }
  const StageComponent =
    options.stageProps.aspect === "9:16" && options.stage.portrait
      ? options.stage.portrait
      : options.stage.wrap;
  return createElement(StageComponent, { ...options.stageProps, children: options.subject });
}
