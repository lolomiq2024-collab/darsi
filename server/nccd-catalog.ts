import type { Express, Request, Response } from "express";
import { NCCD_GRADE_PAGES, NCCD_ORIGIN, parseNccdCatalog } from "../lib/nccd-catalog";
import { MAX_PDF_BYTES } from "./pdf-study";

const SOURCE_PAGE = `${NCCD_ORIGIN}/Ar/Pages/textbooks`;

async function fetchOfficialPage(url: string): Promise<string> {
  let current = new URL(url);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    if (current.protocol !== "https:" || current.hostname !== "nccd.gov.jo" || current.port) throw new Error("تم رفض تحويل خارج موقع المركز الرسمي.");
    const response = await fetch(current, { headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "DarsiApp/1.0 (official textbook catalog)" }, redirect: "manual", signal: AbortSignal.timeout(15000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 3) throw new Error("تعذر متابعة تحويل صفحة الكتب الرسمية.");
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) throw new Error(`تعذر تحميل صفحة الكتب الرسمية (HTTP ${response.status}).`);
    return response.text();
  }
  throw new Error("تعذر تحميل صفحة الكتب الرسمية.");
}

async function fetchOfficialPdf(url: string): Promise<Uint8Array> {
  let current = new URL(url);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    if (current.protocol !== "https:" || current.hostname !== "nccd.gov.jo" || current.port || !/\.pdf$/i.test(current.pathname)) {
      throw new Error("تم رفض رابط ملف خارج نطاق المركز الرسمي.");
    }
    const response = await fetch(current, { headers: { Accept: "application/pdf" }, redirect: "manual", signal: AbortSignal.timeout(30000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 3) throw new Error("تعذر متابعة تحويل ملف PDF الرسمي.");
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) throw new Error(`تعذر تنزيل ملف PDF الرسمي (HTTP ${response.status}).`);
    const contentLength = Number(response.headers.get("content-length") ?? 0);
    if (contentLength > MAX_PDF_BYTES) {
      await response.body?.cancel();
      throw new Error("حجم ملف PDF يتجاوز الحد البالغ 90 ميغابايت.");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("تعذر قراءة ملف PDF الذي أرسله المركز.");
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_PDF_BYTES) throw new Error("حجم ملف PDF يتجاوز الحد البالغ 90 ميغابايت.");
        chunks.push(value);
      }
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    }
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    if (!bytes.length || bytes.byteLength > MAX_PDF_BYTES) throw new Error("حجم ملف PDF غير صالح أو يتجاوز الحد البالغ 90 ميغابايت.");
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new Error("الرابط الرسمي لم يُرجع ملف PDF صالحًا.");
    return bytes;
  }
  throw new Error("تعذر تنزيل ملف PDF الرسمي.");
}

export function registerNccdCatalogRoute(app: Express): void {
  app.get("/api/catalog/nccd/pdf", async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== "https:" || url.hostname !== "nccd.gov.jo" || url.port || !/\.pdf$/i.test(url.pathname)) {
        res.status(400).json({ error: "رابط ملف PDF غير صالح." });
        return;
      }
      const bytes = await fetchOfficialPdf(url.href);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Length", String(bytes.byteLength));
      res.setHeader("Cache-Control", "no-store");
      res.send(Buffer.from(bytes));
    } catch (error) {
      const message = error instanceof Error ? error.message : "تعذر تنزيل ملف PDF الرسمي.";
      res.status(502).json({ error: message });
    }
  });

  app.get("/api/catalog/nccd", async (req: Request, res: Response) => {
    const grade = typeof req.query.grade === "string" ? req.query.grade : "";
    const termValue = typeof req.query.term === "string" ? req.query.term : "";
    const pageId = Object.prototype.hasOwnProperty.call(NCCD_GRADE_PAGES, grade) ? NCCD_GRADE_PAGES[grade] : undefined;
    if (!pageId || (termValue !== "1" && termValue !== "2")) {
      res.status(400).json({ error: "اختر صفًا وفصلًا دراسيًا صالحين." });
      return;
    }

    try {
      const pageUrl = `${NCCD_ORIGIN}/ar/pages/TextBooksGrade/${pageId}`;
      const html = await fetchOfficialPage(pageUrl);
      const records = parseNccdCatalog(html, pageId, pageUrl).filter((book) => book.term === Number(termValue));
      res.json({ records, grade, gradeId: pageId, term: Number(termValue), source: SOURCE_PAGE });
    } catch (error) {
      const message = error instanceof Error ? error.message : "تعذر الاتصال بموقع الكتب الرسمي.";
      console.error("[catalog:nccd] Official catalog request failed");
      res.status(502).json({ error: `تعذر جلب كتب المركز الآن. ${message} حاول مرة أخرى لاحقًا.` });
    }
  });
}
