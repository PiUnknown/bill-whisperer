// Lane: G — Single-screen carbon-copy audit workspace wired to capture, scan polling, LanguageToggle, ScriptPlayer, and dev-only fixtures.
"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang, Report } from "@/lib/contract";
import findingsFixture from "@/fixtures/report.findings.json";
import confirmFixture from "@/fixtures/report.confirm.json";
import cleanFixture from "@/fixtures/report.clean.json";
import { useScan } from "@/client/useScan";
import { AskButton } from "@/components/AskButton";
import { CaptureButton } from "@/components/CaptureButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ReportView } from "@/components/ReportView";
import { ScanProgress } from "@/components/ScanProgress";
import { ScriptPlayer } from "@/components/ScriptPlayer";

type FixtureKey = "findings" | "confirm" | "clean";

const IS_DEV = process.env.NODE_ENV === "development";

const DEV_FIXTURES: Record<FixtureKey, Report> = {
  findings: findingsFixture as Report,
  confirm: confirmFixture as Report,
  clean: cleanFixture as Report,
};

const FIXTURE_OPTIONS: Array<{ key: FixtureKey; label: string }> = [
  { key: "findings", label: "Findings" },
  { key: "confirm", label: "Confirm" },
  { key: "clean", label: "Clean" },
];

function isFixtureKey(value: string | null): value is FixtureKey {
  return value === "findings" || value === "confirm" || value === "clean";
}

export default function HomePage() {
  const { state, startFileScan, startSampleScan, reset } = useScan();
  const [language, setLanguage] = useState<Lang>("en-IN");
  const [devFixture, setDevFixture] = useState<FixtureKey | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  function returnToCapture() {
    reset();
    requestAnimationFrame(() => {
      mainRef.current?.focus();
    });
  }

  useEffect(() => {
    if (!IS_DEV) return;
    const param = new URLSearchParams(window.location.search).get("fixture");
    if (isFixtureKey(param)) {
      setDevFixture(param);
    }
  }, []);

  function selectDevFixture(next: FixtureKey | null) {
    if (!IS_DEV) return;
    reset();
    setDevFixture(next);
    const url = new URL(window.location.href);
    if (next) {
      url.searchParams.set("fixture", next);
    } else {
      url.searchParams.delete("fixture");
    }
    window.history.replaceState(null, "", url.toString());
  }

  function handleFileSelected(file: File) {
    if (IS_DEV && devFixture) setDevFixture(null);
    void startFileScan(file);
  }

  function handleSampleSelected() {
    if (IS_DEV && devFixture) setDevFixture(null);
    void startSampleScan();
  }

  function handleRetake() {
    if (IS_DEV && devFixture) {
      selectDevFixture(null);
      requestAnimationFrame(() => {
        mainRef.current?.focus();
      });
      return;
    }
    returnToCapture();
  }

  const isBusy =
    state.status === "preparing" ||
    state.status === "submitting" ||
    state.status === "polling";

  const activeReport =
    state.status === "done"
      ? state.report
      : IS_DEV && devFixture
        ? DEV_FIXTURES[devFixture]
        : null;

  const activeImageSrc =
    state.status === "done"
      ? state.previewUrl
      : IS_DEV && devFixture
        ? "/sample-bill.jpg"
        : null;

  const activeIsSample =
    state.status === "done" ? state.isSample : Boolean(IS_DEV && devFixture);

  const reportKey =
    state.status === "done" ? state.previewUrl : (devFixture ?? "none");

  let statusBadge = "READY";
  let announcement = "Bill Whisperer audit sheet ready.";
  if (state.status === "preparing") {
    statusBadge = "PREPARING";
    announcement = "Preparing bill photo.";
  } else if (state.status === "submitting" || state.status === "polling") {
    statusBadge = state.mode === "parse" ? "PARSE" : "SCANNING";
    announcement =
      state.mode === "parse"
        ? "Retrying bill audit using text fallback."
        : "Auditing bill arithmetic.";
  } else if (state.status === "error") {
    statusBadge = "ERROR";
    announcement = `Audit stopped with error ${state.code}.`;
  } else if (state.status === "done") {
    statusBadge =
      state.report.findings.length === 0
        ? "CLEAN"
        : `${state.report.findings.length} FLAGGED`;
    announcement =
      state.report.findings.length === 0
        ? "Audit complete. The arithmetic adds up."
        : `Audit complete. ${state.report.findings.length} findings shown.`;
  } else if (IS_DEV && devFixture) {
    statusBadge = `FIXTURE: ${devFixture.toUpperCase()}`;
    announcement = `Showing development fixture ${devFixture}.`;
  }

  return (
    <main
      id="main-content"
      ref={mainRef}
      tabIndex={-1}
      className="audit-sheet"
    >
      <header className="audit-header">
        <div className="audit-header-top">
          <div>
            <p className="audit-kicker">Carbon-Copy Audit // INR</p>
            <h1 className="audit-title">Bill Whisperer</h1>
          </div>
          <span
            className={`mono-label ${state.status === "error" ? "is-error" : ""}`}
            aria-label="Audit sheet status"
          >
            {statusBadge}
          </span>
        </div>
        <p className="audit-subtitle">
          Photograph an electricity bill to check its arithmetic and get the line
          to say at the counter.
        </p>
        <LanguageToggle value={language} onChange={setLanguage} />
      </header>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </div>

      {IS_DEV ? (
        <nav aria-label="Development fixtures" className="dev-fixture-bar">
          <span className="mono-label">Dev Fixtures</span>
          <div className="dev-fixture-links">
            {FIXTURE_OPTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`btn dev-fixture-link ${
                  devFixture === item.key && state.status === "idle"
                    ? "btn-primary"
                    : "btn-secondary"
                }`}
                aria-pressed={devFixture === item.key && state.status === "idle"}
                onClick={() => selectDevFixture(item.key)}
              >
                {item.label}
              </button>
            ))}
            {devFixture ? (
              <button
                type="button"
                className="btn btn-secondary dev-fixture-link"
                onClick={() => selectDevFixture(null)}
              >
                Clear
              </button>
            ) : null}
          </div>
        </nav>
      ) : null}

      {isBusy ? (
        <ScanProgress
          phase={state.status}
          mode={state.status === "preparing" ? undefined : state.mode}
          isSample={state.isSample}
          onCancel={returnToCapture}
        />
      ) : null}

      {state.status === "error" ? (
        <>
          <ErrorNotice
            code={state.code}
            onRetryPhoto={returnToCapture}
            onTrySample={handleSampleSelected}
            onDismiss={returnToCapture}
          />
          <CaptureButton
            onFileSelected={handleFileSelected}
            onSampleSelected={handleSampleSelected}
            buttonLabel="Try another bill photo"
          />
        </>
      ) : null}

      {activeReport ? (
        <>
          <ReportView
            key={reportKey}
            report={activeReport}
            imageSrc={activeImageSrc}
            isSample={activeIsSample}
            onRetake={handleRetake}
            renderScriptSlot={(finding, userConfirmed) => (
              <ScriptPlayer
                bill={activeReport.bill}
                findingId={finding.id}
                language={language}
                confirmed={finding.status === "confirm" ? userConfirmed : false}
              />
            )}
            askSlot={
              <AskButton bill={activeReport.bill} language={language} />
            }
          />
          <section className="audit-section" aria-label="Scan another bill">
            <CaptureButton
              onFileSelected={handleFileSelected}
              onSampleSelected={handleSampleSelected}
              buttonLabel="Scan another bill"
            />
          </section>
        </>
      ) : null}

      {!isBusy && state.status !== "error" && !activeReport ? (
        <CaptureButton
          onFileSelected={handleFileSelected}
          onSampleSelected={handleSampleSelected}
        />
      ) : null}

      <footer className="audit-footer">
        All amounts checked in integer paise. No data stored.
      </footer>
    </main>
  );
}
