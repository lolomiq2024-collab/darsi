import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { PageHeading, StudyScreen } from "@/components/study-ui";
import { YoutubePanel } from "@/components/youtube-panel";
import { palette } from "@/lib/design";
import { getLessonText } from "@/lib/book-text";
import { addQuizAttempt, getSavedBooks, type BookLesson, type SavedBook } from "@/lib/local-books";
import { isQuizComplete, scoreQuiz } from "@/lib/quiz";
import { getLesson, type QuizQuestion } from "@/lib/study-data";
import { apiCall } from "@/lib/_core/api";

type Section = "explain" | "video" | "quiz";

export default function LessonScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; title?: string | string[]; subject?: string | string[]; grade?: string | string[]; edition?: string | string[]; bookTitle?: string | string[]; bookId?: string | string[]; lessonIndex?: string | string[] }>();
  const lessonId = Array.isArray(params.id) ? params.id[0] : params.id;
  const customTitle = Array.isArray(params.title) ? params.title[0] : params.title;
  const customSubject = Array.isArray(params.subject) ? params.subject[0] : params.subject;
  const customGrade = Array.isArray(params.grade) ? params.grade[0] : params.grade;
  const customEdition = Array.isArray(params.edition) ? params.edition[0] : params.edition;
  const customBookTitle = Array.isArray(params.bookTitle) ? params.bookTitle[0] : params.bookTitle;
  const pdfBookId = Array.isArray(params.bookId) ? params.bookId[0] : params.bookId;
  const lessonIndex = Array.isArray(params.lessonIndex) ? params.lessonIndex[0] : params.lessonIndex;
  const baseLesson = getLesson(lessonId);
  const loadingPdfLesson = { ...baseLesson, id: lessonId || "pdf-lesson", title: "جارٍ تحميل الدرس…", subject: "كتابك", grade: "", unit: "المكتبة", edition: "", summary: "نسترجع مقتطف الدرس المحفوظ على جهازك.", keyIdeas: [], questions: [] };
  const [pdfLesson, setPdfLesson] = useState<{ book: SavedBook; lesson: BookLesson } | null>(null);
  const [pdfLessonError, setPdfLessonError] = useState("");
  const [generatedQuestions, setGeneratedQuestions] = useState<QuizQuestion[]>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState("");
  const quizRequestLock = useRef(false);
  const [lessonText, setLessonText] = useState<string | null>(null);
  const [lessonTextLoaded, setLessonTextLoaded] = useState(false);
  const autoExplainTried = useRef(false);
  const [cacheChecked, setCacheChecked] = useState(false);
  const explainCacheKey = `darsi.explain.${lessonId ?? ""}`;

  useEffect(() => {
    if (!pdfBookId || lessonIndex === undefined) return;
    getSavedBooks().then((books) => {
      const book = books.find((item) => item.id === pdfBookId);
      const index = Number(lessonIndex);
      const savedLesson = book?.lessons?.[index];
      if (!book || !savedLesson || !Number.isInteger(index)) {
        setPdfLessonError("تعذر العثور على الدرس المحفوظ. ارجع إلى المكتبة وحاول فتحه مجددًا.");
        return;
      }
      setPdfLesson({ book, lesson: savedLesson });
      getLessonText(book.id, index).then(setLessonText).finally(() => setLessonTextLoaded(true));
    }).catch((error: Error) => setPdfLessonError(error.message));
  }, [pdfBookId, lessonIndex]);

  const lesson = pdfLesson ? {
    ...baseLesson,
    id: lessonId || "pdf-lesson",
    title: pdfLesson.lesson.title,
    subject: pdfLesson.book.subject,
    grade: pdfLesson.book.grade,
    edition: pdfLesson.book.edition,
    unit: pdfLesson.book.title,
    summary: pdfLesson.lesson.excerpt,
    keyIdeas: [],
    questions: [],
  } : lessonId?.startsWith("custom-") ? {
    ...baseLesson,
    id: lessonId,
    title: customTitle || "درس من كتابك",
    subject: customSubject || "مادة دراسية",
    grade: customGrade || "",
    edition: customEdition || "",
    unit: customBookTitle || "كتاب مستورد",
    summary: `هذا عنوان أضفته يدويًا: «${customTitle || "درس من كتابك"}». لا يتوفر مقتطف نصي من PDF لهذا الدرس؛ لذلك لا يمكن إنشاء شرح أو اختبار مستند إلى الكتاب حتى يتوفر نص قابل للاستخراج.`,
    keyIdeas: ["راجع محتوى الدرس في ملف PDF المحفوظ على جهازك.", "يمكن إنشاء شرح واختبار مستندين إلى الكتاب عندما يتوفر نص الدرس."],
    questions: [],
  } : pdfBookId ? loadingPdfLesson : baseLesson;
  const lessonQuestions = pdfBookId ? generatedQuestions : lessonId?.startsWith("custom-") ? [] : lesson.questions;
  const groundedExcerpt = pdfBookId ? (lessonText ?? pdfLesson?.lesson.excerpt ?? "") : lessonId?.startsWith("custom-") ? "" : `${lesson.summary}\n${lesson.keyIdeas.join("\n")}`;
  const router = useRouter();
  const [section, setSection] = useState<Section>("explain");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [quizMessage, setQuizMessage] = useState("");
  const submitLock = useRef(false);
  const [explanation, setExplanation] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  async function requestExplanation() {
    if (pdfBookId && !pdfLesson) {
      setAiError(pdfLessonError || "جارٍ تحميل نص الدرس المحفوظ. أعد المحاولة بعد لحظة.");
      return;
    }
    if (!groundedExcerpt.trim()) {
      setAiError("لا يتوفر مقتطف من هذا الدرس. افتح درسًا مستخرجًا من PDF لطلب شرح مستند إلى المصدر.");
      return;
    }
    setAiLoading(true);
    setAiError("");
    try {
      const data = await apiCall<{ explanation?: string; error?: string }>("/api/study/explain", {
        method: "POST",
        body: JSON.stringify({ lessonTitle: lesson.title, subject: lesson.subject, grade: lesson.grade, edition: lesson.edition, excerpt: groundedExcerpt }),
      });
      if (!data.explanation) throw new Error(data.error || "تعذر إنشاء الشرح الآن.");
      setExplanation(data.explanation);
      if (pdfBookId) AsyncStorage.setItem(explainCacheKey, data.explanation).catch(() => undefined);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "تعذر الاتصال بخدمة الشرح.");
    } finally {
      setAiLoading(false);
    }
  }

  async function requestQuiz() {
    if (quizRequestLock.current) return;
    if (pdfBookId && !pdfLesson) {
      setQuizError(pdfLessonError || "جارٍ تحميل نص الدرس المحفوظ. أعد المحاولة بعد لحظة.");
      return;
    }
    if (!groundedExcerpt.trim()) {
      setQuizError("لا يتوفر مقتطف من هذا الدرس. افتح درسًا مستخرجًا من PDF لإنشاء اختبار مستند إلى المصدر.");
      return;
    }
    quizRequestLock.current = true;
    setQuizLoading(true);
    setQuizError("");
    try {
      const data = await apiCall<{ questions?: QuizQuestion[]; error?: string }>("/api/study/quiz", {
        method: "POST",
        body: JSON.stringify({ lessonTitle: lesson.title, subject: lesson.subject, grade: lesson.grade, edition: lesson.edition, excerpt: groundedExcerpt }),
      });
      if (!data.questions?.length) throw new Error(data.error || "تعذر إنشاء اختبار من هذا المقتطف.");
      setGeneratedQuestions(data.questions);
      setAnswers({});
      setSubmitted(false);
      setQuizMessage("");
    } catch (error) {
      setQuizError(error instanceof Error ? error.message : "تعذر الاتصال بخدمة إنشاء الاختبار.");
    } finally {
      quizRequestLock.current = false;
      setQuizLoading(false);
    }
  }

  // A saved explanation is reused so reopening a lesson is instant and costs no AI quota.
  useEffect(() => {
    if (!pdfBookId) return;
    AsyncStorage.getItem(explainCacheKey)
      .then((saved) => {
        if (saved) {
          setExplanation(saved);
          autoExplainTried.current = true;
        }
      })
      .catch(() => undefined)
      .finally(() => setCacheChecked(true));
  }, [pdfBookId, explainCacheKey]);

  // Open a lesson → the explanation is prepared automatically (no need to read the raw book text).
  useEffect(() => {
    if (!pdfLesson || !lessonTextLoaded || !cacheChecked || autoExplainTried.current || !groundedExcerpt.trim()) return;
    autoExplainTried.current = true;
    void requestExplanation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfLesson, lessonTextLoaded, cacheChecked, groundedExcerpt]);

  async function submitQuiz() {
    if (submitted || submitting || submitLock.current) return;
    const missingAnswers = lessonQuestions.filter((question) => !Number.isInteger(answers[question.id]) || answers[question.id] < 0 || answers[question.id] >= question.options.length);
    if (!isQuizComplete(lessonQuestions, answers)) {
      setQuizMessage(`أجب عن جميع الأسئلة أولًا. بقي ${missingAnswers.length} سؤال${missingAnswers.length === 1 ? "" : "ات"} دون إجابة.`);
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setQuizMessage("");
    const result = scoreQuiz(lessonQuestions, answers);
    try {
      await addQuizAttempt({
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      score: result.score,
      total: result.total,
      correct: result.correct,
        completedAt: new Date().toISOString(),
      });
      setSubmitted(true);
    } catch (error) {
      setQuizMessage(error instanceof Error ? error.message : "تعذر حفظ نتيجة الاختبار. حاول مجددًا.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  const result = scoreQuiz(lessonQuestions, answers);

  return (
    <StudyScreen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable accessibilityLabel="رجوع" onPress={() => router.back()} style={styles.backButton}><Ionicons name="arrow-forward" size={20} color={palette.ink} /></Pressable>
          <Text style={styles.topLabel}>جلسة تعلّم</Text>
          <Pressable accessibilityLabel="المكتبة" onPress={() => router.push("/(tabs)/books")} style={styles.backButton}><Ionicons name="library-outline" size={19} color={palette.ink} /></Pressable>
        </View>

        <View style={styles.lessonHeader}>
          <View style={[styles.lessonIcon, { backgroundColor: lesson.tone }]}><Ionicons name={lesson.icon as never} size={23} color={lesson.accent ?? palette.greenDeep} /></View>
          <View style={styles.lessonHeadCopy}>
            <Text style={styles.subject}>{lesson.subject} · {lesson.unit}</Text>
            <Text style={styles.lessonTitle}>{lesson.title}</Text>
            <Text style={styles.grade}>{lesson.grade}</Text>
          </View>
        </View>
        <View style={styles.metaRow}><View style={styles.metaChip}><Ionicons name="book-outline" size={13} color={palette.greenDeep} /><Text style={styles.metaText}>{lesson.edition}</Text></View><View style={styles.metaChip}><Ionicons name="time-outline" size={13} color={palette.muted} /><Text style={styles.metaMuted}>{lesson.durationMinutes} دقيقة</Text></View></View>

        <View style={styles.tabRail}>
          <TabButton selected={section === "explain"} label="الشرح" icon="bulb-outline" onPress={() => setSection("explain")} />
          <TabButton selected={section === "video"} label="فيديو" icon="play-circle-outline" onPress={() => setSection("video")} />
          <TabButton selected={section === "quiz"} label="اختبر نفسك" icon="help-circle-outline" onPress={() => { setSection("quiz"); if (!generatedQuestions.length && !quizLoading) void requestQuiz(); }} />
        </View>

        {section === "explain" ? (
          <View style={styles.sectionContent}>
            {pdfLesson ? <Text style={styles.readingHint}>صفحات الدرس في الكتاب · {pdfLesson.lesson.startPage}{pdfLesson.lesson.endPage > pdfLesson.lesson.startPage ? `–${pdfLesson.lesson.endPage}` : ""}</Text> : null}
            {pdfLessonError ? <Text style={styles.error}>{pdfLessonError}</Text> : null}
            <View style={styles.explanationCard}>
              <View style={styles.explanationHead}><View style={styles.sparkle}><Ionicons name="sparkles" size={16} color={palette.greenDeep} /></View><View style={styles.explainHeading}><Text style={styles.explanationTitle}>{explanation ? "شرح الذكاء الاصطناعي" : pdfLesson ? (aiLoading ? "نجهّز لك الشرح…" : "الشرح") : "الفكرة ببساطة"}</Text><Text style={styles.explanationSource}>{explanation ? "شرح مبسّط وتفاعلي من نص الدرس" : pdfLesson ? "يُنشأ تلقائيًا من نص الدرس" : "ملخص تمهيدي توضيحي"}</Text></View></View>
              <Text style={styles.bodyText}>{explanation || (pdfLesson ? (aiLoading ? "لحظات… نقرأ الدرس ونحوّله إلى شرح مبسّط وتفاعلي." : "اضغط الزر أدناه لإنشاء شرح الدرس.") : lesson.summary)}</Text>
              {explanation ? null : (
                <View style={styles.ideaList}>
                  {lesson.keyIdeas.map((idea, index) => <View key={idea} style={styles.ideaRow}><View style={styles.ideaDot}><Text style={styles.ideaNumber}>{index + 1}</Text></View><Text style={styles.ideaText}>{idea}</Text></View>)}
                </View>
              )}
            </View>
            {pdfBookId ? null : <View style={styles.exampleCard}><View style={styles.exampleTitleRow}><Ionicons name="extension-puzzle-outline" size={17} color="#986523" /><Text style={styles.exampleTitle}>جرّب تربطها بحياتك</Text></View><Text style={styles.exampleText}>{lesson.id === "percentages" ? "إذا كان في سلة ١٠٠ تفاحة وأخذت ٢٥، فقد أخذت ربع السلة؛ أي ٢٥٪ منها." : "فكّر في مثال من يومك تنطبق عليه الفكرة، ثم اشرحه بكلماتك."}</Text></View>}
            <View style={styles.aiNotice}><Ionicons name="information-circle-outline" size={16} color={palette.greenDeep} /><Text style={styles.aiNoticeText}>إنشاء الشرح يستخدم خدمة الذكاء الاصطناعي وقد يستهلك من رصيد الاستخدام المرتبط بالمشروع.</Text></View>
            {aiError ? <Text style={styles.error}>{aiError}</Text> : null}
            <Pressable disabled={aiLoading} onPress={requestExplanation} style={[styles.aiButton, aiLoading && styles.disabled]}>
              {aiLoading ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="sparkles" size={17} color="#fff" />}
              <Text style={styles.aiButtonText}>{aiLoading ? "نجهز شرحًا لك…" : explanation ? "أنشئ شرحًا جديدًا" : "أنشئ الشرح"}</Text>
              {!aiLoading ? <Ionicons name="arrow-back" size={15} color="#fff" /> : null}
            </Pressable>
            <Text style={styles.readingHint}>{pdfLesson ? "عند طلب الشرح، يُرسل مقتطف هذا الدرس فقط؛ لا يُرسل ملف PDF." : lessonId?.startsWith("custom-") ? "لا يتوفر نص مصدر لهذا العنوان اليدوي، لذلك لا يمكن إنشاء شرح مستند إلى الكتاب." : "يستند الشرح إلى محتوى الدرس الظاهر أعلاه."}</Text>
          </View>
        ) : null}

        {section === "video" ? <View style={styles.sectionContent}><PageHeading eyebrow="شرح مرئي" title="شوف الفكرة" subtitle="بحث YouTube يضيف المادة والصف وعنوان الدرس والطبعة." /><YoutubePanel key={`${lesson.subject}-${lesson.grade}-${lesson.title}-${lesson.edition}`} lesson={lesson} /></View> : null}

        {section === "quiz" ? (
          <View style={styles.sectionContent}>
            <View style={styles.quizIntro}><View style={styles.quizIcon}><Ionicons name="help-circle-outline" size={20} color={palette.violet} /></View><View style={styles.quizIntroCopy}><Text style={styles.quizIntroTitle}>تأكد إن الفكرة ثبتت</Text><Text style={styles.quizIntroSub}>{quizLoading ? "يُنشأ اختبار من مقتطف الدرس…" : `${lessonQuestions.length} أسئلة مستندة إلى نص الدرس · النتيجة تحفظ على جهازك`}</Text></View></View>
            {quizLoading ? <View style={styles.quizLoading}><ActivityIndicator color={palette.greenDeep} /><Text style={styles.quizHint}>نجهّز أسئلة من المصدر…</Text></View> : null}
            {quizError ? <><Text style={styles.error}>{quizError}</Text><Pressable disabled={quizLoading} onPress={requestQuiz} style={styles.retryButton}><Text style={styles.retryText}>أعد المحاولة</Text></Pressable></> : null}
            {lessonQuestions.map((question, questionIndex) => {
              const answer = answers[question.id];
              return (
                <View key={question.id} style={styles.questionCard}>
                  <View style={styles.questionHeader}><View style={styles.questionNumber}><Text style={styles.questionNumberText}>{questionIndex + 1}</Text></View><Text style={styles.questionText}>{question.prompt}</Text></View>
                  <View style={styles.options}>
                    {question.options.map((option, optionIndex) => {
                      const selected = answer === optionIndex;
                      const correct = submitted && optionIndex === question.correctIndex;
                      const incorrect = submitted && selected && !correct;
                      return <Pressable disabled={submitted} key={option} onPress={() => { setQuizMessage(""); setAnswers((old) => ({ ...old, [question.id]: optionIndex })); }} style={[styles.option, selected && styles.optionSelected, correct && styles.optionCorrect, incorrect && styles.optionIncorrect]}><View style={[styles.optionDot, selected && styles.optionDotSelected]}>{selected ? <View style={styles.optionDotInner} /> : null}</View><Text style={styles.optionText}>{option}</Text></Pressable>;
                    })}
                  </View>
                  {submitted ? <Text style={styles.answerExplanation}>{question.explanation}</Text> : null}
                </View>
              );
            })}
            {quizMessage ? <Text style={styles.error}>{quizMessage}</Text> : null}
            {submitted ? (
              <View style={[styles.resultCard, result.score >= 67 ? styles.resultGood : styles.resultNeedsWork]}><Ionicons name={result.score >= 67 ? "checkmark-circle" : "refresh-circle"} size={23} color={result.score >= 67 ? palette.greenDeep : "#9B6A2B"} /><View style={styles.resultCopy}><Text style={styles.resultTitle}>{result.score >= 67 ? "ممتاز، فهمك واضح" : "بداية طيبة، راجع الفكرة"}</Text><Text style={styles.resultBody}>إجابات صحيحة: {result.correct} من {result.total} · نتيجتك {result.score}٪</Text></View></View>
            ) : null}
            {lessonQuestions.length ? <Pressable disabled={submitted || submitting} onPress={submitQuiz} style={[styles.submitButton, (submitted || submitting) && styles.disabled]}><Text style={styles.submitText}>{submitted ? "تم حفظ النتيجة" : submitting ? "جارٍ حفظ النتيجة…" : "اعرض نتيجتي"}</Text><Ionicons name={submitted ? "checkmark" : "arrow-back"} size={16} color="#fff" /></Pressable> : null}
            {submitted ? <Pressable onPress={() => { setAnswers({}); setSubmitted(false); }} style={styles.retryButton}><Text style={styles.retryText}>أعد الاختبار</Text></Pressable> : <Text style={styles.quizHint}>حتى لو ما كنت متأكد، اختَر أقرب إجابة وجرب.</Text>}
          </View>
        ) : null}
      </ScrollView>
    </StudyScreen>
  );
}

function TabButton({ selected, label, icon, onPress }: { selected: boolean; label: string; icon: "bulb-outline" | "play-circle-outline" | "help-circle-outline"; onPress: () => void }) {
  return <Pressable onPress={onPress} style={[styles.tabButton, selected && styles.tabButtonSelected]}><Ionicons name={icon} size={16} color={selected ? palette.greenDeep : palette.muted} /><Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 35, gap: 16, maxWidth: 700, width: "100%", alignSelf: "center" },
  topBar: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  backButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  topLabel: { color: palette.muted, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  lessonHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingTop: 3 },
  lessonIcon: { width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  lessonHeadCopy: { flex: 1, gap: 3, alignItems: "flex-start" },
  subject: { color: palette.green, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  lessonTitle: { color: palette.ink, fontSize: 21, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  grade: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  metaRow: { flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" },
  metaChip: { flexDirection: "row-reverse", alignItems: "center", gap: 5, borderRadius: 10, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, paddingHorizontal: 9, paddingVertical: 6 },
  metaText: { color: palette.greenDeep, fontSize: 10, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  metaMuted: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  tabRail: { flexDirection: "row-reverse", backgroundColor: "#E9EEEA", padding: 4, borderRadius: 15, gap: 3 },
  tabButton: { flex: 1, minHeight: 39, gap: 5, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row-reverse" },
  tabButtonSelected: { backgroundColor: palette.surface, elevation: 1 },
  tabLabel: { color: palette.muted, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  tabLabelSelected: { color: palette.greenDeep },
  sectionContent: { gap: 13 },
  explanationCard: { padding: 15, borderRadius: 19, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, gap: 13 },
  explanationHead: { flexDirection: "row-reverse", alignItems: "center", gap: 9 },
  sparkle: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.mint, alignItems: "center", justifyContent: "center" },
  explainHeading: { gap: 2, alignItems: "flex-start" },
  explanationTitle: { color: palette.ink, fontSize: 14, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  explanationSource: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  bodyText: { color: palette.body, fontSize: 14, lineHeight: 24, textAlign: "right", writingDirection: "rtl" },
  ideaList: { gap: 10, paddingTop: 2 },
  ideaRow: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 8 },
  ideaDot: { width: 21, height: 21, borderRadius: 8, backgroundColor: palette.mint, alignItems: "center", justifyContent: "center", marginTop: 1 },
  ideaNumber: { color: palette.greenDeep, fontSize: 10, fontWeight: "800" },
  ideaText: { flex: 1, color: palette.body, fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  exampleCard: { padding: 14, gap: 8, borderRadius: 17, backgroundColor: palette.amberSoft, borderWidth: 1, borderColor: "#F4E2C7" },
  exampleTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  exampleTitle: { color: "#79551E", fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  exampleText: { color: "#6F5B3D", fontSize: 12, lineHeight: 20, textAlign: "right", writingDirection: "rtl" },
  aiNotice: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 6, paddingHorizontal: 2 },
  aiNoticeText: { flex: 1, color: palette.body, fontSize: 10, lineHeight: 16, textAlign: "right", writingDirection: "rtl" },
  error: { color: palette.red, fontSize: 12, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  aiButton: { minHeight: 47, borderRadius: 14, backgroundColor: palette.greenDeep, flexDirection: "row-reverse", justifyContent: "center", alignItems: "center", gap: 8 },
  disabled: { opacity: 0.6 },
  aiButtonText: { color: "#fff", fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  readingHint: { color: palette.muted, fontSize: 10, lineHeight: 16, textAlign: "center", writingDirection: "rtl" },
  quizIntro: { flexDirection: "row-reverse", alignItems: "center", gap: 10, padding: 13, borderRadius: 16, backgroundColor: palette.violetSoft },
  quizIcon: { width: 36, height: 36, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#E1D9F1" },
  quizIntroCopy: { flex: 1, gap: 3 },
  quizLoading: { minHeight: 68, alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: palette.surface, borderRadius: 14, borderWidth: 1, borderColor: palette.border },
  quizIntroTitle: { color: palette.ink, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  quizIntroSub: { color: palette.body, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  questionCard: { padding: 14, borderRadius: 17, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, gap: 11 },
  questionHeader: { flexDirection: "row-reverse", gap: 8, alignItems: "flex-start" },
  questionNumber: { width: 23, height: 23, borderRadius: 9, backgroundColor: palette.terminal, alignItems: "center", justifyContent: "center" },
  questionNumberText: { color: "#F3F8F4", fontSize: 10, fontWeight: "800" },
  questionText: { flex: 1, color: palette.ink, fontSize: 13, fontWeight: "700", lineHeight: 20, textAlign: "right", writingDirection: "rtl" },
  options: { gap: 7 },
  option: { minHeight: 39, flexDirection: "row-reverse", alignItems: "center", gap: 8, borderWidth: 1, borderColor: palette.border, borderRadius: 12, paddingHorizontal: 10, backgroundColor: "#FBFCFB" },
  optionSelected: { borderColor: palette.green, backgroundColor: "#F1F8F3" },
  optionCorrect: { borderColor: palette.green, backgroundColor: "#EAF6ED" },
  optionIncorrect: { borderColor: "#D9A19D", backgroundColor: palette.redSoft },
  optionDot: { width: 15, height: 15, borderRadius: 8, borderWidth: 1.5, borderColor: "#B9C5BE", alignItems: "center", justifyContent: "center" },
  optionDotSelected: { borderColor: palette.green },
  optionDotInner: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.green },
  optionText: { flex: 1, color: palette.body, fontSize: 12, textAlign: "right", writingDirection: "rtl" },
  answerExplanation: { color: palette.greenDeep, fontSize: 11, lineHeight: 17, textAlign: "right", writingDirection: "rtl", backgroundColor: palette.mintSoft, borderRadius: 10, padding: 9 },
  resultCard: { flexDirection: "row-reverse", alignItems: "center", gap: 8, padding: 12, borderRadius: 15 },
  resultGood: { backgroundColor: palette.mint },
  resultNeedsWork: { backgroundColor: palette.amberSoft },
  resultCopy: { flex: 1, gap: 3 },
  resultTitle: { color: palette.ink, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  resultBody: { color: palette.body, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  submitButton: { minHeight: 48, borderRadius: 14, backgroundColor: palette.greenDeep, flexDirection: "row-reverse", gap: 7, alignItems: "center", justifyContent: "center" },
  submitText: { color: "#fff", fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  retryButton: { padding: 10, alignItems: "center" },
  retryText: { color: palette.greenDeep, fontSize: 12, fontWeight: "700", textAlign: "center", writingDirection: "rtl" },
  quizHint: { color: palette.muted, fontSize: 10, textAlign: "center", writingDirection: "rtl" },
});
