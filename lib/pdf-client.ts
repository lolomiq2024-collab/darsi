import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { getApiBaseUrl } from "@/constants/oauth";
import type { BookLesson } from "@/lib/local-books";

export const MAX_PDF_BYTES = 90 * 1024 * 1024;
export const PDF_SIZE_LIMIT_MESSAGE = "حجم الكتاب أكبر من الحد المدعوم (90 ميغابايت).";

export type PdfExtractionResult = {
  lessons: BookLesson[];
  lessonsTruncated: boolean;
  pageCount: number;
  extractedCharacters: number;
  status: "ready" | "no-text";
  structure?: "toc" | "pages" | "none";
  message?: string;
};

function extractionUrl(fileName: string): string {
  const base = getApiBaseUrl().replace(/\/$/, "");
  const query = new URLSearchParams({ fileName, async: "1" }).toString();
  return `${base}/api/study/extract-pdf?${query}`;
}

/** Render's free tier sleeps when idle; ping /api/health until the server answers (up to ~70s). */
async function wakeServer(): Promise<void> {
  const base = getApiBaseUrl().replace(/\/$/, "");
  if (!base) return;
  for (let attempt = 0; attempt < 14; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`, { headers: { Accept: "application/json" } });
      if (response.ok && (response.headers.get("content-type") ?? "").includes("application/json")) return;
    } catch {
      // network error or server still starting: retry
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}

/** The server accepts the upload immediately and processes it in the background; poll until it finishes (up to 10 min). */
async function pollExtractionJob(jobId: string): Promise<PdfExtractionResult> {
  const base = getApiBaseUrl().replace(/\/$/, "");
  const deadline = Date.now() + 10 * 60_000;
  let failures = 0;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      const response = await fetch(`${base}/api/study/extract-pdf/${encodeURIComponent(jobId)}`, { headers: { Accept: "application/json" } });
      const text = await response.text();
      let payload: { status?: string; result?: PdfExtractionResult; error?: string } | null = null;
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
      if (response.status === 404 && payload?.error) throw new Error(payload.error);
      if (payload?.status === "done" && payload.result && Array.isArray(payload.result.lessons)) return payload.result;
      if (payload?.status === "error") throw new Error(payload.error || "تعذر استخراج نص الدروس من الكتاب.");
      failures = payload ? 0 : failures + 1;
    } catch (error) {
      if (error instanceof Error && !/network|fetch|failed/i.test(error.message)) throw error;
      failures += 1;
    }
    if (failures >= 10) throw new Error("انقطع الاتصال بالخادم أثناء المعالجة. أعد المحاولة.");
  }
  throw new Error("استغرقت معالجة الكتاب وقتًا أطول من المتوقع. أعد المحاولة لاحقًا.");
}

function parseAcceptedJob(status: number, body: string): Promise<PdfExtractionResult> | PdfExtractionResult {
  const parsed = parseExtractionResponse(status, body, true);
  return parsed;
}

function parseExtractionResponse(status: number, body: string, allowJob = false): PdfExtractionResult | Promise<PdfExtractionResult> {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    if (status === 502 || status === 503 || status === 504) {
      throw new Error(`الخادم غير متاح مؤقتًا (رمز ${status}): قد يكون يستيقظ من السكون أو أن ذاكرته لم تكفِ لهذا الكتاب. أعد المحاولة بعد دقيقة.`);
    }
    throw new Error(`وصل رد غير صالح من خدمة معالجة الكتاب (رمز ${status}).`);
  }
  if (status < 200 || status >= 300) {
    const error = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" ? payload.error : "تعذر استخراج نص الدروس من الكتاب.";
    throw new Error(error);
  }
  if (allowJob && payload && typeof payload === "object" && "jobId" in payload && typeof payload.jobId === "string") {
    return pollExtractionJob(payload.jobId);
  }
  if (!payload || typeof payload !== "object" || !("lessons" in payload) || !Array.isArray(payload.lessons)) {
    throw new Error("وصل رد غير صالح من خدمة معالجة الكتاب.");
  }
  return payload as PdfExtractionResult;
}

/** Upload the local PDF as binary; never materialize the entire file as a JS Base64 string. */
export async function extractPdfFromUri(uri: string, fileName: string, size?: number): Promise<PdfExtractionResult> {
  if (size && size > MAX_PDF_BYTES) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
  const url = extractionUrl(fileName);

  if (Platform.OS !== "web") {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) throw new Error("تعذر العثور على ملف PDF المحفوظ على الجهاز.");
    if (info.size && info.size > MAX_PDF_BYTES) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
    let response: FileSystem.FileSystemUploadResult;
    await wakeServer();
    try {
      response = await FileSystem.uploadAsync(url, uri, {
        httpMethod: "POST",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { "Content-Type": "application/pdf", Accept: "application/json" },
      });
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message.slice(0, 160) : "";
      const sizeMb = info.size ? ` (${(info.size / 1048576).toFixed(1)}MB)` : "";
      throw new Error(`تعذر إرسال الكتاب${sizeMb} إلى الخادم. تحقق من الاتصال ثم أعد المحاولة. التفاصيل: ${detail}`);
    }
    return parseAcceptedJob(response.status, response.body);
  }

  const localResponse = await fetch(uri);
  if (!localResponse.ok) throw new Error("تعذر قراءة ملف PDF المحدد.");
  const blob = await localResponse.blob();
  if (!blob.size) throw new Error("ملف PDF فارغ.");
  if (blob.size > MAX_PDF_BYTES) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
  await wakeServer();
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/pdf", Accept: "application/json" },
    credentials: "include",
    body: blob,
  });
  return parseAcceptedJob(response.status, await response.text());
}

function safePdfName(fileName: string): string {
  return fileName.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/\.pdf$/i, "").slice(0, 100) || "book";
}

/** Download an NCCD PDF; Android receives a durable document-directory copy. */
export async function downloadNccdPdf(url: string, fileName: string): Promise<{ uri: string; size?: number }> {
  const source = new URL(url);
  if (source.protocol !== "https:" || source.hostname !== "nccd.gov.jo" || source.port || !/\.pdf$/i.test(source.pathname)) {
    throw new Error("رابط الكتاب لا يطابق نطاق ملفات المركز الرسمي.");
  }

  if (Platform.OS !== "web" && FileSystem.documentDirectory) {
    const folder = `${FileSystem.documentDirectory}books/`;
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    const destination = `${folder}nccd-${Date.now()}-${safePdfName(fileName)}.pdf`;
    let exceededLimit = false;
    let task: ReturnType<typeof FileSystem.createDownloadResumable> | undefined;
    task = FileSystem.createDownloadResumable(source.href, destination, {}, ({ totalBytesWritten }) => {
      if (totalBytesWritten > MAX_PDF_BYTES && !exceededLimit) {
        exceededLimit = true;
        void task?.cancelAsync().catch(() => undefined);
      }
    });

    try {
      const result = await task.downloadAsync();
      if (exceededLimit) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
      if (!result) throw new Error("تعذر إكمال تنزيل ملف PDF من المركز الرسمي.");
      const info = await FileSystem.getInfoAsync(result.uri);
      if (!info.exists || (info.size && info.size === 0)) throw new Error("نزّل المركز ملفًا فارغًا؛ حاول مجددًا.");
      if (info.size && info.size > MAX_PDF_BYTES) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
      return { uri: result.uri, size: info.size };
    } catch (cause) {
      await FileSystem.deleteAsync(destination, { idempotent: true }).catch(() => undefined);
      if (exceededLimit) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
      throw cause;
    }
  }

  const proxyUrl = `${getApiBaseUrl()}/api/catalog/nccd/pdf?url=${encodeURIComponent(source.href)}`;
  const response = await fetch(proxyUrl, { headers: { Accept: "application/pdf" } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || "تعذر تنزيل ملف PDF من المركز الرسمي.");
  }
  const blob = await response.blob();
  if (!blob.size || blob.size > MAX_PDF_BYTES) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
  const uri = URL.createObjectURL(blob);
  return { uri, size: blob.size };
}
