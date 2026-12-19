import { chatCompletion, type AiConfig } from "./ai";

export type TocEntry = { title: string; unit: string; page: number };
export type PageText = { page: number; text: string; printed?: number };
export type TocLesson = { title: string; unit: string; excerpt: string; text: string; startPage: number; endPage: number };

const MAX_LESSON_TEXT = 40_000;
const MAX_LESSON_PAGES = 30;

const TOC_SYSTEM_PROMPT = [
  "أنت مساعد يقرأ فهرس كتاب مدرسي عربي (من المنهاج الأردني وغيره).",
  "ستستلم نص أول صفحات ملف PDF للكتاب، وقد يحتوي أخطاء استخراج مثل مسافات زائدة أو حروف مفصولة؛ أصلحها في العناوين.",
  "ابحث عن فهرس الكتاب (الفهرس / المحتويات / قائمة الدروس) واستخرج الدروس الحقيقية فقط بترتيبها.",
  "أعد JSON فقط، بلا شرح ولا Markdown، بهذا الشكل بالضبط:",
  '{"lessons":[{"unit":"عنوان الوحدة أو فارغ","title":"عنوان الدرس نظيفًا بلا أرقام صفحات","page":رقم الصفحة المطبوع في الفهرس}]}',
  "القواعد: ضع في lessons كل درس تعليمي له رقم صفحة، واستبعد المقدمة والفهرس والمراجع والملاحق وعناوين الوحدات المجردة.",
  "إن كان الكتاب بلا دروس مسماة فاستخدم المواضيع الرئيسية في الفهرس.",
  "page هو رقم الصفحة المكتوب في الفهرس نفسه (وليس رقم صفحة PDF).",
  'إن لم تجد فهرسًا واضحًا فأعد {"lessons":[]}.',
].join("\n");

/** Parse the model's JSON answer into validated, page-sorted entries. */
export function parseTocResponse(content: string): TocEntry[] | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return null;
  }
  const raw = parsed && typeof parsed === "object" ? (parsed as { lessons?: unknown }).lessons : null;
  if (!Array.isArray(raw)) return null;
  const entries: TocEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = typeof record.title === "string" ? record.title.replace(/\s+/g, " ").trim().slice(0, 150) : "";
    const unit = typeof record.unit === "string" ? record.unit.replace(/\s+/g, " ").trim().slice(0, 150) : "";
    const page = typeof record.page === "number" ? record.page : Number(record.page);
    if (title.length < 2 || !Number.isInteger(page) || page < 1 || page > 2000) continue;
    const key = `${page}|${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ title, unit, page });
  }
  if (entries.length < 2) return null;
  return entries.map((entry, index) => ({ entry, index })).sort((a, b) => a.entry.page - b.entry.page || a.index - b.index).map(({ entry }) => entry);
}

/** PDF page index minus printed page number, taken as the most common difference across pages. */
export function resolvePrintedOffset(pages: PageText[]): number | null {
  const counts = new Map<number, number>();
  let total = 0;
  for (const page of pages) {
    if (typeof page.printed !== "number") continue;
    const offset = page.page - page.printed;
    counts.set(offset, (counts.get(offset) ?? 0) + 1);
    total += 1;
  }
  if (total < 3) return null;
  let best: number | null = null;
  let bestCount = 0;
  for (const [offset, count] of counts) {
    if (count > bestCount) {
      best = offset;
      bestCount = count;
    }
  }
  return best !== null && bestCount / total >= 0.5 ? best : null;
}

/** Turn table-of-contents entries into lessons covering whole page ranges of the book. */
export function buildTocLessons(entries: TocEntry[], pages: PageText[], offset: number, numPages: number): TocLesson[] | null {
  const byPage = new Map(pages.map((page) => [page.page, page.text]));
  const starts = entries
    .map((entry) => ({ ...entry, start: entry.page + offset }))
    .filter((entry) => entry.start >= 1 && entry.start <= numPages);
  if (starts.length < 2) return null;
  const lessons: TocLesson[] = [];
  for (let index = 0; index < starts.length; index += 1) {
    const current = starts[index];
    const next = starts[index + 1];
    const end = Math.min(numPages, current.start + MAX_LESSON_PAGES - 1, next ? Math.max(current.start, next.start - 1) : numPages);
    const text = [];
    for (let page = current.start; page <= end; page += 1) {
      const pageText = byPage.get(page);
      if (pageText) text.push(pageText);
    }
    const joined = text.join("\n").trim().slice(0, MAX_LESSON_TEXT);
    if (joined.length < 20) continue;
    lessons.push({ title: current.title, unit: current.unit, excerpt: joined.slice(0, 1500), text: joined, startPage: current.start, endPage: end });
  }
  return lessons.length >= 2 ? lessons : null;
}

/** Ask the model to read the book's table of contents from the first pages. */
export async function extractTocEntries(pages: PageText[], ai: AiConfig): Promise<TocEntry[] | null> {
  const front = pages.filter((page) => page.page <= 30);
  let body = "";
  for (const page of front) {
    const chunk = `=== صفحة PDF ${page.page} ===\n${page.text.slice(0, 2500)}\n`;
    if (body.length + chunk.length > 40_000) break;
    body += chunk;
  }
  if (body.trim().length < 100) return null;
  const answer = await chatCompletion(ai, [
    { role: "system", content: TOC_SYSTEM_PROMPT },
    { role: "user", content: body },
  ], 90_000);
  return answer ? parseTocResponse(answer) : null;
}
