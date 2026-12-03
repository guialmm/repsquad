import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { ScreenHeader } from "@/components/screen-header";
import { ScreenStatus } from "@/components/screen-status";
import { useExerciseDetail } from "@/exercises/use-exercise-detail";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { detail, retry } = useExerciseDetail(id);
  const { colors, spacing, fontSize, radius, headingStyle } = useTheme();

  const [failedImage, setFailedImage] = useState<string>();

  if (!detail || "message" in detail) {
    return (
      <>
        <Stack.Screen options={{ title: "Exercício" }} />
        <ScreenStatus loadingLabel="Carregando exercício" message={detail?.message}
          retry={detail?.retryable ? retry : undefined} />
      </>
    );
  }

  const { exercise } = detail;
  const imageUrl = exercise.imageUrl;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { padding: spacing.lg, gap: spacing.lg }]}
    >
      <Stack.Screen options={{ title: "Exercício" }} />
      <ScreenHeader title={exercise.name} subtitle={exercise.equipment} compact />

      {imageUrl && imageUrl !== failedImage ? (
        <Image
          source={{ uri: imageUrl }}
          onError={() => setFailedImage(imageUrl)}
          accessibilityLabel={`Imagem de ${exercise.name}`}
          style={[styles.image, { borderRadius: radius.lg, backgroundColor: colors.surfaceAlt }]}
          contentFit="cover"
        />
      ) : (
        <View
          style={[
            styles.imagePlaceholder,
            {
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.lg,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons name="barbell-outline" size={48} color={colors.primary} />
          <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>
            Imagem indisponível
          </Text>
        </View>
      )}

      {exercise.isCustom ? (
        <Text
          style={[
            styles.badge,
            {
              backgroundColor: colors.surfaceAlt,
              color: colors.text,
              fontSize: fontSize.xs,
              paddingHorizontal: spacing.sm,
              paddingVertical: 4,
            },
          ]}
        >
          Personalizado
        </Text>
      ) : null}

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
          Músculos trabalhados
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>
          Primários:{" "}
          <Text style={{ color: colors.text, fontWeight: "600" }}>
            {exercise.primaryMuscles.join(", ")}
          </Text>
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>
          Secundários:{" "}
          <Text style={{ color: colors.text, fontWeight: "600" }}>
            {exercise.secondaryMuscles.length > 0
              ? exercise.secondaryMuscles.join(", ")
              : "Nenhum"}
          </Text>
        </Text>
      </View>

      {exercise.instructions && exercise.instructions.length > 0 ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.md,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
            Execução
          </Text>
          {exercise.instructions.map((step, index) => (
            <Text key={index} style={{ color: colors.textMuted, fontSize: fontSize.sm, lineHeight: 20 }}>
              {index + 1}. {step}
            </Text>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 32,
  },
  image: {
    width: "100%",
    height: 200,
  },
  imagePlaceholder: {
    width: "100%",
    height: 160,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  badge: {
    alignSelf: "flex-start",
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
  },
});
