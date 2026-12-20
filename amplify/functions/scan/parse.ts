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
  Geometry?: {
    BoundingBox?: { Left?: number; Top?: number; Width?: number; Height?: number };
    /** Corners in reading order: top-left, top-right, bottom-right, bottom-left of the text. */
    Polygon?: { X?: number; Y?: number }[];
  };
}

/** Below this tilt the page is treated as level, so straight photos are read exactly as before. */
const LEVEL_RADIANS = (0.75 * Math.PI) / 180;

/**
 * Hand-held photos are rarely level, and a phone held sideways turns the page a quarter turn.
 * Rows are rebuilt from vertical position, so a tilted page mixes words from neighbouring lines.
 * Textract gives each word's corners in reading order, so the direction of the text tells us
 * how far the page is turned; rotating every word back by that angle makes the lines level again.
 *
 * `aspect` is the photo's width / height: Textract's coordinates are fractions of each side,
 * so x is scaled by it to measure angles in real proportions.
 */
export function wordsFromBlocks(blocks: TextractBlockLike[], aspect = 1): Word[] {
  const found = blocks.filter(
    (b): b is TextractBlockLike & { Text: string } =>
      b.BlockType === "WORD" && !!b.Text && !!b.Geometry?.BoundingBox,
  );

  const corners = found.map((b) => {
    const poly = b.Geometry?.Polygon;
    if (poly && poly.length >= 4) return poly.map((p) => ({ x: (p.X ?? 0) * aspect, y: p.Y ?? 0 }));
    const box = b.Geometry!.BoundingBox!;
    const [l, t, w, h] = [(box.Left ?? 0) * aspect, box.Top ?? 0, (box.Width ?? 0) * aspect, box.Height ?? 0];
    return [
      { x: l, y: t },
      { x: l + w, y: t },
      { x: l + w, y: t + h },
      { x: l, y: t + h },
    ];
  });

  // Direction of the text, summed over every word: longer words count for more, and stray
  // words at odd angles are outvoted by the page's lines.
  let dx = 0;
  let dy = 0;
  for (const c of corners) {
    dx += c[1].x - c[0].x;
    dy += c[1].y - c[0].y;
  }
  const angle = dx === 0 && dy === 0 ? 0 : Math.atan2(dy, dx);
  const turn = Math.abs(angle) < LEVEL_RADIANS ? 0 : angle;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);

  return found.map((b, i) => {
    // Rotate by -turn, so the text runs left to right again.
    const pts = corners[i].map(({ x, y }) => ({ x: x * cos + y * sin, y: -x * sin + y * cos }));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return {
      text: b.Text,
      confidence: b.Confidence ?? 0,
      left: left / aspect,
      top,
      width: (Math.max(...xs) - left) / aspect,
      height: Math.max(...ys) - top,
    };
  });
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
