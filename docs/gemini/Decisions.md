<!-- Lane: G | Architectural and UI decisions made in the Gemini lane. -->
# Gemini Decisions

## 2026-12-26 — Step 1: Fonts, palette, and layout primitives
- **Devanagari fallback via `next/font/google`**: `Inter` in Google Fonts does not include the `devanagari` subset. Loaded `Noto_Sans_Devanagari` alongside `Inter` and `JetBrains_Mono` via `next/font/google`, and included `--font-devanagari` in both `--font-body` and `--font-label` font stacks so Hindi UI text and bill labels render cleanly alongside Latin and monospace figures.
- **Secondary ink**: Added `--ink-muted: #4A433B` derived from the `#14110E` ink / `#F7F4EC` paper palette for metadata kickers and subtitles while preserving high contrast (>8:1) and keeping `#C8342B` (`--red-pen`) strictly reserved for errors and failed/disputed figures.
- **Strict geometry enforcement**: Applied `border-radius: 0`, `box-shadow: none`, and `background-image: none` globally in `app/globals.css` so no browser default button/input styling introduces rounded corners, shadows, or gradients.

## 2026-12-26 — Step 2: Report components and dev fixture switching
- **Normalized box overlays via percentage `div`s**: Rendered `Box` overlays (`0..1`) as percentage-positioned `<div>` elements with `2px solid var(--red-pen)` inside the tight-fitting `<img className="bill-image-img" />` frame so box coordinates stay aligned at any mobile viewport width without stroke distortion.
- **No UI money arithmetic**: All printed, expected, and difference figures come directly from `Finding` / `ParsedBill` fields and are formatted exclusively with `formatPaise` from `lib/money.ts`; raw `quantityMilli` / `rateE4` / `percentE4` / `base` strings are shown as printed when present.
- **Development-only fixture switching**: `app/page.tsx` only reads `?fixture=findings|confirm|clean` and only renders the dev fixture links when `process.env.NODE_ENV === "development"`. Production builds ignore `?fixture` completely.
- **Extension slots on `ReportView` / `FindingCard`**: Added `renderScriptSlot` and `askSlot` props so Steps 4 and 5 can plug in `ScriptPlayer` and `AskButton` without refactoring the Step 2 components.

## 2026-12-26 — Step 3: Image pipeline, polling state machine, and error mapping
- **Pure `runScanWorkflow` state machine**: Extracted the scan submission, 2.5s polling loop, 90s timeout, single `mode: "parse"` fallback, and UUID `Idempotency-Key` generation into an injectable `runScanWorkflow` function in `client/useScan.ts`. This lets `client/useScan.test.ts` test all transitions in Vitest without adding `jsdom` or React Testing Library dependencies.
- **Same processed image for upload and boxes**: `processBillImage` generates both the uploaded JPEG (`<= 3 MB`, long edge `2200px`, quality `0.85`, orientation respected via `createImageBitmap(..., { imageOrientation: "from-image" })` with `HTMLImageElement` fallback) and the `previewUrl` displayed by `BillImage`, ensuring normalized `(0..1)` boxes always match the processed image dimensions.
- **Client `app/page.tsx` composition**: Converted `app/page.tsx` to a `"use client"` page so it directly composes `useScan`, `CaptureButton`, `ScanProgress`, `ErrorNotice`, and `ReportView` without creating files outside the owned file list; dev-only `?fixture=` switching remains gated behind `process.env.NODE_ENV === "development"`.

## 2026-12-26 — Step 4: ScriptPlayer audio caching and confirmation gate
- **Per-language cache & audio reuse**: `ScriptPlayer` caches `{ response, audioUrl }` in component state keyed by `Lang` (`hi-IN` | `en-IN`), and reuses the created `HTMLAudioElement` / object URL when the user taps play again without re-calling `POST /api/script`. Playback only starts inside the button click handler.
- **Strict `confirmed=true` gating**: Unconfirmed findings (`status === "confirm"`) do not mount `ScriptPlayer` until the user answers `"Yes, it matches"` (and `"Nothing is missing"` for `sum` findings). Switching back to `"No, it differs"` or `"A line is missing"` immediately clears confirmation. `ready` overcharges pass `confirmed: false`, while confirmed `confirm` overcharges pass `confirmed: true`. `direction === "under"` findings never render `ScriptPlayer`.

## 2026-12-26 — Step 5: Voice question recorder and single-question cap
- **MIME selection (`webm` / `mp4`)**: `selectSupportedAudioMimeType` checks `MediaRecorder.isTypeSupported` in order (`audio/webm;codecs=opus`, `audio/webm`, `audio/mp4;codecs=mp4a.40.2`, `audio/mp4`) so both Android Chrome and iOS Safari record in a backend-supported format.
- **One question per bill**: `AskButton` locks to `"1 OF 1 USED"` once `/api/ask` succeeds and resets only when a new report/fixture mounts (`ReportView` keyed by `reportKey`). Mic denial or transient submission failures keep the button available so the user can fix permissions or retry.
- **Shared audio URL helper**: Moved `base64ToAudioUrl` into `client/api.ts` so `ScriptPlayer` and `AskButton` share the same MP3/WAV object URL decoding without duplication.

## 2026-12-26 — Step 6: Accessibility & 360px layout audit
- **Quiet countdown timers for screen readers**: Kept per-second visual timers (`ScanProgress`, `AskButton`) outside `aria-live="polite"` containers (`aria-hidden="true"` on the recording seconds counter) so assistive technology announces phase changes cleanly without reading every tick.
- **Explicit focus restoration**: Added `tabIndex={-1}` on `<main id="main-content">` and focused it on explicit cancel/retake/dismiss actions so keyboard users do not lose focus when transient progress/error/report panels unmount.
