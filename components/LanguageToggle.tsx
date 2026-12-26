// Lane: G — Accessible language selector toggle for Hindi (hi-IN) and English (en-IN) scripts and voice answers.
"use client";

import type { Lang } from "@/lib/contract";

export interface LanguageToggleProps {
  value: Lang;
  onChange: (language: Lang) => void;
  disabled?: boolean;
}

const LANGUAGES: Array<{ code: Lang; label: string; tag: string }> = [
  { code: "hi-IN", label: "हिन्दी", tag: "HI" },
  { code: "en-IN", label: "English", tag: "EN" },
];

export function LanguageToggle({
  value,
  onChange,
  disabled = false,
}: LanguageToggleProps) {
  return (
    <div
      className="lang-toggle"
      role="group"
      aria-label="Script and voice language"
    >
      {LANGUAGES.map((lang) => {
        const active = value === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            className={`btn lang-toggle-btn ${active ? "btn-primary" : "btn-secondary"}`}
            onClick={() => onChange(lang.code)}
          >
            <span>{lang.label}</span>
            <span className="mono-label">{lang.tag}</span>
          </button>
        );
      })}
    </div>
  );
}
