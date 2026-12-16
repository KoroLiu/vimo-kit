import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export interface ParallaxImageProps {
  src: string;
  /** Start and end scale factors (logarithmically interpolated for constant perceived speed). */
  scale?: [number, number];
  /** Start and end horizontal translation in canvas width percentage. */
  x?: [number, number];
  /** Start and end vertical translation in canvas height percentage. */
  y?: [number, number];
  /** Frame window [startFrame, endFrame]; defaults to the full sequence duration. */
  frames?: [number, number];
  opacity?: number;
  blur?: number;
}

/** Ken Burns slow pan/zoom image layer; stack multiple layers at different speeds for depth. */
export const ParallaxImage: React.FC<ParallaxImageProps> = ({
  src,
  scale = [1.05, 1.18],
  x = [0, 0],
  y = [0, 0],
  frames,
  opacity = 1,
  blur = 0,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const [f0, f1] = frames ?? [0, durationInFrames];
  const p = interpolate(frame, [f0, f1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.sin),
  });
  const s = Math.exp(Math.log(scale[0]) + (Math.log(scale[1]) - Math.log(scale[0])) * p);
  const tx = x[0] + (x[1] - x[0]) * p;
  const ty = y[0] + (y[1] - y[0]) * p;

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <Img
        src={src}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `translate(${tx}%, ${ty}%) scale(${s})`,
          filter: blur ? `blur(${blur}px)` : undefined,
        }}
      />
    </AbsoluteFill>
  );
};
