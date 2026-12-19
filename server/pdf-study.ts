import { pathToFileURL } from "node:url";
import { segmentPdfLessonsWithStatus, type PdfPageText } from "../lib/pdf-lessons";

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

/** Extract plain text in memory only. The caller must not persist the supplied PDF bytes. */
export async function extractPdfLessons(pdfBytes: Uint8Array, fileName: string) {
  return extractFromSource({ data: new Uint8Array(pdfBytes) }, fileName);
}

/** Extract from a local file; pdf.js reads it with range requests instead of loading it all into memory. */
export async function extractPdfLessonsFromFile(filePath: string, fileName: string) {
  return extractFromSource({ url: pathToFileURL(filePath).href, disableAutoFetch: true }, fileName);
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
    const pages: PdfPageText[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items.filter((item): item is typeof item & { str: string; transform: number[] } => "str" in item && typeof item.str === "string" && "transform" in item && Array.isArray(item.transform));
      const rows = new Map<number, Array<{ x: number; text: string; direction: "ltr" | "rtl" }>>();
      for (const item of items) {
        const y = Math.round(item.transform[5] / 3) * 3;
        const row = rows.get(y) ?? [];
        row.push({ x: item.transform[4], text: item.str, direction: "dir" in item && item.dir === "rtl" ? "rtl" : "ltr" });
        rows.set(y, row);
      }
      const text = [...rows.entries()]
        .sort(([y1], [y2]) => y2 - y1)
        .map(([, row]) => orderPdfTextRow(row))
        .filter(Boolean)
        .join("\n");
      pages.push({ page: pageNumber, text });
      page.cleanup();
      // Keep the event loop responsive (health checks, job polling) on slow CPUs.
      await new Promise((resolve) => setImmediate(resolve));
    }
    const segmented = segmentPdfLessonsWithStatus(pages, fileName.replace(/\.pdf$/i, ""));
    const { lessons, truncated: lessonsTruncated } = segmented;
    const extractedCharacters = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (!extractedCharacters || !lessons.length) {
      return { lessons: [], lessonsTruncated: false, pageCount: document.numPages, extractedCharacters, status: "no-text" as const, message: "لم نعثر على نص قابل للاستخراج. قد يكون الكتاب مصورًا/ممسوحًا ضوئيًا؛ بقي ملف PDF محفوظًا ويمكنك إدخال فهرس الدروس يدويًا." };
    }
    return { lessons, lessonsTruncated, pageCount: document.numPages, extractedCharacters, status: "ready" as const };
  } finally {
    await document.destroy();
  }
}
