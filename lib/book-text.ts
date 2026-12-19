import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import type { BookLesson } from "@/lib/local-books";

// Full lesson texts can be large, so they are kept outside the books list (AsyncStorage has a ~6MB total limit):
// native → one JSON file per book in the app's document directory; web → one AsyncStorage key per book.
const memoryCache = new Map<string, string[]>();

function safeId(bookId: string) {
  return bookId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
}

function textsFile(bookId: string) {
  return FileSystem.documentDirectory ? `${FileSystem.documentDirectory}texts/${safeId(bookId)}.json` : null;
}

export async function saveLessonTexts(bookId: string, texts: string[]): Promise<void> {
  const json = JSON.stringify(texts);
  memoryCache.set(bookId, texts);
  const file = textsFile(bookId);
  if (Platform.OS !== "web" && file) {
    await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}texts/`, { intermediates: true });
    await FileSystem.writeAsStringAsync(file, json);
    return;
  }
  await AsyncStorage.setItem(`darsi.texts.${safeId(bookId)}`, json);
}

async function loadLessonTexts(bookId: string): Promise<string[]> {
  const cached = memoryCache.get(bookId);
  if (cached) return cached;
  let raw: string | null = null;
  const file = textsFile(bookId);
  if (Platform.OS !== "web" && file) {
    const info = await FileSystem.getInfoAsync(file);
    raw = info.exists ? await FileSystem.readAsStringAsync(file) : null;
  } else {
    raw = await AsyncStorage.getItem(`darsi.texts.${safeId(bookId)}`);
  }
  const parsed: unknown = raw ? JSON.parse(raw) : [];
  const texts = Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  memoryCache.set(bookId, texts);
  return texts;
}

/** Full text of one saved lesson, or null when none was stored (older books). */
export async function getLessonText(bookId: string, index: number): Promise<string | null> {
  try {
    const texts = await loadLessonTexts(bookId);
    return texts[index] || null;
  } catch {
    return null;
  }
}

/** Save the full texts on the side and return the lessons without them, ready for the books list. */
export async function storeLessonTexts(bookId: string, lessons: BookLesson[]): Promise<BookLesson[]> {
  if (lessons.some((lesson) => lesson.text)) {
    await saveLessonTexts(bookId, lessons.map((lesson) => lesson.text ?? lesson.excerpt));
  }
  return lessons.map(({ text: _text, ...lesson }) => lesson);
}
