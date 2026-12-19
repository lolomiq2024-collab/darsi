import { createElement, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { palette } from "@/lib/design";
import type { Lesson } from "@/lib/study-data";

type VideoCandidate = {
  id: string;
  title: string;
  channel: string;
  views: number;
  editionMatch: boolean;
  matchNote: string;
};

type SearchResponse = { configured?: boolean; videos?: VideoCandidate[]; error?: string };

function apiUrl(path: string) {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
  return `${base || ""}${path}`;
}

export function YoutubePanel({ lesson }: { lesson: Lesson }) {
  const query = useMemo(() => `${lesson.subject} ${lesson.grade} ${lesson.title}`, [lesson.subject, lesson.grade, lesson.title]);
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${query} ${lesson.edition}`)}`;
  const [videos, setVideos] = useState<VideoCandidate[]>([]);
  const [selected, setSelected] = useState<VideoCandidate | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`${apiUrl("/api/study/videos")}?query=${encodeURIComponent(query)}&edition=${encodeURIComponent(lesson.edition)}`)
      .then(async (response) => {
        const payload = (await response.json()) as SearchResponse;
        if (!response.ok) throw new Error(payload.error || "تعذر تحميل ترتيب الفيديوهات");
        if (!active) return;
        setConfigured(Boolean(payload.configured));
        setVideos(payload.videos ?? []);
        if (payload.videos?.length) setSelected(payload.videos[0]);
      })
      .catch(() => {
        if (active) setConfigured(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [query, lesson.edition]);

  const playerUrl = selected
    ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(selected.id)}?rel=0`
    : searchUrl;

  return (
    <View style={styles.wrap}>
      <View style={styles.infoCard}>
        <View style={styles.infoIcon}><Ionicons name="sparkles-outline" size={18} color={palette.green} /></View>
        <View style={styles.infoCopy}>
          <Text style={styles.infoTitle}>{configured ? "اقتراحات مرتبة للدرس" : "بحث مرتبط بكتابك"}</Text>
          <Text style={styles.infoBody}>
            {configured
              ? "تُقدَّم النتائج التي يُذكر فيها رقم/اسم الطبعة أولًا، ثم تُرتَّب حسب المشاهدات. ذكر الطبعة في الوصف ليس تحققًا رسميًا من توافق المحتوى."
              : "أُضيف اسم المادة والدرس والطبعة إلى بحث YouTube. ترتيب المشاهدات والتحقق الآلي من الطبعة يحتاجان مفتاح YouTube Data API."}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={palette.green} /><Text style={styles.loadingText}>نبحث عن شروحات مناسبة…</Text></View>
      ) : null}

      {videos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.videoList}>
          {videos.map((video, index) => (
            <Pressable key={video.id} onPress={() => setSelected(video)} style={[styles.videoCard, selected?.id === video.id && styles.videoCardSelected]}>
              <View style={styles.videoTopLine}>
                <View style={styles.rankBubble}><Text style={styles.rankText}>{index + 1}</Text></View>
                <Text style={styles.views}>{video.views.toLocaleString("ar-SA")} مشاهدة</Text>
              </View>
              <Text numberOfLines={2} style={styles.videoTitle}>{video.title}</Text>
              <Text numberOfLines={1} style={styles.channel}>{video.channel}</Text>
              <View style={[styles.matchBadge, !video.editionMatch && styles.uncertainBadge]}>
                <Ionicons name={video.editionMatch ? "checkmark-circle" : "help-circle-outline"} size={13} color={video.editionMatch ? palette.greenDeep : "#9B6A2B"} />
                <Text style={[styles.matchText, !video.editionMatch && styles.uncertainText]}>{video.matchNote}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.playerFrame}>
        <View style={styles.playerHeader}>
          <Text style={styles.playerLabel}>{selected ? "تشغيل داخل التطبيق" : "نتائج YouTube المباشرة"}</Text>
          <Ionicons name="play-circle" size={19} color={palette.red} />
        </View>
        {Platform.OS === "web" ? (
          <View style={styles.webPlayer}>
            {/* React Native Web renders the YouTube player through its native iframe support. */}
            {createElement("iframe" as any, {
              title: "نتائج شروحات الدرس على يوتيوب",
              src: playerUrl,
              style: { width: "100%", height: 420, border: 0, backgroundColor: "#101614" },
              allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
              allowFullScreen: true,
              referrerPolicy: "strict-origin-when-cross-origin",
            } as any)}
          </View>
        ) : (
          <WebView
            source={{ uri: playerUrl }}
            style={styles.nativePlayer}
            originWhitelist={["https://*"]}
            javaScriptEnabled
            domStorageEnabled
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction
            startInLoadingState
            renderLoading={() => <View style={styles.playerLoading}><ActivityIndicator color={palette.green} /></View>}
          />
        )}
      </View>
      <Text style={styles.disclaimer}>الطبعة التي يذكرها الفيديو ليست دائمًا موثقة رسميًا؛ تأكد من عنوان الكتاب قبل متابعة الشرح.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  infoCard: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 11, padding: 14, borderRadius: 17, backgroundColor: palette.mintSoft, borderWidth: 1, borderColor: "#DDECE2" },
  infoIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#D8EDE1" },
  infoCopy: { flex: 1, gap: 5 },
  infoTitle: { color: palette.ink, fontSize: 14, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  infoBody: { color: palette.body, fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  loading: { flexDirection: "row-reverse", gap: 9, alignItems: "center", justifyContent: "center", padding: 12 },
  loadingText: { color: palette.muted, fontSize: 12, textAlign: "right", writingDirection: "rtl" },
  videoList: { gap: 10, paddingVertical: 2, flexDirection: "row-reverse" },
  videoCard: { width: 235, minHeight: 118, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 16, padding: 12, gap: 7 },
  videoCardSelected: { borderColor: palette.green, backgroundColor: "#F5FAF7" },
  videoTopLine: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  rankBubble: { width: 23, height: 23, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: palette.terminal },
  rankText: { color: "#E8F4EE", fontSize: 11, fontWeight: "800" },
  views: { color: palette.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  videoTitle: { color: palette.ink, fontSize: 13, fontWeight: "700", lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  channel: { color: palette.body, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  matchBadge: { alignSelf: "flex-start", flexDirection: "row-reverse", alignItems: "center", gap: 4, backgroundColor: palette.mint, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4 },
  uncertainBadge: { backgroundColor: palette.amberSoft },
  matchText: { color: palette.greenDeep, fontSize: 10, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  uncertainText: { color: "#9B6A2B" },
  playerFrame: { overflow: "hidden", borderRadius: 18, backgroundColor: "#141B18", borderWidth: 1, borderColor: "#263A33" },
  playerHeader: { minHeight: 43, paddingHorizontal: 13, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", backgroundColor: "#23342F" },
  playerLabel: { color: "#F2F8F4", fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  webPlayer: { width: "100%", height: 420 },
  nativePlayer: { width: "100%", height: 420, backgroundColor: "#101614" },
  playerLoading: { height: 420, alignItems: "center", justifyContent: "center" },
  disclaimer: { color: palette.muted, fontSize: 11, lineHeight: 17, textAlign: "right", writingDirection: "rtl" },
});
