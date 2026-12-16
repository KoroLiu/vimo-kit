import fs from "node:fs";
import path from "node:path";
import { FfmpegXfadeSchema, type SimplePostFx, type TransitionPostFx } from "@vimo-kit/schema";
import { getFfmpegFilterScriptFlag, runFfmpeg } from "../ffmpeg/index.js";

export interface ResolvedTransition {
  id: string;
  xfadeParam: string;
  durationMultiplier: number;
}

export interface BuiltinTransitionDef {
  xfade?: string;
  expr?: string;
  durationMultiplier?: number;
}

/**
 * All 10 launch xfade transitions from tools/migrate/rename-map.json.
 */
export const NAMED_TRANSITIONS: Record<string, BuiltinTransitionDef> = {
  "chapter-push": {
    xfade: "slideup",
    durationMultiplier: 1,
  },
  "iris-circle": {
    xfade: "circleopen",
    durationMultiplier: 1.2,
  },
  "barn-doors": {
    xfade: "vertopen",
    durationMultiplier: 1,
  },
  "venetian-blinds": {
    expr: "if(lt(mod(Y,H/10)/(H/10),1-P),B,A)",
    durationMultiplier: 1.2,
  },
  "whip-pan": {
    xfade: "slideleft",
    durationMultiplier: 0.6,
  },
  "light-leak-burn": {
    expr: "if(eq(PLANE,0),clip((A*P+B*(1-P))+200*sin(PI*(1-P))*(0.3+0.7*exp(-pow(X/W-(0.1+0.8*(1-P)),2)/0.06)),0,235),if(eq(PLANE,1),clip((A*P+B*(1-P))-22*sin(PI*(1-P))*exp(-pow(X/W-(0.1+0.8*(1-P)),2)/0.06),16,240),clip((A*P+B*(1-P))+26*sin(PI*(1-P))*exp(-pow(X/W-(0.1+0.8*(1-P)),2)/0.06),16,240)))",
    durationMultiplier: 1.4,
  },
  "glitch-bands": {
    expr: "if(lt((sin((floor(Y*14/H)+floor(Y*37/H)*0.37)*12.9898)*43758.5453-floor(sin((floor(Y*14/H)+floor(Y*37/H)*0.37)*12.9898)*43758.5453)),(1-P)),B,if(lt((sin((floor(Y*14/H)+floor(Y*37/H)*0.37)*12.9898)*43758.5453-floor(sin((floor(Y*14/H)+floor(Y*37/H)*0.37)*12.9898)*43758.5453)),(1-P)+0.06)*eq(PLANE,0),235,A))",
    durationMultiplier: 0.8,
  },
  "ink-bleed": {
    expr: "if(lt((hypot(X-W/2,Y-H/2)/hypot(W/2,H/2)+0.07*sin(X/W*29+3*sin(Y/H*36))+0.05*sin(Y/H*66+2*sin(X/W*18))),((1-P)*1.25)-0.012),B,if(lt((hypot(X-W/2,Y-H/2)/hypot(W/2,H/2)+0.07*sin(X/W*29+3*sin(Y/H*36))+0.05*sin(Y/H*66+2*sin(X/W*18))),((1-P)*1.25)),if(eq(PLANE,0),24,128),A))",
    durationMultiplier: 1.6,
  },
  "scan-wipe": {
    expr: "if(lt(X,(((1-P)*(1-P)*(3-2*(1-P)))*1.06*W-0.03*W)-max(3,W/240)),B,if(lt(X,(((1-P)*(1-P)*(3-2*(1-P)))*1.06*W-0.03*W)+max(3,W/240)),if(eq(PLANE,0),if(gt(A,128),24,232),128),A))",
    durationMultiplier: 1.2,
  },
  "window-pass": {
    expr: "if(lt(abs(X-W/2),(W/2*((1-P)*(1-P)*(3-2*(1-P)))*((1-P)*(1-P)*(3-2*(1-P)))*1.04)-max(3,W/220))*lt(abs(Y-H/2),(H/2*((1-P)*(1-P)*(3-2*(1-P)))*((1-P)*(1-P)*(3-2*(1-P)))*1.04)-max(3,W/220)),B,if(lt(abs(X-W/2),(W/2*((1-P)*(1-P)*(3-2*(1-P)))*((1-P)*(1-P)*(3-2*(1-P)))*1.04)+max(3,W/220))*lt(abs(Y-H/2),(H/2*((1-P)*(1-P)*(3-2*(1-P)))*((1-P)*(1-P)*(3-2*(1-P)))*1.04)+max(3,W/220)),if(eq(PLANE,0),if(gt(A,128),24,232),128),A))",
    durationMultiplier: 1.2,
  },
};

export const SIMPLE_POST_FX_FILTERS: Record<SimplePostFx, string> = {
  grain: "noise=alls=8:allf=u",
  vignette: "vignette=angle=PI/5",
  chromatic: "rgbashift=rh=-2:bh=2",
  scanlines: "drawgrid=w=iw:h=4:t=1:c=black@0.18",
  warm: "colorbalance=rm=0.04:bm=-0.04",
  cool: "colorbalance=rm=-0.04:bm=0.04",
};

const XFADE_BATCH_SIZE = 8;
const f3 = (n: number): string => Number(n).toFixed(3);

export function resolveTransition(
  id: string,
  libraryEffectsDir?: string,
): ResolvedTransition {
  const builtin = NAMED_TRANSITIONS[id];
  if (builtin) {
    return {
      id,
      xfadeParam: builtin.xfade
        ? `transition=${builtin.xfade}`
        : `transition=custom:expr='${builtin.expr}'`,
      durationMultiplier: builtin.durationMultiplier ?? 1,
    };
  }

  if (FfmpegXfadeSchema.safeParse(id).success) {
    return {
      id,
      xfadeParam: `transition=${id}`,
      durationMultiplier: 1,
    };
  }

  if (libraryEffectsDir) {
    const manifestPath = path.join(libraryEffectsDir, id, "effect.json");
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
        effectKind?: string;
        transitionConfig?: {
          xfade?: string;
          expr?: string;
          durationMultiplier?: number;
        };
      };
      const cfg = parsed.effectKind === "transition" ? parsed.transitionConfig : undefined;
      if (cfg && (cfg.xfade || cfg.expr)) {
        return {
          id,
          xfadeParam: cfg.xfade
            ? `transition=${cfg.xfade}`
            : `transition=custom:expr='${cfg.expr}'`,
          durationMultiplier: cfg.durationMultiplier ?? 1,
        };
      }
    }
  }

  throw new Error(
    `Unknown transition "${id}". Use a built-in FFmpeg xfade name or one of: ${Object.keys(NAMED_TRANSITIONS).join(", ")}`,
  );
}

export interface ClipTiming {
  file: string;
  seconds: number;
}

export interface JoinClipsOptions {
  fps: number;
  totalSeconds: number;
  workDir: string;
  crf?: number;
  preset?: string;
  libraryEffectsDir?: string;
}

/**
 * Joins rendered shot clips with xfade transitions and optional simple post-fx filters.
 * Preserves exact timeline duration by cloning each non-final clip's tail (`tpad`)
 * by the exact duration of its outgoing transition, and writes filter graphs to script files.
 */
export function joinClipsWithTransitions(
  clips: ClipTiming[],
  config: TransitionPostFx,
  options: JoinClipsOptions,
): string {
  if (clips.length === 0) {
    throw new Error("Cannot join zero clips");
  }

  const fps = options.fps;
  const crf = options.crf ?? 18;
  const preset = options.preset ?? "veryfast";
  const wantedSec = config.transitionSeconds ?? 0.4;
  const minClipSec = Math.min(...clips.map((c) => c.seconds));
  const resolvedList = config.transitions.map((t) =>
    resolveTransition(t, options.libraryEffectsDir),
  );

  const calcDuration = (idx: number): number =>
    Math.max(1 / fps, Math.min(wantedSec * resolvedList[idx].durationMultiplier, minClipSec / 2));

  let transitionCursor = 0;
  let batchIndex = 0;

  const joinBatch = (items: ClipTiming[], isFinal: boolean): ClipTiming => {
    const outPath = path.join(options.workDir, `joined-${String(batchIndex++).padStart(3, "0")}.mp4`);
    const seamIndices = items.slice(1).map(() => transitionCursor++ % resolvedList.length);
    const seamDurations = seamIndices.map(calcDuration);

    const graph: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const pad =
        i < items.length - 1
          ? `,tpad=stop_mode=clone:stop_duration=${f3(seamDurations[i])}`
          : "";
      graph.push(`[${i}:v]fps=${fps},format=yuv444p,setsar=1,settb=AVTB${pad}[c${i}]`);
    }

    let prev = "c0";
    let offset = 0;
    for (let i = 1; i < items.length; i++) {
      offset += items[i - 1].seconds;
      const tr = resolvedList[seamIndices[i - 1]];
      const dur = seamDurations[i - 1];
      graph.push(
        `[${prev}][c${i}]xfade=${tr.xfadeParam}:duration=${f3(dur)}:offset=${f3(offset)}[x${i}]`,
      );
      prev = `x${i}`;
    }

    const total = items.reduce((sum, c) => sum + c.seconds, 0);
    const tailFilters: string[] = [];
    if (isFinal) {
      for (const fx of config.postFx ?? []) {
        const expr = SIMPLE_POST_FX_FILTERS[fx];
        if (expr) tailFilters.push(expr);
      }
      const fadeOutStart = Math.max(0, options.totalSeconds - 0.25);
      tailFilters.push("fade=t=in:d=0.25", `fade=t=out:st=${f3(fadeOutStart)}:d=0.25`);
    }
    graph.push(
      `[${prev}]${tailFilters.length > 0 ? `${tailFilters.join(",")},` : ""}format=yuv420p[v]`,
    );

    const scriptPath = path.join(options.workDir, `xfade-${batchIndex}.ffscript`);
    fs.writeFileSync(scriptPath, graph.join(";\n"), "utf8");

    runFfmpeg(
      [
        ...items.flatMap((c) => ["-i", path.resolve(c.file)]),
        getFfmpegFilterScriptFlag(),
        scriptPath,
        "-map",
        "[v]",
        "-an",
        "-c:v",
        "libx264",
        "-crf",
        String(isFinal ? crf : 12),
        "-preset",
        preset,
        "-t",
        f3(total),
        outPath,
      ],
      { label: isFinal ? "xfade-final" : "xfade-batch" },
    );

    return { file: outPath, seconds: total };
  };

  let layer = clips;
  while (layer.length > XFADE_BATCH_SIZE) {
    const next: ClipTiming[] = [];
    for (let i = 0; i < layer.length; i += XFADE_BATCH_SIZE) {
      const group = layer.slice(i, i + XFADE_BATCH_SIZE);
      next.push(group.length === 1 ? group[0] : joinBatch(group, false));
    }
    layer = next;
  }

  return joinBatch(layer, true).file;
}
