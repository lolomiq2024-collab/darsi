import express, { type Express, type Request, type Response } from "express";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractPdfLessons, extractPdfLessonsFromFile, MAX_PDF_BYTES, validatePdfBytes, validatePdfExtractionInput } from "./pdf-study";

const FAILURE_MESSAGE = "تعذر قراءة هذا PDF. تأكد من سلامة الملف؛ إذا كان مصورًا فقد يحتاج إلى OCR غير متاح في هذه النسخة.";

function failureMessage(error: unknown) {
  return error instanceof Error && error.message.startsWith("صفحات الكتاب") ? error.message : FAILURE_MESSAGE;
}

type ExtractionJob = { status: "processing" | "done" | "error"; result?: unknown; error?: string; httpStatus?: number };
const jobs = new Map<string, ExtractionJob>();
const MAX_RUNNING_JOBS = 2;
const JOB_TTL_MS = 30 * 60_000;

function runningJobs() {
  let count = 0;
  for (const job of jobs.values()) if (job.status === "processing") count += 1;
  return count;
}

function scheduleJobCleanup(id: string) {
  setTimeout(() => jobs.delete(id), JOB_TTL_MS).unref();
}

/** Stream the raw PDF body to a temporary file so the whole book is never held in memory. */
async function handleBinaryPdf(req: Request, res: Response) {
  const fileName = typeof req.query.fileName === "string" ? req.query.fileName.trim().slice(0, 160) : "";
  if (!fileName || !/\.pdf$/i.test(fileName)) {
    res.status(400).json({ error: "اسم الملف غير صالح؛ اختر ملف PDF." });
    return;
  }
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > MAX_PDF_BYTES) {
    res.status(413).json({ error: "حجم الملف أكبر من الحد المسموح به (90 ميغابايت)." });
    return;
  }

  const startedAt = Date.now();
  console.log(`[pdf] upload started, declared=${Number.isFinite(declared) ? declared : "unknown"} bytes`);
  req.on("aborted", () => console.warn("[pdf] client aborted the upload"));
  const dir = await mkdtemp(join(tmpdir(), "darsi-pdf-"));
  let keepDir = false;
  const filePath = join(dir, "book.pdf");
  try {
    let received = 0;
    let tooLarge = false;
    await new Promise<void>((resolve, reject) => {
      const out = createWriteStream(filePath);
      req.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > MAX_PDF_BYTES && !tooLarge) {
          tooLarge = true;
          req.unpipe(out);
          out.destroy();
          resolve();
        }
      });
      req.on("error", reject);
      out.on("error", reject);
      out.on("finish", resolve);
      req.pipe(out);
    });
    if (tooLarge) {
      res.status(413).json({ error: "حجم الملف أكبر من الحد المسموح به (90 ميغابايت)." });
      return;
    }
    if (!received) {
      res.status(400).json({ error: "حجم ملف PDF يتجاوز الحد البالغ 90 ميغابايت أو أن الملف فارغ." });
      return;
    }
    const handle = await open(filePath, "r");
    const header = Buffer.alloc(5);
    await handle.read(header, 0, 5, 0);
    await handle.close();
    if (header.toString("ascii") !== "%PDF-") {
      res.status(400).json({ error: "الملف المختار ليس ملف PDF صالحًا." });
      return;
    }
    if (req.query.async === "1") {
      if (runningJobs() >= MAX_RUNNING_JOBS) {
        res.status(429).json({ error: "الخادم مشغول بمعالجة كتب أخرى. أعد المحاولة بعد دقيقة." });
        return;
      }
      const jobId = randomUUID();
      jobs.set(jobId, { status: "processing" });
      keepDir = true;
      res.status(202).json({ jobId });
      console.log(`[pdf] job ${jobId.slice(0, 8)} accepted (${received} bytes) in ${Date.now() - startedAt}ms`);
      void (async () => {
        try {
          const result = await extractPdfLessonsFromFile(filePath, fileName);
          jobs.set(jobId, { status: "done", result });
          console.log(`[pdf] job ${jobId.slice(0, 8)} done in ${Date.now() - startedAt}ms, rss=${Math.round(process.memoryUsage().rss / 1048576)}MB`);
        } catch (error) {
          console.error(`[pdf] job ${jobId.slice(0, 8)} failed:`, error instanceof Error ? error.message : "unknown");
          jobs.set(jobId, { status: "error", error: failureMessage(error) });
        } finally {
          scheduleJobCleanup(jobId);
          await rm(dir, { recursive: true, force: true });
        }
      })();
      return;
    }
    console.log(`[pdf] received ${received} bytes in ${Date.now() - startedAt}ms, rss=${Math.round(process.memoryUsage().rss / 1048576)}MB`);
    try {
      res.json(await extractPdfLessonsFromFile(filePath, fileName));
      console.log(`[pdf] extraction done in ${Date.now() - startedAt}ms, rss=${Math.round(process.memoryUsage().rss / 1048576)}MB`);
    } catch (error) {
      console.error("[pdf] extraction failed:", error instanceof Error ? error.message : "unknown");
      res.status(422).json({ error: failureMessage(error) });
    }
  } catch (error) {
    console.error("[pdf] upload failed:", error instanceof Error ? error.message : "unknown");
    if (!res.headersSent) res.status(500).json({ error: "تعذر استقبال الكتاب. أعد المحاولة." });
  } finally {
    if (!keepDir) await rm(dir, { recursive: true, force: true });
  }
}

export function registerPdfStudyRoutes(app: Express) {
  app.get("/api/study/extract-pdf/:id", (req, res) => {
    const job = jobs.get(String(req.params.id));
    if (!job) {
      res.status(404).json({ error: "انتهت صلاحية مهمة المعالجة أو أن الخادم أُعيد تشغيله. أعد المحاولة." });
      return;
    }
    if (job.status === "processing") res.json({ status: "processing" });
    else if (job.status === "done") res.json({ status: "done", result: job.result });
    else res.json({ status: "error", error: job.error });
  });

  app.post("/api/study/extract-pdf", async (req, res, next) => {
    if (req.is("application/pdf")) {
      await handleBinaryPdf(req, res);
      return;
    }
    if (req.is("application/json")) {
      express.json({ limit: "70mb" })(req, res, next);
      return;
    }
    res.status(415).json({ error: "أرسل الكتاب بصيغة PDF." });
  }, async (req, res) => {
    // Legacy JSON/Base64 clients.
    const validated = validatePdfExtractionInput(req.body);
    if (!validated.value) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const bytes = validated.value.pdfBytes;
    try {
      res.json(await extractPdfLessons(bytes, validated.value.fileName));
    } catch (error) {
      res.status(422).json({ error: failureMessage(error) });
    } finally {
      bytes.fill(0);
    }
  });
}
