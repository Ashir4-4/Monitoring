import { createWorker } from "tesseract.js";
import sharp from "sharp";

// ─────────────────────────────────────────────────────────────────────────
// Local, deterministic extraction of printed request forms — NO external AI
// API call involved. This trades the flexibility of a vision model for
// speed, zero cost, and predictable behaviour; it is tuned specifically for
// clean, computer-printed forms (typed labels + a printed items table).
// Handwritten forms will not be read reliably by this pipeline.
// ─────────────────────────────────────────────────────────────────────────

export interface ExtractedItem {
  partNumber: string;
  name: string;
  requested: number;
  unit: string;
}

export interface ExtractedRequest {
  reqNo: string;
  date: string;
  seniorSupervisor: string;
  requestingUnit: string;
  items: ExtractedItem[];
}

interface Word {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Line {
  y: number;
  words: Word[];
  text: string;
}

const DIGIT_MAP: Record<string, string> = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

function normalizeDigits(s: string): string {
  return (s || "").replace(/[۰-۹٠-٩]/g, (d) => DIGIT_MAP[d] || d);
}

const UNIT_WORDS = [
  "عدد", "شاخه", "متر", "لیتر", "کیلوگرم", "کیلو", "گرم", "جفت", "کیسه",
  "دستگاه", "بسته", "رول", "قوطی", "بشکه", "جعبه", "ورق", "ست", "حلقه",
];

const STOP_KEYWORDS = [
  "امضا", "تایید", "ملاحظات", "توضیحات", "نام و امضا", "مسئول انبار", "تحویل گیرنده", "تحویل‌گیرنده",
];

// ── Image preprocessing: upscale + grayscale + contrast boost improves OCR
// accuracy dramatically on printed forms, at very little extra time cost. ──
async function preprocessImage(buffer: Buffer): Promise<Buffer> {
  const image = sharp(buffer).rotate(); // auto-orient using EXIF data, if present
  const metadata = await image.metadata();
  const targetWidth = 2200;
  const needsUpscale = !!metadata.width && metadata.width < targetWidth;

  let pipeline = image.grayscale().normalize().sharpen();
  if (needsUpscale) {
    pipeline = pipeline.resize({ width: targetWidth });
  }
  return pipeline.toFormat("png").toBuffer();
}

async function runOcr(buffer: Buffer): Promise<Word[]> {
  const worker = await createWorker(["fas", "eng"]);
  try {
    const { data } = await worker.recognize(buffer);
    const words: Word[] = [];
    const rawWords: any[] = (data as any).words || [];
    for (const w of rawWords) {
      const text = (w.text || "").trim();
      if (!text) continue;
      const bbox = w.bbox || {};
      words.push({
        text,
        x0: bbox.x0 ?? 0,
        y0: bbox.y0 ?? 0,
        x1: bbox.x1 ?? 0,
        y1: bbox.y1 ?? 0,
      });
    }
    return words;
  } finally {
    await worker.terminate();
  }
}

// Cluster individual OCR words into visual text lines based on vertical position.
function groupIntoLines(words: Word[]): Line[] {
  const sorted = [...words].sort((a, b) => a.y0 - b.y0);
  const lines: Line[] = [];
  const LINE_TOLERANCE_PX = 14; // tuned for a ~2200px-wide preprocessed scan

  for (const w of sorted) {
    const cy = (w.y0 + w.y1) / 2;
    let line = lines.find((l) => Math.abs(l.y - cy) < LINE_TOLERANCE_PX);
    if (!line) {
      line = { y: cy, words: [], text: "" };
      lines.push(line);
    } else {
      line.y = (line.y * line.words.length + cy) / (line.words.length + 1);
    }
    line.words.push(w);
  }

  for (const line of lines) {
    line.words.sort((a, b) => a.x0 - b.x0);
    line.text = line.words.map((w) => w.text).join(" ");
  }

  lines.sort((a, b) => a.y - b.y);
  return lines;
}

function extractLabeledValue(lines: Line[], labels: string[]): string | null {
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].text;
    for (const label of labels) {
      const idx = text.indexOf(label);
      if (idx !== -1) {
        let after = text.slice(idx + label.length).replace(/^[\s:：\-–—]+/, "").trim();
        if (!after && i + 1 < lines.length) {
          after = lines[i + 1].text.trim();
        }
        return after;
      }
    }
  }
  return null;
}

function extractReqNo(lines: Line[]): string {
  const labels = ["شماره درخواست", "شماره سند", "شماره:", "شماره", "REQ NO", "REQ.NO", "REQ No", "No."];
  const found = extractLabeledValue(lines, labels);
  const searchText = found || normalizeDigits(lines.slice(0, 6).map((l) => l.text).join(" "));
  const normalized = normalizeDigits(searchText);
  const fiveDigits = normalized.match(/\d{5}/);
  if (fiveDigits) return fiveDigits[0];
  const anyDigits = normalized.replace(/\D/g, "");
  return anyDigits.slice(0, 5);
}

function extractDate(lines: Line[]): string {
  const labels = ["تاریخ", "Date"];
  const found = extractLabeledValue(lines, labels);
  if (!found) return "";
  const normalized = normalizeDigits(found);
  const dateMatch = normalized.match(/\d{2,4}[/\-]\d{1,2}[/\-]\d{1,2}/);
  return dateMatch ? dateMatch[0] : found.trim();
}

function extractSeniorSupervisor(lines: Line[]): string {
  const labels = ["ارشد مربوطه", "ناظر ارشد", "سرپرست خدمات", "سرپرست", "Senior Supervisor"];
  return (extractLabeledValue(lines, labels) || "").trim();
}

function extractRequestingUnit(lines: Line[]): string {
  const labels = ["واحد درخواست کننده", "واحد درخواست‌کننده", "واحد متقاضی", "Requesting Unit"];
  return (extractLabeledValue(lines, labels) || "").trim();
}

function findHeaderRowIndex(lines: Line[]): number {
  const headerKeywords = ["شرح کالا", "شرح", "کد کالا", "کد", "تعداد", "درخواستی", "واحد", "ردیف"];
  for (let i = 0; i < lines.length; i++) {
    const matchCount = headerKeywords.filter((k) => lines[i].text.includes(k)).length;
    if (matchCount >= 2) return i;
  }
  return -1;
}

interface ColumnDef {
  field: "row" | "code" | "name" | "qty" | "unit";
  center: number;
}

// Locate each table-header keyword's x-position on the header row so we can
// split every following row into columns purely by geometry, not guesswork.
function detectHeaderColumns(headerLine: Line): ColumnDef[] {
  const keywordToField: { keyword: string; field: ColumnDef["field"] }[] = [
    { keyword: "ردیف", field: "row" },
    { keyword: "کد", field: "code" },
    { keyword: "شرح", field: "name" },
    { keyword: "درخواستی", field: "qty" },
    { keyword: "تعداد", field: "qty" },
    { keyword: "واحد", field: "unit" },
  ];

  const cols: ColumnDef[] = [];
  const seenFields = new Set<string>();
  for (const w of headerLine.words) {
    for (const { keyword, field } of keywordToField) {
      if (w.text.includes(keyword) && !seenFields.has(field)) {
        cols.push({ field, center: (w.x0 + w.x1) / 2 });
        seenFields.add(field);
      }
    }
  }
  cols.sort((a, b) => a.center - b.center);
  return cols;
}

function assignRowToColumns(line: Line, columns: ColumnDef[]): Record<string, string> {
  const result: Record<string, string> = {};
  if (columns.length === 0) return result;

  const boundaries = columns.map((c, i) => ({
    field: c.field,
    left: i === 0 ? -Infinity : (columns[i - 1].center + c.center) / 2,
    right: i === columns.length - 1 ? Infinity : (c.center + columns[i + 1].center) / 2,
  }));

  for (const w of line.words) {
    const cx = (w.x0 + w.x1) / 2;
    const bucket = boundaries.find((b) => cx >= b.left && cx < b.right);
    if (bucket) {
      result[bucket.field] = result[bucket.field] ? `${result[bucket.field]} ${w.text}` : w.text;
    }
  }
  return result;
}

function extractItems(lines: Line[]): ExtractedItem[] {
  const headerIdx = findHeaderRowIndex(lines);
  if (headerIdx === -1) return [];

  const columns = detectHeaderColumns(lines[headerIdx]);
  if (columns.length === 0) return [];

  const items: ExtractedItem[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (STOP_KEYWORDS.some((k) => line.text.includes(k))) break;
    if (!line.text.trim()) continue;

    const cells = assignRowToColumns(line, columns);
    const name = (cells.name || "").trim();
    if (!name) continue; // no description recognized on this row — not a real item row

    const qtyNormalized = normalizeDigits(cells.qty || "");
    const qtyMatch = qtyNormalized.match(/\d+/);
    const requested = qtyMatch ? parseInt(qtyMatch[0], 10) : 1;

    const unitRaw = (cells.unit || "").trim();
    const matchedUnit = UNIT_WORDS.find((u) => unitRaw.includes(u));

    items.push({
      partNumber: (cells.code || "").trim(),
      name,
      requested: requested > 0 ? requested : 1,
      unit: matchedUnit || unitRaw || "عدد",
    });
  }

  return items;
}

export async function extractRequestFromImage(imageBuffer: Buffer): Promise<ExtractedRequest> {
  const processed = await preprocessImage(imageBuffer);
  const words = await runOcr(processed);

  if (words.length === 0) {
    throw new Error("متنی در تصویر شناسایی نشد. لطفاً تصویر واضح‌تر، با نور کافی و بدون کجی ثبت کنید.");
  }

  const lines = groupIntoLines(words);

  return {
    reqNo: extractReqNo(lines),
    date: extractDate(lines),
    seniorSupervisor: extractSeniorSupervisor(lines),
    requestingUnit: extractRequestingUnit(lines),
    items: extractItems(lines),
  };
}
