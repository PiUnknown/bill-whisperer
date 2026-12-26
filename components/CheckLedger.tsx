// Lane: G — Renders the deterministic check ledger showing passed, failed, or skipped checks and rows checked.
import type { CheckKind, CheckRun } from "@/lib/contract";

export interface CheckLedgerProps {
  checks: CheckRun[];
}

const CHECK_LABELS: Record<CheckKind, string> = {
  sum: "Line items add up to total",
  duplicate: "No duplicate charge lines",
  quantity_rate: "Units × rate matches line amount",
  percentage_base: "Tax % of base matches tax amount",
};

const STATE_LABELS: Record<CheckRun["state"], string> = {
  passed: "PASSED",
  failed: "FAILED",
  skipped: "SKIPPED",
};

export function CheckLedger({ checks }: CheckLedgerProps) {
  return (
    <section className="audit-section" aria-labelledby="check-ledger-heading">
      <div className="audit-section-head">
        <h2 id="check-ledger-heading" className="mono-label">
          Check Ledger
        </h2>
        <span className="mono-label">{checks.length} checks</span>
      </div>

      <ul className="ledger-list">
        {checks.map((run) => (
          <li key={run.check} className="ledger-row ledger-row-check">
            <div className="ledger-row-main">
              <span className="ledger-row-label">{CHECK_LABELS[run.check]}</span>
              <span className="ledger-row-sub">
                {run.rowsChecked}{" "}
                {run.rowsChecked === 1 ? "row checked" : "rows checked"}
                {run.reason ? ` — ${run.reason}` : ""}
              </span>
            </div>
            <span
              className={`ledger-row-value ${run.state === "failed" ? "is-error" : ""}`}
            >
              {STATE_LABELS[run.state]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
