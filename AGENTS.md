# AGENTS.md

1. Before editing, read `AGENTS.md`, `docs/SPEC.md`, `docs/SARVAM.md`, `Flow.md`, and `Decisions.md`.
2. Edit only files your lane owns. If you need a change elsewhere, stop and write the request for the human.
4. Before committing, show the diff and the full test output, then wait for approval.
5. Money is integer paise. No floats for money. No `parseFloat` on any printed value.
6. The model decides nothing. Only `lib/checks` creates findings.
7. Never invent a Sarvam endpoint, parameter or response field. Mark doubts "verify" in `docs/SARVAM.md`.
8. No new dependencies without asking. No database, no auth, no storage, no other AI provider.
9. Never commit keys, real bills, or personal data.
10. Small commits with plain messages that say what changed.

## Project memory files

After every change, small or large, and before you commit, update these three files at the repo root. They are the single combined record for both Codex (`C`) and Gemini (`G`) so an engineer gets the full project context in one place without digging into lane folders.

- **`ChangeLog.md`** (append-only): One entry per change. Date and time, the lane tag (`C` for Codex or `G` for Gemini), the files touched, one line on what changed, and the output that proves it (typecheck and tests). A small edit gets an entry too, not only the big ones.
- **`Flow.md`** (keep current): How the app actually works right now. The request path end to end, what each stage hands to the next, and where it fails. Keep one Mermaid diagram of that flow and keep it true. If your change alters the flow, update the explanation and diagram in the same commit.
- **`Decisions.md`** (append-only): Every choice a future reader would otherwise have to guess, from both Codex (`C`) and Gemini (`G`). What you chose, what you rejected, and one line of why. If you change your mind later, add a new entry saying so and leave the old one alone.

Rules that make it work:
- For `ChangeLog.md` and `Decisions.md`: append only, never rewrite, reorder, or delete earlier entries.
- One entry per change, not one per day.
- The entry lands in the same commit as the change.
- If you cannot describe the change in one line, it is too big, split it.
- Keep `docs/codex/` and `docs/gemini/` in place for anything those lanes want to keep; they are no longer the record.
