import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_PALETTE,
  ProjectSpecSchema,
  type AspectRatio,
  type Language,
  type ProjectSpec,
} from "@vimo-kit/schema";
import { assertPathWithinRoot } from "./media/path-guard.js";

export * from "./ffmpeg/index.js";
export * from "./audio/index.js";
export * from "./assemble/index.js";
export * from "./media/index.js";
export * from "./providers/index.js";
export * from "./catalog/index.js";
export * from "./fonts/index.js";

export interface InitProjectOptions {
  projectDir: string;
  title?: string;
  language?: Language;
  aspect?: AspectRatio;
  styleId?: string;
  fps?: number;
  force?: boolean;
}

export interface InitProjectResult {
  projectDir: string;
  projectFile: string;
  createdDirs: string[];
  project: ProjectSpec;
}

/**
 * Initializes a ready-to-render zero-API-key vimo-kit project workspace.
 */
export function initProject(options: InitProjectOptions): InitProjectResult {
  const projectDir = path.resolve(options.projectDir);
  const projectFile = path.join(projectDir, "project.json");
  if (fs.existsSync(projectFile) && !options.force) {
    throw new Error(`project.json already exists at ${projectFile} (pass force=true to overwrite)`);
  }

  const subdirs = ["shots", "assets", "audio", "out"];
  const createdDirs: string[] = [];
  fs.mkdirSync(projectDir, { recursive: true });
  for (const dir of subdirs) {
    const full = path.join(projectDir, dir);
    fs.mkdirSync(full, { recursive: true });
    createdDirs.push(full);
  }

  const language: Language = options.language ?? "en";
  const aspect: AspectRatio = options.aspect ?? "16:9";
  const fps = options.fps ?? 30;
  const styleId = options.styleId ?? "scheme-palette";
  const title = options.title ?? "Untitled Vimo Video";

  const project = ProjectSpecSchema.parse({
    title,
    language,
    aspect,
    fps,
    defaultStyleId: styleId,
    palette: DEFAULT_PALETTE,
    aigcMetadata: {
      enabled: true,
      language,
      comment: "AIGC: Generated with AI (vimo-kit)",
    },
    ttsProvider: {
      provider: "silent",
    },
    imageProvider: {
      provider: "import",
      assetsDir: "assets",
    },
    shots: [
      {
        id: "S01",
        seconds: 4,
        fps,
        aspect,
        language,
        styleId,
        palette: DEFAULT_PALETTE,
        source: "motion",
        motionId: "title-card",
        data: {
          title,
          subtitle: "Programmatic video built with vimo-kit",
        },
        sentences: [
          {
            text: "Programmatic video built with vimo-kit.",
            start: 0.35,
            end: 3.4,
            highlight: ["vimo-kit"],
          },
        ],
      },
    ],
  });

  fs.writeFileSync(projectFile, `${JSON.stringify(project, null, 2)}\n`, "utf8");

  return {
    projectDir,
    projectFile,
    createdDirs,
    project,
  };
}

export interface ProjectStatusReport {
  projectDir: string;
  hasProjectJson: boolean;
  title?: string;
  language?: Language;
  aspect?: AspectRatio;
  fps?: number;
  shotCount: number;
  hasTimeline: boolean;
  audioFiles: string[];
  assetFiles: string[];
  renderedClips: string[];
  assembledVideos: string[];
}

export function getProjectStatus(projectDirInput: string): ProjectStatusReport {
  const projectDir = path.resolve(projectDirInput);
  const projectFile = path.join(projectDir, "project.json");
  const hasProjectJson = fs.existsSync(projectFile);

  let title: string | undefined;
  let language: Language | undefined;
  let aspect: AspectRatio | undefined;
  let fps: number | undefined;
  let shotCount = 0;

  if (hasProjectJson) {
    const raw = JSON.parse(fs.readFileSync(projectFile, "utf8")) as unknown;
    const parsed = ProjectSpecSchema.parse(raw);
    title = parsed.title;
    language = parsed.language;
    aspect = parsed.aspect;
    fps = parsed.fps;
    shotCount = parsed.shots.length;
  }

  const listDirSafe = (sub: string, extFilter?: RegExp): string[] => {
    const full = assertPathWithinRoot(path.join(projectDir, sub), projectDir, sub);
    if (!fs.existsSync(full)) return [];
    return fs
      .readdirSync(full)
      .filter((name) => !extFilter || extFilter.test(name))
      .sort()
      .map((name) => `${sub}/${name}`);
  };

  return {
    projectDir,
    hasProjectJson,
    title,
    language,
    aspect,
    fps,
    shotCount,
    hasTimeline: fs.existsSync(path.join(projectDir, "timeline.json")),
    audioFiles: listDirSafe("audio", /\.(wav|mp3|m4a|ogg)$/i),
    assetFiles: listDirSafe("assets", /\.(png|webp|jpg|jpeg)$/i),
    renderedClips: listDirSafe("out", /^S\d+.*\.mp4$/i),
    assembledVideos: listDirSafe("out", /\.mp4$/i),
  };
}
