# Sarvam API notes

Base URL: `https://api.sarvam.ai`. Requests use the `api-subscription-key` header. Keep `SARVAM_API_KEY` server-side and never log bill contents.

## Document AI extraction

- Submit: `POST /doc-ai/v1/job/extract`, multipart `file` plus `schema` as a JSON string, `model=sarvam-vision-v1`, `mode=basic`, `language=en-IN`, and `output_format=json`. The verified submission response has `job_id`, `status`, and `run_id`.
- Poll: `GET /doc-ai/v1/job/{job_id}/status`. Extract jobs move through `pending` and `running`, then end as `completed`, `partially_completed`, `failed`, or `rejected`.
- Read results: `GET /doc-ai/v1/job/{job_id}/results`; JSON is the default. Extract results have `type`, `job_id`, `status`, `usage`, `result`, `annotations`, `source_map`, `version`, and `documents`. `annotations` mirrors `result`; each field has confidence and `sources[].bbox_norm` coordinates. Missing fields are null with confidence zero.
- **verify** the annotation shape for arrays of objects at runtime. The published examples document scalar annotations but do not show nested array-item annotations.
- Parse fallback: the current documented route is `POST /doc-ai/v1/job/parse` (the UI calls the pipeline `digitise`, but `/job/digitise` is not the current documented route). Submit multipart `file`, `model=sarvam-vision-v1`, `content_type=printed`, `language=en-IN`, and `output_format=md`, then use the same status and results routes. Parse results return `documents[].pages[].blocks[]`; each block includes `text`, `layout_tag`, `reading_order`, `coordinates`, and `bbox_norm`. Table block `text` is HTML. The fallback rebuilds Markdown-style rows from these blocks and normalises them deterministically.

## Speech and chat

- Chat: `POST /v1/chat/completions`, model `sarvam-105b`, `reasoning_effort=null`, temperature `0.2`, `max_tokens=400`. The response text is `choices[0].message.content`.
- TTS: `POST /text-to-speech`, JSON fields `text`, `language_code`, `model=bulbul:v4-flash`, `speaker`, and `output_audio_codec=mp3`. Audio is returned in `audios[0]` as base64. Verified speakers: `ritu_hi_customer_warm` for `hi-IN` and `simran_en_customer` for `en-IN`.
- STT: `POST /speech-to-text`, multipart `file`, `model=saaras:v4`, `mode=transcribe`, and `language_code`. Transcript is returned in `transcript`. WebM and MP4/M4A are accepted. REST limit is 30 seconds.

## Timeouts and retries

Submit timeout: 20 seconds, with one retry for network failure, HTTP 429, or HTTP 503; honour `Retry-After` and reuse the same `Idempotency-Key`. Status: 8 seconds. Results: 15 seconds. Chat: 12 seconds. TTS: 15 seconds. STT: 20 seconds. Other calls are not retried.

The endpoint and field notes above were checked against Sarvam's live docs. The nested Extract annotation shape for arrays remains **verify** because the published examples do not establish it.

Step 3's `fixtures/extract-response.json` is explicitly marked as a synthetic mock because `SARVAM_API_KEY` was unavailable; no live bill was sent.
