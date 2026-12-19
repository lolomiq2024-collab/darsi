import AsyncStorage from "@react-native-async-storage/async-storage";

const BOOKS_KEY = "darsi.books.v1";
const ATTEMPTS_KEY = "darsi.quiz-attempts.v1";

export type BookLesson = {
  title: string;
  unit?: string;
  excerpt: string;
  /** Full lesson text; only present right after extraction. Stored separately (see lib/book-text.ts). */
  text?: string;
  startPage: number;
  endPage: number;
};

export type SavedBook = {
  id: string;
  title: string;
  fileName: string;
  subject: string;
  grade: string;
  edition: string;
  uri: string;
  sourceUrl?: string;
  source?: string;
  sourceType?: "local" | "nccd";
  size?: number;
  addedAt: string;
  chapters?: string[];
  lessons?: BookLesson[];
  pageCount?: number;
  lessonsTruncated?: boolean;
  structure?: "toc" | "pages" | "none";
  extractionStatus?: "ready" | "no-text" | "failed";
  extractionMessage?: string;
};

export type QuizAttempt = {
  lessonId: string;
  lessonTitle: string;
  score: number;
  total: number;
  correct: number;
  completedAt: string;
};

async function readArray<T>(key: string, label: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) throw new Error("invalid_data");
    return value as T[];
  } catch (error) {
    throw new Error(`تعذر قراءة ${label} المحفوظة. لم نحذف بياناتك؛ تحقق من مساحة الجهاز ثم أعد فتح التطبيق.`, { cause: error });
  }
}

export const getSavedBooks = () => readArray<SavedBook>(BOOKS_KEY, "المكتبة");
export const getQuizAttempts = () => readArray<QuizAttempt>(ATTEMPTS_KEY, "نتائج الاختبارات");

export async function addSavedBook(book: SavedBook): Promise<void> {
  await addSavedBooks([book]);
}

export async function addSavedBooks(books: SavedBook[]): Promise<number> {
  if (books.length === 0) return 0;
  const existing = await getSavedBooks();
  const knownUrls = new Set(existing.map((book) => book.sourceUrl ?? (book.sourceType === "nccd" ? book.uri : "")).filter(Boolean));
  const knownIds = new Set(existing.map((book) => book.id));
  const additions: SavedBook[] = [];
  for (const book of books) {
    const sourceUrl = book.sourceUrl ?? (book.sourceType === "nccd" ? book.uri : "");
    if ((sourceUrl && knownUrls.has(sourceUrl)) || knownIds.has(book.id)) continue;
    additions.push(book);
    knownIds.add(book.id);
    if (sourceUrl) knownUrls.add(sourceUrl);
  }
  if (additions.length) await AsyncStorage.setItem(BOOKS_KEY, JSON.stringify([...additions, ...existing]));
  return additions.length;
}

export async function updateSavedBook(updated: SavedBook): Promise<void> {
  const existing = await getSavedBooks();
  const index = existing.findIndex((book) => book.id === updated.id);
  if (index < 0) throw new Error("تعذر العثور على الكتاب المحفوظ لتحديثه.");
  const next = [...existing];
  next[index] = updated;
  await AsyncStorage.setItem(BOOKS_KEY, JSON.stringify(next));
}

export async function addQuizAttempt(attempt: QuizAttempt): Promise<void> {
  const existing = await getQuizAttempts();
  await AsyncStorage.setItem(ATTEMPTS_KEY, JSON.stringify([attempt, ...existing].slice(0, 50)));
}
