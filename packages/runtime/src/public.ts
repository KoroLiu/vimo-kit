/**
 * @vimo-kit/runtime/public
 *
 * Frozen public runtime contract imported by `@vimo-kit/library` (styles, motions, primitives, parts, effects)
 * and exposed to custom TSX shots via the sandbox module allowlist.
 *
 * Hard boundary: ZERO Node.js APIs and ZERO imports from `@vimo-kit/library`.
 */

export {
  DEFAULT_PALETTE,
  DIMENSIONS,
  FONT_STACKS,
  FONT_STACKS_ZH,
  PORTRAIT_SUBTITLE_BOTTOM,
  getFontFamily,
  getSafeArea,
  hexToRgb,
  type AspectRatio,
  type AssetMeta,
  type CustomShotProps,
  type FontKey,
  type Language,
  type MotionManifest,
  type MotionShotProps,
  type Palette,
  type PostFxRecipe,
  type RoleColors,
  type SafeArea,
  type SentenceCue,
  type ShapeLayer,
  type ShapeRole,
  type ShotSpec,
  type StyleContract,
  type StyleContractPatch,
  type StyleManifest,
  type VectorShape,
} from "./types.js";

export {
  ContractProvider,
  DEFAULT_CONTRACT,
  blurPx,
  cardStyle,
  contractEasing,
  contractFont,
  contractSpring,
  dropShadow,
  fontWeight,
  glowShadow,
  glowStrength,
  joinShadows,
  overrideCardStyle,
  radius,
  resolveContract,
  steppedFrame,
  strokeWidth,
  useContract,
  type ShadowSpec,
  type TypographyRole,
} from "./contract.js";

export {
  DRAW_SLOT_NAMES,
  DrawSlotsProvider,
  YIELD_CARD_STYLE,
  resolveDrawSlots,
  useDrawSlots,
  type AxisSlotProps,
  type BackdropSlotProps,
  type CaptionSlotProps,
  type CardSlotProps,
  type DrawSlotBaseProps,
  type DrawSlotMap,
  type DrawSlotName,
  type DrawSlots,
  type EmphasisSlotProps,
  type GraphicSlotProps,
  type HeadlineSlotProps,
  type PointSlotProps,
  type StyleDrawSlots,
} from "./draw-slots.js";

export {
  STAGE_DECOR_ATTR,
  STAGE_ROOT_ATTR,
  detectCameraMove,
  extractStage,
  getSubjectBox,
  wrapWithStage,
  type StageProps,
  type StyleStage,
} from "./stage.js";

export {
  CLAMP,
  Canvas2D,
  crackPrefix,
  fbmNoise,
  generateCracks,
  mixHex,
  phaseProgress,
  polylinePath,
  sampleCurveAt,
  seededRandom,
  smoothCurve,
  tintTowardWhite,
  useTimeSeconds,
  valueNoise,
  withAlpha,
  type Canvas2DProps,
  type CrackLine,
  type CrackOptions,
} from "./brush.js";

export {
  AssetProvider,
  SubjectImage,
  isSafeAssetUrl,
  useAssets,
  type AssetContextValue,
  type SubjectImageProps,
} from "./subject-image.js";

export {
  Dust,
  Grain,
  SubtitleShade,
  Vignette,
  type DustProps,
  type GrainProps,
  type VignetteProps,
} from "./atmosphere.js";

export { ensureFonts, type EnsureFontsOptions } from "./fonts.js";

export {
  Subtitle,
  markSubtitleHighlight,
  type SubtitleProps,
} from "./subtitle-layer.js";
