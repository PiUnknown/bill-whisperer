# Codex change log

## Step 1 — backend scaffold

- Added the shared bill, finding, error, and API response types.
- Implemented browser-safe integer-paise parsing and Indian INR formatting.
- Added findings, confirmation, and clean report fixtures and connected fixture-backed scan status routes.
- Added response-shaped script and ask mocks, setup notes, environment examples, and money/route coverage.
- Configured Vitest's runner loader so the suite starts inside the Windows workspace sandbox.
- Documented the product/API scope and supplied Sarvam endpoint notes, marking unverified details explicitly.

## Step 2 — deterministic checks

- Implemented sum, duplicate, quantity/rate, and percentage/base checks with integer rounding and typed check outcomes. Incomplete sum inputs skip safely.
- Added finding confidence/confirmation rules, ranking and three-finding cap, plus threshold, signed-value, missing-field, and ranking tests.

## Step 3 — DocAI extraction

- Added the constrained string-only extraction schema, timed/retrying Sarvam HTTP helper, DocAI submission/status/results calls, and extraction response normalisation.
- Connected scan submission and polling to Sarvam and deterministic checks; added route and normalisation tests.
- Saved an explicitly labelled synthetic extract response because the API key was unavailable.
- Normalisation drops total, subtotal, and net payable rows before applying the minimum-row rule.

## Step 4 — counter wording and speech

- Added placeholder-only chat prompts, output validation for numeric, placeholder, sentence-length, and Markdown rules, Hindi and English fallback templates, and Sarvam TTS audio.
- Script requests re-run deterministic checks, require confirmation for confirm findings, and return no script for under findings.
- Chat failure or rejected wording uses a template; TTS failure leaves the text response available.

## Step 5 — voice follow-up

- Added the Sarvam Saaras v4 REST transcription call and multipart ask route.
- Ask re-runs bill checks and explains only the highest-ranked finding with the shared placeholder validator; checked template text covers chat failure, no finding, and inaudible input.
- TTS audio is optional, and upstream STT errors use the shared typed response codes.

## Step 6 — Parse fallback and scan guard

- Added Sarvam DocAI Parse submission and deterministic row extraction from documented result blocks and charge tables, plus scan enabled, streaming multipart/body-size, and per-IP rate guards with coverage.
- Tightened Parse table header matching so a “Total current charges” row is not mistaken for a charge column; covered the charge-header variant.
- Completed the README's Sarvam product, calling file, and purpose table; both extraction fixtures are explicitly synthetic when no key is available.

## Step 6 review fixes

- Preserved unreadable no-header table rows and charge-like plain-text rows without money tokens in `unreadableRows`, with coverage that the sum check skips on incomplete Parse data and metadata lines stay excluded.
- Added `Current bill charges` to accepted explicit current-total labels with a fixture test.
