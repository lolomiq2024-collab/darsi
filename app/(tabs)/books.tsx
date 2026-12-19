import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { BrandMark, ProgressTrack, StudyScreen } from "@/components/study-ui";
import { palette } from "@/lib/design";
import { getSavedBooks, updateSavedBook, type SavedBook } from "@/lib/local-books";
import { lessons, studySubjects } from "@/lib/study-data";
import { extractPdfFromUri } from "@/lib/pdf-client";
import { storeLessonTexts } from "@/lib/book-text";

const filters = ["الكل", "الرياضيات", "العلوم", "لغتي"];

function friendlyExtractionMessage(message?: string) {
  if (message && /OutOfMemoryError|readAsStringAsync|Failed to allocate|ExpoFileSystem/i.test(message)) {
    return "تعذّر استخراج الدروس في المحاولة السابقة بسبب ذاكرة الهاتف. أعد المحاولة الآن بطريقة الرفع الجديدة.";
  }
  return message || "تعذّر استخراج الدروس؛ أعد المحاولة من هنا.";
}

export default function BooksScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState("الكل");
  const [savedBooks, setSavedBooks] = useState<SavedBook[]>([]);
  const [storageError, setStorageError] = useState("");
  const [retryingBookId, setRetryingBookId] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    getSavedBooks().then((books) => { setSavedBooks(books); setStorageError(""); }).catch((error: Error) => setStorageError(error.message));
  }, []));

  async function retryBookExtraction(book: SavedBook) {
    setRetryingBookId(book.id);
    try {
      const extracted = await extractPdfFromUri(book.uri, book.fileName, book.size);
      const lightLessons = await storeLessonTexts(book.id, extracted.lessons);
      const updated: SavedBook = { ...book, lessons: lightLessons, structure: extracted.structure, lessonsTruncated: extracted.lessonsTruncated, pageCount: extracted.pageCount, extractionStatus: extracted.status, extractionMessage: extracted.message };
      await updateSavedBook(updated);
      setSavedBooks((current) => current.map((item) => item.id === book.id ? updated : item));
    } catch (cause) {
      const message = friendlyExtractionMessage(cause instanceof Error ? cause.message : undefined);
      const updated: SavedBook = { ...book, extractionStatus: "failed", extractionMessage: message };
      await updateSavedBook(updated).catch(() => undefined);
      setSavedBooks((current) => current.map((item) => item.id === book.id ? updated : item));
    } finally {
      setRetryingBookId(null);
    }
  }

  const sampleBooks = studySubjects.map((subject) => ({
    id: `sample-${subject.id}`,
    title: `كتاب ${subject.name}`,
    subject: subject.name,
    grade: "الصف الثالث المتوسط",
    edition: "طبعة ١٤٤٦ هـ · نموذج توضيحي",
    subjectId: subject.id,
    accent: subject.accent,
    tone: subject.tone,
    lessonsCount: subject.lessons,
    progress: subject.progress,
    sample: true,
    lessons: [],
    chapters: [],
    pageCount: undefined,
    lessonsTruncated: undefined,
    structure: undefined,
    extractionStatus: undefined,
    extractionMessage: undefined,
    savedBook: undefined,
    sourceType: undefined,
    sourceUrl: undefined,
    source: undefined,
  }));
  const importedBooks = savedBooks.map((book) => ({
    id: book.id,
    title: book.title,
    subject: book.subject,
    grade: book.grade,
    edition: book.sourceType === "nccd" ? `من المركز الأردني · ${book.edition}` : `${book.edition} · ملف PDF`,
    sourceType: book.sourceType,
    sourceUrl: book.sourceUrl,
    source: book.source,
    subjectId: "imported",
    accent: palette.greenDeep,
    tone: palette.mint,
    lessons: book.lessons ?? [],
    chapters: book.chapters ?? [],
    pageCount: book.pageCount,
    lessonsTruncated: book.lessonsTruncated,
    structure: book.structure,
    extractionStatus: book.extractionStatus,
    extractionMessage: book.extractionMessage,
    savedBook: book,
    lessonsCount: book.lessons?.length ?? book.chapters?.length ?? 0,
    progress: 0,
    sample: false,
  }));
  const books = [...importedBooks, ...sampleBooks].filter((book) => filter === "الكل" || book.subject === filter);

  return (
    <StudyScreen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View style={styles.brandCopy}><Text style={styles.kicker}>مكتبتك الدراسية</Text><Text style={styles.title}>كل كتاب له مكان</Text></View><BrandMark /></View>
        <View style={styles.summaryCard}>
          <View style={styles.summaryIcon}><Ionicons name="library-outline" size={21} color="#DDF3E5" /></View>
          <View style={styles.summaryText}><Text style={styles.summaryTitle}>{importedBooks.length + sampleBooks.length} كتب في مكتبتك</Text><Text style={styles.summarySub}>{savedBooks.length ? `${savedBooks.length} كتب محفوظة في مكتبتك` : "أضف كتبك المحلية أو من المركز الأردني"}</Text></View>
          <Pressable onPress={() => router.push("/import-book")} style={styles.addButton}><Ionicons name="add" size={19} color={palette.terminal} /></Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {filters.map((item) => <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterActive]}><Text style={[styles.filterLabel, filter === item && styles.filterLabelActive]}>{item}</Text></Pressable>)}
        </ScrollView>

        <View style={styles.bookList}>
          {storageError ? <Text style={styles.storageError}>{storageError}</Text> : null}
        {books.map((book) => (
            <View key={book.id} style={styles.bookCard}>
              <View style={styles.bookCoverWrap}>
                <View style={[styles.bookCover, { backgroundColor: book.tone }]}>
                  <Ionicons name="book-outline" size={24} color={book.accent} />
                  <View style={[styles.coverStripe, { backgroundColor: book.accent }]} />
                </View>
              </View>
              <View style={styles.bookDetails}>
                <View style={styles.bookTop}><Text style={styles.edition} numberOfLines={1}>{book.edition}</Text><Text style={styles.subjectLabel}>{book.subject}</Text></View>
                <Text style={styles.bookTitle}>{book.title}</Text>
                <Text style={styles.grade}>{book.grade}</Text>
                {book.sample ? (
                  <>
                    <View style={styles.progressRow}><Text style={styles.progressValue}>{book.progress}٪</Text><ProgressTrack value={book.progress} color={book.accent} /></View>
                    <Pressable onPress={() => router.push({ pathname: "/lesson/[id]", params: { id: lessons.find((lesson) => lesson.subject === book.subject)?.id ?? lessons[0].id } })} style={styles.openButton}><Text style={styles.openLabel}>تصفح الدروس</Text><Ionicons name="arrow-back" size={14} color={palette.greenDeep} /></Pressable>
                  </>
                ) : (
                  <>
                    {book.sourceType === "nccd" ? <View style={styles.importedMessage}><Ionicons name="download-outline" size={15} color={palette.greenDeep} /><Text style={styles.importedText}>PDF محفوظ على الجهاز · {book.source ?? "المركز الوطني لتطوير المناهج الأردني"}</Text></View> : null}
                    {book.extractionStatus === "failed" || book.extractionStatus === "no-text" ? <View style={styles.importedMessage}><Ionicons name="alert-circle-outline" size={15} color={palette.red} /><Text style={styles.importedText}>{book.extractionStatus === "failed" ? friendlyExtractionMessage(book.extractionMessage) : book.extractionMessage ?? "لم يُعثر على نص قابل للاستخراج؛ قد يحتاج PDF المصوّر إلى OCR."}</Text></View> : null}
                    {book.savedBook ? <Pressable disabled={retryingBookId === book.savedBook.id} onPress={() => retryBookExtraction(book.savedBook!)} style={styles.retryButton}><Ionicons name={retryingBookId === book.savedBook.id ? "time-outline" : "refresh-outline"} size={14} color={palette.greenDeep} /><Text style={styles.retryLabel}>{retryingBookId === book.savedBook.id ? "جارٍ إعادة معالجة الكتاب…" : "أعد استخراج الدروس"}</Text></Pressable> : null}
                    {book.lessons?.length ? (
                      <View style={styles.chapterList}>
                        {book.structure === "toc" ? <Text style={styles.structureNote}>الدروس مأخوذة من فهرس الكتاب</Text> : book.structure === "pages" ? <Text style={styles.structureWarn}>تعذّرت قراءة فهرس الكتاب فعُرضت الصفحات. تأكد أن خدمة الذكاء الاصطناعي تعمل ثم اضغط «أعد استخراج الدروس».</Text> : null}
                        {book.lessons.map((lesson, index) => (
                          <View key={`${book.id}-${index}`} style={styles.lessonGroup}>
                          {lesson.unit && lesson.unit !== book.lessons[index - 1]?.unit ? <Text style={styles.unitLabel}>{lesson.unit}</Text> : null}
                          <Pressable onPress={() => router.push({ pathname: "/lesson/[id]", params: { id: `pdf-${book.id}-${index}`, bookId: book.id, lessonIndex: String(index) } })} style={styles.chapterButton}>
                            <View style={styles.lessonButtonCopy}><Text style={styles.chapterLabel}>{lesson.title}</Text><Text style={styles.pageRange}>صفحة {lesson.startPage}{lesson.endPage > lesson.startPage ? `–${lesson.endPage}` : ""}</Text></View><Ionicons name="chevron-back" size={15} color={palette.greenDeep} />
                          </Pressable>
                          </View>
                        ))}
                      </View>
                    ) : book.sourceType !== "nccd" && book.chapters?.length ? (
                      <View style={styles.chapterList}>
                        {book.chapters.map((chapter, index) => (
                          <Pressable key={`${book.id}-${index}`} onPress={() => router.push({ pathname: "/lesson/[id]", params: { id: `custom-${book.id}-${index}`, title: chapter, subject: book.subject, grade: book.grade, edition: book.edition.replace(" · ملف PDF", ""), bookTitle: book.title } })} style={styles.chapterButton}>
                            <Text style={styles.chapterLabel}>{chapter}</Text><Ionicons name="chevron-back" size={15} color={palette.greenDeep} />
                          </Pressable>
                        ))}
                      </View>
                    ) : book.extractionStatus === "failed" || book.extractionStatus === "no-text" ? null : <View style={styles.importedMessage}><Ionicons name="information-circle-outline" size={15} color={palette.greenDeep} /><Text style={styles.importedText}>لم يُضف فهرس بعد. أضف أسماء الدروس عند استيراد الكتاب.</Text></View>}
                    {book.extractionStatus === "ready" && book.lessons?.length ? <Text style={styles.importedText}>{book.lessons.length} درس مستخرج{book.pageCount ? ` · ${book.pageCount} صفحة` : ""}</Text> : null}
                    {book.lessonsTruncated ? <View style={styles.importedMessage}><Ionicons name="information-circle-outline" size={15} color={palette.greenDeep} /><Text style={styles.importedText}>عُرض أول ٢٠٠ درس فقط لتقليل حجم التخزين؛ راجع PDF لبقية الدروس.</Text></View> : null}
                  </>
                )}
              </View>
            </View>
          ))}
        </View>

        <View style={styles.tipCard}>
          <Ionicons name="shield-checkmark-outline" size={18} color={palette.greenDeep} />
          <Text style={styles.tipText}>ملفات PDF تبقى على جهازك. يمكنك فتح الدروس المستخرجة مع مقتطفاتها ونطاق صفحاتها؛ لا تُفتح كتب المركز خارجيًا.</Text>
        </View>
        <Pressable onPress={() => router.push("/nccd-catalog")} style={styles.catalogButton}><Ionicons name="globe-outline" size={18} color={palette.greenDeep} /><Text style={styles.catalogButtonText}>كتب المركز الأردني</Text><Ionicons name="arrow-back" size={14} color={palette.greenDeep} /></Pressable>
        <Pressable onPress={() => router.push("/import-book")} style={styles.importButton}><Ionicons name="cloud-upload-outline" size={18} color="#fff" /><Text style={styles.importButtonText}>استيراد كتاب PDF</Text></Pressable>
      </ScrollView>
    </StudyScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 110, gap: 19, maxWidth: 680, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  brandCopy: { gap: 4, alignItems: "flex-start" },
  kicker: { color: palette.green, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  title: { color: palette.ink, fontSize: 24, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  summaryCard: { flexDirection: "row-reverse", alignItems: "center", gap: 11, padding: 14, backgroundColor: palette.terminal, borderRadius: 19 },
  summaryIcon: { width: 39, height: 39, borderRadius: 14, backgroundColor: "#375149", alignItems: "center", justifyContent: "center" },
  summaryText: { flex: 1, gap: 3 },
  summaryTitle: { color: "#F3F8F4", fontSize: 14, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  summarySub: { color: "#B8CBC1", fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  addButton: { width: 33, height: 33, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#B8E2C8" },
  filters: { gap: 8, flexDirection: "row-reverse" },
  filter: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 13, backgroundColor: "#EEF2EE", borderWidth: 1, borderColor: "#EEF2EE" },
  filterActive: { backgroundColor: palette.greenDeep, borderColor: palette.greenDeep },
  filterLabel: { color: palette.body, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  filterLabelActive: { color: "#fff" },
  bookList: { gap: 11 },
  bookCard: { flexDirection: "row-reverse", gap: 13, backgroundColor: palette.surface, borderRadius: 19, borderWidth: 1, borderColor: palette.border, padding: 13 },
  bookCoverWrap: { width: 60 },
  bookCover: { width: 58, height: 77, borderRadius: 13, alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" },
  coverStripe: { position: "absolute", right: 0, top: 0, bottom: 0, width: 5, opacity: 0.8 },
  bookDetails: { flex: 1, gap: 5, alignItems: "stretch" },
  bookTop: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: 8 },
  edition: { flex: 1, color: palette.muted, fontSize: 10, textAlign: "left", writingDirection: "rtl" },
  subjectLabel: { color: palette.greenDeep, fontSize: 10, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  bookTitle: { color: palette.ink, fontSize: 15, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  grade: { color: palette.body, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  progressRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, marginTop: 2 },
  progressValue: { color: palette.greenDeep, fontSize: 10, fontWeight: "800" },
  openButton: { flexDirection: "row-reverse", alignSelf: "flex-start", alignItems: "center", gap: 4, paddingTop: 2 },
  openLabel: { color: palette.greenDeep, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  chapterList: { gap: 6, marginTop: 7 },
  chapterButton: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 8, backgroundColor: palette.mintSoft },
  lessonButtonCopy: { flex: 1, gap: 3, alignItems: "flex-start" },
  chapterLabel: { color: palette.greenDeep, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl", flex: 1 },
  lessonGroup: { gap: 6 },
  unitLabel: { color: palette.ink, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl", marginTop: 6 },
  structureNote: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  structureWarn: { color: "#9B6A2B", fontSize: 10, lineHeight: 16, textAlign: "right", writingDirection: "rtl" },
  pageRange: { color: palette.muted, fontSize: 9, textAlign: "right", writingDirection: "rtl" },
  storageError: { color: palette.red, fontSize: 12, textAlign: "right", writingDirection: "rtl", lineHeight: 19 },
  importedMessage: { flexDirection: "row-reverse", alignItems: "center", gap: 5, marginTop: 4 },
  importedText: { color: palette.body, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  retryButton: { flexDirection: "row-reverse", alignSelf: "flex-start", alignItems: "center", gap: 5, marginTop: 3, paddingVertical: 4 },
  retryLabel: { color: palette.greenDeep, fontSize: 10, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  tipCard: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 8, padding: 12, backgroundColor: palette.mintSoft, borderRadius: 15 },
  tipText: { flex: 1, color: palette.body, fontSize: 11, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  importButton: { flexDirection: "row-reverse", justifyContent: "center", alignItems: "center", gap: 8, backgroundColor: palette.greenDeep, borderRadius: 15, paddingVertical: 14 },
  importButtonText: { color: "#fff", fontSize: 14, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  catalogButton: { flexDirection: "row-reverse", justifyContent: "center", alignItems: "center", gap: 8, backgroundColor: palette.mintSoft, borderWidth: 1, borderColor: "#C7DFD0", borderRadius: 15, paddingVertical: 13 },
  catalogButtonText: { color: palette.greenDeep, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
});
