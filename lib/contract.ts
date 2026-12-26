export type Paise = number;

export interface Box { x1: number; y1: number; x2: number; y2: number }

export interface Read<T> { value: T; raw: string; confidence: number; box: Box | null }

export interface LineItem { id: string; label: Read<string>; amount: Read<Paise>; quantityMilli: Read<number> | null; rateE4: Read<number> | null }

export interface Tax { id: string; label: Read<string>; amount: Read<Paise>; percentE4: Read<number> | null; base: Read<Paise> | null }

export interface ParsedBill { schemaVersion: 1; source: "extract" | "parse_fallback"; currency: "INR"; printedTotal: Read<Paise>; lines: LineItem[]; taxes: Tax[]; unreadableRows: string[] }

export type CheckKind = "sum" | "duplicate" | "quantity_rate" | "percentage_base";

export interface Finding { id: string; check: CheckKind; status: "ready" | "confirm"; direction: "over" | "under"; label: string; rowIds: string[]; printedPaise: Paise; expectedPaise: Paise; disputedPaise: Paise; count: number | null; boxes: Box[]; minConfidence: number }

export interface CheckRun { check: CheckKind; state: "passed" | "failed" | "skipped"; rowsChecked: number; reason: string | null }

export interface Report { bill: ParsedBill; findings: Finding[]; checks: CheckRun[] }

export type Lang = "hi-IN" | "en-IN";

export type ErrorCode = "bad_image" | "not_a_bill" | "busy" | "credits" | "timeout" | "upstream" | "needs_confirmation" | "disabled";

export interface ScanSubmitResponse { jobId: string; mode: "extract" | "parse" }

export type ScanStatusResponse =
  | { state: "processing" }
  | { state: "done"; report: Report }
  | { state: "extract_failed" }
  | { state: "failed"; code: ErrorCode };

export interface ScriptResponse { text: string; audioBase64: string | null; usedTemplate: boolean }

export interface AskResponse { transcript: string; answer: string; audioBase64: string | null }

export interface ErrorResponse { code: ErrorCode }
