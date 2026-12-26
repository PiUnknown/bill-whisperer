// Lane: G — Renders a single bill audit finding (printed, should be, difference) and optional confirmation gate.
"use client";

import type { ReactNode } from "react";
import type { CheckKind, Finding, ParsedBill } from "@/lib/contract";
import { formatPaise } from "@/lib/money";
import { ConfirmRow } from "@/components/ConfirmRow";

export interface FindingCardProps {
  finding: Finding;
  index: number;
  bill: ParsedBill;
  confirmed?: boolean;
  onConfirm?: (findingId: string) => void;
  onConfirmChange?: (findingId: string, confirmed: boolean) => void;
  onRetake?: () => void;
  scriptSlot?: ReactNode;
}

const CHECK_TITLES: Record<CheckKind, string> = {
  sum: "Total sum check",
  duplicate: "Duplicate charge",
  quantity_rate: "Units × rate check",
  percentage_base: "Tax % of base",
};

export function FindingCard({
  finding,
  index,
  bill,
  confirmed = false,
  onConfirm,
  onConfirmChange,
  onRetake,
  scriptSlot,
}: FindingCardProps) {
  const isOver = finding.direction === "over";
  const needsConfirm = finding.status === "confirm" && !confirmed;

  return (
    <article
      className={`finding-card ${isOver ? "finding-card-over" : ""}`}
      aria-labelledby={`finding-title-${finding.id}`}
    >
      <header className="finding-head">
        <span className="mono-label">
          #{index + 1} // {CHECK_TITLES[finding.check]}
        </span>
        <span className={`mono-label ${isOver ? "is-error" : ""}`}>
          {isOver ? "OVERCHARGE" : "IN YOUR FAVOUR"}
        </span>
      </header>

      <h3 id={`finding-title-${finding.id}`} className="finding-title">
        {finding.label}
      </h3>

      <dl className="finding-ledger">
        <div className="ledger-row">
          <dt className="ledger-row-label">Printed</dt>
          <dd className="ledger-row-value">
            {formatPaise(finding.printedPaise)}
          </dd>
        </div>
        <div className="ledger-row">
          <dt className="ledger-row-label">Should be</dt>
          <dd className="ledger-row-value">
            {formatPaise(finding.expectedPaise)}
          </dd>
        </div>
        <div className="ledger-row">
          <dt className={`ledger-row-label ${isOver ? "is-error" : ""}`}>
            Difference
          </dt>
          <dd className={`ledger-row-value ${isOver ? "is-error" : ""}`}>
            {formatPaise(finding.disputedPaise)}
          </dd>
        </div>
        {finding.count !== null ? (
          <div className="ledger-row">
            <dt className="ledger-row-label">Occurrences</dt>
            <dd className="ledger-row-value">{finding.count}×</dd>
          </div>
        ) : null}
      </dl>

      {!isOver ? (
        <p className="finding-favour-note">
          This difference is in your favour ({formatPaise(finding.disputedPaise)}{" "}
          lower than expected). No counter script is needed.
        </p>
      ) : null}

      {isOver && finding.status === "confirm" ? (
        <ConfirmRow
          finding={finding}
          bill={bill}
          onConfirm={onConfirm}
          onConfirmChange={onConfirmChange}
          onRetake={onRetake}
        />
      ) : null}

      {isOver && !needsConfirm ? (
        <div className="finding-script-slot">
          {scriptSlot ?? (
            <p className="mono-label finding-script-ready">
              Counter script ready
            </p>
          )}
        </div>
      ) : null}
    </article>
  );
}
