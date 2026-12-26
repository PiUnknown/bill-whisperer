<!-- Lane: G | Change log for the Gemini frontend lane. -->
# Gemini ChangeLog

## 2026-12-26 — Step 1: Tokens, layout, fonts
- `app/layout.tsx`: Loaded `Inter`, `Noto_Sans_Devanagari` (Devanagari fallback), and `JetBrains_Mono` via `next/font/google`, configured light-only viewport metadata (`#F7F4EC`), and added a keyboard skip link.
- `app/globals.css`: Defined fixed carbon-copy audit design tokens (`--paper: #F7F4EC`, `--ink: #14110E`, `--rule: #D8D2C4`, `--red-pen: #C8342B`), 8px spacing scale, zero corner radius, no shadows/gradients, 360px mobile-first sheet layout, ruled ledger row primitives, 48px+ touch targets, visible `:focus-visible` outlines, and `.sr-only` live region helpers.
- `app/page.tsx`: Implemented initial semantic audit sheet shell with `aria-live="polite"` status region.

## 2026-12-26 — Step 2: ReportView, FindingCard, CheckLedger, ConfirmRow, BillImage
- `components/BillImage.tsx`: Renders the processed bill preview with normalized `(0..1)` red-pen overlay boxes and `SAMPLE BILL` / `TEXT FALLBACK` stamps.
- `components/ConfirmRow.tsx`: Displays the rows involved (all line/tax rows plus printed total for `sum` findings) and gates script access behind explicit `"Yes, it matches"` (and `"Nothing is missing"` for `sum`) confirmations, offering a retake prompt otherwise.
- `components/FindingCard.tsx`: Displays printed, should-be, and difference figures using `formatPaise`, handles `direction === "under"` in the user's favour with no script button, and delegates `status === "confirm"` findings to `ConfirmRow`.
- `components/CheckLedger.tsx`: Renders the ruled ledger of all `CheckRun` results (`PASSED`, `FAILED` in red pen, `SKIPPED`) with rows checked and skip reasons.
- `components/ReportView.tsx`: Composes `BillImage`, bill summary, up to 3 `FindingCard` items or the clean-audit main state (explicitly noting tariff rates and meter readings were not verified), `CheckLedger`, and unreadable rows.
- `app/page.tsx` & `app/globals.css`: Wired `?fixture=findings|confirm|clean` switching in `NODE_ENV === "development"` only, and added carbon-copy report/ledger/box styles.

## 2026-12-26 — Step 3: Capture, image processing, useScan polling & fallback, errors
- `client/api.ts`: Implemented typed `fetch` wrappers (`submitScan`, `getScanStatus`, `requestScript`, `askQuestion`) with `Idempotency-Key` header support and `ApiError` error-code extraction.
- `client/image.ts`: Implemented orientation-aware canvas resizing (long edge 2200px, JPEG quality 0.85, automatic size step-down under 3 MB), preview object URL generation, and `/sample-bill.jpg` loader.
- `client/useScan.ts` & `client/useScan.test.ts`: Implemented `runScanWorkflow` and `useScan` hook with 2.5s polling, 90s timeout, single `mode: "parse"` fallback on `extract_failed` with a fresh UUID `Idempotency-Key`, and 6 Vitest unit tests.
- `components/CaptureButton.tsx`: Large `<input type="file" accept="image/*" capture="environment">` button with `"Try a sample bill"` link underneath.
- `components/ScanProgress.tsx`: Live elapsed-seconds status panel with mode indicator and cancel control.
- `components/ErrorNotice.tsx`: Maps all 8 `ErrorCode` values (`bad_image`, `not_a_bill`, `busy`, `credits`, `timeout`, `upstream`, `needs_confirmation`, `disabled`) to plain sentences and next actions.
- `app/page.tsx` & `app/globals.css`: Composed the full scan flow (`CaptureButton`, `ScanProgress`, `ErrorNotice`, `ReportView`) while keeping `?fixture=` active only in `NODE_ENV === "development"`.

## 2026-12-26 — Step 4: ScriptPlayer, LanguageToggle, confirmation wired to /api/script
- `components/LanguageToggle.tsx`: Added two-way `hi-IN` (हिन्दी) / `en-IN` (English) selector with 48px+ touch targets and `aria-pressed`.
- `components/ScriptPlayer.tsx`: Fetches `POST /api/script`, displays the counter script in large text (`18px`), keeps text visible when `audioBase64` is `null`, plays audio strictly on tap, and caches decoded audio + responses per language so re-tapping reuses the audio without re-fetching.
- `components/ConfirmRow.tsx`, `components/FindingCard.tsx`, `components/ReportView.tsx`: Added `onConfirmChange` so switching confirmation off immediately hides `ScriptPlayer`, and ensured `/api/script` is only called with `confirmed: true` when user confirmation is completed.
- `app/page.tsx` & `app/globals.css`: Placed `LanguageToggle` in the audit sheet header, wired `ScriptPlayer` into `ReportView`'s `renderScriptSlot`, and added `LanguageToggle` and `ScriptPlayer` styles.

## 2026-12-26 — Step 5: AskButton and recorder
- `client/recorder.ts`: Implemented `MediaRecorder` wrapper preferring `audio/webm` or `audio/mp4`, 15-second auto-stop, full track cleanup, and plain-word error messages for microphone denial, missing mic, or unsupported browsers.
- `client/api.ts` & `components/ScriptPlayer.tsx`: Extracted shared `base64ToAudioUrl` helper in `client/api.ts` to avoid audio-decoding duplication.
- `components/AskButton.tsx`: Implemented one-follow-up-per-bill voice question UI (`1 PER BILL` -> `1 OF 1 USED`), live 15s countdown, stop/cancel controls, mic-denial error notice, transcript display, and tap-to-play answer audio reuse.
- `app/page.tsx` & `app/globals.css`: Wired `AskButton` into `ReportView`'s `askSlot` and added styles for recording/answer states.

## 2026-12-26 — Step 6: 360px layout, loading states, accessibility pass
- `app/globals.css`: Added `flex-wrap: wrap`, `min-width: 0`, and `overflow-wrap` safeguards across header, section heads, ledger labels, finding headers, confirm action buttons, and script text for clean 360px mobile rendering without horizontal overflow.
- `components/AskButton.tsx`: Moved `role="status"` out of the 1-second timer wrapper so screen readers announce recording start once instead of every second.
- `components/ConfirmRow.tsx`: Grouped confirmation prompt buttons with `role="group"` and `aria-labelledby`.
- `components/ScriptPlayer.tsx`: Added `aria-busy={loading}` on the counter script container.
- `app/page.tsx`: Restored keyboard focus to `#main-content` when returning to capture via cancel, retake, or error dismiss.
