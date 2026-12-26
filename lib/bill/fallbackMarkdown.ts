import type { ParsedBill } from "@/lib/contract";
import { parsePaise } from "@/lib/money";
import { NotABillError, normalise } from "./normalise";

type RecordValue = Record<string, unknown>;
interface TableColumns {
  label: number;
  amount: number;
  quantity: number | null;
  rate: number | null;
  percent: number | null;
  base: number | null;
}

const MONEY_TOKEN = /(?:₹\s*|\bRs\.?\s*)\(?-?[\d,]+(?:\.\d{1,2})?(?:\s*CR)?\)?|(?<![\p{L}\p{N}])\(?-?[\d,]+\.\d{1,2}(?:\s*CR)?\)?(?![\p{L}\p{N}])/giu;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeEntity(entity: string, decimal: string, hexadecimal: string): string {
  if (decimal || hexadecimal) {
    const codePoint = decimal ? Number(decimal) : Number.parseInt(hexadecimal, 16);
    if (Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)) {
      return String.fromCodePoint(codePoint);
    }
    return entity;
  }
  const named: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
  return named[entity.slice(1, -1).toLowerCase()] ?? entity;
}

function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);|&#x([0-9a-f]+);|&[a-z]+;/gi, (entity, decimal: string, hexadecimal: string) => decodeEntity(entity, decimal ?? "", hexadecimal ?? ""))
    .replace(/\s+/g, " ")
    .trim();
}

function tableToMarkdown(value: string): string {
  const rows = [...value.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => {
    const cells = [...row[1].matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)].map((cell) => stripHtml(cell[1]));
    return cells.length > 0 ? `| ${cells.join(" | ")} |` : "";
  }).filter(Boolean);
  return rows.length > 0 ? rows.join("\n") : stripHtml(value);
}

function blockText(value: string): string {
  return value.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (table) => tableToMarkdown(table));
}

function markdownFromResults(response: unknown): string {
  if (typeof response === "string") return response;
  if (!isRecord(response) || !Array.isArray(response.documents)) {
    throw new NotABillError("Parse results did not contain document pages.");
  }
  const blocks: Array<{ page: number; order: number; index: number; text: string }> = [];
  let index = 0;
  for (const document of response.documents) {
    if (!isRecord(document) || !Array.isArray(document.pages)) continue;
    for (const page of document.pages) {
      if (!isRecord(page) || !Array.isArray(page.blocks)) continue;
      const pageNumber = typeof page.page_num === "number" ? page.page_num : 0;
      for (const block of page.blocks) {
        if (!isRecord(block) || typeof block.text !== "string") continue;
        blocks.push({
          page: pageNumber,
          order: typeof block.reading_order === "number" ? block.reading_order : index,
          index,
          text: blockText(block.text),
        });
        index += 1;
      }
    }
  }
  if (blocks.length === 0) throw new NotABillError("Parse results did not contain readable text blocks.");
  return blocks.sort((left, right) => left.page - right.page || left.order - right.order || left.index - right.index)
    .map((block) => block.text)
    .join("\n");
}

function cleanHeader(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, " ").trim();
}

function findHeader(cells: string[]): TableColumns | null {
  const headers = cells.map(cleanHeader);
  const label = headers.findIndex((header) => /description|particular|item|service|component|charge name|details/.test(header));
  const amount = headers.findIndex((header) => /(?:^|\s)amount(?:\s|$)|^(?:amt|inr|rupees|rs|charge|charges)(?:\s+(?:inr|rupees|rs))?$|^(?:charge|charges) value(?:\s+(?:inr|rupees|rs))?$/.test(header)
    && !/rate|unit|percent|percentage|taxable|assessable|base/.test(header));
  if (amount < 0) return null;
  const labelIndex = label >= 0 ? label : headers.findIndex((header, index) => index !== amount && header.length > 0);
  if (labelIndex < 0) return null;
  const indexOf = (pattern: RegExp): number | null => {
    const index = headers.findIndex((header) => pattern.test(header));
    return index < 0 ? null : index;
  };
  return {
    label: labelIndex,
    amount,
    quantity: indexOf(/\bqty\b|quantity|units|consumption/),
    rate: indexOf(/rate|per unit/),
    percent: indexOf(/%|percent|percentage|tax rate|duty rate/),
    base: indexOf(/base|taxable|assessable/),
  };
}

function cellsFromPipeLine(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null;
  return trimmed.slice(1, -1).split("|").map((cell) => cell.trim());
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell.replace(/\s/g, "")));
}

function normalizedLabel(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

function isTotalLabel(value: string): boolean {
  const label = normalizedLabel(value);
  if (label.includes("after due date")) return false;
  return [
    "current charges",
    "total current charges",
    "current charges total",
    "current bill charges",
    "current bill total",
    "total current bill charges",
    "current bill charges total",
    "total for current bill charges",
    "bill total",
    "total bill",
  ].includes(label);
}

function isSummaryLabel(value: string): boolean {
  const label = normalizedLabel(value);
  return label === "total" || label === "subtotal" || label === "net payable" || isTotalLabel(value);
}

function isMetadataLabel(value: string): boolean {
  const label = normalizedLabel(value);
  return /(?:^|\s)(?:(?:bill|invoice)\s+(?:no|number|date|month|period|cycle)|consumer\s+(?:no|number|id|name|care)|account\s+(?:no|number|id)|connection\s+(?:no|number|id)|meter\s+(?:no|number|serial|reading|status)|(?:current|previous|present|past|last)\s+reading|reading\s+date|billing\s+(?:date|period|month|cycle)|due\s+date|date|name|address|mobile|phone|email|pincode|pin\s+code|tariff|category|load|sanctioned\s+load|connected\s+load|security\s+deposit|advance|transaction|reference|receipt\s+(?:no|number)|slip\s+(?:no|number)|rr\s+(?:no|number)|gstin|gst\s+no|website|helpline|customer\s+care|office|circle|division|subdivision|page|id)(?:\s|$)/.test(label);
}

function isChargeLikeLabel(value: string): boolean {
  return /\b(?:charge|charges|rent|adjustment|adjustments|duty|tax|taxes|cess|surcharge|levy|fee|fees|rebate|discount|subsidy|arrear|arrears|interest|penalty|demand|energy|fuel|fac|fppca|wheeling|transmission|distribution|capacity|customer|service|electricity|power|unit|units|amount|credit|debit|deposit|sundry|misc|miscellaneous|other|ppa|truing|late)\b/i.test(value);
}

function isHeaderLikeRow(cells: string[]): boolean {
  const nonEmpty = cells.map(cleanHeader).filter((cell) => cell.length > 0);
  return nonEmpty.length >= 2 && nonEmpty.every((cell) => /^(?:description|particulars?|items?|service|component|details|quantity|qty|units?|consumption|rate|per unit|amount|amt|inr|rupees|rs|charge|charges|tax|taxes|duty|%|percent|percentage|tax rate|duty rate|base|taxable|assessable|value|sl no|sr no|s no|no|total|subtotal)$/.test(cell));
}

function looksLikeUnreadablePlainTextRow(line: string): string | null {
  const text = line.replace(/^\s*(?:[-*+>]|\d+[.)])\s+/u, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
  if (!text) return null;

  const separated = text.match(/^(.+?)\s*[:|]\s*(.*)$/u);
  if (separated) {
    const label = separated[1].trim();
    const value = separated[2].trim();
    if (!label || isMetadataLabel(label)) return null;
    if (isSummaryLabel(label) || /after due date/i.test(label)) return null;
    const valueLooksAmountish = /[₹]|\bRs\.?\b|\d/.test(value) || /^(?:[—–\-?]+|n\/a|na|null|nil|unreadable|illegible|missing|not readable)$/iu.test(value);
    if (isChargeLikeLabel(label) || valueLooksAmountish) return label;
    return null;
  }

  if (/(?:₹|\bRs\.?\b)/i.test(text)) {
    const marker = text.search(/(?:₹|\bRs\.?\b)/i);
    const label = text.slice(0, marker).replace(/[\s:|\-–—]+$/u, "").trim();
    if (label && !isMetadataLabel(label) && !isSummaryLabel(label) && !/after due date/i.test(label)) return label;
    return null;
  }

  const trailing = text.match(/^(.+?)\s+(\S+)$/u);
  if (trailing) {
    const label = trailing[1].trim();
    const value = trailing[2].trim();
    if (!/\p{L}/u.test(label) || isMetadataLabel(label) || isSummaryLabel(label) || /after due date/i.test(label)) return null;
    const valueLooksAmountish = /[₹]|\bRs\.?\b|^\(?-?[\d,]+(?:\.\d{1,2})?\)?(?:\s*CR)?$/iu.test(value)
      || /^(?:[—–\-?]+|n\/a|na|null|nil|unreadable|illegible|missing|not readable)$/iu.test(value);
    if (valueLooksAmountish && (isChargeLikeLabel(label) || /[₹]|\bRs\.?\b/i.test(value))) return label;
  }
  return null;
}

function moneyTokens(value: string): string[] {
  return [...value.matchAll(MONEY_TOKEN)].map((match) => match[0].trim());
}

function emptyRow(label: string, amount: string, quantity = "", rate = ""): Record<string, string> {
  return { label, amount, quantity, rate };
}

export function fallbackMarkdown(response: unknown): ParsedBill {
  const markdown = markdownFromResults(response);
  const lines: Array<Record<string, string>> = [];
  const taxes: Array<Record<string, string>> = [];
  let printedTotal: string | null = null;

  const addRow = (label: string, amount: string, quantity = "", rate = "", percent = "", base = ""): void => {
    const cleanLabel = label.replace(/\s+/g, " ").trim();
    if (/after due date/i.test(cleanLabel)) return;
    if (isSummaryLabel(cleanLabel)) {
      if (isTotalLabel(cleanLabel) && amount && parsePaise(amount) !== null) printedTotal = amount;
      return;
    }
    if (/^(?:description|particulars|item|amount|total|subtotal)$/i.test(cleanLabel)) return;
    if (!cleanLabel && !amount.trim()) return;
    const taxRow = /\b(?:tax|duty|surcharge|cess|levy)\b/i.test(cleanLabel) || percent.trim().length > 0 || base.trim().length > 0;
    if (taxRow) taxes.push({ label: cleanLabel, amount, percent, base });
    else lines.push(emptyRow(cleanLabel, amount, quantity, rate));
  };

  const markdownLines = markdown.split(/\r?\n/u);
  let columns: TableColumns | null = null;
  for (const line of markdownLines) {
    const cells = cellsFromPipeLine(line);
    if (cells !== null) {
      if (isSeparatorRow(cells)) continue;
      const header = findHeader(cells);
      if (header !== null) {
        columns = header;
        continue;
      }
      if (columns !== null) {
        const label = cells[columns.label] ?? cells[0] ?? "";
        const amount = cells[columns.amount] ?? "";
        addRow(
          label,
          amount,
          columns.quantity === null ? "" : cells[columns.quantity] ?? "",
          columns.rate === null ? "" : cells[columns.rate] ?? "",
          columns.percent === null ? "" : cells[columns.percent] ?? "",
          columns.base === null ? "" : cells[columns.base] ?? "",
        );
      } else {
        let amountIndex = -1;
        for (let index = cells.length - 1; index >= 0; index -= 1) {
          if (parsePaise(cells[index]) !== null) {
            amountIndex = index;
            break;
          }
        }
        if (amountIndex >= 1) {
          addRow(cells[0], cells[amountIndex]);
        } else if (cells.length >= 2 && cells.some((cell) => cell.trim().length > 0) && !isHeaderLikeRow(cells)) {
          addRow(cells[0] ?? "", cells[cells.length - 1] ?? "");
        }
      }
      continue;
    }

    const tokens = moneyTokens(line);
    if (tokens.length === 0) {
      const summary = line.match(/^(.+?)\s*[:|]\s*((?:₹|Rs\.?\s*)?\(?-?[\d,]+(?:\.\d{1,2})?(?:\s*CR)?\)?)\s*$/iu);
      if (summary && isTotalLabel(summary[1])) {
        addRow(summary[1], summary[2]);
        continue;
      }
      const unreadableLabel = looksLikeUnreadablePlainTextRow(line);
      if (unreadableLabel !== null) addRow(unreadableLabel, "");
      continue;
    }
    const label = line.replace(MONEY_TOKEN, " ").replace(/[|:;#*_]/g, " ").replace(/\s+/g, " ").trim();
    const amount = tokens[tokens.length - 1];
    addRow(label, amount);
  }

  if (printedTotal === null) throw new NotABillError("The current bill total was not readable from Parse output.");
  const bill = normalise({ result: { printed_total: printedTotal, lines, taxes }, annotations: {} });
  return { ...bill, source: "parse_fallback" };
}
