export type ExtractedLesson = {
  title: string;
  excerpt: string;
  startPage: number;
  endPage: number;
};

export type PdfPageText = { page: number; text: string };
export type PdfLessonSegmentation = { lessons: ExtractedLesson[]; truncated: boolean };

const MAX_EXTRACTED_LESSONS = 200;
const ORDINAL = "(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي\\s*عشر|الثاني\\s*عشر|[٠-٩0-9]+)";
const LESSON_HEADING = new RegExp(`^\\s*(?:الدرس|درس)\\s*(?:${ORDINAL})?\\s*[:：.\\-–—]?\\s*(.{0,100})\\s*$`, "i");
const UNIT_HEADING = /^\s*(?:الوحدة|الفصل)\s+(?:الأولى|الاولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة|[٠-٩0-9]+)(?:\s*[:：.\-–—]?\s*(.{1,90}))?\s*$/i;

function cleanText(text: string): string {
  return text
    .replace(/\u0000/g, " ")
    .replace(/[\t\u00a0]+/g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function titleFromHeading(line: string): string | null {
  const lesson = line.match(LESSON_HEADING);
  if (lesson) {
    const title = lesson[1].replace(/\s+/g, " ").trim().replace(/\s+[٠-٩0-9]{1,3}\s*$/, "");
    return `الدرس${title ? `: ${title}` : ""}`.slice(0, 120);
  }
  const unit = line.match(UNIT_HEADING);
  if (unit) return `الوحدة${unit[1] ? `: ${unit[1].trim()}` : ""}`.slice(0, 120);
  return null;
}

/** Split text at clear lesson/unit headings and report whether the display cap omitted results. */
export function segmentPdfLessonsWithStatus(pages: PdfPageText[], fallbackTitle = "كتاب PDF"): PdfLessonSegmentation {
  const usable = pages
    .filter((page) => Number.isInteger(page.page) && page.page > 0)
    .map((page) => ({ page: page.page, text: cleanText(page.text) }))
    .filter((page) => page.text.length > 0)
    .sort((a, b) => a.page - b.page);
  if (!usable.length) return { lessons: [], truncated: false };

  const lines: Array<{ page: number; text: string }> = [];
  for (const page of usable) {
    for (const line of page.text.split("\n")) lines.push({ page: page.page, text: line });
  }
  const boundaries = lines
    .map((line, index) => ({ index, page: line.page, title: titleFromHeading(line.text) }))
    .filter((item): item is { index: number; page: number; title: string } => Boolean(item.title));

  if (boundaries.length) {
    const result: ExtractedLesson[] = [];
    for (let index = 0; index < boundaries.length; index += 1) {
      const current = boundaries[index];
      const next = boundaries[index + 1];
      const contentLines = lines.slice(current.index + 1, next?.index ?? lines.length);
      const excerpt = contentLines.map((line) => line.text).join("\n").trim().slice(0, 6000);
      if (!excerpt) continue;
      const lastContentPage = contentLines.at(-1)?.page ?? current.page;
      result.push({ title: current.title, excerpt, startPage: current.page, endPage: Math.max(current.page, lastContentPage) });
    }
    if (result.length) return { lessons: result.slice(0, MAX_EXTRACTED_LESSONS), truncated: result.length > MAX_EXTRACTED_LESSONS };
  }

  const result = usable.slice(0, MAX_EXTRACTED_LESSONS).map((page) => {
    const firstLine = page.text.split("\n").find((line) => line.length >= 4 && line.length <= 100);
    const isMeaningfulTitle = firstLine && !/^\d+$/.test(firstLine) && firstLine.length <= 70;
    return {
      title: isMeaningfulTitle ? firstLine! : `${fallbackTitle} — صفحة ${page.page}`,
      excerpt: page.text.slice(0, 6000),
      startPage: page.page,
      endPage: page.page,
    };
  });
  return { lessons: result, truncated: usable.length > MAX_EXTRACTED_LESSONS };
}

/** Backwards-compatible array helper for callers that only need the visible lessons. */
export function segmentPdfLessons(pages: PdfPageText[], fallbackTitle = "كتاب PDF"): ExtractedLesson[] {
  return segmentPdfLessonsWithStatus(pages, fallbackTitle).lessons;
}
