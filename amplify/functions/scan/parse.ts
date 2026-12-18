/**
 * Turns Textract WORD blocks from a notebook page into ledger rows.
 *
 * Shagun notebooks are usually one person per line, e.g.
 *   "1. Sharma ji, Meerut ...... 2100/-"
 *   "Verma family   Rs 1,100"
 * Textract may split one written line into several LINE blocks when there is
 * a wide gap between the name and the amount, so rows are rebuilt from WORD
 * positions instead of trusting LINE blocks.
 */

export interface Word {
  text: string;
  /** 0–100, as Textract reports it. */
  confidence: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ParsedRow {
  personName: string;
  place: string | null;
  amount: number;
  /** 0–1: the lowest word confidence in the row. */
  confidence: number;
  rawText: string;
}

export interface ParseResult {
  rows: ParsedRow[];
  /** Lines with text but no name+amount pair, shown so nothing is silently dropped. */
  unmatchedLines: string[];
}

/** Minimal shape of a Textract Block that this parser reads. */
export interface TextractBlockLike {
  BlockType?: string;
  Text?: string;
  Confidence?: number;
  Geometry?: { BoundingBox?: { Left?: number; Top?: number; Width?: number; Height?: number } };
}

export function wordsFromBlocks(blocks: TextractBlockLike[]): Word[] {
  const words: Word[] = [];
  for (const b of blocks) {
    const box = b.Geometry?.BoundingBox;
    if (b.BlockType !== "WORD" || !b.Text || !box) continue;
    words.push({
      text: b.Text,
      confidence: b.Confidence ?? 0,
      left: box.Left ?? 0,
      top: box.Top ?? 0,
      width: box.Width ?? 0,
      height: box.Height ?? 0,
    });
  }
  return words;
}

const MAX_AMOUNT = 10_00_000; // ₹10 lakh: anything larger is almost certainly a misread.
const CURRENCY = /^(rs\.?|inr|₹|\/-|-|–|—|=|:|\.+)$/i;
const SERIAL = /^(\d{1,3}[.)]|[(]\d{1,3}[)])$/;
const HEADER_WORDS = new Set(["name", "names", "amount", "amt", "rs", "rupees", "s.no", "sno", "no", "sr", "total"]);

/** "2100/-", "Rs.2,100", "₹1100", "1,100.00" -> number; anything else -> null. */
export function parseAmount(token: string): number | null {
  const cleaned = token
    .replace(/^(rs\.?|inr|₹)/i, "")
    .replace(/\/-?$/, "")
    .replace(/[-=]+$/, "")
    .replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Math.round(Number(cleaned));
  if (!Number.isFinite(value) || value <= 0 || value > MAX_AMOUNT) return null;
  return value;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Groups words whose vertical centres sit within half a line height of each other. */
export function groupIntoRows(words: Word[]): Word[][] {
  if (words.length === 0) return [];
  const lineHeight = median(words.map((w) => w.height)) || 0.02;
  const sorted = [...words].sort((a, b) => a.top + a.height / 2 - (b.top + b.height / 2));

  const rows: { centre: number; words: Word[] }[] = [];
  for (const word of sorted) {
    const centre = word.top + word.height / 2;
    const current = rows[rows.length - 1];
    if (current && Math.abs(centre - current.centre) < lineHeight * 0.5) {
      current.words.push(word);
      // Running mean keeps slightly sloped handwriting on one row.
      current.centre += (centre - current.centre) / current.words.length;
    } else {
      rows.push({ centre, words: [word] });
    }
  }
  return rows.map((r) => r.words.sort((a, b) => a.left - b.left));
}

function tidy(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/^[\s,.:;\-–—]+|[\s,.:;\-–—]+$/g, "")
    .trim();
}

/**
 * "Sharma ji, Meerut"         -> "Sharma ji" + "Meerut"
 * "Gupta uncle (Papa office)" -> "Gupta uncle" + "Papa office"
 */
export function splitNameAndPlace(text: string): { personName: string; place: string | null } {
  const bracket = text.match(/^(.*?)\s*\((.+?)\)?\s*$/);
  if (bracket && tidy(bracket[1])) {
    return { personName: tidy(bracket[1]), place: tidy(bracket[2]) || null };
  }
  const comma = text.indexOf(",");
  if (comma > 0) {
    return { personName: tidy(text.slice(0, comma)), place: tidy(text.slice(comma + 1)) || null };
  }
  return { personName: tidy(text), place: null };
}

function isHeader(words: Word[]): boolean {
  return words.every((w) => HEADER_WORDS.has(w.text.toLowerCase().replace(/[^a-z.]/g, "")));
}

export function parseRow(words: Word[]): ParsedRow | null {
  if (words.length < 2 || isHeader(words)) return null;

  // The amount is the right-most token that reads as a number.
  let amountIndex = -1;
  let amount: number | null = null;
  for (let i = words.length - 1; i >= 0; i--) {
    const value = parseAmount(words[i].text);
    if (value !== null) {
      amountIndex = i;
      amount = value;
      break;
    }
    if (!CURRENCY.test(words[i].text)) break; // only skip trailing "/-", "Rs", dashes
  }
  if (amount === null || amountIndex <= 0) return null;

  const nameWords = words
    .slice(0, amountIndex)
    .filter((w, i) => !(i === 0 && SERIAL.test(w.text)))
    .filter((w) => !CURRENCY.test(w.text));
  const nameText = tidy(nameWords.map((w) => w.text).join(" "));
  if (!/[\p{L}]/u.test(nameText)) return null; // needs at least one letter to be a name

  const { personName, place } = splitNameAndPlace(nameText);
  if (!personName) return null;

  const used = words.slice(0, amountIndex + 1);
  const confidence = Math.min(...used.map((w) => w.confidence)) / 100;

  return {
    personName,
    place,
    amount,
    confidence: Math.round(confidence * 100) / 100,
    rawText: words.map((w) => w.text).join(" "),
  };
}

export function parsePage(words: Word[]): ParseResult {
  const rows: ParsedRow[] = [];
  const unmatchedLines: string[] = [];
  for (const rowWords of groupIntoRows(words)) {
    const parsed = parseRow(rowWords);
    if (parsed) {
      rows.push(parsed);
    } else {
      const text = rowWords.map((w) => w.text).join(" ").trim();
      if (text && !isHeader(rowWords)) unmatchedLines.push(text);
    }
  }
  return { rows, unmatchedLines };
}
