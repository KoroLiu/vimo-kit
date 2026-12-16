import type React from "react";
import { useMemo } from "react";
import {
  AbsoluteFill,
  Composition,
  Folder,
  Freeze,
  HtmlInCanvas,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  type CalculateMetadataFunction,
} from "remotion";
import { Dust, Grain, Vignette } from "./atmosphere.js";
import { LibraryBindingsProvider, useLibraryBindings, type LibraryBindings } from "./bindings.js";
import { ContractProvider, resolveContract, steppedFrame } from "./contract.js";
import { DrawSlotsProvider, resolveDrawSlots } from "./draw-slots.js";
import { ensureFonts } from "./fonts.js";
import { GridOverlay, gridOverlayMetadata } from "./grid-overlay.js";
import { MEASURE_ROOT_ATTR, MeasureOverlay } from "./measure-overlay.js";
import { POST_FX_RECIPES } from "./post-fx.js";
import { loadCompiledShot } from "./sandbox-loader.js";
import {
  STAGE_ROOT_ATTR,
  detectCameraMove,
  extractStage,
  getSubjectBox,
  wrapWithStage,
} from "./stage.js";
import { AssetProvider } from "./subject-image.js";
import {
  SubtitleLayer,
  subtitleLayerMetadata,
  type SubtitleLayerProps,
} from "./subtitle-layer.js";
import {
  DEFAULT_PALETTE,
  DIMENSIONS,
  hexToRgb,
  type AspectRatio,
  type RuntimeShotSpec,
  type ShotSpec,
  type StyleContract,
} from "./types.js";

const MotionShotBody: React.FC<{ shot: ShotSpec }> = ({ shot }) => {
  const { motions } = useLibraryBindings();
  const entry = motions[shot.motionId ?? ""];
  if (!entry) {
    throw new Error(`Unregistered motion template: "${shot.motionId ?? ""}"`);
  }
  const MotionComponent = entry.component;
  return (
    <MotionComponent
      data={shot.data ?? {}}
      palette={shot.palette}
      seconds={shot.seconds}
      sentences={shot.sentences ?? []}
      aspect={shot.aspect}
      language={shot.language ?? "en"}
    />
  );
};

const CustomShotBody: React.FC<{ shot: RuntimeShotSpec; contract: StyleContract }> = ({
  shot,
  contract,
}) => {
  const { sandboxModules } = useLibraryBindings();
  if (!shot.compiled) {
    throw new Error("Custom shot is missing compiled JavaScript (compile via @vimo-kit/engine first).");
  }
  const Component = useMemo(
    () => loadCompiledShot(shot.compiled as string, sandboxModules),
    [shot.compiled, sandboxModules],
  );
  const { width, height } = DIMENSIONS[shot.aspect];
  const assetContext = useMemo(
    () => ({ assets: shot.assets ?? {}, meta: shot.assetsMeta ?? {} }),
    [shot.assets, shot.assetsMeta],
  );
  return (
    <AssetProvider value={assetContext}>
      <Component
        palette={shot.palette}
        contract={contract}
        seconds={shot.seconds}
        fps={shot.fps}
        sentences={shot.sentences ?? []}
        aspect={shot.aspect}
        language={shot.language ?? "en"}
        width={width}
        height={height}
        assets={assetContext.assets}
        assetsMeta={assetContext.meta}
      />
    </AssetProvider>
  );
};

export const Shot: React.FC<RuntimeShotSpec> = (raw) => {
  const bindings = useLibraryBindings();
  const shot: RuntimeShotSpec = {
    ...raw,
    palette: raw.palette ?? DEFAULT_PALETTE,
    language: raw.language ?? "en",
  };

  const styleEntry = shot.styleId ? bindings.styles[shot.styleId] : undefined;
  const mergedContractPatch = useMemo(() => {
    const base = styleEntry?.manifest.contract;
    const override = raw.contract;
    if (!base) return override;
    if (!override) return base;
    return {
      ...base,
      ...override,
      typography: {
        ...base.typography,
        ...override.typography,
        fonts: { ...base.typography?.fonts, ...override.typography?.fonts },
      },
      shape: { ...base.shape, ...override.shape },
      atmosphere: { ...base.atmosphere, ...override.atmosphere },
      motion: { ...base.motion, ...override.motion },
    };
  }, [styleEntry, raw.contract]);

  const contract = useMemo(
    () => resolveContract(mergedContractPatch, shot.palette),
    [mergedContractPatch, shot.palette],
  );
  const drawSlots = useMemo(
    () => resolveDrawSlots(styleEntry?.drawSlots),
    [styleEntry],
  );

  ensureFonts(shot.palette.font, {
    styleId: shot.styleId,
    code: shot.code,
    language: shot.language,
  });
  for (const fontKey of Object.values(contract.typography.fonts)) {
    if (fontKey) ensureFonts(fontKey, { language: shot.language });
  }

  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const fadeFrames = Math.min(Math.round(fps * 0.25), Math.max(1, Math.floor(durationInFrames / 3)));
  const opacity = raw.useTransition
    ? 1
    : interpolate(
        frame,
        [0, fadeFrames, durationInFrames - fadeFrames, durationInFrames],
        [0, 1, 1, 0],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
      );

  const showAtmosphere = shot.atmosphere ?? shot.source === "motion";
  const { width, height } = DIMENSIONS[shot.aspect];
  const body =
    shot.source === "code" ? (
      <CustomShotBody shot={shot} contract={contract} />
    ) : (
      <MotionShotBody shot={shot} />
    );

  const stage = styleEntry?.stage ?? extractStage(styleEntry?.module);
  const stageActive = Boolean(stage) && raw.useStage !== false;
  const subjectFade = stageActive ? undefined : { opacity };

  const subject = (
    <AbsoluteFill style={subjectFade} {...{ [MEASURE_ROOT_ATTR]: "" }}>
      {contract.motion.feel === "stepped12" ? (
        <Freeze frame={steppedFrame(frame, fps)}>{body}</Freeze>
      ) : (
        body
      )}
    </AbsoluteFill>
  );

  const motionEntry = shot.motionId ? bindings.motions[shot.motionId] : undefined;
  const coverage: "subject" | "fullscreen" =
    shot.source === "code" ? "subject" : (motionEntry?.manifest.coverage ?? "fullscreen");

  const staged = wrapWithStage({
    stage,
    disabled: raw.useStage === false,
    backdrop: () => {
      const node =
        shot.source === "motion"
          ? drawSlots.backdrop({ width, height, palette: shot.palette })
          : null;
      return node ? <AbsoluteFill style={{ opacity }}>{node}</AbsoluteFill> : null;
    },
    subject,
    stageProps: {
      width,
      height,
      aspect: shot.aspect,
      palette: shot.palette,
      subjectBox: getSubjectBox(shot.aspect),
      hasCameraMove: detectCameraMove(shot),
      coverage,
    },
  });

  const scene = (
    <AbsoluteFill style={{ background: shot.palette.bg }}>
      {stageActive ? (
        <AbsoluteFill style={{ opacity }} {...{ [STAGE_ROOT_ATTR]: "" }}>
          {staged}
        </AbsoluteFill>
      ) : (
        staged
      )}
      {showAtmosphere && contract.atmosphere.dust ? (
        <Dust color={hexToRgb(shot.palette.accent)} count={50} />
      ) : null}
      {showAtmosphere && contract.atmosphere.vignette ? <Vignette strength={0.6} /> : null}
      {showAtmosphere && contract.atmosphere.grain ? <Grain /> : null}
      {raw.measureMode ? <MeasureOverlay mode={raw.measureMode} aspect={shot.aspect} /> : null}
    </AbsoluteFill>
  );

  const postFxBuilder = raw.postFx ? POST_FX_RECIPES[raw.postFx] : undefined;
  if (raw.postFx && !postFxBuilder) {
    throw new Error(`Unknown post-fx recipe: "${raw.postFx}"`);
  }

  return (
    <ContractProvider value={contract}>
      <DrawSlotsProvider value={drawSlots}>
        {postFxBuilder ? (
          <HtmlInCanvas width={width} height={height} effects={postFxBuilder(shot.palette)}>
            {scene}
          </HtmlInCanvas>
        ) : (
          scene
        )}
      </DrawSlotsProvider>
    </ContractProvider>
  );
};

export const shotMetadata: CalculateMetadataFunction<RuntimeShotSpec> = ({ props }) => {
  const { width, height } = DIMENSIONS[props.aspect];
  const durationInFrames =
    props.durationFrames ?? Math.max(1, Math.round(props.seconds * props.fps));
  return { durationInFrames, fps: props.fps, width, height };
};

export interface VimoRootProps {
  bindings: LibraryBindings;
}

const DEFAULT_SHOT_SPEC: RuntimeShotSpec = {
  seconds: 4,
  fps: 30,
  aspect: "16:9",
  language: "en",
  palette: DEFAULT_PALETTE,
  source: "code",
  compiled:
    'const React = require("react"); exports.default = function EmptyShot() { return React.createElement("div", { style: { color: "#F2EDE4", fontSize: 64, padding: 120 } }, "vimo-kit"); };',
  sentences: [],
};

const DEFAULT_SUBTITLE_PROPS: SubtitleLayerProps = {
  fps: 30,
  aspect: "16:9",
  seconds: 4,
  language: "en",
  palette: DEFAULT_PALETTE,
  lines: [{ text: "Welcome to vimo-kit.", start: 0.2, end: 2.5, highlight: ["vimo-kit"] }],
};

/**
 * Top-level Remotion Root component that registers core compositions (`Shot`, `SubtitleLayer`, `GridOverlay`)
 * and automatic preview compositions for all discovered motions.
 */
export const VimoRoot: React.FC<VimoRootProps> = ({ bindings }) => {
  const BoundShot: React.FC<RuntimeShotSpec> = (props) => (
    <LibraryBindingsProvider value={bindings}>
      <Shot {...props} />
    </LibraryBindingsProvider>
  );

  const motionIds = Object.keys(bindings.motions).sort();

  return (
    <>
      <Folder name="Core">
        <Composition
          id="Shot"
          component={BoundShot}
          calculateMetadata={shotMetadata}
          defaultProps={DEFAULT_SHOT_SPEC}
        />
        <Composition
          id="SubtitleLayer"
          component={SubtitleLayer}
          calculateMetadata={subtitleLayerMetadata}
          defaultProps={DEFAULT_SUBTITLE_PROPS}
        />
        <Composition
          id="GridOverlay"
          component={GridOverlay}
          calculateMetadata={gridOverlayMetadata}
          defaultProps={{ aspect: "16:9" as AspectRatio }}
        />
      </Folder>
      {motionIds.length > 0 ? (
        <Folder name="Motions">
          {motionIds.flatMap((motionId) => {
            const entry = bindings.motions[motionId];
            const ex = entry.manifest.example;
            return (["16:9", "9:16"] as AspectRatio[]).map((aspect) => {
              const sample: ShotSpec = {
                seconds: ex?.seconds ?? 4,
                fps: 30,
                aspect,
                language: "en",
                palette: DEFAULT_PALETTE,
                source: "motion",
                motionId,
                data: ex?.data ?? {},
                sentences: ex?.sentences ?? [],
              };
              const suffix = aspect === "16:9" ? "landscape" : "portrait";
              return (
                <Composition
                  key={`${motionId}-${suffix}`}
                  id={`Motion-${motionId}-${suffix}`}
                  component={BoundShot}
                  calculateMetadata={shotMetadata}
                  defaultProps={sample}
                />
              );
            });
          })}
        </Folder>
      ) : null}
    </>
  );
};
