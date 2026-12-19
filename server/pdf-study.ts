import { pathToFileURL } from "node:url";
import { segmentPdfLessonsWithStatus, type PdfPageText } from "../lib/pdf-lessons";
import { getAiConfig } from "./ai";
import { buildTocLessons, extractTocEntries, resolvePrintedOffset, type PageText } from "./pdf-toc";

export const MAX_PDF_BYTES = 90 * 1024 * 1024;
const MAX_BASE64_CHARS = Math.ceil(MAX_PDF_BYTES * 4 / 3) + 8;

export type PdfExtractionInput = { fileName: string; pdfBytes: Uint8Array };

function validFileName(value: unknown): string | null {
  const fileName = typeof value === "string" ? value.trim().slice(0, 160) : "";
  return fileName && /\.pdf$/i.test(fileName) ? fileName : null;
}

export function validatePdfBytes(fileNameValue: unknown, value: unknown): { value?: PdfExtractionInput; error?: string } {
  const fileName = validFileName(fileNameValue);
  if (!fileName) return { error: "اسم الملف غير صالح؛ اختر ملف PDF." };
  if (!(value instanceof Uint8Array)) return { error: "يجب إرسال محتوى PDF ثنائي." };
  if (!value.byteLength || value.byteLength > MAX_PDF_BYTES) return { error: "حجم ملف PDF يتجاوز الحد البالغ 90 ميغابايت أو أن الملف فارغ." };
  if (Buffer.from(value.buffer, value.byteOffset, Math.min(value.byteLength, 5)).toString("ascii") !== "%PDF-") {
    return { error: "الملف المختار ليس ملف PDF صالحًا." };
  }
  return { value: { fileName, pdfBytes: value } };
}

/** Backward-compatible JSON input for app builds that still send a Base64 body. */
export function validatePdfExtractionInput(body: unknown): { value?: PdfExtractionInput; error?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "يجب إرسال بيانات ملف PDF." };
  const record = body as Record<string, unknown>;
  const fileName = validFileName(record.fileName);
  const pdfBase64 = typeof record.pdfBase64 === "string" ? record.pdfBase64 : "";
  if (!fileName) return { error: "اسم الملف غير صالح؛ اختر ملف PDF." };
  if (!pdfBase64 || pdfBase64.length > MAX_BASE64_CHARS) return { error: "حجم ملف PDF يتجاوز الحد البالغ 90 ميغابايت أو أن الملف فارغ." };
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(pdfBase64) || pdfBase64.length % 4 !== 0) return { error: "تعذر قراءة بيانات ملف PDF." };
  return validatePdfBytes(fileName, Buffer.from(pdfBase64, "base64"));
}

export function orderPdfTextRow(items: Array<{ x: number; text: string; direction: "ltr" | "rtl" }>): string {
  const rightToLeft = items.some((item) => item.direction === "rtl");
  return [...items]
    .sort((a, b) => rightToLeft ? b.x - a.x : a.x - b.x)
    .map((item) => item.text)
    .join(" ")
    .trim();
}

export type PdfTextItem = { x: number; y: number; width: number; height: number; text: string; direction: "ltr" | "rtl" };

const MARK_ONLY = /^[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]+$/u;
const ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/u;

/**
 * Rebuild text lines from positioned pdf.js items. Textbooks often emit one item per glyph and put
 * diacritics (tashkeel) in separate items, so: cluster rows with a font-size tolerance, drop
 * stand-alone diacritic items, and insert a space only where the geometric gap is word-sized.
 */
export function buildPdfTextLines(items: PdfTextItem[]): string[] {
  const rows: Array<{ y: number; tolerance: number; items: PdfTextItem[] }> = [];
  for (const item of [...items].sort((a, b) => b.y - a.y)) {
    const size = item.height > 0 ? item.height : 10;
    const row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= Math.max(2, Math.min(candidate.tolerance, size) * 0.5));
    if (row) row.items.push(item);
    else rows.push({ y: item.y, tolerance: size, items: [item] });
  }

  const lines: string[] = [];
  for (const row of rows) {
    const rightToLeft = row.items.some((item) => item.direction === "rtl" || ARABIC_LETTER.test(item.text));
    const ordered = [...row.items].sort((a, b) => rightToLeft ? (b.x + b.width) - (a.x + a.width) : a.x - b.x);
    let line = "";
    let previous: PdfTextItem | null = null;
    let pendingSpace = false;
    for (const item of ordered) {
      // Drop symbol-font bullets (replacement/private-use characters) and all diacritics: they render badly
      // and are not needed for explanations or quizzes.
      const text = item.text.normalize("NFKC").replace(/[\uFFFD\uE000-\uF8FF\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/gu, "");
      if (!text.trim()) {
        pendingSpace = true;
        continue;
      }
      if (MARK_ONLY.test(text.trim())) continue;
      if (previous) {
        const size = Math.max(previous.height, item.height, 1);
        const gap = rightToLeft ? previous.x - (item.x + item.width) : item.x - (previous.x + previous.width);
        if (pendingSpace || gap > size * 0.15) line += " ";
      }
      line += text.trim();
      previous = item;
      pendingSpace = false;
    }
    line = line.replace(/\s+/g, " ").trim();
    if (line) lines.push(line);
  }
  return lines;
}

/** Extract plain text in memory only. The caller must not persist the supplied PDF bytes. */
export async function extractPdfLessons(pdfBytes: Uint8Array, fileName: string) {
  return extractFromSource({ data: new Uint8Array(pdfBytes) }, fileName);
}

/** Extract from a local file; pdf.js reads it with range requests instead of loading it all into memory. */
export async function extractPdfLessonsFromFile(filePath: string, fileName: string) {
  return extractFromSource({ url: pathToFileURL(filePath).href, disableAutoFetch: true }, fileName);
}

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** The printed page number: a lone 1–4 digit item near the bottom (preferred) or top edge of the page. */
export function detectPrintedPageNumber(items: PdfTextItem[], pageBottom: number, pageHeight: number): number | undefined {
  const candidates = items
    .map((item) => ({ item, value: item.text.trim().replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit))) }))
    .filter(({ value }) => /^\d{1,4}$/.test(value));
  const edge = (zone: (relativeY: number) => boolean) => candidates.find(({ item }) => zone((item.y - pageBottom) / pageHeight));
  const found = edge((y) => y < 0.12) ?? edge((y) => y > 0.9);
  const value = found ? Number(found.value) : NaN;
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

async function lessonsFromToc(pages: PageText[], numPages: number) {
  const ai = getAiConfig();
  if (!ai) return null;
  try {
    const offset = resolvePrintedOffset(pages);
    if (offset === null) {
      console.warn("[pdf] no reliable printed page numbers; skipping TOC");
      return null;
    }
    const entries = await extractTocEntries(pages, ai);
    if (!entries) {
      console.warn("[pdf] AI returned no usable table of contents");
      return null;
    }
    const lessons = buildTocLessons(entries, pages, offset, numPages);
    console.log(`[pdf] TOC lessons: ${lessons?.length ?? 0} (offset ${offset})`);
    return lessons;
  } catch (error) {
    console.warn("[pdf] TOC extraction failed:", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

async function extractFromSource(source: Record<string, unknown>, fileName: string) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({
    ...source,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  } as Parameters<typeof pdfjs.getDocument>[0]).promise;
  try {
    if (document.numPages > 800) throw new Error("صفحات الكتاب أكثر من الحد المدعوم (800 صفحة).");
    const pages: Array<PdfPageText & { printed?: number }> = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items.filter((item): item is typeof item & { str: string; transform: number[] } => "str" in item && typeof item.str === "string" && "transform" in item && Array.isArray(item.transform));
      const positioned: PdfTextItem[] = items.map((item) => ({
        x: item.transform[4],
        y: item.transform[5],
        width: "width" in item && typeof item.width === "number" ? item.width : 0,
        height: "height" in item && typeof item.height === "number" ? item.height : Math.abs(item.transform[3]) || 10,
        text: item.str,
        direction: "dir" in item && item.dir === "rtl" ? "rtl" : "ltr",
      }));
      const text = buildPdfTextLines(positioned).join("\n");
      const [, viewBottom = 0, , viewTop = 842] = page.view ?? [];
      pages.push({ page: pageNumber, text, printed: detectPrintedPageNumber(positioned, viewBottom, Math.max(1, viewTop - viewBottom)) });
      page.cleanup();
      // Keep the event loop responsive (health checks, job polling) on slow CPUs.
      await new Promise((resolve) => setImmediate(resolve));
    }
    const extractedCharacters = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (!extractedCharacters) {
      return { lessons: [], lessonsTruncated: false, pageCount: document.numPages, extractedCharacters, status: "no-text" as const, structure: "none" as const, message: "لم نعثر على نص قابل للاستخراج. قد يكون الكتاب مصورًا/ممسوحًا ضوئيًا؛ بقي ملف PDF محفوظًا ويمكنك إدخال فهرس الدروس يدويًا." };
    }

    // Preferred: the book's own table of contents, read by the AI model and mapped to printed page numbers.
    const tocLessons = await lessonsFromToc(pages, document.numPages);
    if (tocLessons) {
      return { lessons: tocLessons, lessonsTruncated: false, pageCount: document.numPages, extractedCharacters, status: "ready" as const, structure: "toc" as const };
    }

    // Fallback: heading detection or one entry per page.
    const segmented = segmentPdfLessonsWithStatus(pages, fileName.replace(/\.pdf$/i, ""));
    const { lessons, truncated: lessonsTruncated } = segmented;
    if (!lessons.length) {
      return { lessons: [], lessonsTruncated: false, pageCount: document.numPages, extractedCharacters, status: "no-text" as const, structure: "none" as const, message: "لم نعثر على نص قابل للاستخراج. قد يكون الكتاب مصورًا/ممسوحًا ضوئيًا؛ بقي ملف PDF محفوظًا ويمكنك إدخال فهرس الدروس يدويًا." };
    }
    return { lessons: lessons.map((lesson) => ({ ...lesson, unit: "", text: lesson.excerpt })), lessonsTruncated, pageCount: document.numPages, extractedCharacters, status: "ready" as const, structure: "pages" as const };
  } finally {
    await document.destroy();
  }
}
