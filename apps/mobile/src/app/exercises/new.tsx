import { router, Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { ApiRequestError } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/auth/auth-context";
import { AuthField } from "@/components/auth-field";
import { FilterChips } from "@/components/filter-chips";
import { ScreenHeader } from "@/components/screen-header";
import { createExercise } from "@/exercises/api";
import { useExercises } from "@/exercises/exercises-context";
import { useExerciseCatalog } from "@/exercises/use-exercise-catalog";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

type ExerciseCreate = components["schemas"]["ExerciseCreate"];

export default function NewExerciseScreen() {
  const { refreshExercises } = useExercises();
  const { token, isLoading, signOut } = useAuth();
  const { colors, spacing, fontSize, radius } = useTheme();

  const [name, setName] = useState("");
  const [primaryMuscle, setPrimaryMuscle] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const catalog = useExerciseCatalog(catalogAttempt);
  const [saving, setSaving] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const submitRequest = useRef<AbortController | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => () => submitRequest.current?.abort(), []);

  const saveDisabled = saving || !catalog || isLoading || sessionExpired;

  async function enterAgain() {
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/login");
    } catch {
      setFormError("Não foi possível encerrar a sessão. Tente entrar novamente.");
    } finally {
      setSigningOut(false);
    }
  }

  async function handleSave() {
    if (submitRequest.current || !catalog || isLoading || sessionExpired) return;

    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Informe o nome do exercício.");
      return;
    }
    const muscle = catalog.muscles.find(({ label }) => label === primaryMuscle);
    if (!muscle) {
      setFormError("Selecione o músculo principal.");
      return;
    }
    if (!token) {
      setFormError("Entre com uma conta conectada à API para salvar o exercício.");
      return;
    }

    const selectedEquipment = catalog.equipment.find(({ label }) => label === equipment);
    const controller = new AbortController();
    submitRequest.current = controller;
    setNameError(null);
    setFormError(null);
    setSaving(true);
    try {
      await createExercise(
        {
          name: trimmed,
          equipment: (selectedEquipment?.code ?? null) as ExerciseCreate["equipment"],
          primary_muscles: [muscle.code as ExerciseCreate["primary_muscles"][number]],
        },
        token,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      refreshExercises();
      router.back();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiRequestError && error.status === 401) {
        setSessionExpired(true);
        setFormError("Sua sessão expirou. Entre novamente para salvar o exercício.");
      } else if (error instanceof ApiRequestError && error.status === 422) {
        setFormError("Confira os dados do exercício e tente novamente.");
      } else {
        setFormError("Não foi possível confirmar o salvamento. Confira a biblioteca antes de tentar de novo.");
      }
    } finally {
      submitRequest.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { padding: spacing.lg, gap: spacing.lg }]}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: "Exercícios" }} />
      <ScreenHeader title="Novo exercício" compact />

      <AuthField
        label="Nome do exercício"
        value={name}
        onChangeText={setName}
        error={nameError}
        placeholder="Ex.: Supino inclinado no Smith"
        maxLength={200}
        editable={!saving}
      />

      {catalog ? (
        <>
          <View style={{ gap: spacing.sm }}>
            <Text style={[styles.label, { color: colors.text, fontSize: fontSize.sm }]}>
              Músculo principal
            </Text>
            <FilterChips
              options={catalog.muscles.map(({ label }) => label)}
              selected={primaryMuscle}
              onSelect={setPrimaryMuscle}
            />
          </View>

          <View style={{ gap: spacing.sm }}>
            <Text style={[styles.label, { color: colors.text, fontSize: fontSize.sm }]}>
              Equipamento
            </Text>
            <FilterChips
              options={catalog.equipment.map(({ label }) => label)}
              selected={equipment}
              onSelect={setEquipment}
              allLabel="Não informado"
            />
          </View>
        </>
      ) : catalog === null ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.danger }}>Não foi possível carregar as opções do exercício.</Text>
          <Pressable accessibilityRole="button" onPress={() => setCatalogAttempt((value) => value + 1)}>
            <Text style={{ color: colors.primary }}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Carregando opções" />
      )}

      {formError ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: fontSize.sm, fontWeight: "500" }}>
          {formError}
        </Text>
      ) : null}

      {sessionExpired ? (
        <Pressable accessibilityRole="button" onPress={enterAgain} disabled={signingOut}>
          <Text style={{ color: colors.primary, fontSize: fontSize.md, fontWeight: "700" }}>
            Entrar novamente
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={saveDisabled}
        onPress={handleSave}
        style={[
          styles.saveButton,
          {
            backgroundColor: colors.primary,
            borderRadius: radius.md,
            paddingVertical: spacing.md,
            opacity: saveDisabled ? 0.6 : 1,
          },
        ]}
      >
        <Text style={[styles.saveButtonText, { color: colors.primaryText, fontSize: fontSize.md }]}>
          {saving ? "Salvando…" : "Salvar exercício"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 32,
  },
  label: {
    fontWeight: "600",
  },
  saveButton: {
    alignItems: "center",
    marginTop: 8,
  },
  saveButtonText: {
    fontWeight: "700",
  },
});
