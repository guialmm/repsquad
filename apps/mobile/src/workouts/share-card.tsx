import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { useRef, useState } from "react";
import { ImageBackground, ScrollView, StyleSheet, useWindowDimensions, View, type HostInstance } from "react-native";
import { captureRef } from "react-native-view-shot";

import { Text } from "@/components/text";
import { formatElapsed } from "@/format";
import { formatVolumeKg } from "@/history/formatters";
import { RoutineButton, RoutineText } from "@/routines/ui";

import { exerciseLines } from "./share-text";
import { summarizeWorkout, type WorkoutDraft } from "./workout-draft";

type Look = { background: string; text: string; accent: string };
const LOOKS: Look[] = [
  { background: "#16181d", text: "#ffffff", accent: "#facc15" },
  { background: "#1e3a8a", text: "#ffffff", accent: "#93c5fd" },
  { background: "#f4f1ea", text: "#16181d", accent: "#b91c1c" },
];
const PHOTO_LOOK: Look = { background: "#000000", text: "#ffffff", accent: "#facc15" };

function CardContent({ draft, endTime, look }: { draft: WorkoutDraft; endTime: number; look: Look }) {
  const { elapsed, volume, sets } = summarizeWorkout(draft, endTime);
  const lines = exerciseLines(draft).slice(0, 6);
  return (
    <View style={styles.content}>
      <Text style={{ color: look.accent, fontSize: 13, fontWeight: "700" }}>REPSQUAD</Text>
      <Text style={{ color: look.text, fontSize: 28, fontWeight: "800" }}>{draft.name}</Text>
      <View style={styles.stats}>
        {[["Duração", formatElapsed(elapsed)], ["Volume", formatVolumeKg(volume)], ["Séries", String(sets)]].map(([label, value]) => (
          <View key={label}>
            <Text style={{ color: look.text, opacity: 0.7, fontSize: 12 }}>{label}</Text>
            <Text style={{ color: look.text, fontSize: 20, fontWeight: "700" }}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={{ gap: 4 }}>
        {lines.map((line) => (
          <Text key={line} style={{ color: look.text, fontSize: 14 }}>{line.split(":")[0]}</Text>
        ))}
        {exerciseLines(draft).length > lines.length && (
          <Text style={{ color: look.text, opacity: 0.7, fontSize: 13 }}>{`+ ${exerciseLines(draft).length - lines.length} exercícios`}</Text>
        )}
      </View>
    </View>
  );
}

/** Cartões do treino para deslizar de lado, escolher um fundo (ou uma foto) e compartilhar como imagem. */
export function ShareCardPager({ draft, endTime }: { draft: WorkoutDraft; endTime: number }) {
  const { width } = useWindowDimensions();
  const size = width - 32;
  const [photo, setPhoto] = useState<string>();
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState<string>();
  const cards = useRef<(HostInstance | null)[]>([]);

  async function pickPhoto() {
    setMessage(undefined);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (!result.canceled && result.assets[0]) setPhoto(result.assets[0].uri);
    } catch {
      setMessage("Não foi possível abrir a galeria. Tente de novo ou use um dos fundos prontos.");
    }
  }

  async function share() {
    setMessage(undefined);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("indisponível");
      const uri = await captureRef(cards.current[page], { format: "png", quality: 1 });
      await Sharing.shareAsync(uri, { mimeType: "image/png" });
    } catch {
      setMessage("Não foi possível compartilhar a imagem neste aparelho.");
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: size }}
        onMomentumScrollEnd={({ nativeEvent }) => setPage(Math.round(nativeEvent.contentOffset.x / size))}>
        {LOOKS.map((look, index) => (
          <View key={look.background} ref={(node) => { cards.current[index] = node; }} collapsable={false}
            style={[styles.card, { width: size, height: size, backgroundColor: look.background }]}>
            <CardContent draft={draft} endTime={endTime} look={look} />
          </View>
        ))}
        {photo && (
          <View ref={(node) => { cards.current[LOOKS.length] = node; }} collapsable={false} style={[styles.card, { width: size, height: size }]}>
            <ImageBackground source={{ uri: photo }} accessibilityLabel="Foto de fundo do cartão" style={StyleSheet.absoluteFill}>
              <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)" }]} />
              <CardContent draft={draft} endTime={endTime} look={PHOTO_LOOK} />
            </ImageBackground>
          </View>
        )}
      </ScrollView>
      <RoutineText>Deslize para trocar o fundo do cartão.</RoutineText>
      {message && <RoutineText alert>{message}</RoutineText>}
      <RoutineButton label="Usar uma foto" onPress={() => void pickPhoto()} />
      <RoutineButton label="Compartilhar imagem" primary onPress={() => void share()} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, overflow: "hidden" },
  content: { flex: 1, padding: 24, justifyContent: "space-between" },
  stats: { flexDirection: "row", justifyContent: "space-between" },
});
