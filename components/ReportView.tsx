// Lane: G — Renders the complete carbon-copy audit report: bill photo, up to 3 findings or clean state, and check ledger.
"use client";

import { useState, type ReactNode } from "react";
import type { Finding, Report } from "@/lib/contract";
import { formatPaise } from "@/lib/money";
import { BillImage } from "@/components/BillImage";
import { FindingCard } from "@/components/FindingCard";
import { CheckLedger } from "@/components/CheckLedger";

export interface ReportViewProps {
  report: Report;
  imageSrc: string | null;
  isSample?: boolean;
  onRetake?: () => void;
  renderScriptSlot?: (finding: Finding, userConfirmed: boolean) => ReactNode;
  askSlot?: ReactNode;
}

const MAX_FINDINGS = 3;

export function ReportView({
  report,
  imageSrc,
  isSample = false,
  onRetake,
  renderScriptSlot,
  askSlot,
}: ReportViewProps) {
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});

  const visibleFindings = report.findings.slice(0, MAX_FINDINGS);
  const allBoxes = visibleFindings.flatMap((finding) => finding.boxes);
  const totalLines = report.bill.lines.length + report.bill.taxes.length;

  function handleConfirmChange(findingId: string, confirmed: boolean) {
    setConfirmedIds((prev) => ({ ...prev, [findingId]: confirmed }));
  }

  return (
    <div className="report-view">
      <BillImage
        imageSrc={imageSrc}
        boxes={allBoxes}
        isSample={isSample}
        source={report.bill.source}
      />

      <section className="audit-section" aria-labelledby="bill-summary-heading">
        <div className="audit-section-head">
          <h2 id="bill-summary-heading" className="mono-label">
            Bill Summary
          </h2>
          <span className="mono-label">{totalLines} lines read</span>
        </div>
        <dl className="finding-ledger">
          <div className="ledger-row">
            <dt className="ledger-row-label">Printed total</dt>
            <dd className="ledger-row-value">
              {formatPaise(report.bill.printedTotal.value)}
            </dd>
          </div>
        </dl>
      </section>

      {visibleFindings.length === 0 ? (
        <section
          className="audit-section clean-report"
          aria-labelledby="clean-report-heading"
        >
          <div className="audit-section-head">
            <h2 id="clean-report-heading" className="mono-label">
              Audit Result
            </h2>
            <span className="mono-label">NO ERRORS</span>
          </div>
          <p className="clean-headline">The arithmetic adds up.</p>
          <p className="audit-subtitle">
            All arithmetic checks run on the printed figures passed.
          </p>
          <p className="clean-caveat" role="note">
            Note: Tariff rates and meter readings were not verified — only the
            printed arithmetic was checked.
          </p>
        </section>
      ) : (
        <section
          className="audit-section"
          aria-labelledby="findings-heading"
        >
          <div className="audit-section-head">
            <h2 id="findings-heading" className="mono-label">
              Findings
            </h2>
            <span className="mono-label is-error">
              {visibleFindings.length} of {report.findings.length} shown
            </span>
          </div>

          <div className="findings-list">
            {visibleFindings.map((finding, index) => {
              const userConfirmed = Boolean(confirmedIds[finding.id]);
              return (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  index={index}
                  bill={report.bill}
                  confirmed={userConfirmed}
                  onConfirmChange={handleConfirmChange}
                  onRetake={onRetake}
                  scriptSlot={renderScriptSlot?.(finding, userConfirmed)}
                />
              );
            })}
          </div>
        </section>
      )}

      <CheckLedger checks={report.checks} />

      {report.bill.unreadableRows.length > 0 ? (
        <section
          className="audit-section"
          aria-labelledby="unreadable-rows-heading"
        >
          <div className="audit-section-head">
            <h2 id="unreadable-rows-heading" className="mono-label">
              Unreadable Rows
            </h2>
            <span className="mono-label">
              {report.bill.unreadableRows.length}
            </span>
          </div>
          <ul className="ledger-list">
            {report.bill.unreadableRows.map((rowText, idx) => (
              <li key={`${rowText}-${idx}`} className="ledger-row">
                <span className="ledger-row-label">{rowText}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {askSlot ? <div className="ask-slot">{askSlot}</div> : null}
    </div>
  );
}
