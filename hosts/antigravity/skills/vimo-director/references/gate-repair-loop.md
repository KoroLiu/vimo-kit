# Gate Repair Loop (Vision & Text-Only Agents)

`vimo gate` (and MCP tool `shot_gate`) always produces **two** synchronized outputs:
1. `contactSheetPath`: a 6x6 contact sheet with columns `A`–`F` (left to right) and rows `1`–`6` (top to bottom).
2. `defects[]` + `textSummary`: structured plain-text diagnostics designed so **text-only models (such as DeepSeek)** can diagnose and fix every layout, contrast, pacing, and runtime defect without seeing an image.

## 1. Reading Grid Coordinates Without Vision

Each defect may include `gridCell` (e.g., `C3` or `B5-E6`) and `timeSec`:
- **Columns `A`..`F`** (or `C1`..`C6`): horizontal position from left edge (`A`) to right edge (`F`).
- **Rows `1`..`6`** (or `R1`..`R6`): vertical position from top (`1`) to bottom (`6`).
  - Rows `5`–`6` are the subtitle band—content landing here often triggers `subtitle_overlap`.
  - Columns `A`/`F` or Row `1` often indicate `edge_crowding` or `out_of_bounds`.
- **`textQuote`**: the exact visible text string on screen that triggered the defect, so you can locate it immediately in `project.json` or `shots/Sxx.tsx`.

## 2. Defect Code Repair Playbook

| `code` | Typical Cause | Deterministic Fix |
|---|---|---|
| `compile_error` | TSX syntax error | Fix syntax in `shots/Sxx.tsx` and re-run `vimo check`. |
| `type_error` | Prop mismatch against `vimo-env.d.ts` | Check exact prop types via `vimo describe` and fix TypeScript types. |
| `sandbox_violation` | Used blocked API (`Math.random`, `Date`, `fetch`, etc.) | Replace with `useCurrentFrame()`, `seededRandom()`, or `<SubjectImage />`. |
| `csp_blocked` / `navigation_blocked` | External URL or script navigation | Remove external URLs; import images via `vimo image import`. |
| `render_error` | Uncaught React exception during frame render | Inspect error message, guard undefined `sentences`/`data` fields. |
| `blank_frame` | Frame is empty or opacity stays `0` | Ensure initial enter animation starts at frame 0 or keep backdrop visible. |
| `static_video` | Frames do not change over shot duration | Add subtle `interpolate` drift/scale or use a kinetic motion template. |
| `out_of_bounds` | Element extends past viewport (`box` outside `[0,1]`) | Reduce font size, shorten copy, wrap inside `getSafeArea(aspect)`. |
| `subtitle_overlap` | Visual text collides with subtitle zone (rows `5`–`6`) | Shift main layout upward (`paddingBottom: safe.bottom`) or reduce vertical height. |
| `occluded` | Two text/shape elements overlap each other | Increase flex `gap`, reduce item count, or stagger element visibility by `timeSec`. |
| `text_too_small` | Rendered font size below legibility threshold | Increase `fontSize` (headlines >= 48px, body >= 26px) or shorten text. |
| `low_contrast` | Foreground/background luminance ratio too low | Switch text to `palette.ink` or `palette.accent`; add a `palette.surface` card behind it. |
| `edge_crowding` | Content sits too close to frame border | Apply `getSafeArea(aspect)` padding and constrain max container width. |
| `unreadable_duration` | Text appears too briefly to read | Increase shot `seconds` or start element entrance earlier in the shot. |
| `stagnant_segment` | Multi-second window with zero visual change | Add progressive reveal tied to `sentences[]` timestamps or gentle camera drift. |
| `stage_text_leak` | Unexpected stray text inside stage chrome | Remove stray debug strings or wrap decor properly. |
| `measure_error` | Telemetry probe failed to attach | Verify root renders inside `<AbsoluteFill>` without throwing. |

## 3. Recommended Repair Loop

1. Run `vimo check` first—fix all `compile_error`, `type_error`, and `sandbox_violation` issues before launching Chrome.
2. Run `vimo gate project.json --shot S01`.
3. If `pass === true` and `defects` has no `fatal`/`error` items, move to the next shot.
4. Otherwise, sort `defects` by severity (`fatal` -> `error` -> `warning`), apply minimal targeted edits based on `code`, `textQuote`, `gridCell`, and `suggestedFix`, then re-run `vimo check` -> `vimo gate`.
5. Cap repair iterations at **3 rounds per shot**. If a custom `.tsx` shot still fails after 3 rounds, replace it with the closest verified built-in motion (`vimo catalog --kind motion`).
