# Bill Whisperer

Backend for a hackathon app that checks the arithmetic on one photographed Indian residential electricity bill and prepares a short spoken counter script. Findings come only from deterministic checks. Sarvam handles bill reading and speech; it never decides findings.

## Local setup

Requirements: Node.js and npm.

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set `SARVAM_API_KEY` in `.env.local` for Sarvam calls. Keep that file private. Set `SCAN_ENABLED=false` to disable scan submissions; scan requests are limited to ten per IP per hour in each warm server instance.

## Commands

```powershell
npm run typecheck
npm test
npm run build
```

Vitest includes both `tests/**/*.test.ts` and `client/**/*.test.ts`.

## Sarvam products used

| Sarvam product | Calling file | Why it is used |
| --- | --- | --- |
| Document AI Extract | `lib/sarvam/docai.ts` | Reads the bill fields defined by the string-only extraction schema. |
| Document AI Parse | `lib/sarvam/docai.ts` | Reads the page text and tables when Extract fails; code rebuilds rows from the returned blocks. |
| Chat Completions (`sarvam-105b`) | `lib/sarvam/chat.ts` | Drafts placeholder-based counter wording and explains an existing deterministic finding. |
| Bulbul v4 Flash | `lib/sarvam/tts.ts` | Converts validated wording or explanation text into optional audio. |
| Saaras v4 | `lib/sarvam/stt.ts` | Transcribes the user's short spoken follow-up question. |

`fixtures/extract-response.json` and `fixtures/parse-response.json` are explicitly labelled synthetic mocks because no Sarvam key was available; no bill was sent to Sarvam during local implementation.
