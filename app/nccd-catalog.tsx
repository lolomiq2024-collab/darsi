import { useMemo, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { BrandMark, StudyScreen } from "@/components/study-ui";
import { palette } from "@/lib/design";
import { addSavedBooks, getSavedBooks, type SavedBook } from "@/lib/local-books";
import { downloadNccdPdf, extractPdfFromUri } from "@/lib/pdf-client";
import { storeLessonTexts } from "@/lib/book-text";
import { apiCall } from "@/lib/_core/api";
import { NCCD_GRADE_PAGES, NCCD_ORIGIN, parseNccdCatalog } from "@/lib/nccd-catalog";

type CatalogRecord = {
  subject: string;
  term: 1 | 2;
  type: "كتاب الطالب" | "كتاب التمارين";
  pdfUrl: string;
  title: string;
  source: string;
  sourceUrl: string;
  gradeId: string;
};

type CatalogResponse = { records: CatalogRecord[]; source: string };
const grades = Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: index === 10 ? "الحادي عشر الأكاديمي" : index === 11 ? "الثاني عشر الأكاديمي" : `الصف ${arabicNumber(index + 1)}` }));
const terms = [{ value: "1", label: "الفصل الأول" }, { value: "2", label: "الفصل الثاني" }];

function arabicNumber(value: number) {
  return String(value).replace(/[0-9]/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);
}

async function fetchAndroidCatalog(grade: string, term: string): Promise<CatalogResponse> {
  const pageId = Object.prototype.hasOwnProperty.call(NCCD_GRADE_PAGES, grade) ? NCCD_GRADE_PAGES[grade] : undefined;
  if (!pageId || (term !== "1" && term !== "2")) throw new Error("اختر صفًا وفصلًا دراسيًا صالحين.");

  const pageUrl = `${NCCD_ORIGIN}/ar/pages/TextBooksGrade/${pageId}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(pageUrl, {
      headers: { Accept: "text/html,application/xhtml+xml" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`لم يتمكن موقع المركز من تحميل الكتب (رمز ${response.status}). تحقق من الإنترنت وحاول مجددًا.`);
    }
    const html = await response.text();
    const records = parseNccdCatalog(html, pageId, pageUrl).filter((book) => book.term === Number(term));
    return { records, source: `${NCCD_ORIGIN}/Ar/Pages/textbooks` };
  } catch (cause) {
    if (cause instanceof Error && cause.message.startsWith("لم يتمكن موقع المركز")) throw cause;
    if (controller.signal.aborted) {
      throw new Error("استغرق الاتصال بموقع المركز وقتًا أطول من المتوقع. تحقق من الإنترنت ثم اضغط «ابحث عن الكتب» للمحاولة مجددًا.");
    }
    throw new Error("تعذر الاتصال بموقع المركز الرسمي من هذا الجهاز. تحقق من اتصال الإنترنت ثم اضغط «ابحث عن الكتب» للمحاولة مجددًا.");
  } finally {
    clearTimeout(timeout);
  }
}

function stableId(url: string) {
  let hash = 5381;
  for (let i = 0; i < url.length; i += 1) hash = (hash * 33) ^ url.charCodeAt(i);
  return `nccd-${(hash >>> 0).toString(36)}`;
}

export default function NccdCatalogScreen() {
  const router = useRouter();
  const [grade, setGrade] = useState("1");
  const [term, setTerm] = useState("1");
  const [records, setRecords] = useState<CatalogRecord[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [savedUrls, setSavedUrls] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const availableRecords = useMemo(() => records.filter((record) => !savedUrls.has(record.pdfUrl)), [records, savedUrls]);
  const allSelected = availableRecords.length > 0 && availableRecords.every((record) => selected.has(record.pdfUrl));

  async function searchCatalog() {
    setLoading(true);
    setError("");
    setMessage("");
    setSelected(new Set());
    try {
      const catalogRequest = Platform.OS === "android"
        ? fetchAndroidCatalog(grade, term)
        : apiCall<CatalogResponse>(`/api/catalog/nccd?grade=${encodeURIComponent(grade)}&term=${encodeURIComponent(term)}`);
      const [result, savedBooks] = await Promise.all([catalogRequest, getSavedBooks()]);
      const uniqueRecords = result.records.filter((record, index, all) => all.findIndex((candidate) => candidate.pdfUrl === record.pdfUrl) === index);
      setRecords(uniqueRecords);
      setSavedUrls(new Set(savedBooks.map((book) => book.sourceUrl ?? (book.sourceType === "nccd" ? book.uri : "")).filter(Boolean)));
      if (uniqueRecords.length === 0) setMessage("لم نجد كتب طالب أو تمارين متاحة لهذا الصف والفصل في الصفحة الرسمية.");
    } catch (cause) {
      setRecords([]);
      setError(cause instanceof Error ? cause.message : "تعذر تحميل الكتب الآن. تحقق من اتصال الإنترنت وحاول مجددًا.");
    } finally {
      setLoading(false);
    }
  }

  function toggleRecord(pdfUrl: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(pdfUrl)) next.delete(pdfUrl);
      else next.add(pdfUrl);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(availableRecords.map((record) => record.pdfUrl)));
  }

  async function addSelected() {
    const chosen = records.filter((record) => selected.has(record.pdfUrl));
    if (!chosen.length) return;
    setSaving(true);
    setError("");
    setMessage("");
    let savedCount = 0;
    let extractionFailures = 0;
    try {
      const selectedGrade = grades.find((item) => item.value === grade)?.label ?? `الصف ${grade}`;
      for (const [index, record] of chosen.entries()) {
        setMessage(`جارٍ تنزيل الكتاب ${arabicNumber(index + 1)} من ${arabicNumber(chosen.length)} ثم استخراج دروسه…`);
        const fileName = `${record.title}.pdf`;
        const downloaded = await downloadNccdPdf(record.pdfUrl, fileName);
        let extraction: Awaited<ReturnType<typeof extractPdfFromUri>> | undefined;
        let extractionMessage: string | undefined;
        try {
          extraction = await extractPdfFromUri(downloaded.uri, fileName, downloaded.size);
          if (extraction.status !== "ready") extractionFailures += 1;
        } catch (cause) {
          extractionMessage = cause instanceof Error ? cause.message : "تعذر استخراج نص الدروس من هذا الملف.";
          extractionFailures += 1;
        }
        const bookId = stableId(record.pdfUrl);
        const savedLessons = extraction ? await storeLessonTexts(bookId, extraction.lessons) : [];
        const book: SavedBook = {
          id: bookId,
          title: record.title,
          fileName,
          subject: record.subject,
          grade: selectedGrade,
          edition: `الفصل الدراسي ${term === "1" ? "الأول" : "الثاني"}`,
          uri: downloaded.uri,
          sourceUrl: record.sourceUrl,
          source: record.source,
          sourceType: "nccd",
          size: downloaded.size,
          addedAt: new Date().toISOString(),
          lessons: savedLessons,
          structure: extraction?.structure,
          lessonsTruncated: extraction?.lessonsTruncated ?? false,
          pageCount: extraction?.pageCount,
          extractionStatus: extraction?.status ?? "failed",
          extractionMessage: extraction?.message ?? (extraction?.lessonsTruncated ? "عُرض أول ٢٠٠ درس فقط لتقليل حجم التخزين؛ راجع بقية محتوى الكتاب في PDF." : extractionMessage),
        };
        savedCount += await addSavedBooks([book]);
      }
      const savedBooks = await getSavedBooks();
      setSavedUrls(new Set(savedBooks.map((book) => book.sourceUrl ?? (book.sourceType === "nccd" ? book.uri : "")).filter(Boolean)));
      setSelected(new Set());
      if (savedCount) {
        const failedSuffix = extractionFailures ? ` تعذّر استخراج النص من ${arabicNumber(extractionFailures)} كتاب؛ ستظهر حالته في المكتبة.` : "";
        setMessage(`نُزّل وحُفظ ${arabicNumber(savedCount)} كتابًا، واستُخرجت دروس PDF.${failedSuffix}`);
      } else {
        setMessage("هذه الكتب موجودة بالفعل في مكتبتك.");
      }
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "تعذر تنزيل الكتاب من المركز الرسمي.";
      setError(`${detail}${savedCount ? ` أُنجز حفظ ${arabicNumber(savedCount)} كتابًا قبل تعذّر متابعة بقية الاختيار.` : " لم تُضف الكتب التي لم يكتمل تنزيلها؛ حاول مجددًا."}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <StudyScreen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="رجوع إلى المكتبة" onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-forward" size={20} color={palette.ink} /></Pressable>
          <View style={styles.headCopy}><Text style={styles.kicker}>مكتبتك الدراسية</Text><Text style={styles.title}>كتب المركز الأردني</Text></View>
          <BrandMark size={38} />
        </View>

        <View style={styles.introCard}>
          <View style={styles.introIcon}><Ionicons name="globe-outline" size={22} color="#DDF3E5" /></View>
          <View style={styles.introCopy}><Text style={styles.introTitle}>كتب مدرسية من المصدر الرسمي</Text><Text style={styles.introText}>اختر صفك وفصلك لعرض كتب الطالب وكتب التمارين المنشورة لدى المركز الوطني لتطوير المناهج.</Text></View>
        </View>

        <View style={styles.selectorCard}>
          <Text style={styles.label}>الصف الدراسي</Text>
          <View style={styles.choices}>{grades.map((item) => <Pressable key={item.value} onPress={() => setGrade(item.value)} style={[styles.choice, grade === item.value && styles.choiceActive]}><Text style={[styles.choiceText, grade === item.value && styles.choiceTextActive]}>{item.label}</Text></Pressable>)}</View>
          <Text style={styles.label}>الفصل الدراسي</Text>
          <View style={styles.choices}>{terms.map((item) => <Pressable key={item.value} onPress={() => setTerm(item.value)} style={[styles.choice, styles.termChoice, term === item.value && styles.choiceActive]}><Text style={[styles.choiceText, term === item.value && styles.choiceTextActive]}>{item.label}</Text></Pressable>)}</View>
          <Pressable disabled={loading} onPress={searchCatalog} style={[styles.searchButton, loading && styles.disabled]}>
            {loading ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="search" size={18} color="#fff" />}
            <Text style={styles.searchText}>{loading ? "جارٍ جلب الكتب الرسمية…" : "ابحث عن الكتب"}</Text>
          </Pressable>
        </View>

        {message ? <View style={styles.success}><Ionicons name="information-circle-outline" size={17} color={palette.greenDeep} /><Text style={styles.successText}>{message}</Text></View> : null}
        {error ? <View style={styles.errorCard}><Ionicons name="alert-circle-outline" size={17} color={palette.red} /><Text style={styles.errorText}>{error}</Text></View> : null}

        {records.length > 0 ? <>
          <View style={styles.resultsHeader}><View><Text style={styles.resultsTitle}>الكتب المتاحة</Text><Text style={styles.resultsSub}>{arabicNumber(records.length)} نتيجة · كتب الطالب والتمارين فقط</Text></View><Pressable onPress={toggleAll} disabled={!availableRecords.length} style={styles.selectAll}><Ionicons name={allSelected ? "checkbox" : "square-outline"} size={18} color={palette.greenDeep} /><Text style={styles.selectAllText}>{allSelected ? "إلغاء الكل" : "تحديد الكل"}</Text></Pressable></View>
          <View style={styles.recordList}>{records.map((record) => {
            const isSaved = savedUrls.has(record.pdfUrl);
            const isSelected = selected.has(record.pdfUrl);
            return <Pressable key={record.pdfUrl} disabled={isSaved} onPress={() => toggleRecord(record.pdfUrl)} style={[styles.recordCard, isSelected && styles.recordSelected, isSaved && styles.recordSaved]}>
              <Ionicons name={isSaved ? "checkmark-circle" : isSelected ? "checkbox" : "square-outline"} size={22} color={isSaved ? palette.green : isSelected ? palette.greenDeep : palette.muted} />
              <View style={styles.recordCopy}><Text style={styles.recordTitle}>{record.subject}</Text><Text style={styles.recordSub}>{record.type} · الفصل {record.term === 1 ? "الأول" : "الثاني"}</Text><Text style={styles.sourceLabel}>{isSaved ? "تم تنزيله وحفظ دروسه في المكتبة" : "سيُنزل PDF إلى جهازك ويُستخرج فهرس الدروس"}</Text></View>
            </Pressable>;
          })}</View>
          {selected.size > 0 ? <Pressable disabled={saving} onPress={addSelected} style={[styles.addButton, saving && styles.disabled]}><Ionicons name="library-outline" size={18} color="#fff" /><Text style={styles.addText}>{saving ? "جارٍ الحفظ…" : `أضف المحدد (${arabicNumber(selected.size)}) إلى مكتبتي`}</Text></Pressable> : null}
        </> : null}

        <Pressable onPress={() => Linking.openURL("https://nccd.gov.jo/Ar/Pages/textbooks").catch(() => setError("تعذر فتح موقع المركز الرسمي."))} style={styles.sourceLink}><Ionicons name="open-outline" size={15} color={palette.greenDeep} /><Text style={styles.sourceLinkText}>المصدر: موقع المركز الوطني لتطوير المناهج الأردني</Text></Pressable>
        <Text style={styles.disclaimer}>تُحفظ ملفات كتب المركز محليًا على Android. يُرسل PDF مشفّرًا ضمن طلب استخراج مؤقت؛ لا يُحفظ الملف على الخادم. تُحفظ عناوين الدروس ومقتطفاتها ونطاق صفحاتها في مكتبتك.</Text>
      </ScrollView>
    </StudyScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 110, gap: 16, maxWidth: 680, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  back: { width: 38, height: 38, borderRadius: 13, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, alignItems: "center", justifyContent: "center" },
  headCopy: { flex: 1, gap: 3, alignItems: "flex-start" },
  kicker: { color: palette.green, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  title: { color: palette.ink, fontSize: 21, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  introCard: { flexDirection: "row-reverse", gap: 11, alignItems: "center", padding: 14, borderRadius: 18, backgroundColor: palette.terminal },
  introIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: "#375149", alignItems: "center", justifyContent: "center" },
  introCopy: { flex: 1, gap: 4 },
  introTitle: { color: "#F3F8F4", fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  introText: { color: "#B8CBC1", fontSize: 11, lineHeight: 17, textAlign: "right", writingDirection: "rtl" },
  selectorCard: { gap: 10, padding: 14, borderRadius: 18, backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 },
  label: { color: palette.body, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl", marginTop: 2 },
  choices: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7 },
  choice: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 11, borderWidth: 1, borderColor: palette.border, backgroundColor: "#F7F9F7" },
  termChoice: { flex: 1, alignItems: "center" },
  choiceActive: { backgroundColor: palette.greenDeep, borderColor: palette.greenDeep },
  choiceText: { color: palette.body, fontSize: 10, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  choiceTextActive: { color: "#fff" },
  searchButton: { minHeight: 47, flexDirection: "row-reverse", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: palette.greenDeep, borderRadius: 14, marginTop: 3 },
  searchText: { color: "#fff", fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  disabled: { opacity: 0.62 },
  success: { flexDirection: "row-reverse", gap: 7, alignItems: "flex-start", padding: 11, borderRadius: 12, backgroundColor: palette.mintSoft },
  successText: { flex: 1, color: palette.greenDeep, fontSize: 11, lineHeight: 17, textAlign: "right", writingDirection: "rtl" },
  errorCard: { flexDirection: "row-reverse", gap: 7, alignItems: "flex-start", padding: 11, borderRadius: 12, backgroundColor: palette.redSoft },
  errorText: { flex: 1, color: palette.red, fontSize: 11, lineHeight: 17, textAlign: "right", writingDirection: "rtl" },
  resultsHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  resultsTitle: { color: palette.ink, fontSize: 16, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  resultsSub: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl", marginTop: 3 },
  selectAll: { flexDirection: "row-reverse", alignItems: "center", gap: 4, padding: 7 },
  selectAllText: { color: palette.greenDeep, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  recordList: { gap: 8 },
  recordCard: { flexDirection: "row-reverse", gap: 10, alignItems: "center", padding: 12, borderRadius: 15, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  recordSelected: { borderColor: palette.green, backgroundColor: palette.mintSoft },
  recordSaved: { opacity: 0.8 },
  recordCopy: { flex: 1, gap: 3 },
  recordTitle: { color: palette.ink, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  recordSub: { color: palette.body, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  sourceLabel: { color: palette.muted, fontSize: 9, textAlign: "right", writingDirection: "rtl" },
  addButton: { minHeight: 48, flexDirection: "row-reverse", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: palette.greenDeep, borderRadius: 14 },
  addText: { color: "#fff", fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  sourceLink: { flexDirection: "row-reverse", gap: 5, justifyContent: "center", alignItems: "center", paddingTop: 2 },
  sourceLinkText: { color: palette.greenDeep, fontSize: 10, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  disclaimer: { color: palette.muted, fontSize: 10, lineHeight: 16, textAlign: "center", writingDirection: "rtl" },
});
