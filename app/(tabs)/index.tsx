import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { BrandMark, MiniTag, ProgressTrack, StudyScreen } from "@/components/study-ui";
import { palette } from "@/lib/design";
import { lessons, studySubjects } from "@/lib/study-data";
import { getQuizAttempts, type QuizAttempt } from "@/lib/local-books";

export default function HomeScreen() {
  const router = useRouter();
  const featured = useMemo(() => lessons[0], []);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [storageError, setStorageError] = useState("");
  useFocusEffect(useCallback(() => { getQuizAttempts().then((items) => { setAttempts(items); setStorageError(""); }).catch((error: Error) => setStorageError(error.message)); }, []));
  const featuredAttempts = attempts.filter((attempt) => attempt.lessonId === featured.id);
  const featuredScore = featuredAttempts.length ? Math.round(featuredAttempts.reduce((sum, item) => sum + item.score, 0) / featuredAttempts.length) : 0;
  const average = attempts.length ? Math.round(attempts.reduce((sum, item) => sum + item.score, 0) / attempts.length) : 0;

  return (
    <StudyScreen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="الإشعارات" style={styles.avatarButton}>
            <Ionicons name="notifications-outline" size={20} color={palette.ink} />
            <View style={styles.notificationDot} />
          </Pressable>
          <View style={styles.brandBlock}>
            <View>
              <Text style={styles.brandName}>دَرْسي</Text>
              <Text style={styles.brandSub}>مساحة تعلّمك</Text>
            </View>
            <BrandMark />
          </View>
        </View>

        {storageError ? <Text style={styles.storageError}>{storageError}</Text> : null}

        <View style={styles.greeting}>
          <Text style={styles.terminalLine}>~ / study-session</Text>
          <Text style={styles.greetingTitle}>أهلًا بك، جاهز نبدأ؟</Text>
          <Text style={styles.greetingBody}>جلسة قصيرة اليوم تصنع فرقًا كبيرًا في فهمك.</Text>
        </View>

        <View style={styles.weekCard}>
          <View style={styles.weekTop}>
            <View style={styles.streakBadge}>
              <Ionicons name="flash" size={17} color="#7A541E" />
              <Text style={styles.streakText}>{attempts.length} اختبار{attempts.length === 1 ? "" : "ات"}</Text>
            </View>
            <View style={styles.weekMeta}>
              <Text style={styles.weekTitle}>نتائج تعلّمك</Text>
              <Text style={styles.weekCaption}>ملخص فعلي لمحاولات الاختبارات المحفوظة</Text>
            </View>
          </View>
          <View style={styles.weekProgressRow}>
            <ProgressTrack value={average} color={palette.green} background="#E7EEE9" />
            <Text style={styles.percent}>{average}٪</Text>
          </View>
          <View style={styles.weekBottom}>
            <Text style={styles.weekDetail}>{attempts.length} محاولة · متوسط {average}٪</Text>
            <Pressable onPress={() => router.push("/(tabs)/progress")} style={styles.textLink}>
              <Text style={styles.linkText}>عرض تقدمي</Text>
              <Ionicons name="arrow-back" size={15} color={palette.green} />
            </Pressable>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <Pressable onPress={() => router.push({ pathname: "/lesson/[id]", params: { id: featured.id } })} style={styles.sectionLink}>
            <Text style={styles.linkText}>تابع الدرس</Text>
            <Ionicons name="arrow-back" size={15} color={palette.green} />
          </Pressable>
          <View style={styles.sectionTitleGroup}>
            <Text style={styles.sectionTitle}>كمّل من حيث توقفت</Text>
            <Text style={styles.sectionCaption}>درس واحد بانتظارك</Text>
          </View>
        </View>

        <Pressable onPress={() => router.push({ pathname: "/lesson/[id]", params: { id: featured.id } })} style={styles.lessonCard}>
          <View style={styles.lessonCardHead}>
            <View style={[styles.lessonIcon, { backgroundColor: featured.tone }]}>
              <Ionicons name="calculator-outline" size={23} color={palette.green} />
            </View>
            <MiniTag>{featuredAttempts.length ? `${featuredScore}٪ متوسط` : "لم تختبر بعد"}</MiniTag>
          </View>
          <Text style={styles.lessonSubject}>الرياضيات · {featured.unit}</Text>
          <Text style={styles.lessonTitle}>{featured.title}</Text>
          <Text style={styles.lessonDescription}>شرح مبسّط، فيديو قريب من طبعتك، واختبار سريع.</Text>
          <ProgressTrack value={featuredScore} />
          <View style={styles.lessonFooter}>
            <View style={styles.duration}><Ionicons name="time-outline" size={15} color={palette.muted} /><Text style={styles.durationText}>{featured.durationMinutes} دقيقة</Text></View>
            <View style={styles.startButton}><Text style={styles.startText}>أكمل التعلّم</Text><Ionicons name="arrow-back" size={15} color="#FFFFFF" /></View>
          </View>
        </Pressable>

        <View style={styles.sectionHeader}>
          <Pressable onPress={() => router.push("/(tabs)/books")} style={styles.sectionLink}>
            <Text style={styles.linkText}>كل المواد</Text><Ionicons name="arrow-back" size={15} color={palette.green} />
          </Pressable>
          <View style={styles.sectionTitleGroup}>
            <Text style={styles.sectionTitle}>موادّك الدراسية</Text>
            <Text style={styles.sectionCaption}>مرتبة على طريقة مكتبتك</Text>
          </View>
        </View>

        <View style={styles.subjectList}>
          {studySubjects.map((subject) => (
            <Pressable key={subject.id} onPress={() => router.push("/(tabs)/books")} style={styles.subjectCard}>
              <View style={[styles.subjectIcon, { backgroundColor: subject.tone }]}>
                <Ionicons name={subject.icon as never} size={22} color={subject.accent} />
              </View>
              <View style={styles.subjectCopy}>
                <View style={styles.subjectHeading}><Text style={styles.subjectCount}>{subject.lessons} دروس</Text><Text style={styles.subjectName}>{subject.name}</Text></View>
                <ProgressTrack value={attempts.filter((attempt) => lessons.find((lesson) => lesson.id === attempt.lessonId)?.subject === subject.name).length ? Math.round(attempts.filter((attempt) => lessons.find((lesson) => lesson.id === attempt.lessonId)?.subject === subject.name).reduce((sum, item) => sum + item.score, 0) / attempts.filter((attempt) => lessons.find((lesson) => lesson.id === attempt.lessonId)?.subject === subject.name).length) : 0} color={subject.accent} />
                <Text style={styles.subjectSmall}>{attempts.filter((attempt) => lessons.find((lesson) => lesson.id === attempt.lessonId)?.subject === subject.name).length} اختبارات · متوسط النتائج</Text>
              </View>
              <Ionicons name="chevron-back" size={18} color={palette.muted} />
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => router.push("/import-book")} style={styles.importBanner}>
          <View style={styles.importIcon}><Ionicons name="add" size={20} color="#F4FBF6" /></View>
          <View style={styles.importCopy}><Text style={styles.importTitle}>أضف كتابك المدرسي</Text><Text style={styles.importSub}>استورد ملف PDF ورتّبه حسب المادة والطبعة</Text></View>
          <Ionicons name="arrow-back" size={17} color={palette.greenDeep} />
        </Pressable>
        <Text style={styles.footerNote}>محتوى البداية توضيحي — أضف كتبك لمتابعة منهجك.</Text>
      </ScrollView>
    </StudyScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 112, gap: 20, maxWidth: 680, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", minHeight: 56 },
  brandBlock: { flexDirection: "row-reverse", alignItems: "center", gap: 11 },
  brandName: { color: palette.ink, fontSize: 18, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  brandSub: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  avatarButton: { position: "relative", width: 42, height: 42, borderRadius: 15, backgroundColor: palette.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.border },
  notificationDot: { position: "absolute", right: 10, top: 9, width: 7, height: 7, borderRadius: 5, backgroundColor: palette.amber, borderWidth: 1.5, borderColor: "#fff" },
  greeting: { gap: 5, alignItems: "flex-start", paddingTop: 3 },
  terminalLine: { color: palette.green, fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  greetingTitle: { color: palette.ink, fontSize: 25, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  greetingBody: { color: palette.body, fontSize: 13, lineHeight: 20, textAlign: "right", writingDirection: "rtl" },
  weekCard: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 22, padding: 16, gap: 13 },
  weekTop: { flexDirection: "row-reverse", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  weekMeta: { gap: 4, flex: 1 },
  weekTitle: { color: palette.ink, fontSize: 15, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  weekCaption: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  streakBadge: { flexDirection: "row-reverse", gap: 4, alignItems: "center", backgroundColor: palette.amberSoft, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 },
  streakText: { color: "#79551E", fontSize: 10, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  weekProgressRow: { flexDirection: "row-reverse", alignItems: "center", gap: 11 },
  percent: { color: palette.greenDeep, fontSize: 12, fontWeight: "800" },
  weekBottom: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  weekDetail: { color: palette.body, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  textLink: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  linkText: { color: palette.greenDeep, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  sectionHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  sectionTitleGroup: { gap: 3, alignItems: "flex-start" },
  sectionTitle: { color: palette.ink, fontSize: 17, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  sectionCaption: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  sectionLink: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  lessonCard: { padding: 16, gap: 11, borderRadius: 21, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  lessonCardHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  lessonIcon: { width: 43, height: 43, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  lessonSubject: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  lessonTitle: { color: palette.ink, fontSize: 20, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  lessonDescription: { color: palette.body, fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  lessonFooter: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  duration: { flexDirection: "row-reverse", alignItems: "center", gap: 5 },
  durationText: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  startButton: { flexDirection: "row-reverse", alignItems: "center", gap: 6, backgroundColor: palette.greenDeep, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 13 },
  startText: { color: "#fff", fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  subjectList: { gap: 9 },
  subjectCard: { flexDirection: "row-reverse", alignItems: "center", gap: 11, padding: 12, backgroundColor: palette.surface, borderRadius: 17, borderWidth: 1, borderColor: palette.border },
  subjectIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  subjectCopy: { flex: 1, gap: 6 },
  subjectHeading: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  subjectName: { color: palette.ink, fontSize: 14, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  subjectCount: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  subjectSmall: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  importBanner: { flexDirection: "row-reverse", alignItems: "center", gap: 11, backgroundColor: "#EAF4EE", borderRadius: 17, borderWidth: 1, borderColor: "#D8E9DE", padding: 13 },
  importIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: palette.greenDeep, alignItems: "center", justifyContent: "center" },
  importCopy: { flex: 1, gap: 3 },
  importTitle: { color: palette.ink, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  importSub: { color: palette.body, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  storageError: { color: palette.red, fontSize: 11, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  footerNote: { color: palette.muted, fontSize: 10, textAlign: "center", writingDirection: "rtl", marginTop: -4 },
});
