<!-- Lane: C & G | Living description of how bill-whisperer actually works right now. Update in the same commit whenever the request or UI flow changes. -->
# Flow

This file describes the **current** end-to-end flow of `bill-whisperer` across the browser client, Next.js API routes, deterministic checking engine, and Sarvam AI services.

## End-to-end diagram

```mermaid
flowchart TD
  subgraph Client["Browser Client (Lane G)"]
    CAP["CaptureButton\n(camera/file or /sample-bill.jpg)"]
    IMG["client/image.ts\nprocessBillImage (<=2200px, <=3MB JPEG)"]
    HOOK["client/useScan.ts\nrunScanWorkflow (2.5s poll, 90s timeout)"]
    PROG["ScanProgress\n(elapsed timer + cancel)"]
    ERR["ErrorNotice\n(maps 8 ErrorCode values)"]
    REP["ReportView\n(BillImage + FindingCard + ConfirmRow + CheckLedger)"]
    LANG["LanguageToggle\n(hi-IN / en-IN)"]
    PLAY["ScriptPlayer\n(cache + tap-to-play audio)"]
    REC["client/recorder.ts\n(MediaRecorder webm/mp4, <=15s)"]
    ASK["AskButton\n(1 follow-up per bill)"]
  end

  subgraph API["Next.js App Router API (Lane C)"]
    SCAN_POST["POST /api/scan"]
    GUARD["lib/server/guard.ts\n(SCAN_ENABLED, streaming body cap, 10/hr/IP)"]
    SCAN_GET["GET /api/scan/[jobId]"]
    SCRIPT_POST["POST /api/script"]
    ASK_POST["POST /api/ask"]
  end

  subgraph Core["Deterministic Core (Lane C)"]
    NORM["lib/bill/normalise.ts\n(+ fallbackMarkdown.ts for Parse)"]
    CHECKS["lib/checks/index.ts\n(sum, duplicate, quantity_rate, percentage_base)"]
    VAL["lib/words/validate.ts\n(placeholder, no-digits, no-markdown)"]
    TPL["lib/words/templates.ts\n(hi-IN / en-IN fallback)"]
  end

  subgraph Sarvam["Sarvam AI (Lane C)"]
    DOCAI["lib/sarvam/docai.ts\n(Extract / Parse submit, status, results)"]
    STT["lib/sarvam/stt.ts\n(Saaras v4 REST, 20s timeout, no retry)"]
    CHAT["lib/sarvam/chat.ts\n(placeholder-only wording)"]
    TTS["lib/sarvam/tts.ts\n(Bulbul v4 Flash, optional audio)"]
  end

  CAP --> IMG --> HOOK
  HOOK -->|"multipart image + mode + Idempotency-Key"| SCAN_POST
  SCAN_POST --> GUARD --> DOCAI
  DOCAI -->|"jobId"| HOOK
  HOOK --> PROG
  HOOK -->|"GET /api/scan/[jobId] every 2.5s"| SCAN_GET
  SCAN_GET --> DOCAI
  DOCAI -->|"raw extract or parse blocks"| NORM
  NORM -->|"ParsedBill (integer paise)"| CHECKS
  CHECKS -->|"Report (findings <= 3, checks[])"| REP
  HOOK -.->|"extract_failed (1x retry, new UUID)"| SCAN_POST
  HOOK -.->|"ErrorCode"| ERR

  REP -->|"overcharge + (ready or confirmed=true)"| PLAY
  LANG --> PLAY
  PLAY -->|"POST /api/script"| SCRIPT_POST
  SCRIPT_POST --> CHECKS
  CHECKS -->|"rechecked finding"| CHAT
  CHAT --> VAL
  VAL -.->|"invalid / chat failed"| TPL
  VAL -->|"plain spoken text"| TTS
  TPL --> TTS
  TTS -->|"text + optional audioBase64"| PLAY

  ASK --> REC -->|"multipart audio + bill + lang"| ASK_POST
  ASK_POST --> STT
  ASK_POST --> CHECKS
  STT -->|"transcript"| CHAT
  CHAT --> VAL
  VAL -.->|"invalid / chat / empty / no finding"| TPL
  VAL --> TTS
  TPL --> TTS
  TTS -->|"transcript + text + optional audioBase64"| ASK
```

## Stage-by-stage handoff

### 1. Capture & client image preparation (`components/CaptureButton.tsx`, `client/image.ts`)
- **In:** User selects/captures an image file or clicks `"Try a sample bill"` (`/sample-bill.jpg`).
- **Work:** `processBillImage` respects image orientation, resizes the long edge to at most `2200px`, encodes JPEG (`quality: 0.85`, stepping down if needed to stay `<= 3 MB`), and returns both the upload `Blob` and a matching `previewUrl`.
- **Out:** Processed JPEG + `previewUrl` handed to `useScan` (`runScanWorkflow`) so `(0..1)` finding boxes align exactly with the displayed image.

### 2. Scan submission (`POST /api/scan`, `lib/server/guard.ts`, `lib/sarvam/docai.ts`)
- **In:** Multipart `file` plus optional `mode` (`extract` default, `parse` fallback) and `Idempotency-Key` header.
- **Work:**
  1. `lib/server/guard.ts` checks `SCAN_ENABLED`, enforces multipart content type and streaming body-size cap *before* parsing `FormData`, and applies an in-memory sliding rate limit (10 valid submissions / hour / IP per warm instance).
  2. `lib/sarvam/docai.ts` submits to Sarvam DocAI Extract or Parse (`POST /doc-ai/v1/job/parse`).
- **Out:** `{ jobId, mode }` returned to `runScanWorkflow`.
- **Failure modes:** `disabled`, `bad_image`, `busy`, `credits`, `upstream`.

### 3. Status polling & fallback (`client/useScan.ts`, `GET /api/scan/[jobId]`)
- **In:** `jobId` (or dev fixture IDs `fixture-findings`, `fixture-confirm`, `fixture-clean`).
- **Work:**
  1. `runScanWorkflow` polls `GET /api/scan/[jobId]` every `2.5s` up to `90s`.
  2. In `development`, fixture IDs return local JSON from `fixtures/report.*.json` without calling Sarvam.
  3. On completion, `lib/bill/normalise.ts` (for `extract`) or `lib/bill/fallbackMarkdown.ts` (for `parse`) converts the raw DocAI payload into a `ParsedBill` with all money in integer paise (`BigInt` parsing, no `parseFloat`) and preserves unparseable rows in `unreadableRows`.
  4. `lib/checks/index.ts` runs all four deterministic checks (`sum`, `duplicate`, `quantity_rate`, `percentage_base`), caps findings at 3, ranks them, and sets `status: "ready" | "confirm"` based on confidence rules.
- **Out:** `Report { bill, findings, checks }` rendered by `ReportView`.
- **Failure modes:** On `extract_failed`, `runScanWorkflow` automatically retries once with `mode: "parse"` and a fresh UUID `Idempotency-Key`. Missing or ambiguous totals in Parse fallback return `not_a_bill`. Polling timeout surfaces `timeout`.

### 4. Report rendering & confirmation gating (`components/ReportView.tsx`, `FindingCard.tsx`, `ConfirmRow.tsx`, `BillImage.tsx`, `CheckLedger.tsx`)
- **In:** `Report` + `previewUrl`.
- **Work:**
  - `BillImage` draws percentage-positioned red-pen `Box` overlays and `SAMPLE BILL` / `TEXT FALLBACK` stamps.
  - `FindingCard` formats all amounts with `formatPaise` (zero UI arithmetic).
  - `direction === "under"` findings display in the user's favour with **no** script button.
  - `status === "confirm"` findings require explicit user confirmation (`"Yes, it matches"`, plus `"Nothing is missing"` for `sum`) before mounting `ScriptPlayer`. Switching confirmation off immediately hides `ScriptPlayer`.
  - `CheckLedger` lists every `CheckRun` (`PASSED`, `FAILED`, `SKIPPED`) with rows checked and skip reasons.

### 5. Counter script & speech (`POST /api/script`, `components/ScriptPlayer.tsx`)
- **In:** `{ bill, findingId, lang, confirmed }`.
- **Work:**
  1. Server re-runs `lib/checks` (never trusts the client's finding).
  2. Rejects `under` findings (no script) and unconfirmed `confirm` findings (`needs_confirmation`).
  3. Sends placeholder-only prompt (`lib/words/prompt.ts`) to `lib/sarvam/chat.ts`. Bill labels are treated as untrusted data.
  4. `lib/words/validate.ts` rejects any output containing ASCII/Devanagari digits, number words (`hundred`/`thousand`/`lakh`/`सौ`/`हज़ार`/`लाख`), unknown placeholders, missing `{DISPUTED}`, excessive sentence length, or Markdown.
  5. On chat failure or rejected text, falls back to the deterministic template in `lib/words/templates.ts`.
  6. Substitutes paise-formatted amounts, then calls `lib/sarvam/tts.ts` (Bulbul v4 Flash: `ritu_hi_customer_warm` for `hi-IN`, `simran_en_customer` for `en-IN`).
- **Out:** `{ text, audioBase64 | null, source }`. `ScriptPlayer` caches per language, keeps text visible if TTS fails (`audioBase64 === null`), and plays audio strictly on tap.

### 6. Voice follow-up question (`components/AskButton.tsx`, `client/recorder.ts`, `POST /api/ask`)
- **In:** Recorded `audio/webm` or `audio/mp4` (max 15s), `bill`, and `lang`.
- **Work:**
  1. `lib/sarvam/stt.ts` transcribes via Saaras v4 REST (20s timeout, no retry).
  2. Server re-runs `lib/checks` and selects only the highest-ranked finding in code.
  3. Empty transcript or clean bill returns a fixed localized template. Otherwise `chat` -> `validate` -> template fallback -> optional `tts`.
- **Out:** `{ transcript, text, audioBase64 | null }`. Once successful, `AskButton` locks to `"1 OF 1 USED"` for that bill.
