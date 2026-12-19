import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { BrandMark, StudyScreen } from "@/components/study-ui";
import { palette } from "@/lib/design";
import { addSavedBook, type SavedBook } from "@/lib/local-books";
import { storeLessonTexts } from "@/lib/book-text";
import { extractPdfFromUri, MAX_PDF_BYTES, PDF_SIZE_LIMIT_MESSAGE } from "@/lib/pdf-client";
import { studySubjects } from "@/lib/study-data";

export default function ImportBookScreen() {
  const router = useRouter();
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState(studySubjects[0].name);
  const [grade, setGrade] = useState("الصف الثالث المتوسط");
  const [edition, setEdition] = useState("طبعة ١٤٤٦ هـ");
  const [chapterText, setChapterText] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function pickPdf() {
    setMessage("");
    const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
    if (result.canceled) return;
    const selected = result.assets[0];
    setFile(selected);
    if (!title) setTitle(selected.name.replace(/\.pdf$/i, ""));
  }

  async function saveBook() {
    if (!file) {
      setMessage("اختر ملف PDF أولًا.");
      return;
    }
    if (!title.trim()) {
      setMessage("اكتب اسمًا واضحًا للكتاب.");
      return;
    }
    setSaving(true);
    let permanentUri: string | undefined;
    try {
      const fileInfo = Platform.OS !== "web" ? await FileSystem.getInfoAsync(file.uri) : undefined;
      if (fileInfo && !fileInfo.exists) throw new Error("تعذر العثور على ملف PDF المحدد على الجهاز.");
      const fileSize = fileInfo?.size ?? file.size;
      if (fileSize && fileSize > MAX_PDF_BYTES) throw new Error(PDF_SIZE_LIMIT_MESSAGE);
      const book: SavedBook = {
        id: `book-${Date.now()}`,
        title: title.trim(),
        fileName: file.name,
        subject,
        grade: grade.trim() || "غير محدد",
        edition: edition.trim() || "طبعة غير محددة",
        uri: file.uri,
        sourceType: "local",
        size: fileSize,
        addedAt: new Date().toISOString(),
        chapters: chapterText.split("\n").map((chapter) => chapter.trim()).filter(Boolean).slice(0, 100),
      };
      if (Platform.OS !== "web" && FileSystem.documentDirectory) {
        const folder = `${FileSystem.documentDirectory}books/`;
        await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const permanentCopyUri = `${folder}${Date.now()}-${safeName}`;
        await FileSystem.copyAsync({ from: file.uri, to: permanentCopyUri });
        permanentUri = permanentCopyUri;
        book.uri = permanentCopyUri;
      }
      try {
        setMessage("جارٍ استخراج عناوين الدروس ومقتطفاتها من PDF…");
        const extracted = await extractPdfFromUri(book.uri, file.name, fileSize);
        book.lessons = await storeLessonTexts(book.id, extracted.lessons);
        book.structure = extracted.structure;
        book.lessonsTruncated = extracted.lessonsTruncated;
        book.pageCount = extracted.pageCount;
        book.extractionStatus = extracted.status;
        book.extractionMessage = extracted.message;
      } catch (cause) {
        if (cause instanceof Error && cause.message.includes("90 ميغابايت")) throw cause;
        book.extractionStatus = "failed";
        book.extractionMessage = cause instanceof Error ? cause.message : "تعذر استخراج نص الدروس.";
      }
      await addSavedBook(book);
      router.replace("/(tabs)/books");
    } catch (cause) {
      if (permanentUri && cause instanceof Error && cause.message.includes("90 ميغابايت")) {
        await FileSystem.deleteAsync(permanentUri, { idempotent: true }).catch(() => undefined);
      }
      setMessage(cause instanceof Error ? cause.message : "تعذر حفظ بيانات الكتاب على هذا الجهاز. حاول مرة أخرى.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <StudyScreen>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <Pressable accessibilityLabel="رجوع" onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-forward" size={20} color={palette.ink} /></Pressable>
            <View style={styles.headCopy}><Text style={styles.kicker}>إضافة إلى مكتبتك</Text><Text style={styles.title}>كتاب جديد</Text></View>
            <BrandMark size={38} />
          </View>

          <View style={styles.stepCard}>
            <View style={styles.stepDot}><Text style={styles.stepNumber}>01</Text></View>
            <View style={styles.stepCopy}><Text style={styles.stepTitle}>أحضر ملف الكتاب</Text><Text style={styles.stepBody}>اختر PDF من جهازك. عند الحفظ يُرسل مؤقتًا لخادم التطبيق لاستخراج الدروس؛ لا يُخزّن الخادم نسخة من الملف.</Text></View>
          </View>
          <Pressable onPress={pickPdf} style={[styles.filePicker, file && styles.filePicked]}>
            <View style={styles.pdfIcon}><Ionicons name={file ? "document-text" : "cloud-upload-outline"} size={23} color={palette.greenDeep} /></View>
            <View style={styles.fileText}><Text style={styles.fileTitle}>{file ? file.name : "اختر ملف PDF"}</Text><Text style={styles.fileHint}>{file ? formatSize(file.size) : "من ملفات الهاتف · الحد الأقصى ٩٠ ميغابايت"}</Text></View>
            <Ionicons name={file ? "checkmark-circle" : "add-circle-outline"} size={23} color={palette.green} />
          </Pressable>

          <View style={styles.formHeader}><Text style={styles.formTitle}>بيانات الكتاب</Text><Text style={styles.formStep}>02 / 02</Text></View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>اسم الكتاب</Text>
            <TextInput value={title} onChangeText={setTitle} placeholder="مثال: كتاب العلوم" placeholderTextColor={palette.muted} style={styles.input} textAlign="right" />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>المادة</Text>
            <View style={styles.subjectOptions}>{studySubjects.map((item) => <Pressable key={item.id} onPress={() => setSubject(item.name)} style={[styles.subjectChoice, subject === item.name && styles.subjectChoiceActive]}><Text style={[styles.subjectChoiceText, subject === item.name && styles.subjectChoiceTextActive]}>{item.name}</Text></Pressable>)}</View>
          </View>
          <View style={styles.twoFields}>
            <View style={[styles.fieldGroup, styles.halfField]}><Text style={styles.label}>الصف</Text><TextInput value={grade} onChangeText={setGrade} placeholder="الصف الدراسي" placeholderTextColor={palette.muted} style={styles.input} textAlign="right" /></View>
            <View style={[styles.fieldGroup, styles.halfField]}><Text style={styles.label}>الطبعة / السنة</Text><TextInput value={edition} onChangeText={setEdition} placeholder="مثال: طبعة ١٤٤٦ هـ" placeholderTextColor={palette.muted} style={styles.input} textAlign="right" /></View>
          </View>

          <View style={styles.fieldGroup}><Text style={styles.label}>فهرس الدروس (اختياري · درس في كل سطر)</Text><TextInput value={chapterText} onChangeText={setChapterText} placeholder={"مثال: مقدمة الوحدة\nالدرس الأول\nالدرس الثاني"} placeholderTextColor={palette.muted} style={[styles.input, styles.chapterInput]} textAlign="right" multiline numberOfLines={4} /></View>

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={18} color="#956921" />
            <Text style={styles.noticeText}>يُحفظ PDF محليًا على جهازك. يُرسل الملف مباشرةً من ملف الجهاز لخادم التطبيق لاستخراج نص الدروس فقط، دون تحميل نسخة كاملة في ذاكرة التطبيق. الحد الأقصى ٩٠ ميغابايت.</Text>
          </View>
          {message ? <Text style={styles.error}>{message}</Text> : null}
          <Pressable disabled={saving} onPress={saveBook} style={[styles.saveButton, saving && styles.disabled]}>
            <Ionicons name="library-outline" size={18} color="#fff" />
            <Text style={styles.saveText}>{saving ? "جارٍ الحفظ…" : "أضف إلى مكتبتي"}</Text>
            <Ionicons name="arrow-back" size={16} color="#fff" />
          </Pressable>
          <Text style={styles.privacy}>لا يُرسل PDF إلى خدمة ذكاء اصطناعي. عند طلب شرح أو اختبار لاحقًا، يُرسل مقتطف الدرس المحفوظ فقط.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </StudyScreen>
  );
}

function formatSize(size?: number) {
  if (!size) return "ملف PDF";
  return size > 1_000_000 ? `${(size / 1_000_000).toFixed(1)} ميغابايت` : `${Math.max(1, Math.round(size / 1000))} كيلوبايت`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 16, maxWidth: 680, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 11, marginBottom: 5 },
  back: { width: 39, height: 39, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, alignItems: "center", justifyContent: "center" },
  headCopy: { flex: 1, gap: 2, alignItems: "flex-start" },
  kicker: { color: palette.green, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  title: { color: palette.ink, fontSize: 22, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  stepCard: { flexDirection: "row-reverse", gap: 10, alignItems: "center", padding: 13, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  stepDot: { width: 34, height: 34, borderRadius: 12, backgroundColor: palette.terminal, alignItems: "center", justifyContent: "center" },
  stepNumber: { color: "#DDF3E5", fontSize: 11, fontWeight: "800" },
  stepCopy: { flex: 1, gap: 3 },
  stepTitle: { color: palette.ink, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  stepBody: { color: palette.muted, fontSize: 11, lineHeight: 17, textAlign: "right", writingDirection: "rtl" },
  filePicker: { flexDirection: "row-reverse", gap: 11, alignItems: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: "#B8D2C2", borderRadius: 17, backgroundColor: "#F0F7F3", padding: 14 },
  filePicked: { borderStyle: "solid", borderColor: palette.green, backgroundColor: "#EAF4EE" },
  pdfIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: "#DCEFE2", alignItems: "center", justifyContent: "center" },
  fileText: { flex: 1, gap: 4 },
  fileTitle: { color: palette.ink, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  fileHint: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  formHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: 5 },
  formTitle: { color: palette.ink, fontSize: 15, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  formStep: { color: palette.muted, fontSize: 10, fontWeight: "700" },
  fieldGroup: { gap: 7 },
  label: { color: palette.body, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  chapterInput: { minHeight: 100, paddingTop: 12, textAlignVertical: "top" },
  input: { minHeight: 46, paddingHorizontal: 13, borderRadius: 13, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, color: palette.ink, fontSize: 13, textAlign: "right", writingDirection: "rtl" },
  subjectOptions: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7 },
  subjectChoice: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  subjectChoiceActive: { backgroundColor: palette.greenDeep, borderColor: palette.greenDeep },
  subjectChoiceText: { color: palette.body, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  subjectChoiceTextActive: { color: "#fff" },
  twoFields: { flexDirection: "row-reverse", gap: 10 },
  halfField: { flex: 1 },
  notice: { flexDirection: "row-reverse", gap: 7, alignItems: "flex-start", borderRadius: 13, backgroundColor: palette.amberSoft, padding: 11 },
  noticeText: { flex: 1, color: "#78561E", fontSize: 10, lineHeight: 17, textAlign: "right", writingDirection: "rtl" },
  error: { color: palette.red, fontSize: 12, textAlign: "right", writingDirection: "rtl" },
  saveButton: { minHeight: 50, flexDirection: "row-reverse", gap: 8, justifyContent: "center", alignItems: "center", backgroundColor: palette.greenDeep, borderRadius: 15 },
  disabled: { opacity: 0.6 },
  saveText: { color: "#fff", fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  privacy: { color: palette.muted, fontSize: 10, textAlign: "center", writingDirection: "rtl" },
});
