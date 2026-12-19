import express, { type Express, type RequestHandler } from "express";
import { extractPdfLessons, MAX_PDF_BYTES, validatePdfBytes, validatePdfExtractionInput } from "./pdf-study";

const parsePdfRequest: RequestHandler = (req, res, next) => {
  if (req.is("application/pdf")) {
    return express.raw({ type: "application/pdf", limit: "100mb", inflate: false })(req, res, next);
  }
  if (req.is("application/json")) {
    return express.json({ limit: "70mb" })(req, res, next);
  }
  res.status(415).json({ error: "أرسل الكتاب بصيغة PDF." });
};

export function registerPdfStudyRoutes(app: Express) {
  app.post("/api/study/extract-pdf", parsePdfRequest, async (req, res) => {
    const validated = Buffer.isBuffer(req.body)
      ? validatePdfBytes(req.query.fileName, req.body)
      : validatePdfExtractionInput(req.body);
    if (!validated.value) {
      if (Buffer.isBuffer(req.body)) req.body.fill(0);
      res.status(400).json({ error: validated.error });
      return;
    }
    const bytes = validated.value.pdfBytes;
    if (bytes.byteLength > MAX_PDF_BYTES) {
      bytes.fill(0);
      res.status(413).json({ error: "حجم الملف أكبر من الحد المسموح به (90 ميغابايت)." });
      return;
    }
    try {
      const extracted = await extractPdfLessons(bytes, validated.value.fileName);
      res.json(extracted);
    } catch (error) {
      res.status(422).json({ error: error instanceof Error && error.message.startsWith("صفحات الكتاب") ? error.message : "تعذر قراءة هذا PDF. تأكد من سلامة الملف؛ إذا كان مصورًا فقد يحتاج إلى OCR غير متاح في هذه النسخة." });
    } finally {
      bytes.fill(0);
    }
  });
}
