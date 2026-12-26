// Lane: G — Accessible scan progress indicator with 90s budget readout and cancel button.
"use client";

import { useEffect, useState } from "react";
import type { ScanMode } from "@/client/useScan";

export interface ScanProgressProps {
  phase: "preparing" | "submitting" | "polling";
  mode?: ScanMode;
  isSample?: boolean;
  onCancel: () => void;
}

function describePhase(
  phase: ScanProgressProps["phase"],
  mode: ScanMode | undefined,
): { title: string; detail: string } {
  if (phase === "preparing") {
    return {
      title: "Preparing photo",
      detail: "Checking orientation and sizing JPEG under 3 MB.",
    };
  }
  if (phase === "submitting" && mode === "parse") {
    return {
      title: "Switching to text fallback",
      detail: "Structured extraction could not read every column; retrying once.",
    };
  }
  if (phase === "submitting") {
    return {
      title: "Uploading bill photo",
      detail: "Sending the processed JPEG for arithmetic audit.",
    };
  }
  if (mode === "parse") {
    return {
      title: "Reading text fallback",
      detail: "Checking line items and totals against printed figures.",
    };
  }
  return {
    title: "Auditing bill arithmetic",
    detail: "Checking sums, duplicate charges, units × rate, and taxes.",
  };
}

export function ScanProgress({
  phase,
  mode,
  isSample = false,
  onCancel,
}: ScanProgressProps) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    setSeconds(0);
    const id = setInterval(() => {
      setSeconds((prev) => (prev < 90 ? prev + 1 : 90));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const copy = describePhase(phase, mode);

  return (
    <section
      className="audit-section progress-panel"
      aria-labelledby="scan-progress-heading"
      aria-busy="true"
    >
      <div className="audit-section-head">
        <h2 id="scan-progress-heading" className="mono-label">
          Audit In Progress
        </h2>
        <span className="mono-label mono-figure">{seconds}s / 90s</span>
      </div>

      <div className="progress-body" role="status" aria-live="polite">
        <div className="progress-badges">
          {isSample ? <span className="audit-stamp">SAMPLE BILL</span> : null}
          {mode ? (
            <span className="audit-stamp">
              {mode === "parse" ? "MODE: PARSE" : "MODE: EXTRACT"}
            </span>
          ) : null}
        </div>
        <p className="progress-title">{copy.title}</p>
        <p className="audit-subtitle">{copy.detail}</p>
      </div>

      <button type="button" className="btn btn-secondary" onClick={onCancel}>
        Cancel scan
      </button>
    </section>
  );
}
