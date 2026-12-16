import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { DEFAULT_PALETTE, GateReportSchema, ShotSpecSchema } from "@vimo-kit/schema";
import {
  clearCompiledShotCache,
  createSafeRemotion,
  loadCompiledShot,
  markSubtitleHighlight,
} from "@vimo-kit/runtime";
import {
  boxToGridCell,
  buildContactSheet,
  buildExactPortCsp,
  buildGateReport,
  checkShot,
  cleanStaleGateArtifacts,
  compileShotTsx,
  computeBundleHash,
  countBilingualText,
  decodePng,
  encodeRgbaPng,
  evaluateCoarseSnapshots,
  evaluateFineSnapshots,
  getBundleCacheDir,
  isAllowedBrowserRequestUrl,
  measureImageContrast,
  mergeDefects,
  readGrayBuffer,
  resolveFfmpegPath,
  resolveSafeProjectPath,
  resolveWorkspaceRoot,
  runGate,
  stageShotAssets,
  startScopedBundleServer,
  stripUntrustedCompiled,
  validateShotCode,
} from "../dist/render-api.js";

const VALID_SHOT_CODE = `
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { seededRandom, type CustomShotProps } from "vimo-kit/runtime";

export default function SampleShot({ palette, width, height }: CustomShotProps) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 15], [0, 1], { extrapolateRight: "clamp" });
  const jitter = seededRandom("sample") * 4;
  return (
    <AbsoluteFill style={{ background: palette.bg, color: palette.ink, width, height }}>
      <div style={{ opacity, fontSize: 64, transform: \`translateY(\${jitter}px)\` }}>
        Hello vimo-kit
      </div>
    </AbsoluteFill>
  );
}
`;

const MINIMAL_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("Sandbox static blacklist & compiler", () => {
  const badSnippets = [
    ["fetch", `export default function S() { fetch("/api"); return null; }`],
    ["eval", `export default function S() { eval("1+1"); return null; }`],
    ["Function constructor", `export default function S() { new Function("return 1")(); return null; }`],
    ["Date.now()", `export default function S() { const t = Date.now(); return <div>{t}</div>; }`],
    ["new Date()", `export default function S() { const d = new Date(); return <div>{String(d)}</div>; }`],
    ["performance.now()", `export default function S() { const t = performance.now(); return <div>{t}</div>; }`],
    ["requestAnimationFrame", `export default function S() { requestAnimationFrame(() => {}); return null; }`],
    ["setTimeout", `export default function S() { setTimeout(() => {}, 10); return null; }`],
    ["setInterval", `export default function S() { setInterval(() => {}, 10); return null; }`],
    ["window", `export default function S() { return <div>{window.innerWidth}</div>; }`],
    ["document", `export default function S() { return <div>{document.title}</div>; }`],
    ["globalThis", `export default function S() { return <div>{String(globalThis)}</div>; }`],
    ["process", `export default function S() { return <div>{process.env.HOME}</div>; }`],
    ["localStorage", `export default function S() { return <div>{localStorage.getItem("k")}</div>; }`],
    ["sessionStorage", `export default function S() { return <div>{sessionStorage.getItem("k")}</div>; }`],
    ["indexedDB", `export default function S() { return <div>{String(indexedDB)}</div>; }`],
    ["cookie", `export default function S() { const c = cookie; return <div>{c}</div>; }`],
    ["XMLHttpRequest", `export default function S() { new XMLHttpRequest(); return null; }`],
    ["WebSocket", `export default function S() { new WebSocket("ws://127.0.0.1"); return null; }`],
    ["Worker", `export default function S() { new Worker("w.js"); return null; }`],
    ["importScripts", `export default function S() { importScripts("a.js"); return null; }`],
    ["Math.random", `export default function S() { return <div>{Math.random()}</div>; }`],
    ['require("fs")', `const fs = require("fs"); export default function S() { return <div>{String(fs)}</div>; }`],
    ['import("node:fs")', `export default function S() { import("node:fs"); return null; }`],
    ["external https URL", `export default function S() { return <img src="https://example.com/a.png" />; }`],
    ["protocol-relative URL", `export default function S() { return <img src="//evil.example/a.png" />; }`],
    ["plain location assignment", `export default function S() { location = "/other"; return null; }`],
    ["location property read", `export default function S() { return <div>{location.pathname}</div>; }`],
    ["top frame access", `export default function S() { return <div>{String(top.name)}</div>; }`],
    ["parent frame access", `export default function S() { parent.postMessage("x", "*"); return null; }`],
    ["frames access", `export default function S() { return <div>{String(frames[0])}</div>; }`],
    ["bare open()", `export default function S() { open("/secret"); return null; }`],
    ["RTCPeerConnection", `export default function S() { new RTCPeerConnection(); return null; }`],
    ["webkitRTCPeerConnection", `export default function S() { new webkitRTCPeerConnection(); return null; }`],
    ["mozRTCPeerConnection", `export default function S() { new mozRTCPeerConnection(); return null; }`],
    ["RTCDataChannel", `export default function S() { return <div>{String(RTCDataChannel)}</div>; }`],
    ["navigator.sendBeacon", `export default function S() { navigator.sendBeacon("/leak"); return null; }`],
    ["BroadcastChannel", `export default function S() { new BroadcastChannel("c"); return null; }`],
  ];

  for (const [label, code] of badSnippets) {
    it(`rejects bad shot using ${label}`, () => {
      const val = validateShotCode(code);
      assert.equal(val.ok, false, `validateShotCode should reject ${label}`);
      assert.ok(val.problems.length > 0, `expected problems for ${label}`);

      const checked = checkShot({ code, runTypecheck: false });
      assert.equal(checked.ok, false, `checkShot should reject ${label}`);
      assert.equal(checked.compiled, null, `compiled should be null for ${label}`);
    });
  }

  it("rejects non-whitelisted ES imports in compileShotTsx", () => {
    const code = `
      import fs from "node:fs";
      export default function S() { return <div>{String(Boolean(fs))}</div>; }
    `;
    const res = compileShotTsx(code);
    assert.equal(res.ok, false);
    assert.ok(res.problems.some((p) => p.includes("node:fs")));
  });

  it("passes valid custom TSX shot through checkShot including real tsc --noEmit", () => {
    const res = checkShot({ code: VALID_SHOT_CODE, runTypecheck: true });
    assert.equal(res.ok, true, `Expected valid shot to pass checkShot, got: ${res.problems.join(" | ")}`);
    assert.ok(res.compiled && res.compiled.includes("exports.default"));
    assert.equal(res.typeErrors.length, 0);
  });

  it("catches TypeScript type errors via real tsc --noEmit", () => {
    const badTypes = `
      import React from "react";
      import { type CustomShotProps } from "vimo-kit/runtime";
      export default function BadTypeShot({ width }: CustomShotProps) {
        const wrong: number = "not-a-number";
        return <div>{width}{wrong}</div>;
      }
    `;
    const res = checkShot({ code: badTypes, runTypecheck: true });
    assert.equal(res.ok, false, "Expected checkShot to reject type error");
    assert.ok(res.typeErrors.length > 0, `Expected typeErrors, got problems: ${res.problems.join(" | ")}`);
  });
});

describe("Bilingual text metrics & word-boundary subtitle highlighting", () => {
  it("counts English words without stripping spaces", () => {
    const m = countBilingualText("Start your art project in 2026, it's fast.");
    assert.equal(m.cjkChars, 0);
    assert.equal(m.latinWords, 8);
    assert.equal(m.totalUnits, 8);
    assert.ok(m.readingSeconds > 4.0);
  });

  it("counts CJK characters individually", () => {
    const m = countBilingualText("今天发布了全新的视频渲染引擎");
    assert.equal(m.cjkChars, 14);
    assert.equal(m.latinWords, 0);
    assert.equal(m.totalUnits, 14);
  });

  it("counts mixed CJK and Latin text accurately", () => {
    const m = countBilingualText("使用 vimo-kit 2.0 渲染高清视频");
    assert.equal(m.cjkChars, 8);
    assert.equal(m.latinWords, 3); // "vimo-kit", "2", "0"
    assert.equal(m.totalUnits, 11);
  });

  it('enforces word-boundary subtitle highlight ("art" does NOT match "start")', () => {
    assert.equal(
      markSubtitleHighlight("Start the smart chart", ["art"], "en"),
      "Start the smart chart",
    );
    assert.equal(
      markSubtitleHighlight("Start your art project", ["art"], "en"),
      "Start your {art} project",
    );
    assert.equal(
      markSubtitleHighlight("Avoid silent failure", ["!failure"], "en"),
      "Avoid silent {!failure}",
    );
  });

  it("supports direct CJK subtitle highlighting", () => {
    assert.equal(
      markSubtitleHighlight("确定性渲染引擎已上线", ["渲染引擎"], "zh"),
      "确定性{渲染引擎}已上线",
    );
  });
});

describe("Exact-port CSP, scoped bundle server, and safe asset staging", () => {
  it("builds strict CSP with exact port and zero wildcards", () => {
    const csp = buildExactPortCsp(45123, ["bundle.js", "chunk.123.js"]);
    assert.equal(csp.includes("*"), false, `CSP must not contain wildcards: ${csp}`);
    assert.equal(csp.includes("localhost"), false, `CSP should lock to 127.0.0.1: ${csp}`);
    assert.ok(csp.includes("http://127.0.0.1:45123/bundle.js"));
    assert.ok(csp.includes("http://127.0.0.1:45123/chunk.123.js"));
    assert.ok(csp.includes("img-src http://127.0.0.1:45123/public/ data: blob:"));
    assert.ok(csp.includes("frame-src 'none'"));
  });

  it("serves exact-port CSP headers, blocks /proxy and traversal", async () => {
    const fakeBundle = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-bundle-test-"));
    try {
      fs.writeFileSync(
        path.join(fakeBundle, "index.html"),
        "<!doctype html><html><head><title>Test</title></head><body>ok</body></html>",
        "utf8",
      );
      fs.writeFileSync(path.join(fakeBundle, "bundle.js"), "console.log('ok');", "utf8");

      const server = await startScopedBundleServer({
        bundleDir: fakeBundle,
        scripts: ["bundle.js"],
      });
      try {
        assert.equal(server.csp.includes("*"), false);
        assert.ok(server.csp.includes(`http://127.0.0.1:${server.port}/bundle.js`));

        const res = await fetch(`${server.url}/`);
        assert.equal(res.status, 200);
        const headerCsp = res.headers.get("content-security-policy") ?? "";
        assert.equal(headerCsp.includes("*"), false);
        assert.ok(headerCsp.includes(`http://127.0.0.1:${server.port}/public/`));

        const body = await res.text();
        assert.ok(body.includes(`<meta http-equiv="Content-Security-Policy" content="${server.csp}"`));

        const proxyRes = await fetch(`${server.url}/proxy?src=http://169.254.169.254/`);
        assert.equal(proxyRes.status, 404);

        const travRes = await fetch(`${server.url}/..%2Fpackage.json`);
        assert.equal(travRes.status, 404);

        const fontManifestRes = await fetch(`${server.url}/public/fonts/manifest.json`);
        assert.equal(fontManifestRes.status, 200);
        const fontManifest = await fontManifestRes.json();
        assert.deepEqual(fontManifest, { files: [] });
      } finally {
        await server.close();
      }
    } finally {
      fs.rmSync(fakeBundle, { recursive: true, force: true });
    }
  });

  it("stages safe project assets and rejects path traversal", async () => {
    const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-proj-test-"));
    try {
      const assetsSub = path.join(projectDir, "assets");
      fs.mkdirSync(assetsSub, { recursive: true });
      const pngPath = path.join(assetsSub, "hero.png");
      fs.writeFileSync(pngPath, Buffer.from(MINIMAL_PNG_BASE64, "base64"));

      const resolved = resolveSafeProjectPath(projectDir, "assets/hero.png");
      assert.equal(fs.realpathSync(resolved), fs.realpathSync(pngPath));

      assert.throws(() => resolveSafeProjectPath(projectDir, "../secret.png"), /traversal|forbidden/i);
      assert.throws(() => resolveSafeProjectPath(projectDir, path.resolve(pngPath)), /Absolute paths/i);

      const staged = stageShotAssets(
        {
          hero: "assets/hero.png",
          inline: `data:image/png;base64,${MINIMAL_PNG_BASE64}`,
        },
        { projectRoot: projectDir },
      );
      try {
        assert.equal(staged.count, 2);
        const mapped = staged.rewriteAssetsForPort(41234);
        assert.match(
          mapped.hero,
          /^http:\/\/127\.0\.0\.1:41234\/public\/__shot_assets__\/[0-9a-f]{24}\/0\.png$/,
        );
        assert.match(
          mapped.inline,
          /^http:\/\/127\.0\.0\.1:41234\/public\/__shot_assets__\/[0-9a-f]{24}\/1\.png$/,
        );
      } finally {
        await staged.cleanup();
      }
    } finally {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
  });
});

describe("Bundle cache & ffmpeg discovery", () => {
  it("stores bundle cache in user cache dir (never inside package directory)", () => {
    const workspaceRoot = resolveWorkspaceRoot();
    const defaultCache = getBundleCacheDir({});
    const rel = path.relative(workspaceRoot, defaultCache);
    assert.ok(
      rel.startsWith("..") || path.isAbsolute(rel),
      `Bundle cache dir must not live inside workspace: ${defaultCache}`,
    );

    const overrideDir = path.join(os.tmpdir(), "vimo-custom-cache-test");
    assert.equal(getBundleCacheDir({ VIMO_CACHE_DIR: overrideDir }), path.join(overrideDir, "bundles"));
  });

  it("computes deterministic content hash over runtime/library/schema", () => {
    const h1 = computeBundleHash();
    const h2 = computeBundleHash();
    assert.equal(h1, h2);
    assert.match(h1, /^[0-9a-f]{16}$/);
  });

  it("auto-discovers ffmpeg from PATH or @remotion/compositor-*", () => {
    const ffmpeg = resolveFfmpegPath();
    assert.ok(typeof ffmpeg === "string" && ffmpeg.length > 0);
  });
});

describe("Dual-mode GateReport schema & non-vision textSummary", () => {
  it("evaluates fine/coarse layout snapshots and produces schema-valid GateReport + textSummary", () => {
    assert.equal(boxToGridCell([960, 540, 100, 60], 1920, 1080), "D4");

    const fineRaw = evaluateFineSnapshots(
      [
        {
          frame: 45,
          fine: true,
          width: 1920,
          height: 1080,
          safeArea: { x0: 110, x1: 1810, y0: 130, y1: 870, subtitleTop: 890, graphicBottom: 1000 },
          texts: [
            {
              text: "Headline colliding with subtitles",
              boxes: [[300, 880, 700, 60]],
              opacity: 1,
              fontSize: 48,
              samplePoints: 6,
              occludedBy: null,
              restingOn: null,
            },
            {
              text: "Tiny footnote",
              boxes: [[200, 300, 140, 16]],
              opacity: 1,
              fontSize: 14,
              samplePoints: 6,
              occludedBy: null,
              restingOn: null,
            },
          ],
          shapes: [],
          largeSubjectBoxes: [],
          hasCanvas: false,
          hasLargeCanvas: false,
          canvasValid: false,
          canvasUnreadable: false,
          hasStage: false,
          stageTexts: [],
        },
      ],
      {},
      {},
      30,
    );

    const coarseRaw = evaluateCoarseSnapshots(
      [
        { frame: 0, fine: false, texts: [{ path: "0.0", text: "Eight English words flash far too fast here", visible: true }], fingerprint: 100, canvasUnreadable: false },
        { frame: 6, fine: false, texts: [{ path: "0.0", text: "Eight English words flash far too fast here", visible: true }], fingerprint: 101, canvasUnreadable: false },
        { frame: 12, fine: false, texts: [], fingerprint: 102, canvasUnreadable: false },
      ],
      {},
      30,
      150,
    );

    const defects = mergeDefects([...fineRaw, ...coarseRaw]);
    assert.ok(defects.some((d) => d.code === "subtitle_overlap"));
    assert.ok(defects.some((d) => d.code === "text_too_small"));
    assert.ok(defects.some((d) => d.code === "unreadable_duration"));

    const report = buildGateReport({
      pass: false,
      shotId: "S01",
      aspect: "16:9",
      contactSheetPath: "/tmp/contact-sheet.png",
      framePaths: ["/tmp/f0.png"],
      momentsSec: [1.5],
      problems: [],
      defects,
      measureError: null,
    });

    const parsed = GateReportSchema.parse(report);
    assert.equal(parsed.pass, false);
    assert.equal(parsed.contactSheetPath, "/tmp/contact-sheet.png");
    assert.ok(parsed.textSummary.includes("GATE RESULT: FAIL"));
    assert.ok(parsed.textSummary.includes("subtitle_overlap"));
    assert.ok(parsed.textSummary.includes("Suggested fix:"));
  });

  it("decodes PNG contrast/gray and builds a pure-Node 6x6 contact sheet without ffmpeg", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-sheet-test-"));
    try {
      const w = 32;
      const h = 18;
      const framePaths = [];
      for (let f = 0; f < 36; f++) {
        const rgba = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const bright = x < w / 2 ? 20 : 220;
            rgba[idx] = bright;
            rgba[idx + 1] = bright;
            rgba[idx + 2] = Math.min(255, bright + f);
            rgba[idx + 3] = 255;
          }
        }
        const fp = path.join(tmpDir, `f-${f}.png`);
        fs.writeFileSync(fp, encodeRgbaPng(rgba, w, h));
        framePaths.push(fp);
      }

      const contrast = measureImageContrast(framePaths[0]);
      assert.ok(contrast >= 190 && contrast <= 210, `expected ~200 contrast, got ${contrast}`);
      const gray = readGrayBuffer(framePaths[0]);
      assert.ok(gray && gray.length === w * h);

      const sheetPath = buildContactSheet({
        framePaths,
        aspect: "16:9",
        outputPath: path.join(tmpDir, "contact-sheet.png"),
        cols: 6,
      });
      assert.ok(sheetPath && fs.existsSync(sheetPath));
      const decoded = decodePng(sheetPath);
      assert.ok(decoded.width > 0 && decoded.height > 0);
      assert.ok(decoded.width <= 1560 && decoded.height <= 1560);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Runtime sandbox loader isolation", () => {
  it("blocks disallowed Remotion exports and shadows globals in new Function scope", () => {
    clearCompiledShotCache();
    const safeRemotion = createSafeRemotion({
      useCurrentFrame: () => 0,
      Audio: () => null,
      OffthreadVideo: () => null,
    });
    assert.throws(() => safeRemotion.Audio(), /cannot use remotion\.Audio/i);
    assert.throws(() => safeRemotion.OffthreadVideo(), /cannot use remotion\.OffthreadVideo/i);

    const compiled = `
      exports.default = function TestShot() {
        return {
          hasFetch: typeof fetch !== "undefined",
          hasWindow: typeof window !== "undefined",
          hasProcess: typeof process !== "undefined",
          hasLocation: typeof location !== "undefined",
          hasTop: typeof top !== "undefined",
          hasParent: typeof parent !== "undefined",
          hasFrames: typeof frames !== "undefined",
          hasOpen: typeof open !== "undefined",
          hasRtc: typeof RTCPeerConnection !== "undefined",
          hasBroadcast: typeof BroadcastChannel !== "undefined",
          hasServiceWorker: typeof ServiceWorker !== "undefined",
        };
      };
    `;
    const Component = loadCompiledShot(compiled, { react: {} });
    const result = Component();
    assert.equal(result.hasFetch, false);
    assert.equal(result.hasWindow, false);
    assert.equal(result.hasProcess, false);
    assert.equal(result.hasLocation, false);
    assert.equal(result.hasTop, false);
    assert.equal(result.hasParent, false);
    assert.equal(result.hasFrames, false);
    assert.equal(result.hasOpen, false);
    assert.equal(result.hasRtc, false);
    assert.equal(result.hasBroadcast, false);
    assert.equal(result.hasServiceWorker, false);

    assert.throws(
      () => loadCompiledShot('const fs = require("fs"); exports.default = () => fs;', { react: {} }),
      /Disallowed import "fs"/,
    );
  });
});

describe("Audit regression guards (P1-1, P1-4, P1-5, P1-6)", () => {
  it("P1-1: rejects caller-supplied compiled JS in ShotSpecSchema and runGate", async () => {
    const smuggled = {
      id: "S_EVIL",
      seconds: 3,
      fps: 30,
      aspect: "16:9",
      language: "en",
      palette: DEFAULT_PALETTE,
      source: "code",
      compiled: 'fetch("http://169.254.169.254/"); exports.default = () => null;',
      sentences: [],
    };
    const parsed = ShotSpecSchema.safeParse(smuggled);
    assert.equal(parsed.success, false, "ShotSpecSchema must reject untrusted compiled field");

    const stripped = stripUntrustedCompiled(smuggled);
    assert.equal("compiled" in stripped, false);

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-p1-1-"));
    try {
      const report = await runGate({ shot: smuggled, outputDir: tmpOut });
      assert.equal(report.pass, false);
      assert.ok(report.problems.some((p) => /No shot TSX code/i.test(p)));
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });

  it("P1-4: proactive browser URL guard strictly enforces exact origin and blocks /proxy & external hosts", () => {
    const origin = "http://127.0.0.1:45123";
    assert.equal(isAllowedBrowserRequestUrl("about:blank", origin), true);
    assert.equal(isAllowedBrowserRequestUrl("data:image/png;base64,AAA", origin), true);
    assert.equal(isAllowedBrowserRequestUrl("blob:http://127.0.0.1:45123/uuid-1", origin), true);
    assert.equal(isAllowedBrowserRequestUrl("http://127.0.0.1:45123/", origin), true);
    assert.equal(isAllowedBrowserRequestUrl("http://127.0.0.1:45123/bundle.js", origin), true);
    assert.equal(
      isAllowedBrowserRequestUrl("http://127.0.0.1:45123/public/fonts/manifest.json", origin),
      true,
    );

    assert.equal(isAllowedBrowserRequestUrl("http://127.0.0.1:45123/proxy?src=http://x", origin), false);
    assert.equal(isAllowedBrowserRequestUrl("http://127.0.0.1:9999/secret", origin), false);
    assert.equal(isAllowedBrowserRequestUrl("http://localhost:45123/bundle.js", origin), false);
    assert.equal(isAllowedBrowserRequestUrl("http://169.254.169.254/latest/meta-data/", origin), false);
    assert.equal(isAllowedBrowserRequestUrl("https://evil.example/leak", origin), false);
    assert.equal(isAllowedBrowserRequestUrl("blob:https://evil.example/uuid-1", origin), false);
    assert.equal(isAllowedBrowserRequestUrl("file:///etc/passwd", origin), false);
  });

  it("P1-5: measure_error defect fails gate closed with clear non-vision textSummary", () => {
    const defects = mergeDefects([
      {
        key: "measure_error|0",
        severity: "error",
        code: "measure_error",
        frame: 0,
        timeSec: 0,
        message: "No MeasureOverlay snapshots were emitted during layout measurement.",
        suggestedFix:
          "Ensure the shot mounts cleanly so MeasureOverlay emits telemetry, then re-run gate.",
      },
    ]);
    const report = buildGateReport({
      pass: false,
      shotId: "S_MEAS",
      aspect: "16:9",
      contactSheetPath: null,
      framePaths: [],
      momentsSec: [],
      problems: [],
      defects,
      measureError: "No MeasureOverlay snapshots were emitted during layout measurement.",
    });
    const parsed = GateReportSchema.parse(report);
    assert.equal(parsed.pass, false);
    assert.equal(parsed.defects[0].code, "measure_error");
    assert.equal(parsed.defects[0].severity, "error");
    assert.ok(parsed.textSummary.includes("GATE RESULT: FAIL"));
    assert.ok(parsed.textSummary.includes("measure_error"));
  });

  it("P1-6: cleanStaleGateArtifacts removes prior round frames/sheet while preserving unrelated files", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-p1-6-"));
    try {
      const sheetFramesDir = path.join(tmpDir, "sheet-frames");
      fs.mkdirSync(sheetFramesDir, { recursive: true });
      fs.writeFileSync(path.join(sheetFramesDir, "element-0001.png"), "old");
      fs.writeFileSync(path.join(tmpDir, "frame-0001.png"), "old");
      fs.writeFileSync(path.join(tmpDir, "fine-0002.png"), "old");
      fs.writeFileSync(path.join(tmpDir, "grid-overlay.png"), "old");
      fs.writeFileSync(path.join(tmpDir, "contact-sheet.png"), "old");
      fs.writeFileSync(path.join(tmpDir, "notes.txt"), "keep");

      cleanStaleGateArtifacts(tmpDir);

      assert.equal(fs.existsSync(sheetFramesDir), false);
      assert.equal(fs.existsSync(path.join(tmpDir, "frame-0001.png")), false);
      assert.equal(fs.existsSync(path.join(tmpDir, "fine-0002.png")), false);
      assert.equal(fs.existsSync(path.join(tmpDir, "grid-overlay.png")), false);
      assert.equal(fs.existsSync(path.join(tmpDir, "contact-sheet.png")), false);
      assert.equal(fs.existsSync(path.join(tmpDir, "notes.txt")), true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
