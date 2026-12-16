/**
 * Static security & determinism blacklist for agent-authored custom TSX shots.
 * Enforced before compilation and paired with exact-port CSP + browser navigation guard.
 */

export const ALLOWED_VIRTUAL_MODULES: ReadonlySet<string> = new Set([
  "react",
  "react/jsx-runtime",
  "remotion",
  "roughjs",
  "p5.brush/standalone",
  "vimo-kit/runtime",
  "vimo-kit/primitives",
  "vimo-kit/parts",
  "vimo-kit/styles",
  "vimo-kit/motions",
  "vimo-kit/effects",
]);

export interface BlacklistRule {
  id: string;
  pattern: RegExp;
  label: string;
  suggestion: string;
}

export const STATIC_BLACKLIST_RULES: readonly BlacklistRule[] = [
  {
    id: "eval",
    pattern: /\beval\b/,
    label: "eval",
    suggestion: "Remove eval(); custom shots must be pure declarative React/TSX.",
  },
  {
    id: "function-ctor",
    pattern: /\bFunction\b/,
    label: "Function constructor",
    suggestion: "Remove Function() constructor usage.",
  },
  {
    id: "globalThis",
    pattern: /\bglobalThis\b/,
    label: "globalThis",
    suggestion: "Remove globalThis access; use props and allowlisted virtual modules only.",
  },
  {
    id: "window",
    pattern: /\bwindow\b/,
    label: "window",
    suggestion: "Remove window access; read width/height/fps from CustomShotProps or useVideoConfig().",
  },
  {
    id: "document",
    pattern: /\bdocument\b/,
    label: "document",
    suggestion: "Remove direct DOM access; render declarative JSX/SVG or use Canvas2D from vimo-kit/runtime.",
  },
  {
    id: "self-global",
    pattern: /\bself\s*(?:\?\.|\[|\.)/,
    label: "self global access",
    suggestion: "Remove global self access.",
  },
  {
    id: "fetch",
    pattern: /\bfetch\b/,
    label: "fetch",
    suggestion: "Network requests are forbidden; pass images via project assets and SubjectImage.",
  },
  {
    id: "xhr",
    pattern: /\bXMLHttpRequest\b/,
    label: "XMLHttpRequest",
    suggestion: "Network requests are forbidden inside custom shots.",
  },
  {
    id: "websocket",
    pattern: /\bWebSocket\b/,
    label: "WebSocket",
    suggestion: "Network sockets are forbidden inside custom shots.",
  },
  {
    id: "eventsource",
    pattern: /\bEventSource\b/,
    label: "EventSource",
    suggestion: "Network streams are forbidden inside custom shots.",
  },
  {
    id: "sendbeacon",
    pattern: /\bnavigator\s*\.\s*sendBeacon\b|\bsendBeacon\b/,
    label: "navigator.sendBeacon",
    suggestion: "Network beacons are forbidden inside custom shots.",
  },
  {
    id: "webrtc",
    pattern: /\b(?:RTCPeerConnection|webkitRTCPeerConnection|mozRTCPeerConnection|RTCDataChannel)\b/,
    label: "WebRTC (RTCPeerConnection / RTCDataChannel)",
    suggestion: "WebRTC networking is forbidden inside custom shots.",
  },
  {
    id: "broadcast-channel",
    pattern: /\bBroadcastChannel\b/,
    label: "BroadcastChannel",
    suggestion: "Cross-tab messaging via BroadcastChannel is forbidden.",
  },
  {
    id: "worker",
    pattern: /\b(?:importScripts|SharedWorker|Worker)\b/,
    label: "Worker / importScripts",
    suggestion: "Background workers and importScripts are forbidden.",
  },
  {
    id: "storage",
    pattern: /\b(?:localStorage|sessionStorage|indexedDB)\b/,
    label: "browser storage (localStorage/sessionStorage/indexedDB)",
    suggestion: "Browser storage is forbidden; compute all state deterministically from useCurrentFrame().",
  },
  {
    id: "cookie",
    pattern: /\bcookie\b/,
    label: "cookie",
    suggestion: "Cookie access is forbidden inside custom shots.",
  },
  {
    id: "process",
    pattern: /\bprocess\b/,
    label: "process",
    suggestion: "Node process APIs are forbidden; shots run in an isolated headless browser.",
  },
  {
    id: "dynamic-import",
    pattern: /\bimport\s*\(/,
    label: "dynamic import()",
    suggestion: "Use static ES imports from allowlisted vimo-kit/* virtual modules only.",
  },
  {
    id: "date",
    pattern: /\bDate\b/,
    label: "Date (non-deterministic)",
    suggestion: "Use useCurrentFrame() / useTimeSeconds() instead of Date for deterministic rendering.",
  },
  {
    id: "performance-now",
    pattern: /\bperformance\s*(?:\.\s*now|\[\s*["'`]now["'`]\s*\])/,
    label: "performance.now (non-deterministic)",
    suggestion: "Use useCurrentFrame() / useTimeSeconds() instead of performance.now().",
  },
  {
    id: "raf",
    pattern: /\brequestAnimationFrame\b/,
    label: "requestAnimationFrame (non-deterministic)",
    suggestion: "Drive all animation from useCurrentFrame() instead of requestAnimationFrame.",
  },
  {
    id: "timers",
    pattern: /\b(?:setTimeout|setInterval)\b/,
    label: "setTimeout / setInterval (non-deterministic)",
    suggestion: "Drive all timing from useCurrentFrame() and fps instead of timers.",
  },
  {
    id: "math-random",
    pattern: /\bMath\s*\.\s*random\b/,
    label: "Math.random (non-deterministic)",
    suggestion: "Use seededRandom(seed) from vimo-kit/runtime or random(seed) from remotion.",
  },
  {
    id: "external-url",
    pattern: /https?:\/\//i,
    label: "external URL (http:// or https://)",
    suggestion: "External URLs are forbidden; import local images into project assets and use SubjectImage.",
  },
  {
    id: "protocol-relative-url",
    pattern: /["'`]\s*\/\/[A-Za-z0-9._-]/,
    label: "protocol-relative URL (//host/...)",
    suggestion: "External or protocol-relative URLs are forbidden; use project assets via SubjectImage.",
  },
  {
    id: "embedded-frame",
    pattern: /\b(?:iframe|embed|frameset|portal)\b/i,
    label: "embedded frame element (iframe/embed/frameset/portal)",
    suggestion: "Embedded external frames are forbidden.",
  },
  {
    id: "object-tag",
    pattern: /<\s*object\b|createElement\s*\(\s*["'`]object/i,
    label: "HTML <object> element",
    suggestion: "Embedded <object> elements are forbidden.",
  },
  {
    id: "srcdoc",
    pattern: /\bsrcdoc\b/i,
    label: "srcDoc attribute",
    suggestion: "srcDoc is forbidden.",
  },
  {
    id: "http-equiv",
    pattern: /http-?equiv/i,
    label: "httpEquiv / meta refresh",
    suggestion: "Meta http-equiv tags are forbidden.",
  },
  {
    id: "proto-escape",
    pattern: /\bconstructor\b|__proto__/,
    label: "constructor / __proto__ prototype escape",
    suggestion: "Avoid constructor and __proto__ references.",
  },
  {
    id: "reflect",
    pattern: /\bReflect\s*\./,
    label: "Reflect API",
    suggestion: "Remove Reflect API calls.",
  },
  {
    id: "navigation",
    pattern:
      /\blocation\s*(?:\.|=|\[)|\bhistory\s*\.\s*(?:push|replace)State\b/,
    label: "page navigation (location/history)",
    suggestion: "Page navigation and location access are forbidden inside custom shots.",
  },
  {
    id: "frame-hierarchy",
    pattern: /\b(?:top|parent|frames)\s*(?:\.|=|\[)/,
    label: "frame hierarchy access (top/parent/frames)",
    suggestion: "Accessing top/parent/frames is forbidden inside custom shots.",
  },
  {
    id: "bare-open",
    pattern: /(?<![.\w$])\bopen\s*\(/,
    label: "open() popup/navigation call",
    suggestion: "Opening browser windows or URLs is forbidden inside custom shots.",
  },
];

/**
 * Strip `//` line comments and `/* ... *\/` block comments while preserving string literals
 * (so `https://` inside string literals is NOT stripped as a comment) and preserving newlines
 * so line numbers remain accurate for diagnostics.
 */
export function stripCommentsPreservingStrings(code: string): string {
  let out = "";
  let i = 0;
  const len = code.length;
  let quote: "'" | '"' | "`" | null = null;

  while (i < len) {
    const ch = code[i];
    const next = i + 1 < len ? code[i + 1] : "";

    if (quote !== null) {
      out += ch;
      if (ch === "\\" && i + 1 < len) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && code[i] !== "\n") i++;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(code[i] === "*" && code[i + 1] === "/")) {
        if (code[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}
