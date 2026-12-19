import type { ReactNode } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { palette } from "@/lib/design";

export function StudyScreen({ children }: { children: ReactNode }) {
  return <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>{children}</SafeAreaView>;
}

export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <View style={[styles.brand, { width: size, height: size, borderRadius: size * 0.34 }]}>
      <Ionicons name="book-outline" size={size * 0.5} color="#F1FFF6" />
      <View style={[styles.brandDot, { width: size * 0.16, height: size * 0.16, borderRadius: size }]} />
    </View>
  );
}

export function PageHeading({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return (
    <View style={styles.heading}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function ProgressTrack({ value, color = palette.green, background = "#E8EFEB" }: { value: number; color?: string; background?: string }) {
  const safeValue = Math.max(0, Math.min(100, value));
  return (
    <View style={[styles.track, { backgroundColor: background }]}>
      <View style={[styles.fill, { width: `${safeValue}%`, backgroundColor: color }]} />
    </View>
  );
}

export function MiniTag({ children, tone = palette.mint, color = palette.greenDeep }: { children: ReactNode; tone?: string; color?: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: tone }]}>
      <Text style={[styles.tagText, { color }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.canvas },
  brand: { alignItems: "center", justifyContent: "center", backgroundColor: palette.terminal, position: "relative" },
  brandDot: { position: "absolute", right: -1, bottom: -1, backgroundColor: "#8ED3A9", borderWidth: 2, borderColor: palette.canvas },
  heading: { gap: 5, alignItems: "flex-start" },
  eyebrow: { color: palette.green, fontSize: 12, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  title: { color: palette.ink, fontSize: 26, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  subtitle: { color: palette.muted, fontSize: 14, lineHeight: 21, textAlign: "right", writingDirection: "rtl" },
  track: { height: 7, borderRadius: 8, overflow: "hidden", width: "100%" },
  fill: { height: "100%", borderRadius: 8, alignSelf: "flex-start" },
  tag: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, alignSelf: "flex-start" },
  tagText: { fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
});
