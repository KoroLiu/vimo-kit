// Style-agnostic vector & cutout parts (`vimo-kit/parts`).
export { Graphic, type GraphicProps } from "./Graphic";
export {
  DefaultGraphic,
  ShapePath,
  ShapeSvg,
  defaultRoleColors,
  sampleGrid,
  scalePath,
  type ShapePathProps,
  type ShapeSvgProps,
} from "./RenderShape";
export { EXPRESSIONS, HAIR_STYLES, HEAD_BOX, avatarShape } from "./Avatar";
export {
  BODY_TYPES,
  BODY_TYPE_MAP,
  Character,
  HAND_SHAPES,
  OUTFITS,
  OUTFIT_MAP,
  POSES,
  POSE_MAP,
  SKIN_TONES,
  characterShape,
  type BodyType,
  type CharacterPose,
  type CharacterProps,
  type CharacterShapeOptions,
  type HandShape,
  type OutfitColorScheme,
} from "./Character";
export {
  POSED_PRESETS,
  PosedCharacter,
  posedCharacterShape,
  type PosedCharacterProps,
  type PosedCharacterShapeOptions,
} from "./PosedCharacter";
export {
  Silhouette,
  StickerCutout,
  clippedLetter,
  collageBitmap,
  paperScrap,
  silhouetteSvg,
  type SilhouetteProps,
  type StickerCutoutName,
  type StickerCutoutProps,
} from "./CutoutBitmap";
export { HAND_ICONS, PROP_ICONS, type TablerIconShape } from "./data/tabler";
export {
  Arrow,
  arrowShape,
  type ArrowPoint,
  type ArrowProps,
  type ArrowShapeOptions,
} from "./Arrow";
export { CrowdRow, type CrowdRowProps } from "./CrowdRow";
export { TearCalendar, type TearCalendarProps } from "./TearCalendar";
export { GaugePart, gaugeShape, type GaugePartProps } from "./GaugePart";
export {
  WaveformPart,
  waveformShape,
  type WaveformPartProps,
  type WaveformShapeOptions,
} from "./WaveformPart";
export type { RoleColors, ShapeLayer, ShapeRole, VectorShape } from "./types";
