<!-- Lane: C & G | Append-only combined changelog for bill-whisperer. -->
# ChangeLog

All changes from both Codex (`C`) and Gemini (`G`), newest entries appended at the bottom. Never rewrite, reorder, or delete earlier entries.

---

## Backfilled from `docs/codex/ChangeLog.md` and `docs/gemini/ChangeLog.md` (2026-12-26)

### 2026-12-26 — Lane: C — Step 1: backend scaffold
- Added the shared bill, finding, error, and API response types (`lib/contract.ts`).
- Implemented browser-safe integer-paise parsing and Indian INR formatting (`lib/money.ts`).
- Added findings, confirmation, and clean report fixtures (`fixtures/report.*.json`) and connected fixture-backed scan status routes.
- Added response-shaped script and ask mocks, setup notes (`README.md`), `.env.example`, and money/route coverage (`tests/money.test.ts`, `tests/routes.test.ts`).
- Configured Vitest's runner loader (`vitest.config.ts`) so the suite starts inside the Windows workspace sandbox.
- Documented the product/API scope (`docs/SPEC.md`) and supplied Sarvam endpoint notes (`docs/SARVAM.md`), marking unverified details explicitly.

### 2026-12-26 — Lane: C — Step 2: deterministic checks
- Implemented `sum`, `duplicate`, `quantity_rate`, and `percentage_base` checks (`lib/checks/*.ts`) with integer rounding and typed check outcomes. Incomplete sum inputs skip safely.
- Added finding confidence/confirmation rules, ranking and three-finding cap, plus threshold, signed-value, missing-field, and ranking tests (`tests/checks.test.ts`).

### 2026-12-26 — Lane: C — Step 3: DocAI extraction
- Added the constrained string-only extraction schema (`lib/bill/schema.ts`), timed/retrying Sarvam HTTP helper (`lib/sarvam/http.ts`), DocAI submission/status/results calls (`lib/sarvam/docai.ts`), and extraction response normalisation (`lib/bill/normalise.ts`).
- Connected scan submission and polling (`app/api/scan/route.ts`, `app/api/scan/[jobId]/route.ts`) to Sarvam and deterministic checks; added route and normalisation tests (`tests/normalise.test.ts`, `tests/routes.test.ts`).
- Saved an explicitly labelled synthetic extract response (`fixtures/extract-response.json`) because the API key was unavailable.
- Normalisation drops total, subtotal, and net payable rows before applying the minimum-row rule.

### 2026-12-26 — Lane: C — Step 4: counter wording and speech
- Added placeholder-only chat prompts (`lib/words/prompt.ts`), output validation for numeric, placeholder, sentence-length, and Markdown rules (`lib/words/validate.ts`), Hindi and English fallback templates (`lib/words/templates.ts`), and Sarvam TTS audio (`lib/sarvam/tts.ts`).
- Script requests (`app/api/script/route.ts`) re-run deterministic checks, require confirmation for `confirm` findings, and return no script for `under` findings.
- Chat failure or rejected wording uses a template; TTS failure leaves the text response available.

### 2026-12-26 — Lane: C — Step 5: voice follow-up
- Added the Sarvam Saaras v4 REST transcription call (`lib/sarvam/stt.ts`) and multipart ask route (`app/api/ask/route.ts`).
- Ask re-runs bill checks and explains only the highest-ranked finding with the shared placeholder validator; checked template text covers chat failure, no finding, and inaudible input.
- TTS audio is optional, and upstream STT errors use the shared typed response codes.

### 2026-12-26 — Lane: C — Step 6: Parse fallback and scan guard
- Added Sarvam DocAI Parse submission and deterministic row extraction from documented result blocks and charge tables (`lib/bill/fallbackMarkdown.ts`), plus scan enabled, streaming multipart/body-size, and per-IP rate guards (`lib/server/guard.ts`) with coverage.
- Tightened Parse table header matching so a "Total current charges" row is not mistaken for a charge column; covered the charge-header variant.
- Completed the README's Sarvam product, calling file, and purpose table; both extraction fixtures are explicitly synthetic when no key is available.

### 2026-12-26 — Lane: C — Step 6 review fixes
- Preserved unreadable no-header table rows and charge-like plain-text rows without money tokens in `unreadableRows`, with coverage that the sum check skips on incomplete Parse data and metadata lines stay excluded.
- Added `Current bill charges` to accepted explicit current-total labels with a fixture test.

### 2026-12-26 — Lane: G — Step 1: Tokens, layout, fonts (`a0b9b32`)
- `app/layout.tsx`: Loaded `Inter`, `Noto_Sans_Devanagari` (Devanagari fallback), and `JetBrains_Mono` via `next/font/google`, configured light-only viewport metadata (`#F7F4EC`), and added a keyboard skip link.
- `app/globals.css`: Defined carbon-copy audit design tokens (`--paper: #F7F4EC`, `--ink: #14110E`, `--rule: #D8D2C4`, `--red-pen: #C8342B`), 8px spacing scale, zero corner radius, no shadows/gradients, 360px mobile-first sheet layout, ruled ledger row primitives, 48px+ touch targets, visible `:focus-visible` outlines, and `.sr-only` live region helpers.
- `app/page.tsx`: Implemented initial semantic audit sheet shell with `aria-live="polite"` status region.

### 2026-12-26 — Lane: G — Step 2: Report views (`c426272`)
- `components/BillImage.tsx`: Renders the processed bill preview with normalized `(0..1)` red-pen overlay boxes and `SAMPLE BILL` / `TEXT FALLBACK` stamps.
- `components/ConfirmRow.tsx`: Displays involved rows and gates script access behind explicit `"Yes, it matches"` (and `"Nothing is missing"` for `sum`) confirmations.
- `components/FindingCard.tsx`: Displays printed, should-be, and difference figures using `formatPaise`, handles `direction === "under"` with no script button, and delegates `status === "confirm"` findings to `ConfirmRow`.
- `components/CheckLedger.tsx`: Renders the ruled ledger of all `CheckRun` results (`PASSED`, `FAILED`, `SKIPPED`) with rows checked and skip reasons.
- `components/ReportView.tsx`: Composes `BillImage`, bill summary, up to 3 `FindingCard` items or clean-audit state, `CheckLedger`, and unreadable rows.
- `app/page.tsx` & `app/globals.css`: Wired `?fixture=findings|confirm|clean` switching in `NODE_ENV === "development"` only.

### 2026-12-26 — Lane: G — Step 3: Capture, image processing, useScan polling & fallback (`86b94f5`)
- `client/api.ts`: Typed `fetch` wrappers (`submitScan`, `getScanStatus`, `requestScript`, `askQuestion`) with `Idempotency-Key` header support and `ApiError` extraction.
- `client/image.ts`: Orientation-aware canvas resizing (long edge 2200px, JPEG quality 0.85, step-down under 3 MB), preview object URL generation, and `/sample-bill.jpg` loader.
- `client/useScan.ts` & `client/useScan.test.ts`: `runScanWorkflow` and `useScan` hook with 2.5s polling, 90s timeout, single `mode: "parse"` fallback on `extract_failed` with a fresh UUID `Idempotency-Key`, and 6 Vitest tests.
- `components/CaptureButton.tsx`, `components/ScanProgress.tsx`, `components/ErrorNotice.tsx`: Camera/file capture, live elapsed-seconds progress with cancel, and plain-language mapping for all 8 `ErrorCode` values.

### 2026-12-26 — Step 4 & 5 & 6 — Lane: G (`054f69f`)
- **Step 4:** Added `components/LanguageToggle.tsx` (`hi-IN`/`en-IN`), `components/ScriptPlayer.tsx` (per-language cache, tap-to-play audio, text kept when `audioBase64` is `null`), and strict `onConfirmChange` gating across `ConfirmRow`, `FindingCard`, and `ReportView`.
- **Step 5:** Added `client/recorder.ts` (`MediaRecorder` `webm`/`mp4`, 15s auto-stop, cleanup), shared `base64ToAudioUrl` in `client/api.ts`, and `components/AskButton.tsx` (1 follow-up per bill, live countdown, mic-error handling).
- **Step 6:** Applied 360px mobile overflow safeguards in `app/globals.css`, moved `role="status"` outside the 1s timer in `AskButton`, added `role="group"`/`aria-labelledby` in `ConfirmRow`, `aria-busy` in `ScriptPlayer`, and focus restoration to `#main-content` in `app/page.tsx`.

### 2026-12-26 23:12 IST — Lane: G
- **Files:** `AGENTS.md`, `ChangeLog.md`, `Decisions.md`, `Flow.md`
- **Change:** Consolidated Codex and Gemini logs/decisions into root `ChangeLog.md` and `Decisions.md`, created root `Flow.md` with the current end-to-end Mermaid diagram, and restored the `## Project memory files` rules in `AGENTS.md`.
- **Proof:** Documentation-only change; no code modified.
