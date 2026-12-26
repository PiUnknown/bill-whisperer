<!-- Lane: C | Product and technical specification for bill-whisperer. -->
# SPEC.md

## Product scope

Bill Whisperer checks one photographed Indian residential electricity bill. It uses deterministic arithmetic to identify at most three findings and gives the user a short line to say at the counter. The language model can draft wording only; it cannot create, rank, or alter findings.

The initial release has no login, account, history, file storage, database, or other AI provider. Sarvam is the only AI provider. Money is represented as integer paise throughout the backend.

## API contract

- `POST /api/scan` accepts multipart `image` (JPEG, at most 3 MB) and `mode` (`extract` or `parse`), with an `Idempotency-Key` header. It returns `{ jobId, mode }`.
- `GET /api/scan/[jobId]?mode=...` returns processing, done with a `Report`, extraction failure, or a typed failure.
- `POST /api/script` accepts a bill, finding ID, language, and confirmation flag. It returns text, optional base64 audio, and whether a template was used.
- `POST /api/ask` accepts audio, a bill JSON string, and language. It returns the transcript, answer, and optional base64 audio.
- Errors use an HTTP status and `{ code }`, where `code` is an `ErrorCode` from `lib/contract.ts`.

The scan route submits extract jobs to Sarvam DocAI when `SARVAM_API_KEY` is configured. If extraction fails, the client retries once in Parse mode, and the backend rebuilds the documented page blocks into rows for deterministic checks. The script route re-runs the deterministic checks, gates confirmation findings, and uses Sarvam only to draft placeholder-based wording; validation rejects ungrounded output and templates provide the fallback. TTS audio is optional. The ask route transcribes one short recording, re-runs the checks, and explains only the highest-ranked finding using the same placeholder validator and template fallback. Scan submissions can be disabled with `SCAN_ENABLED=false`; an in-memory limit allows ten scans per IP per hour per server instance.

## Arithmetic and findings

The four checks are sum, duplicate, quantity/rate, and percentage/base. They use integer arithmetic and half-away-from-zero rounding. A check with no eligible rows is skipped with a reason. Findings with uncertain values, all sum findings, and all parse-fallback findings require user confirmation. Overcharges rank before undercharges; only the top three are returned.

## Test plan (all true before recording)

- Each check has tests at the threshold, one paisa over it, with a negative row, and with a missing field (skipped, not passed).
- A grep of `lib/money.ts` and `lib/checks` finds no `parseFloat` and no decimal arithmetic on money.
- The validator rejects ASCII and Devanagari digits, "hundred", "thousand", "lakh", "crore", "सौ", "हज़ार", "लाख", "करोड़", unknown placeholders, and a missing `{DISPUTED}`.
- The sample bill gives exactly the two planted findings in 5 out of 5 live runs.
- Three real correct bills give zero ready findings. This is the most important line here.
- A blurred photo, a restaurant bill and a selfie each give a clear message and no finding.
- With the chat call forced to fail, the template speaks. With TTS forced to fail, text still shows.
- Full flow works on an Android phone on mobile data, photo to audio in under 45 seconds.
- You have listened to every template and three generated lines, and the amounts are read correctly.
- A fresh clone runs from the README. No key or real bill in git history.
