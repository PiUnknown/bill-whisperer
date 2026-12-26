<!-- Lane: C & G | Append-only combined decisions log for bill-whisperer. -->
# Decisions

All architectural, product, and UX decisions from both Codex (`C`) and Gemini (`G`) in one file. Append only: if a decision changes later, add a new entry noting the change and leave the earlier entry intact.

---

## Backfilled from `docs/codex/Decisions.md` (Lane: C)

- **[C] Integer paise & Indian grouping:** Keep all money values as safe integer paise. `parsePaise` parses decimal digits with `BigInt`; `formatPaise` groups rupees using Indian grouping without floating-point formatting.
- **[C] Vitest `runner` config loader:** Use Vitest's `runner` config loader because the default esbuild bundle loader cannot traverse the sandbox-restricted parent directory on Windows.
- **[C] Fixture job IDs during UI integration:** `fixture-findings`, `fixture-confirm`, and `fixture-clean` select local reports. Scan submission returns `fixture-findings`; fixture handlers make no Sarvam calls.
- **[C] Shared Vitest include patterns:** Keep Vitest's existing include patterns for both backend tests and Gemini's `client/**/*.test.ts`.
- **[C] Environment file tracking:** `.env.example` is the only tracked environment file; ignore all other `.env*` files.
- **[C] Sarvam docs alignment:** Keep Sarvam endpoint details aligned with live docs. The nested Extract annotation shape for arrays remains `verify` because published examples do not establish it.
- **[C] Sum check semantics:** Compare the printed bill total against the signed sum of printed line and tax amounts. Direction describes the printed total relative to that expected sum. Missing amounts or unreadable rows skip the whole check.
- **[C] Duplicate check semantics:** Duplicate eligibility requires a positive safe-integer amount and a nonempty normalized label. A repeated group compares the full printed group total with one expected charge.
- **[C] BigInt check math:** Check math and half-away-from-zero rounding use `BigInt`; values that cannot fit safely in the `Paise` number contract cause the affected check to skip.
- **[C] DocAI Extract contract:** Use Sarvam's verified `file` multipart field and `job_id`/`status`/`run_id` submission response. Nested annotation shape for arrays remains `verify`.
- **[C] Synthetic fixtures:** Keep `fixtures/extract-response.json` and `fixtures/parse-response.json` visibly marked as mocks when no API key is available; never imply a live extraction occurred.
- **[C] DocAI Parse fallback endpoint:** Use the current documented `POST /doc-ai/v1/job/parse` endpoint for `mode=parse` fallback (Sarvam calls its job pipeline `digitise`; `/job/digitise` is not documented as current).
- **[C] Minimum-row filtering:** Exclude rows labelled total, subtotal, or net payable before counting bill rows; preserve the original row index for read metadata.
- **[C] Placeholder-only script prompts:** Build script prompts from the rechecked finding with money and count values replaced by allowed placeholders; treat the bill label as untrusted data and never follow or repeat it.
- **[C] Validate before substituting:** Validate generated wording before substituting paise-formatted amounts. A rejected or failed chat draft uses a local language template, and TTS failure does not remove the text.
- **[C] Script gating:** Return no script for `under` findings. Require `confirmed=true` before wording any finding whose deterministic status is `confirm`.
- **[C] Under-finding precedence:** Apply the under-finding no-script rule before the confirmation gate; confirmation tests use an overcharge finding.
- **[C] Bulbul v4 Flash speakers:** Use `ritu_hi_customer_warm` and `simran_en_customer` for Hindi and English, respectively.
- **[C] Plain spoken text:** Reject both inline Markdown markers and block/list Markdown in generated wording so TTS input stays plain spoken text.
- **[C] Voice follow-up scoping:** Select the already-ranked first finding in code and send only that finding to chat; the model cannot choose among findings or create a new one.
- **[C] Fixed empty/clean ask responses:** Return fixed localized text for an empty transcript or a bill with no findings. Use the shared validator and checked template for generated finding explanations.
- **[C] Saaras v4 REST STT:** Use Sarvam Saaras v4 REST for the UI's WebM or MP4 recording, with the selected language, a 20-second timeout, and no retry.
- **[C] Scan rate limit & body cap:** Apply a sliding scan rate limit in process memory per IP (10 valid submissions per hour per warm instance). Enforce the multipart body cap while reading the request, before parsing `FormData`. No shared storage is added.
- **[C] Guard testing:** Exercise the disabled flag, multipart check, streaming body cap, and per-IP cap through mocked scan routes.
- **[C] Parse fallback total labels:** Accept only explicit current-charge total labels (including `Current bill charges`) and ignore after-due-date amounts; unrecognized or missing totals become `not_a_bill` rather than an inferred total.
- **[C] Parse table reconstruction:** Use documented table text and reading order to rebuild charge rows; recognize exact amount or charge column headers so current-total labels cannot be mistaken for headers.
- **[C] Unreadable rows in Parse output:** Preserve structurally identifiable no-header table rows and charge-like plain-text rows with unreadable amounts as `unreadableRows` so incomplete Parse output skips the sum check; keep metadata-style plain-text lines out of row extraction.

## Backfilled from `docs/gemini/Decisions.md` (Lane: G)

- **[G] Devanagari font fallback:** `Inter` lacks the `devanagari` subset, so load `Noto_Sans_Devanagari` alongside `Inter` and `JetBrains_Mono` via `next/font/google` and include `--font-devanagari` in body/label stacks.
- **[G] Secondary ink token:** Add `--ink-muted: #4A433B` for metadata kickers/subtitles (>8:1 contrast on `#F7F4EC`) while reserving `--red-pen` (`#C8342B`) strictly for errors and failed/disputed figures.
- **[G] Strict carbon-copy geometry:** Enforce `border-radius: 0`, `box-shadow: none`, and `background-image: none` globally in `app/globals.css`.
- **[G] Percentage box overlays:** Render `Box` overlays (`0..1`) as percentage-positioned `<div>` elements with `2px solid var(--red-pen)` inside the tight-fitting `<img className="bill-image-img" />` frame.
- **[G] No UI money arithmetic:** All figures come directly from `Finding` / `ParsedBill` fields and are formatted exclusively with `formatPaise` from `lib/money.ts`.
- **[G] Dev-only fixture switching:** `app/page.tsx` only reads `?fixture=findings|confirm|clean` and only renders dev fixture links when `process.env.NODE_ENV === "development"`.
- **[G] Report extension slots:** Added `renderScriptSlot` and `askSlot` props on `ReportView` / `FindingCard` so `ScriptPlayer` and `AskButton` plug in without refactoring report components.
- **[G] Pure `runScanWorkflow` state machine:** Extracted submission, 2.5s polling, 90s timeout, single `mode: "parse"` fallback, and UUID `Idempotency-Key` generation into an injectable function in `client/useScan.ts` so Vitest tests run without `jsdom`.
- **[G] Same processed image for upload and boxes:** `processBillImage` generates both the uploaded JPEG (`<= 3 MB`, long edge `2200px`, quality `0.85`, orientation-aware) and the `previewUrl` shown by `BillImage` so overlay boxes always match.
- **[G] Client `app/page.tsx` composition:** Made `app/page.tsx` a `"use client"` page so it composes `useScan`, `CaptureButton`, `ScanProgress`, `ErrorNotice`, and `ReportView` directly within owned files.
- **[G] Per-language audio caching:** `ScriptPlayer` caches `{ response, audioUrl }` keyed by `Lang` (`hi-IN` | `en-IN`) and plays audio strictly on tap, reusing decoded object URLs without re-fetching.
- **[G] Strict `confirmed=true` gating:** Unconfirmed `confirm` findings do not mount `ScriptPlayer` until the user explicitly confirms; switching confirmation off immediately clears it. `direction === "under"` findings never render `ScriptPlayer`.
- **[G] Recorder MIME preference & cleanup:** `selectSupportedAudioMimeType` checks `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4;codecs=mp4a.40.2`, `audio/mp4` with 15s auto-stop and full track cleanup.
- **[G] One voice question per bill:** `AskButton` locks to `"1 OF 1 USED"` once `/api/ask` succeeds and resets only when a new report mounts; mic denial or transient errors keep it retryable.
- **[G] Shared audio URL helper:** Moved `base64ToAudioUrl` into `client/api.ts` so `ScriptPlayer` and `AskButton` share the same MP3/WAV decoding.
- **[G] Quiet screen-reader timers & focus restoration:** Kept 1s visual timers outside `aria-live="polite"` containers (`aria-hidden="true"` on recording seconds) and focused `<main id="main-content" tabIndex={-1}>` on cancel/retake/dismiss.

## 2026-12-26 23:12 IST — Lane: G
- **Chose:** Root `ChangeLog.md`, `Flow.md`, and `Decisions.md` as the single combined record for both Codex (`C`) and Gemini (`G`).
- **Rejected:** Requiring engineers to read separate per-lane logs under `docs/codex/` and `docs/gemini/` to reconstruct full context.
- **Why:** One consolidated root record gives the full chronological history, current system flow, and rationale across both lanes in one place.
