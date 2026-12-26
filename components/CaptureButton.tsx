// Lane: G — Large camera/file capture button with a secondary "Try a sample bill" trigger below it.
"use client";

import { useId, type ChangeEvent } from "react";

export interface CaptureButtonProps {
  onFileSelected: (file: File) => void;
  onSampleSelected: () => void;
  disabled?: boolean;
  buttonLabel?: string;
}

export function CaptureButton({
  onFileSelected,
  onSampleSelected,
  disabled = false,
  buttonLabel = "Photograph electricity bill",
}: CaptureButtonProps) {
  const inputId = useId();

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) {
      onFileSelected(file);
    }
  }

  return (
    <section className="capture-panel" aria-label="Scan electricity bill">
      <label
        htmlFor={inputId}
        className={`btn btn-primary capture-label ${disabled ? "is-disabled" : ""}`}
      >
        <input
          id={inputId}
          type="file"
          accept="image/*"
          capture="environment"
          disabled={disabled}
          onChange={handleFileChange}
          className="sr-only"
        />
        <span>{buttonLabel}</span>
      </label>

      <div className="sample-link-wrap">
        <button
          type="button"
          className="sample-link"
          disabled={disabled}
          onClick={onSampleSelected}
        >
          Try a sample bill
        </button>
      </div>
    </section>
  );
}
