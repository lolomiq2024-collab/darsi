import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { BrandMark, ProgressTrack, StudyScreen } from "@/components/study-ui";
import { palette } from "@/lib/design";
import { getQuizAttempts, type QuizAttempt } from "@/lib/local-books";

export default function ProgressScreen() {
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [storageError, setStorageError] = useState("");
  useFocusEffect(useCallback(() => { getQuizAttempts().then((items) => { setAttempts(items); setStorageError(""); }).catch((error: Error) => setStorageError(error.message)); }, []));
  const average = attempts.length ? Math.round(attempts.reduce((sum, item) => sum + item.score, 0) / attempts.length) : 0;
  const passed = attempts.filter((attempt) => attempt.score >= 67).length;

  return (
    <StudyScreen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View style={styles.heading}><Text style={styles.kicker}>مسارك خطوة بخطوة</Text><Text style={styles.title}>تقدّمك</Text><Text style={styles.subtitle}>النتائج تُحفظ على هذا الجهاز.</Text></View><BrandMark /></View>
        {storageError ? <Text style={styles.storageError}>{storageError}</Text> : null}
        <View style={styles.heroCard}>
          <View style={styles.heroHeader}><View style={styles.heroGlyph}><Ionicons name="trending-up" size={21} color="#D8F0E0" /></View><Text style={styles.heroEyebrow}>ملخص المراجعة</Text></View>
          <Text style={styles.heroTitle}>{attempts.length ? "أحسنت، استمر على هذا الإيقاع" : "خطوتك الأولى تبدأ باختبار قصير"}</Text>
          <Text style={styles.heroBody}>{attempts.length ? "كل محاولة تكشف لك فكرة تستحق تثبيتها." : "اختر درسًا من المكتبة، أجب عن الأسئلة، وستظهر نتائجك هنا."}</Text>
          <View style={styles.heroStats}><View style={styles.heroStat}><Text style={styles.heroStatValue}>{attempts.length}</Text><Text style={styles.heroStatLabel}>اختبارات</Text></View><View style={styles.heroDivider} /><View style={styles.heroStat}><Text style={styles.heroStatValue}>{average}٪</Text><Text style={styles.heroStatLabel}>متوسطك</Text></View><View style={styles.heroDivider} /><View style={styles.heroStat}><Text style={styles.heroStatValue}>{passed}</Text><Text style={styles.heroStatLabel}>نتائج جيدة</Text></View></View>
        </View>

        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>مؤشراتك</Text><Text style={styles.sectionSub}>تتغير مع كل اختبار تنهيه</Text></View>
        <View style={styles.metricsCard}>
          <Metric icon="checkmark-done-outline" title="إنهاء الاختبارات" value={attempts.length ? `${attempts.length} محاولات` : "لا توجد محاولات بعد"} progress={Math.min(attempts.length * 18, 100)} tone={palette.green} />
          <View style={styles.rule} />
          <Metric icon="bulb-outline" title="دقة الإجابات" value={attempts.length ? `${average}٪ متوسط الإجابات الصحيحة` : "ستظهر بعد أول اختبار"} progress={average} tone={palette.amber} />
        </View>

        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>آخر محاولاتك</Text><Text style={styles.sectionSub}>أحدث النتائج أولًا</Text></View>
        {attempts.length ? attempts.slice(0, 8).map((attempt) => (
          <View key={`${attempt.lessonId}-${attempt.completedAt}`} style={styles.attemptCard}>
            <View style={[styles.scoreIcon, { backgroundColor: attempt.score >= 67 ? palette.mint : palette.amberSoft }]}><Ionicons name={attempt.score >= 67 ? "checkmark" : "refresh-outline"} size={19} color={attempt.score >= 67 ? palette.greenDeep : "#9B6A2B"} /></View>
            <View style={styles.attemptInfo}><Text style={styles.attemptTitle}>{attempt.lessonTitle}</Text><Text style={styles.attemptDate}>{new Date(attempt.completedAt).toLocaleDateString("ar-SA")}</Text><ProgressTrack value={attempt.score} color={attempt.score >= 67 ? palette.green : palette.amber} /></View>
            <Text style={styles.attemptScore}>{attempt.score}٪</Text>
          </View>
        )) : (
          <View style={styles.emptyCard}><View style={styles.emptyIcon}><Ionicons name="leaf-outline" size={22} color={palette.green} /></View><Text style={styles.emptyTitle}>مساحة جديدة لنجاحاتك</Text><Text style={styles.emptyBody}>بعد أول اختبار قصير، ستجد نتيجتك هنا وتعرف أي فكرة تحتاج مراجعة.</Text></View>
        )}
        <Text style={styles.footer}>هذه الإحصاءات تقيس نتائج الاختبارات التي أجريتها داخل دَرْسي فقط.</Text>
      </ScrollView>
    </StudyScreen>
  );
}

function Metric({ icon, title, value, progress, tone }: { icon: "checkmark-done-outline" | "bulb-outline"; title: string; value: string; progress: number; tone: string }) {
  return <View style={styles.metric}><View style={[styles.metricIcon, { backgroundColor: tone === palette.amber ? palette.amberSoft : palette.mint }]}><Ionicons name={icon} size={18} color={tone} /></View><View style={styles.metricText}><View style={styles.metricTop}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricTitle}>{title}</Text></View><ProgressTrack value={progress} color={tone} /></View></View>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 110, gap: 18, maxWidth: 680, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  heading: { gap: 4, alignItems: "flex-start" },
  kicker: { color: palette.green, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  title: { color: palette.ink, fontSize: 25, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  subtitle: { color: palette.muted, fontSize: 12, textAlign: "right", writingDirection: "rtl" },
  heroCard: { backgroundColor: palette.terminal, borderRadius: 22, padding: 17, gap: 12 },
  heroHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  heroGlyph: { width: 34, height: 34, borderRadius: 12, backgroundColor: "#38534A", alignItems: "center", justifyContent: "center" },
  heroEyebrow: { color: "#C3D7CB", fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  heroTitle: { color: "#F6FBF7", fontSize: 19, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  heroBody: { color: "#C2D0C7", fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  heroStats: { flexDirection: "row-reverse", justifyContent: "space-around", alignItems: "center", paddingTop: 8, borderTopWidth: 1, borderTopColor: "#3C554C" },
  heroStat: { alignItems: "center", gap: 2 },
  heroStatValue: { color: "#D8F0E0", fontSize: 18, fontWeight: "900" },
  heroStatLabel: { color: "#B7C9BD", fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  heroDivider: { height: 30, width: 1, backgroundColor: "#40584F" },
  sectionHead: { gap: 3, alignItems: "flex-start", marginTop: 2 },
  sectionTitle: { color: palette.ink, fontSize: 16, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  sectionSub: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  metricsCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 18, padding: 14, gap: 14 },
  metric: { flexDirection: "row-reverse", gap: 10, alignItems: "center" },
  metricIcon: { width: 36, height: 36, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  metricText: { flex: 1, gap: 8 },
  metricTop: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  metricTitle: { color: palette.ink, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  metricValue: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  rule: { height: 1, backgroundColor: palette.border, marginHorizontal: 3 },
  attemptCard: { flexDirection: "row-reverse", alignItems: "center", gap: 10, backgroundColor: palette.surface, padding: 12, borderWidth: 1, borderColor: palette.border, borderRadius: 16 },
  scoreIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  attemptInfo: { flex: 1, gap: 4 },
  attemptTitle: { color: palette.ink, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  attemptDate: { color: palette.muted, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  attemptScore: { color: palette.greenDeep, fontSize: 14, fontWeight: "900" },
  emptyCard: { alignItems: "center", gap: 8, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 18, padding: 20 },
  emptyIcon: { width: 43, height: 43, borderRadius: 15, backgroundColor: palette.mint, alignItems: "center", justifyContent: "center" },
  emptyTitle: { color: palette.ink, fontSize: 14, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  emptyBody: { color: palette.body, fontSize: 12, lineHeight: 19, textAlign: "center", writingDirection: "rtl" },
  storageError: { color: palette.red, fontSize: 11, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  footer: { color: palette.muted, fontSize: 10, textAlign: "center", writingDirection: "rtl" },
});
