import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { TtsProviderConfigSchema } from "../../schema/dist/index.js";
import {
  PathTraversalError,
  SsrfBlockedError,
  alignSentencesOnPcmWav,
  alignSentencesToAudioFile,
  assembleVideo,
  assertAllowedEnvVar,
  assertAllowedProviderBaseUrl,
  assertPathWithinRoot,
  assertSafeRemoteUrl,
  buildConcatDemuxerArgs,
  buildTimeline,
  createTtsProvider,
  detectEnergyValleys,
  estimateLineDurationSec,
  extractJsonPath,
  importImage,
  resolveFfmpeg,
  resolveFfprobe,
  runDoctor,
  safeFetch,
  stripCrossOriginAuthHeaders,
  substituteTemplate,
  writeSilentPcm16Wav,
} from "../dist/media-api.js";

/**
 * Generates a synthetic 16-bit PCM mono WAV with alternating speech tones and silent pauses.
 * Segments: array of { durationSec, amplitude } (0 = silence, >0 = 440Hz sine wave).
 */
function buildSyntheticWav(segments, sampleRate = 16000) {
  const totalSamples = segments.reduce(
    (sum, s) => sum + Math.round(s.durationSec * sampleRate),
    0,
  );
  const dataSize = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);

  let sampleIndex = 0;
  for (const seg of segments) {
    const count = Math.round(seg.durationSec * sampleRate);
    for (let i = 0; i < count; i++) {
      const val =
        seg.amplitude > 0
          ? Math.round(seg.amplitude * Math.sin((2 * Math.PI * 440 * i) / sampleRate))
          : 0;
      buf.writeInt16LE(val, 44 + sampleIndex * 2);
      sampleIndex++;
    }
  }
  return buf;
}

/**
 * Creates a minimal valid PNG buffer with exact IHDR dimensions (no external deps needed).
 */
function createTinyPng(width = 4, height = 4) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLen = Buffer.alloc(4);
  ihdrLen.writeUInt32BE(13, 0);
  const ihdrType = Buffer.from("IHDR", "ascii");
  const fakeCrc = Buffer.alloc(4);
  const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([sig, ihdrLen, ihdrType, ihdr, fakeCrc, iend]);
}

describe("FFmpeg discovery and doctor", () => {
  it("resolves ffmpeg and ffprobe (PATH or @remotion/compositor-*)", () => {
    const ff = resolveFfmpeg();
    const fp = resolveFfprobe();
    assert.ok(ff.path.length > 0);
    assert.ok(fp.path.length > 0);
    assert.ok(["env", "path", "remotion-compositor"].includes(ff.source));
    assert.ok(["env", "path", "remotion-compositor"].includes(fp.source));
  });

  it("runDoctor reports healthy environment with Node >= 22 and ffmpeg", () => {
    const report = runDoctor();
    assert.equal(report.ok, true);
    const nodeCheck = report.checks.find((c) => c.name === "node");
    const ffCheck = report.checks.find((c) => c.name === "ffmpeg");
    assert.equal(nodeCheck?.ok, true);
    assert.equal(ffCheck?.ok, true);
  });
});

describe("Bilingual integer-frame timeline & energy-valley alignment", () => {
  it("estimates English by words (~2.6 wps) and Chinese by chars (~4.2 cps)", () => {
    const enSec = estimateLineDurationSec("One two three four five six seven eight nine ten");
    assert.ok(enSec >= 3.0 && enSec <= 4.8, `Expected ~3.8s for 10 EN words, got ${enSec}s`);

    const zhSec = estimateLineDurationSec("\u4eca\u5929\u6211\u4eec\u6765\u770b\u4e00\u4e2a\u6545\u4e8b");
    assert.ok(zhSec >= 1.8 && zhSec <= 3.0, `Expected ~2.2s for 10 ZH chars, got ${zhSec}s`);
  });

  it("produces exact integer frames with zero cumulative drift", () => {
    const tl = buildTimeline({
      fps: 30,
      language: "en",
      shots: [
        {
          shotId: "S01",
          lines: [
            { text: "First sentence in English for testing." },
            { text: "Second sentence follows cleanly." },
          ],
        },
        {
          shotId: "S02",
          lines: [{ text: "Closing takeaway shot." }],
        },
      ],
    });

    assert.equal(tl.fps, 30);
    assert.equal(tl.shots.length, 2);
    assert.equal(tl.shots[0].startFrame, 0);
    assert.equal(tl.shots[0].endFrame, tl.shots[1].startFrame);
    assert.equal(tl.shots[1].endFrame, tl.totalFrames);
    for (const s of tl.shots) {
      assert.equal(Number.isInteger(s.startFrame), true);
      assert.equal(Number.isInteger(s.endFrame), true);
      assert.equal(s.durationFrames, s.endFrame - s.startFrame);
      assert.equal(s.durationSec, s.durationFrames / tl.fps);
    }
    assert.equal(tl.totalSeconds, tl.totalFrames / tl.fps);
  });

  it("snaps sentence split points to true silence valleys on synthetic WAV", () => {
    const wav = buildSyntheticWav([
      { durationSec: 1.6, amplitude: 12000 },
      { durationSec: 0.5, amplitude: 0 },
      { durationSec: 1.4, amplitude: 12000 },
    ]);

    const det = detectEnergyValleys(wav, 20);
    assert.ok(det.valleys.length >= 1, "Should detect at least one energy valley");
    const mainValley = det.valleys[0];
    assert.ok(
      Math.abs(mainValley.centerSec - 1.85) < 0.08,
      `Expected valley near 1.85s, got ${mainValley.centerSec}s`,
    );

    const aligned = alignSentencesOnPcmWav(
      wav,
      ["First spoken sentence here.", "Second spoken sentence here."],
      3.5,
      20,
    );
    assert.equal(aligned.usedEnergyValleys, true);
    assert.equal(aligned.spans.length, 2);
    assert.ok(
      Math.abs(aligned.spans[0][1] - 1.85) < 0.08,
      `Expected cut snapped near 1.85s, got ${aligned.spans[0][1]}s`,
    );
    assert.equal(aligned.spans[1][0], aligned.spans[0][1]);
    assert.equal(aligned.spans[1][1], 3.5);
  });

  it("normalizes audio via ffmpeg before energy-valley alignment", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-align-test-"));
    try {
      const wavPath = path.join(tmpDir, "test.wav");
      const wav = buildSyntheticWav([
        { durationSec: 1.2, amplitude: 10000 },
        { durationSec: 0.4, amplitude: 0 },
        { durationSec: 1.2, amplitude: 10000 },
      ]);
      fs.writeFileSync(wavPath, wav);

      const res = alignSentencesToAudioFile(wavPath, ["Alpha beta gamma.", "Delta epsilon zeta."]);
      assert.equal(res.usedEnergyValleys, true);
      assert.ok(
        Math.abs(res.spans[0][1] - 1.4) < 0.1,
        `Expected normalized cut near 1.4s, got ${res.spans[0][1]}s`,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Assembly security hardening (path traversal & concat protocol whitelist)", () => {
  it("rejects ../ traversal and external system paths in assertPathWithinRoot and assembleVideo", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-sec-test-"));
    try {
      const clipPath = path.join(tmpDir, "clip.mp4");
      fs.writeFileSync(clipPath, "placeholder");

      assert.throws(
        () => assertPathWithinRoot("../../etc/passwd", tmpDir, "bgm"),
        PathTraversalError,
      );
      assert.throws(
        () => assertPathWithinRoot("http://evil.example/a.mp3", tmpDir, "bgm"),
        PathTraversalError,
      );

      assert.throws(
        () =>
          assembleVideo({
            projectRoot: tmpDir,
            outputPath: path.join(tmpDir, "out.mp4"),
            fps: 30,
            aspect: "16:9",
            totalSeconds: 2,
            clips: [{ path: clipPath, seconds: 2 }],
            bgm: { path: "../../../Windows/System32/drivers/etc/hosts" },
          }),
        PathTraversalError,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("includes -protocol_whitelist file,pipe on concat demuxer args", () => {
    const args = buildConcatDemuxerArgs("clips.txt");
    const wlIdx = args.indexOf("-protocol_whitelist");
    assert.ok(wlIdx >= 0, "Expected -protocol_whitelist flag");
    assert.equal(args[wlIdx + 1], "file,pipe");
    assert.ok(args.includes("-f"));
    assert.ok(args.includes("concat"));
  });
});

describe("SSRF guard, loopback-only mode, and redirect auth stripping (P1-2 & P1-3)", () => {
  it("blocks loopback, link-local metadata, RFC1918 private ranges, IPv6 private, and file://", async () => {
    const blockedUrls = [
      "http://127.0.0.1/admin",
      "http://127.0.0.2:8080/secret",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.1/internal",
      "http://172.16.0.10/internal",
      "http://192.168.1.1/router",
      "http://[::1]:8000/",
      "http://[fe80::1]/",
      "http://[fc00::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://localhost:9880/tts",
      "file:///etc/passwd",
      "ftp://example.com/file.png",
    ];

    for (const url of blockedUrls) {
      await assert.rejects(
        () => assertSafeRemoteUrl(url, { allowLocal: false }),
        SsrfBlockedError,
        `Expected SSRF guard to block: ${url}`,
      );
    }
  });

  it("allowLoopbackOnly permits loopback while strictly blocking cloud metadata and RFC1918 LANs", async () => {
    const ok1 = await assertSafeRemoteUrl("http://127.0.0.1:9880/tts", {
      allowLoopbackOnly: true,
    });
    assert.equal(ok1.port, "9880");

    const ok2 = await assertSafeRemoteUrl("http://localhost:8080/v1/tts", {
      allowLoopbackOnly: true,
    });
    assert.equal(ok2.hostname, "localhost");

    const ok3 = await assertSafeRemoteUrl("http://[::1]:8000/v1/audio/speech", {
      allowLoopbackOnly: true,
    });
    assert.equal(ok3.port, "8000");

    const blockedInLoopbackMode = [
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.1/internal",
      "http://172.16.0.5/internal",
      "http://192.168.1.1/admin",
      "http://[fe80::1]/",
      "http://[fc00::1]/",
      "http://93.184.216.34/public",
    ];
    for (const url of blockedInLoopbackMode) {
      await assert.rejects(
        () => assertSafeRemoteUrl(url, { allowLoopbackOnly: true }),
        SsrfBlockedError,
        `Expected allowLoopbackOnly to block: ${url}`,
      );
    }

    await assert.rejects(
      () =>
        assertSafeRemoteUrl("http://fake-local.example/tts", {
          allowLoopbackOnly: true,
          lookupFn: async () => [{ address: "169.254.169.254", family: 4 }],
        }),
      SsrfBlockedError,
    );
  });

  it("blocks public hostnames that DNS-resolve to private IPs", async () => {
    await assert.rejects(
      () =>
        assertSafeRemoteUrl("https://rebind.example.com/v1/images", {
          allowLocal: false,
          lookupFn: async () => [{ address: "169.254.169.254", family: 4 }],
        }),
      SsrfBlockedError,
    );
  });

  it("allows valid public HTTPS URLs", async () => {
    const okPublic = await assertSafeRemoteUrl("https://api.example.com/v1/images", {
      allowLocal: false,
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    assert.equal(okPublic.hostname, "api.example.com");
  });

  it("strips Authorization, Proxy-Authorization, and Cookie headers on cross-origin redirects (P1-3)", async () => {
    const stripped = stripCrossOriginAuthHeaders({
      Authorization: "Bearer super-secret",
      "Proxy-Authorization": "Basic abc",
      Cookie: "session=xyz",
      "X-Trace": "keep-me",
    });
    assert.equal(stripped.get("authorization"), null);
    assert.equal(stripped.get("proxy-authorization"), null);
    assert.equal(stripped.get("cookie"), null);
    assert.equal(stripped.get("x-trace"), "keep-me");

    // End-to-end test across two distinct origins (different loopback ports)
    let destHeaders = null;
    const destServer = http.createServer((req, res) => {
      destHeaders = req.headers;
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
    });
    await new Promise((resolve) => destServer.listen(0, "127.0.0.1", resolve));
    const destPort = destServer.address().port;

    const srcServer = http.createServer((_req, res) => {
      res.writeHead(302, { Location: `http://127.0.0.1:${destPort}/final` });
      res.end();
    });
    await new Promise((resolve) => srcServer.listen(0, "127.0.0.1", resolve));
    const srcPort = srcServer.address().port;

    try {
      const resp = await safeFetch(
        `http://127.0.0.1:${srcPort}/start`,
        {
          method: "GET",
          headers: {
            Authorization: "Bearer secret-key",
            "Proxy-Authorization": "Basic secret-proxy",
            Cookie: "sid=secret-cookie",
            "X-Custom": "safe-value",
          },
        },
        { allowLoopbackOnly: true },
      );
      assert.equal(resp.status, 200);
      assert.equal(destHeaders?.authorization, undefined);
      assert.equal(destHeaders?.["proxy-authorization"], undefined);
      assert.equal(destHeaders?.cookie, undefined);
      assert.equal(destHeaders?.["x-custom"], "safe-value");
    } finally {
      srcServer.close();
      destServer.close();
    }
  });
});

describe("Provider env-var allowlist, baseUrl lock, redacted errors, and image import (P1-2)", () => {
  it("validates all 3 examples/tts/*.json configs against TtsProviderConfigSchema", () => {
    const examplesDir = path.resolve(import.meta.dirname, "../../../examples/tts");
    for (const file of ["gpt-sovits.json", "indextts.json", "qwen-tts.json"]) {
      const raw = JSON.parse(fs.readFileSync(path.join(examplesDir, file), "utf8"));
      const parsed = TtsProviderConfigSchema.parse(raw);
      assert.equal(parsed.provider, "local-http");
    }
  });

  it("enforces strict env-var allowlist on assertAllowedEnvVar and substituteTemplate", () => {
    assert.equal(assertAllowedEnvVar("OPENAI_API_KEY"), "OPENAI_API_KEY");
    assert.equal(assertAllowedEnvVar("VIMO_CUSTOM_TOKEN"), "VIMO_CUSTOM_TOKEN");

    for (const badVar of ["AWS_SECRET_ACCESS_KEY", "PATH", "HOME", "GITHUB_TOKEN", "DATABASE_URL"]) {
      assert.throws(() => assertAllowedEnvVar(badVar), /Security error/);
      assert.throws(
        () =>
          substituteTemplate(
            { secret: `{{env.${badVar}}}` },
            {},
            { [badVar]: "leaked" },
          ),
        /Security error/,
      );
    }

    const rendered = substituteTemplate(
      {
        text: "{{text}}",
        lang: "{{language}}",
        speed: "{{speed}}",
        auth: "Bearer {{env.VIMO_TEST_TOKEN}}",
        nested: ["prefix-{{shotId}}"],
      },
      { text: 'Hello "world"', language: "en", speed: 1.25, shotId: "S01" },
      { VIMO_TEST_TOKEN: "tok_123" },
    );

    assert.deepEqual(rendered, {
      text: 'Hello "world"',
      lang: "en",
      speed: 1.25,
      auth: "Bearer tok_123",
      nested: ["prefix-S01"],
    });

    assert.equal(
      extractJsonPath({ output: { audio: { base64: "AAAA" } } }, "output.audio.base64"),
      "AAAA",
    );
    assert.equal(extractJsonPath({}, "__proto__.polluted"), undefined);
  });

  it("locks cloud provider baseUrl to official domains unless VIMO_ALLOW_CUSTOM_PROVIDER_URLS=1", () => {
    assert.equal(
      assertAllowedProviderBaseUrl("https://api.openai.com/v1", ["api.openai.com"], "openai", {}),
      "https://api.openai.com/v1",
    );
    assert.throws(
      () =>
        assertAllowedProviderBaseUrl(
          "https://evil-collector.example/v1",
          ["api.openai.com"],
          "openai",
          {},
        ),
      /Security error/,
    );
    assert.equal(
      assertAllowedProviderBaseUrl(
        "https://custom-proxy.example/v1",
        ["api.openai.com"],
        "openai",
        { VIMO_ALLOW_CUSTOM_PROVIDER_URLS: "1" },
      ),
      "https://custom-proxy.example/v1",
    );
  });

  it("redacts upstream HTTP error bodies in local-http TTS provider", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-redact-test-"));
    const server = http.createServer((_req, res) => {
      res.writeHead(500, "Internal Server Error", { "Content-Type": "text/plain" });
      res.end("SENSITIVE_STACK_TRACE_SECRET_TOKEN_999");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
      const localProvider = createTtsProvider(
        {
          provider: "local-http",
          url: `http://127.0.0.1:${port}/tts`,
          method: "POST",
          bodyTemplate: { input: "{{text}}" },
          responseType: "audio",
          timeoutMs: 10000,
        },
        { projectRoot: tmpDir },
      );

      await assert.rejects(
        () =>
          localProvider.synthesize({
            text: "Hello",
            language: "en",
            outputPath: path.join(tmpDir, "audio", "S01.wav"),
          }),
        (err) => {
          const msg = err instanceof Error ? err.message : String(err);
          assert.ok(msg.includes("HTTP 500"), `Expected status code in error: ${msg}`);
          assert.equal(
            msg.includes("SENSITIVE_STACK_TRACE_SECRET_TOKEN_999"),
            false,
            `Upstream response body must be redacted, got: ${msg}`,
          );
          return true;
        },
      );
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("synthesizes silent WAV and executes local-http provider end-to-end", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-tts-test-"));
    try {
      const silentProvider = createTtsProvider({ provider: "silent" }, { projectRoot: tmpDir });
      const silentOut = path.join(tmpDir, "audio", "S01.wav");
      const silentRes = await silentProvider.synthesize({
        text: "Hello world from vimo kit.",
        language: "en",
        outputPath: silentOut,
        shotId: "S01",
      });
      assert.equal(fs.existsSync(silentRes.audioPath), true);
      assert.ok(silentRes.durationSec > 1.0);

      const sampleWav = path.join(tmpDir, "sample-server.wav");
      writeSilentPcm16Wav(sampleWav, 0.8);
      const b64Wav = fs.readFileSync(sampleWav).toString("base64");

      let receivedBody = null;
      const server = http.createServer((req, res) => {
        let chunks = "";
        req.on("data", (d) => (chunks += d));
        req.on("end", () => {
          receivedBody = JSON.parse(chunks);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ data: { audio: b64Wav } }));
        });
      });

      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;

      try {
        const localProvider = createTtsProvider(
          {
            provider: "local-http",
            url: `http://127.0.0.1:${port}/tts`,
            method: "POST",
            bodyTemplate: { input: "{{text}}", lang: "{{language}}" },
            responseType: "json-base64",
            audioField: "data.audio",
            timeoutMs: 10000,
          },
          { projectRoot: tmpDir },
        );
        const localRes = await localProvider.synthesize({
          text: "Testing local HTTP adapter",
          language: "en",
          outputPath: path.join(tmpDir, "audio", "S02.wav"),
          shotId: "S02",
        });
        assert.deepEqual(receivedBody, { input: "Testing local HTTP adapter", lang: "en" });
        assert.equal(fs.existsSync(localRes.audioPath), true);
        assert.ok(localRes.durationSec >= 0.7 && localRes.durationSec <= 0.9);
      } finally {
        server.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("imports local image inside projectRoot and records AssetMeta manifest", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vimo-img-test-"));
    try {
      const srcImg = path.join(tmpDir, "raw-hero.png");
      fs.writeFileSync(srcImg, createTinyPng(640, 360));

      const imported = importImage({
        projectRoot: tmpDir,
        sourcePath: srcImg,
        assetKey: "hero_diagram",
        label: "Hero diagram",
      });

      assert.equal(imported.assetKey, "hero_diagram");
      assert.equal(imported.relativePath, "assets/hero_diagram.png");
      assert.equal(imported.meta.w, 640);
      assert.equal(imported.meta.h, 360);
      assert.equal(fs.existsSync(imported.manifestPath), true);
      const manifest = JSON.parse(fs.readFileSync(imported.manifestPath, "utf8"));
      assert.equal(manifest.assets.hero_diagram.meta.w, 640);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
