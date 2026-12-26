// Lane: G — Accessible error notice mapping every ErrorCode to a plain sentence and clear next action.
"use client";

import type { ErrorCode } from "@/lib/contract";

export interface ErrorNoticeProps {
  code: ErrorCode;
  onRetryPhoto?: () => void;
  onTrySample?: () => void;
  onDismiss?: () => void;
}

interface ErrorCopy {
  title: string;
  sentence: string;
  nextAction: string;
  buttonLabel: string;
  actionKind: "retake" | "sample" | "dismiss";
}

const ERROR_COPY: Record<ErrorCode, ErrorCopy> = {
  bad_image: {
    title: "Photo could not be read",
    sentence: "The selected image was unreadable, empty, or over 3 MB.",
    nextAction: "Take a sharp, well-lit photo of the bill and try again.",
    buttonLabel: "Retake photo",
    actionKind: "retake",
  },
  not_a_bill: {
    title: "Not an electricity bill",
    sentence:
      "This photo does not look like an Indian residential electricity bill.",
    nextAction:
      "Frame the printed charges table clearly and photograph the bill again.",
    buttonLabel: "Try another photo",
    actionKind: "retake",
  },
  busy: {
    title: "Service is busy",
    sentence: "Too many bills are being checked at the moment.",
    nextAction: "Wait a few seconds and scan the bill again.",
    buttonLabel: "Scan again",
    actionKind: "retake",
  },
  credits: {
    title: "Scan quota reached",
    sentence: "The reading service is temporarily out of credits.",
    nextAction: "Try the sample bill preview or check back later.",
    buttonLabel: "Try sample bill",
    actionKind: "sample",
  },
  timeout: {
    title: "Scan timed out",
    sentence: "Checking this bill took longer than 90 seconds and stopped.",
    nextAction: "Check your connection and scan the bill again.",
    buttonLabel: "Scan again",
    actionKind: "retake",
  },
  upstream: {
    title: "Could not complete reading",
    sentence: "The bill reading service returned an unexpected error.",
    nextAction: "Retake a flat, clear photo of the bill and try again.",
    buttonLabel: "Retake photo",
    actionKind: "retake",
  },
  needs_confirmation: {
    title: "Confirmation needed",
    sentence:
      "Confirm that the printed rows match your paper bill before creating a counter script.",
    nextAction: "Review the highlighted rows and tap 'Yes, it matches'.",
    buttonLabel: "Dismiss notice",
    actionKind: "dismiss",
  },
  disabled: {
    title: "Action unavailable",
    sentence: "This option is disabled in the current configuration.",
    nextAction: "Use the sample bill or return to the main audit sheet.",
    buttonLabel: "Dismiss notice",
    actionKind: "dismiss",
  },
};

export function ErrorNotice({
  code,
  onRetryPhoto,
  onTrySample,
  onDismiss,
}: ErrorNoticeProps) {
  const copy = ERROR_COPY[code];

  function handleAction() {
    if (copy.actionKind === "sample" && onTrySample) {
      onTrySample();
      return;
    }
    if (copy.actionKind === "retake" && onRetryPhoto) {
      onRetryPhoto();
      return;
    }
    onDismiss?.();
  }

  return (
    <section
      className="error-notice"
      role="alert"
      aria-labelledby="error-notice-heading"
    >
      <div className="error-notice-head">
        <span className="mono-label is-error">ERROR // {code}</span>
      </div>
      <h2 id="error-notice-heading" className="error-notice-title">
        {copy.title}
      </h2>
      <p className="error-notice-sentence">{copy.sentence}</p>
      <p className="error-notice-next">{copy.nextAction}</p>

      <div className="error-notice-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleAction}
        >
          {copy.buttonLabel}
        </button>
      </div>
    </section>
  );
}
