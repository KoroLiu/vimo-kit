import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CLAMP,
  YIELD_CARD_STYLE,
  contractEasing,
  contractFont,
  contractSpring,
  dropShadow,
  fontWeight,
  getSafeArea,
  radius,
  strokeWidth,
  useContract,
  useDrawSlots,
  type MotionShotProps,
} from "@vimo-kit/runtime/public";

const LEVEL_GAP = 22;
const SIBLING_STAGGER = 5;
const LEAD = 10;
const EDGE_DUR = 16;
const TYPE_EACH = 2;

export type TreeNode = { name: string; note?: string };
export type StructureTreeData = {
  prompt?: string;
  root: TreeNode;
  children: (TreeNode & { children?: TreeNode[] })[];
};

const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
};

type Point2D = { x: number; y: number };
type PlacedNode = TreeNode & {
  level: number;
  parent: number;
  order: number;
  x: number;
  y: number;
};

const LAYOUT = {
  "16:9": {
    mode: "top-down" as const,
    nodeW: 300,
    nodeH: 116,
    top: 300,
    levelH: 210,
    promptY: 150,
    promptW: 1100,
    nameSize: 36,
    noteSize: 24,
  },
  "9:16": {
    mode: "indented" as const,
    nodeW: 540,
    nodeH: 92,
    top: 420,
    levelH: 108,
    promptY: 250,
    promptW: 900,
    nameSize: 36,
    noteSize: 24,
  },
};

const visualUnits = (text: string): number => {
  let units = 0;
  for (const ch of text) {
    units += /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1.0 : 0.58;
  }
  return Math.max(1, units);
};

const samplePolyline = (pts: Point2D[], t: number): Point2D => {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  let rest = t * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (rest <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? Math.min(1, rest / seg[i]) : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * k,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * k,
      };
    }
    rest -= seg[i];
  }
  return pts[pts.length - 1];
};

const FALLBACK_ROOT: TreeNode = { name: "Root" };
const FALLBACK_CHILDREN: (TreeNode & { children?: TreeNode[] })[] = [
  { name: "Branch A", children: [{ name: "Leaf A1" }, { name: "Leaf A2" }] },
  { name: "Branch B", children: [{ name: "Leaf B1" }, { name: "Leaf B2" }] },
];

export const StructureTree: React.FC<MotionShotProps<StructureTreeData>> = ({
  data,
  palette,
  aspect,
  language,
  sentences,
}) => {
  const contract = useContract();
  const draw = useDrawSlots();
  const hasCardSlot = draw.has("card");
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();
  const k30 = fps / 30;
  const f = (n: number) => n * k30;

  const seg = (s: number, d: number, easing: (t: number) => number = EASE.snappy) =>
    interpolate(frame, [s, s + Math.max(1e-6, d)], [0, 1], {
      ...CLAMP,
      easing: contractEasing(contract, easing),
    });

  const layout = LAYOUT[aspect];
  const safe = getSafeArea(aspect);
  const font = contractFont(contract, palette, "body", language);
  const safeSentences = Array.isArray(sentences) ? sentences : [];

  const rootNode = data?.root?.name ? data.root : FALLBACK_ROOT;
  const rawChildren =
    Array.isArray(data?.children) && data.children.length > 0 ? data.children : FALLBACK_CHILDREN;
  const kids = rawChildren.slice(0, 3).map((k) => ({
    ...k,
    children: (Array.isArray(k.children) ? k.children : []).slice(0, 3),
  }));

  const nodes: PlacedNode[] = [{ ...rootNode, level: 0, parent: -1, order: 0, x: 0, y: 0 }];
  kids.forEach((k, i) =>
    nodes.push({ name: k.name, note: k.note, level: 1, parent: 0, order: i, x: 0, y: 0 }),
  );
  let grandOrder = 0;
  kids.forEach((k, i) =>
    k.children.forEach((g) =>
      nodes.push({ ...g, level: 2, parent: 1 + i, order: grandOrder++, x: 0, y: 0 }),
    ),
  );

  const rowHeight =
    layout.mode === "top-down"
      ? layout.levelH
      : Math.min(layout.levelH, (safe.y1 - 20 - layout.top) / Math.max(1, nodes.length));
  const nodeH = Math.min(layout.nodeH, rowHeight - 12);
  const textScale = nodeH / layout.nodeH;
  const showNote = nodeH >= 80;

  if (layout.mode === "top-down") {
    const leaves: number[] = [];
    kids.forEach((k, i) =>
      k.children.length
        ? k.children.forEach((_, j) => leaves.push(i * 10 + j))
        : leaves.push(i * 10 + 9),
    );
    const colW = Math.min(layout.nodeW + 40, (safe.x1 - safe.x0) / Math.max(1, leaves.length));
    const x0 = width / 2 - (colW * leaves.length) / 2 + colW / 2;
    let leafIdx = 0;
    kids.forEach((_, i) => {
      const child = nodes.find((n) => n.level === 1 && n.order === i)!;
      const grands = nodes.filter((n) => n.parent === 1 + i);
      if (grands.length) {
        grands.forEach((g) => {
          g.x = x0 + leafIdx++ * colW;
          g.y = layout.top + 2 * rowHeight;
        });
        child.x = (grands[0].x + grands[grands.length - 1].x) / 2;
      } else {
        child.x = x0 + leafIdx++ * colW;
      }
      child.y = layout.top + rowHeight;
    });
    nodes[0].x = width / 2;
    nodes[0].y = layout.top;
  } else {
    let row = 0;
    const place = (n: PlacedNode) => {
      n.x = (width - layout.nodeW - 180) / 2 + n.level * 90 + layout.nodeW / 2;
      n.y = layout.top + row++ * rowHeight;
    };
    place(nodes[0]);
    kids.forEach((_, i) => {
      place(nodes.find((n) => n.level === 1 && n.order === i)!);
      nodes.filter((n) => n.parent === 1 + i).forEach(place);
    });
  }

  const level2Count = nodes.filter((n) => n.level === 2).length;
  const nodeW =
    layout.mode === "top-down"
      ? Math.min(
          layout.nodeW,
          (safe.x1 - safe.x0) / Math.max(1, level2Count || kids.length) - 24,
        )
      : layout.nodeW;

  const promptText = data?.prompt?.trim() || undefined;
  const typedEnd = promptText ? f(8) + [...promptText].length * f(TYPE_EACH) : 0;
  const growStart = promptText
    ? Math.max(
        typedEnd + f(10),
        Math.min(
          safeSentences[1] ? safeSentences[1].start * fps : typedEnd + f(16),
          durationInFrames - f(90),
        ),
      )
    : Math.max(f(10), (safeSentences[0]?.start ?? 0.3) * fps + f(8));

  const revealFrame = (n: PlacedNode) =>
    growStart + n.level * f(LEVEL_GAP) + n.order * f(SIBLING_STAGGER);
  const lastReveal = Math.max(...nodes.map(revealFrame));
  const breatheP = seg(lastReveal + f(14), f(28), EASE.smooth);
  const breathe = 1 + 0.03 * Math.sin(breatheP * Math.PI);

  const edgePoints = (n: PlacedNode): Point2D[] => {
    const p = nodes[n.parent];
    if (layout.mode === "top-down") {
      const a = { x: p.x, y: p.y + nodeH / 2 };
      const b = { x: n.x, y: n.y - nodeH / 2 };
      const pts: Point2D[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const u = 1 - t;
        const my = (a.y + b.y) / 2;
        pts.push({
          x: u * u * u * a.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t * t * t * b.x,
          y: u * u * u * a.y + 3 * u * u * t * my + 3 * u * t * t * my + t * t * t * b.y,
        });
      }
      return pts;
    }
    const ax = p.x - layout.nodeW / 2 + 40;
    return [
      { x: ax, y: p.y + nodeH / 2 },
      { x: ax, y: n.y },
      { x: n.x - layout.nodeW / 2, y: n.y },
    ];
  };

  const typed = promptText
    ? [...promptText].slice(0, Math.max(0, Math.floor((frame - f(8)) / f(TYPE_EACH)))).join("")
    : "";
  const barIn = seg(0, f(10));
  const submitPulse = promptText ? seg(typedEnd + f(2), f(4)) * (1 - seg(typedEnd + f(6), f(8))) : 0;
  const cursorOpacity = Math.floor(frame / f(8)) % 2 === 0 && frame < growStart ? 1 : 0;

  return (
    <AbsoluteFill style={{ fontFamily: font }}>
      {promptText ? (
        <div
          style={{
            position: "absolute",
            left: (width - layout.promptW) / 2,
            top: layout.promptY,
            width: layout.promptW,
            height: 88,
            borderRadius: radius(contract, 44),
            border: `${Math.max(1.5, strokeWidth(contract, 2))}px solid ${
              frame >= typedEnd ? palette.accent : palette.muted
            }`,
            display: "flex",
            alignItems: "center",
            padding: "0 40px",
            boxSizing: "border-box",
            opacity: barIn,
            transform: `scale(${1 - 0.04 * submitPulse})`,
            boxShadow: dropShadow(contract, palette, { y: 8, blur: 24, opacity: 0.2 }),
          }}
        >
          <div
            style={{
              fontSize: 34,
              fontWeight: fontWeight(contract, 560),
              color: palette.ink,
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            {draw.caption({
              text: typed,
              fontSize: 34,
              color: palette.ink,
              palette,
              progress: 1,
              fallback: typed,
            })}
          </div>
          <div
            style={{
              width: Math.max(3, strokeWidth(contract, 3)),
              height: 40,
              marginLeft: 4,
              background: palette.accent,
              opacity: cursorOpacity,
              flex: "none",
            }}
          />
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `scale(${breathe})`,
          transformOrigin: `50% ${layout.top + rowHeight}px`,
        }}
      >
        <svg width={width} height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          {nodes.slice(1).map((n, i) => {
            const pts = edgePoints(n);
            const startAt = revealFrame(n) - f(LEAD);
            const t = seg(startAt, f(EDGE_DUR), Easing.out(Easing.cubic));
            if (t <= 0) return null;
            const head = samplePolyline(pts, t);
            return (
              <g key={i}>
                <path
                  d={"M " + pts.map((p) => `${p.x} ${p.y}`).join(" L ")}
                  pathLength={1}
                  fill="none"
                  stroke={palette.muted}
                  strokeWidth={Math.max(1.5, strokeWidth(contract, 3))}
                  strokeDasharray={`${t} 2`}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {t < 1
                  ? draw.point({
                      x: head.x,
                      y: head.y,
                      r: 8,
                      color: palette.accent,
                      palette,
                      progress: 1,
                      active: true,
                      seed: i + 1,
                      fallback: <circle cx={head.x} cy={head.y} r={8} fill={palette.accent} />,
                    })
                  : null}
              </g>
            );
          })}
        </svg>

        {nodes.map((n, i) => {
          const a = spring({
            frame: frame - revealFrame(n),
            fps,
            config: contractSpring(contract, { damping: 14, stiffness: 170 }),
          });
          if (a <= 0.001) return null;
          const isRoot = n.level === 0;
          const innerW = nodeW - 40;
          const fittedNameSize = Math.max(
            20,
            Math.min(layout.nameSize * textScale, (innerW / visualUnits(n.name)) * 0.96),
          );
          const fittedNoteSize = n.note
            ? Math.max(16, Math.min(layout.noteSize, (innerW / visualUnits(n.note)) * 0.96))
            : layout.noteSize;

          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: n.x - nodeW / 2,
                top: n.y - nodeH / 2,
                width: nodeW,
                height: nodeH,
                transform: `scale(${a})`,
                transformOrigin: layout.mode === "top-down" ? "50% 0%" : "0% 50%",
                opacity: Math.min(1, a * 1.5),
                borderRadius: radius(contract, 20),
                boxShadow: dropShadow(contract, palette, { y: 8, blur: 24, opacity: 0.22 }),
                display: "flex",
                flexDirection: "column",
                alignItems: layout.mode === "top-down" ? "center" : "flex-start",
                justifyContent: "center",
                padding: "0 20px",
                boxSizing: "border-box",
                ...(hasCardSlot ? YIELD_CARD_STYLE : {}),
              }}
            >
              {draw.card({
                width: nodeW,
                height: nodeH,
                palette,
                seed: i + 1,
                progress: a,
                fallback: (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: radius(contract, 20),
                      background: palette.surface,
                      border: `${strokeWidth(contract, isRoot ? 3 : 2)}px solid ${
                        isRoot ? palette.accent : palette.muted
                      }`,
                    }}
                  />
                ),
              })}
              <div
                style={{
                  position: "relative",
                  fontSize: fittedNameSize,
                  fontWeight: fontWeight(contract, isRoot ? 800 : 700),
                  color: isRoot ? palette.accent : palette.ink,
                  lineHeight: 1.15,
                  textAlign: layout.mode === "top-down" ? "center" : "left",
                  overflowWrap: "break-word",
                  wordBreak: "normal",
                }}
              >
                {draw.caption({
                  text: n.name,
                  fontSize: fittedNameSize,
                  color: isRoot ? palette.accent : palette.ink,
                  palette,
                  seed: i + 1,
                  progress: a,
                  fallback: n.name,
                })}
              </div>
              {n.note && showNote ? (
                <div
                  style={{
                    position: "relative",
                    marginTop: 4,
                    fontSize: fittedNoteSize,
                    fontWeight: fontWeight(contract, 500),
                    color: palette.muted,
                    lineHeight: 1.2,
                    textAlign: layout.mode === "top-down" ? "center" : "left",
                    overflowWrap: "break-word",
                    wordBreak: "normal",
                  }}
                >
                  {draw.caption({
                    text: n.note,
                    fontSize: fittedNoteSize,
                    color: palette.muted,
                    palette,
                    seed: i + 1,
                    progress: a,
                    fallback: n.note,
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export default StructureTree;
