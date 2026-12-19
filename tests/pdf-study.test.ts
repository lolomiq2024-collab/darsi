import { describe, expect, it } from "vitest";
import { segmentPdfLessons, segmentPdfLessonsWithStatus } from "../lib/pdf-lessons";
import { MAX_PDF_BYTES, buildPdfTextLines, orderPdfTextRow, validatePdfBytes, validatePdfExtractionInput } from "../server/pdf-study";
import { buildTocLessons, parseTocResponse, resolvePrintedOffset } from "../server/pdf-toc";
import { detectPrintedPageNumber } from "../server/pdf-study";
import { parseGeneratedQuiz, validateGroundedLessonRequest } from "../server/study";

const pdfBase64 = Buffer.from("%PDF-1.7\nlocal fixture", "ascii").toString("base64");

describe("segmentPdfLessons", () => {
  it("splits Arabic lesson headings and preserves source page ranges and excerpts", () => {
    const lessons = segmentPdfLessons([
      { page: 1, text: "مقدمة الوحدة\nالدرس الأول: الخلية\nالخلية وحدة البناء" },
      { page: 2, text: "تتكون من أجزاء متعددة\nالدرس الثاني: الأنسجة\nمجموعة من الخلايا" },
      { page: 3, text: "تتشابه في الوظيفة" },
    ]);

    expect(lessons).toHaveLength(2);
    expect(lessons[0]).toMatchObject({ title: "الدرس: الخلية", startPage: 1, endPage: 2 });
    expect(lessons[0].excerpt).toContain("الخلية وحدة البناء");
    expect(lessons[1]).toMatchObject({ title: "الدرس: الأنسجة", startPage: 2, endPage: 3 });
    expect(lessons[1].excerpt).toContain("مجموعة من الخلايا");
  });

  it("falls back to page-level lessons when there are no clear headings", () => {
    expect(segmentPdfLessons([
      { page: 4, text: "محتوى نصي للصفحة الأولى" },
      { page: 5, text: "محتوى نصي للصفحة الثانية" },
    ], "كتاب العلوم")).toEqual([
      { title: "محتوى نصي للصفحة الأولى", excerpt: "محتوى نصي للصفحة الأولى", startPage: 4, endPage: 4 },
      { title: "محتوى نصي للصفحة الثانية", excerpt: "محتوى نصي للصفحة الثانية", startPage: 5, endPage: 5 },
    ]);
  });

  it("marks page-level lesson lists truncated when the 200-lesson display limit is reached", () => {
    const result = segmentPdfLessonsWithStatus(Array.from({ length: 201 }, (_, index) => ({ page: index + 1, text: `عنوان ${index + 1}\nمقتطف مصدر للدرس` })));
    expect(result.lessons).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });

  it("orders Arabic text items from right to left and Latin rows from left to right", () => {
    expect(orderPdfTextRow([{ x: 500, text: "هذه", direction: "rtl" }, { x: 450, text: "جملة", direction: "rtl" }, { x: 390, text: "عربية", direction: "rtl" }])).toBe("هذه جملة عربية");
    expect(orderPdfTextRow([{ x: 10, text: "source", direction: "ltr" }, { x: 70, text: "text", direction: "ltr" }])).toBe("source text");
  });

  it("joins per-glyph Arabic items into words and drops stand-alone diacritics", () => {
    // Right-to-left glyph items: "درس" (3 glyphs, touching) then a word gap, then "ما" (2 glyphs).
    const glyph = (x: number, text: string, y = 700) => ({ x, y, width: 8, height: 12, text, direction: "rtl" as const });
    const lines = buildPdfTextLines([
      glyph(200, "د"), glyph(192, "ر"), glyph(184, "س"),
      glyph(150, "م"), glyph(142, "ا"),
      { x: 196, y: 712, width: 4, height: 6, text: "\u064E", direction: "rtl" },
    ]);
    expect(lines).toEqual(["درس ما"]);
  });

  it("removes diacritics and replacement characters inside items", () => {
    expect(buildPdfTextLines([{ x: 100, y: 500, width: 60, height: 12, text: "قَائِمَةُ \uFFFD", direction: "rtl" }])).toEqual(["قائمة"]);
  });

  it("keeps separate lines apart and tolerates small baseline differences", () => {
    const word = (x: number, y: number, text: string) => ({ x, y, width: 30, height: 12, text, direction: "rtl" as const });
    expect(buildPdfTextLines([word(300, 700, "الأول"), word(250, 701, "سطر"), word(300, 680, "الثاني")])).toEqual(["الأول سطر", "الثاني"]);
  });

  it("returns no lessons for empty or invalid pages", () => {
    expect(segmentPdfLessons([{ page: 0, text: "ignored" }, { page: 1, text: "  \n" }])).toEqual([]);
  });
});

describe("PDF extraction endpoint input contract", () => {
  it("allows PDF files up to 90 MiB", () => {
    expect(MAX_PDF_BYTES).toBe(90 * 1024 * 1024);
  });

  it("accepts raw PDF bytes and legacy JSON Base64 payloads", () => {
    const bytes = Buffer.from("%PDF-1.7\nlocal fixture", "ascii");
    expect(validatePdfBytes("كتاب.pdf", bytes)).toEqual({ value: { fileName: "كتاب.pdf", pdfBytes: bytes } });
    expect(validatePdfExtractionInput({ fileName: "كتاب.pdf", pdfBase64 })).toEqual({ value: { fileName: "كتاب.pdf", pdfBytes: bytes } });
  });

  it("rejects non-PDF content, invalid encoding, and missing names", () => {
    expect(validatePdfExtractionInput({ fileName: "book.txt", pdfBase64 })).toHaveProperty("error");
    expect(validatePdfExtractionInput({ fileName: "book.pdf", pdfBase64: Buffer.from("not PDF").toString("base64") })).toHaveProperty("error");
    expect(validatePdfExtractionInput({ fileName: "book.pdf", pdfBase64: "%%%=" })).toHaveProperty("error");
    expect(validatePdfExtractionInput({ fileName: "", pdfBase64 })).toHaveProperty("error");
    expect(validatePdfBytes("book.pdf", Buffer.from("not PDF"))).toHaveProperty("error");
  });
});

describe("source-grounded study route contracts", () => {
  it("requires enough excerpt text for explanations and quizzes", () => {
    expect(validateGroundedLessonRequest({ lessonTitle: "درس", subject: "العلوم", excerpt: "" })).toHaveProperty("error");
    expect(validateGroundedLessonRequest({ lessonTitle: "درس", subject: "العلوم", excerpt: "مقتطف قصير" })).toHaveProperty("error");
    expect(validateGroundedLessonRequest({ lessonTitle: "درس", subject: "العلوم", excerpt: "هذا نص مصدر طويل بما يكفي لاختبار التحقق." })).toMatchObject({ value: { lessonTitle: "درس", subject: "العلوم" } });
  });

  it("parses valid bounded quiz JSON and rejects malformed questions", () => {
    const valid = JSON.stringify({ questions: [
      { prompt: "ما الفكرة؟", options: ["أ", "ب"], correctIndex: 0, explanation: "ورد ذلك في النص." },
      { prompt: "ما النتيجة؟", options: ["ج", "د"], correctIndex: 1, explanation: "يدعمها المقتطف." },
      { prompt: "ما المثال؟", options: ["هـ", "و"], correctIndex: 0, explanation: "يدعمه المقتطف." },
    ] });
    expect(parseGeneratedQuiz(valid)).toHaveLength(3);
    const questions = (JSON.parse(valid) as { questions: unknown[] }).questions;
    expect(parseGeneratedQuiz(JSON.stringify({ questions: questions.slice(0, 2) }))).toBeNull();
    expect(parseGeneratedQuiz(JSON.stringify({ questions: [{ prompt: "سؤال", options: ["أ"], correctIndex: 9, explanation: "" }] }))).toBeNull();
  });
});

describe("table-of-contents lesson structure", () => {
  it("parses the model's JSON (even inside fences), sorts by page and rejects bad rows", () => {
    const answer = "```json\n" + JSON.stringify({ lessons: [
      { unit: "الوحدة الثانية", title: "الدرس الثالث: الخلية", page: 40 },
      { unit: "الوحدة الأولى", title: "الدرس الأول: المادة", page: 10 },
      { unit: "", title: "x", page: 12 },
      { unit: "", title: "درس بلا صفحة", page: "abc" },
      { unit: "الوحدة الأولى", title: "الدرس الثاني: الطاقة", page: 22 },
    ] }) + "\n```";
    const entries = parseTocResponse(answer);
    expect(entries?.map((entry) => entry.page)).toEqual([10, 22, 40]);
    expect(parseTocResponse("لا يوجد فهرس")).toBeNull();
    expect(parseTocResponse('{"lessons":[{"title":"واحد","page":3}]}')).toBeNull();
  });

  it("finds the printed-page offset and builds lessons covering whole page ranges", () => {
    // PDF page n shows printed number n-4 (4 front-matter pages).
    const pages = Array.from({ length: 40 }, (_, index) => ({ page: index + 1, text: `نص الصفحة ${index + 1} من الكتاب المدرسي`, printed: index + 1 > 4 ? index + 1 - 4 : undefined }));
    const offset = resolvePrintedOffset(pages);
    expect(offset).toBe(4);
    const entries = [{ title: "الدرس الأول", unit: "الوحدة الأولى", page: 5 }, { title: "الدرس الثاني", unit: "الوحدة الأولى", page: 15 }, { title: "الدرس الثالث", unit: "الوحدة الثانية", page: 30 }];
    const lessons = buildTocLessons(entries, pages, offset!, 40)!;
    expect(lessons.map((lesson) => [lesson.startPage, lesson.endPage])).toEqual([[9, 18], [19, 33], [34, 40]]);
    expect(lessons[0].text).toContain("نص الصفحة 9");
    expect(lessons[0].text).toContain("نص الصفحة 18");
    expect(lessons[0].text).not.toContain("نص الصفحة 19");
  });

  it("refuses to guess an offset when printed numbers are missing or inconsistent", () => {
    expect(resolvePrintedOffset([{ page: 1, text: "a" }, { page: 2, text: "b" }])).toBeNull();
    expect(resolvePrintedOffset([{ page: 5, text: "a", printed: 1 }, { page: 6, text: "b", printed: 9 }, { page: 7, text: "c", printed: 30 }])).toBeNull();
  });

  it("reads Arabic-Indic printed page numbers from the bottom edge only", () => {
    const item = (text: string, y: number) => ({ x: 300, y, width: 10, height: 10, text, direction: "rtl" as const });
    expect(detectPrintedPageNumber([item("نص", 400), item("١٢", 30)], 0, 800)).toBe(12);
    expect(detectPrintedPageNumber([item("12", 400)], 0, 800)).toBeUndefined();
  });
});
