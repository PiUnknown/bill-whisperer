// Lane: G — Renders rows involved in an unconfirmed finding and gates /api/script behind user confirmation.
"use client";

import { useState } from "react";
import type { Finding, LineItem, ParsedBill, Tax } from "@/lib/contract";
import { formatPaise } from "@/lib/money";

export interface ConfirmRowProps {
  finding: Finding;
  bill: ParsedBill;
  onConfirm?: (findingId: string) => void;
  onConfirmChange?: (findingId: string, confirmed: boolean) => void;
  onRetake?: () => void;
}

interface DisplayRow {
  id: string;
  label: string;
  amountText: string;
  detail: string | null;
}

function formatLineDetail(line: LineItem): string | null {
  if (line.quantityMilli && line.rateE4) {
    return `${line.quantityMilli.raw} × ${line.rateE4.raw}`;
  }
  return null;
}

function formatTaxDetail(tax: Tax): string | null {
  if (tax.percentE4 && tax.base) {
    return `${tax.percentE4.raw} of ${tax.base.raw}`;
  }
  return null;
}

function collectRows(finding: Finding, bill: ParsedBill): DisplayRow[] {
  const lineRows: DisplayRow[] = bill.lines.map((line) => ({
    id: line.id,
    label: line.label.value,
    amountText: formatPaise(line.amount.value),
    detail: formatLineDetail(line),
  }));

  const taxRows: DisplayRow[] = bill.taxes.map((tax) => ({
    id: tax.id,
    label: tax.label.value,
    amountText: formatPaise(tax.amount.value),
    detail: formatTaxDetail(tax),
  }));

  const allRows = [...lineRows, ...taxRows];

  if (finding.check === "sum") {
    return [
      ...allRows,
      {
        id: "TOTAL",
        label: "Printed bill total",
        amountText: formatPaise(bill.printedTotal.value),
        detail: null,
      },
    ];
  }

  const wanted = new Set(finding.rowIds);
  const matched = allRows.filter((row) => wanted.has(row.id));
  return matched.length > 0 ? matched : allRows;
}

export function ConfirmRow({
  finding,
  bill,
  onConfirm,
  onConfirmChange,
  onRetake,
}: ConfirmRowProps) {
  const isSum = finding.check === "sum";
  const rows = collectRows(finding, bill);

  const [paperMatches, setPaperMatches] = useState<"yes" | "no" | null>(null);
  const [nothingMissing, setNothingMissing] = useState<"yes" | "no" | null>(
    null,
  );

  const needsRetake =
    paperMatches === "no" || (isSum && nothingMissing === "no");
  const isConfirmed =
    paperMatches === "yes" && (!isSum || nothingMissing === "yes");

  function notify(nextConfirmed: boolean) {
    onConfirmChange?.(finding.id, nextConfirmed);
    if (nextConfirmed) {
      onConfirm?.(finding.id);
    }
  }

  function handlePaperMatch(choice: "yes" | "no") {
    setPaperMatches(choice);
    const nextConfirmed =
      choice === "yes" && (!isSum || nothingMissing === "yes");
    notify(nextConfirmed);
  }

  function handleMissingChoice(choice: "yes" | "no") {
    setNothingMissing(choice);
    const nextConfirmed = choice === "yes" && paperMatches === "yes";
    notify(nextConfirmed);
  }

  return (
    <div className="confirm-block" aria-label="Verify printed bill rows">
      <p className="confirm-heading mono-label">
        {isSum
          ? "Check all lines read from the paper"
          : "Check the lines involved on the paper"}
      </p>

      <ul className="ledger-list">
        {rows.map((row) => (
          <li key={row.id} className="ledger-row">
            <div className="ledger-row-main">
              <span className="ledger-row-label">
                <span className="row-id-tag">{row.id}</span> {row.label}
              </span>
              {row.detail ? (
                <span className="ledger-row-sub">{row.detail}</span>
              ) : null}
            </div>
            <span className="ledger-row-value">{row.amountText}</span>
          </li>
        ))}
      </ul>

      {bill.unreadableRows.length > 0 ? (
        <p className="confirm-note">
          Unreadable lines noted on scan: {bill.unreadableRows.join(", ")}.
        </p>
      ) : null}

      <div
        className="confirm-question"
        role="group"
        aria-labelledby={`confirm-match-${finding.id}`}
      >
        <p id={`confirm-match-${finding.id}`} className="confirm-prompt">
          Is this exactly what is printed on the paper bill?
        </p>
        <div className="confirm-actions">
          <button
            type="button"
            className={`btn ${paperMatches === "yes" ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={paperMatches === "yes"}
            onClick={() => handlePaperMatch("yes")}
          >
            Yes, it matches
          </button>
          <button
            type="button"
            className={`btn ${paperMatches === "no" ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={paperMatches === "no"}
            onClick={() => handlePaperMatch("no")}
          >
            No, it differs
          </button>
        </div>
      </div>

      {isSum && paperMatches !== "no" ? (
        <div
          className="confirm-question"
          role="group"
          aria-labelledby={`confirm-missing-${finding.id}`}
        >
          <p id={`confirm-missing-${finding.id}`} className="confirm-prompt">
            Is any line missing from the list above?
          </p>
          <div className="confirm-actions">
            <button
              type="button"
              className={`btn ${nothingMissing === "yes" ? "btn-primary" : "btn-secondary"}`}
              aria-pressed={nothingMissing === "yes"}
              onClick={() => handleMissingChoice("yes")}
            >
              Nothing is missing
            </button>
            <button
              type="button"
              className={`btn ${nothingMissing === "no" ? "btn-primary" : "btn-secondary"}`}
              aria-pressed={nothingMissing === "no"}
              onClick={() => handleMissingChoice("no")}
            >
              A line is missing
            </button>
          </div>
        </div>
      ) : null}

      {needsRetake ? (
        <div className="confirm-retake" role="status">
          <p className="confirm-retake-text">
            Do not raise this at the counter yet. Retake a clearer photo with
            all lines in frame.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onRetake?.()}
          >
            Retake photo
          </button>
        </div>
      ) : null}

      {isConfirmed ? (
        <p className="confirm-verified mono-label" role="status">
          Paper lines confirmed — counter script unlocked.
        </p>
      ) : null}
    </div>
  );
}
