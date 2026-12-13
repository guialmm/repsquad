import { useCallback, useEffect, useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiRequestError } from "@/api/client";
import { useReloadable } from "@/api/use-reloadable";
import { AuthField } from "@/components/auth-field";
import { RequireAccount } from "@/components/require-account";
import { ScreenHeader } from "@/components/screen-header";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

import {
  deleteItem, getRoutineLists, reorderRoutines, saveFolder, saveRoutine,
  type Folder, type RoutineInput, type RoutineList, type RoutineSummary,
} from "./api";
import { moveItem } from "./draft";
import { RoutineEditor } from "./editor";
import { ExistingRoutine } from "./existing-editor";
import { ImportSheet } from "./import-sheet";
import { ImportCodeSheet, ShareRoutineSheet } from "./share-sheets";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText, routineStyles } from "./ui";
import { LoadingText } from "@/components/loading-text";

type Dialog =
  | { kind: "folder"; folder: Folder | null }
  | { kind: "routine"; routine: RoutineSummary | null; folderId: number | null }
  | { kind: "delete"; resource: "routine-folders" | "routines"; id: number; name: string }
  | { kind: "import" }
  | { kind: "code" }
  | { kind: "share"; id: number; name: string };

type LibraryEntry = { openImport?: boolean; onImportClosed?: () => void };

export function RoutineLibrary(entry: LibraryEntry) {
  return (
    <RequireAccount loading="Carregando fichas…" redirect={false}>
      {(token) => <AccountLibrary key={token} token={token} {...entry} />}
    </RequireAccount>
  );
}

function AccountLibrary({ token, openImport, onImportClosed }: LibraryEntry & { token: string }) {
  const { colors } = useTheme();
  const [localDialog, setDialog] = useState<Dialog | null>(null);
  const dialog: Dialog | null = openImport ? { kind: "import" } : localDialog;
  const [saving, setSaving] = useState(false);
  // A importação manda os próprios pedidos: enquanto grava, o diálogo não fecha.
  // É um ref, e não um estado, para valer já no instante em que o envio começa.
  const importing = useRef(false);
  const [listError, setListError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const currentMutation = useRef<AbortController | null>(null);
  const { data: lists, reload } = useReloadable(
    useCallback((signal: AbortSignal) => getRoutineLists(token, signal), [token]),
  );
  const folders = lists?.flatMap(({ folder }) => folder ? [folder] : []) ?? [];

  useEffect(() => () => currentMutation.current?.abort(), []);

  function show(next: Dialog | null) {
    if (currentMutation.current || importing.current) return;
    setDialogError(null);
    if (openImport && next === null) onImportClosed?.();
    setDialog(next);
  }

  async function mutate(
    work: (signal: AbortSignal) => Promise<unknown>,
    failureMessage: string | ((error: unknown) => string),
  ) {
    if (currentMutation.current) return;
    const controller = new AbortController();
    currentMutation.current = controller;
    const setError = dialog ? setDialogError : setListError;
    setError(null);
    setSaving(true);
    try {
      await work(controller.signal);
      if (!controller.signal.aborted) {
        setDialog(null);
        reload();
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(typeof failureMessage === "function" ? failureMessage(error) : failureMessage);
      }
    } finally {
      currentMutation.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  function move(list: RoutineList, index: number, direction: -1 | 1) {
    const ids = moveItem(list.routines, index, direction).map(({ id }) => id);
    void mutate(
      (signal) => reorderRoutines(list.folder?.id ?? null, ids, token, signal),
      (error) => {
        if (error instanceof ApiRequestError && (error.status === 404 || error.status === 422)) {
          reload();
          return "A lista de rotinas mudou. Confira a ordem atualizada.";
        }
        return "Não foi possível reordenar as rotinas.";
      },
    );
  }

  function save(data: RoutineInput, id: number | null) {
    void mutate(
      (signal) => saveRoutine(id, data, token, signal),
      "Não foi possível salvar a rotina. Tente novamente.",
    );
  }

  return (
    <>
      <RoutinePage>
        <ScreenHeader title="Fichas" subtitle="Organize suas rotinas de treino." />
        {lists === undefined ? <LoadingText>Carregando fichas…</LoadingText> : null}
        {lists === null ? (
          <>
            <RoutineText alert>Não foi possível carregar as fichas.</RoutineText>
            <RoutineButton label="Tentar novamente" onPress={() => reload()} />
          </>
        ) : null}
        {lists ? (
          <>
            <View style={[routineStyles.row, { flexWrap: "nowrap" }]}>
              <View style={{ flex: 1 }}>
                <RoutineButton label="Nova ficha" primary disabled={saving}
                  icon={<Ionicons name="folder-open-outline" size={18} color={colors.primaryText} />}
                  onPress={() => show({ kind: "folder", folder: null })} />
              </View>
              <View style={{ flex: 1 }}>
                <RoutineButton label="Importar ficha" disabled={saving}
                  icon={<Ionicons name="document-text-outline" size={18} color={colors.text} />}
                  onPress={() => show({ kind: "import" })} />
              </View>
            </View>
            <RoutineButton label="Importar por código" disabled={saving}
              icon={<Ionicons name="key-outline" size={18} color={colors.text} />}
              onPress={() => show({ kind: "code" })} />
            {listError ? <RoutineText alert>{listError}</RoutineText> : null}
            {lists.length === 1 && lists[0].routines.length === 0 ? (
              <RoutineText>Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.</RoutineText>
            ) : null}
            {lists.map((list) => {
              const { folder, routines } = list;
              const title = folder?.name ?? "Rotinas avulsas";
              return (
                <View key={folder?.id ?? "unfiled"} style={{ gap: 8 }}>
                  <View style={styles.folderHeader}>
                    <Text style={[styles.folderTitle, { color: colors.text }]} accessibilityRole="header">{title}</Text>
                    {folder ? (
                      <>
                        <IconButton icon="create-outline" label={`Renomear ficha ${folder.name}`}
                          disabled={saving} onPress={() => show({ kind: "folder", folder })} />
                        <IconButton icon="trash-outline" label={`Excluir ficha ${folder.name}`}
                          disabled={saving} onPress={() => show({
                            kind: "delete", resource: "routine-folders", id: folder.id, name: folder.name,
                          })} />
                      </>
                    ) : null}
                  </View>
                  <RoutineCard flush>
                    {routines.length === 0 && (folder || lists.length > 1) ? (
                      <View style={styles.emptyRow}><RoutineText>Nenhuma rotina aqui.</RoutineText></View>
                    ) : null}
                    {routines.map((routine, index) => (
                      <View key={routine.id}>
                        {index > 0 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
                        <View style={styles.routineRow}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Editar rotina ${routine.name}`}
                            disabled={saving}
                            onPress={() => show({ kind: "routine", routine, folderId: folder?.id ?? null })}
                            style={({ pressed }) => [styles.routineName, { opacity: pressed ? 0.6 : 1 }]}
                          >
                            <Text style={[styles.routineText, { color: colors.text }]} numberOfLines={2}>{routine.name}</Text>
                          </Pressable>
                          <IconButton icon="chevron-up" label={`Subir rotina ${routine.name}`}
                            disabled={saving || index === 0} onPress={() => move(list, index, -1)} />
                          <IconButton icon="chevron-down" label={`Descer rotina ${routine.name}`}
                            disabled={saving || index === routines.length - 1} onPress={() => move(list, index, 1)} />
                          <IconButton icon="share-social-outline" label={`Compartilhar rotina ${routine.name}`}
                            disabled={saving} onPress={() => show({ kind: "share", id: routine.id, name: routine.name })} />
                          <IconButton icon="trash-outline" label={`Excluir rotina ${routine.name}`}
                            disabled={saving} onPress={() => show({
                              kind: "delete", resource: "routines", id: routine.id, name: routine.name,
                            })} />
                        </View>
                      </View>
                    ))}
                    <View style={[styles.divider, { backgroundColor: colors.border }]} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Nova rotina: ${title}`}
                      disabled={saving}
                      onPress={() => show({ kind: "routine", routine: null, folderId: folder?.id ?? null })}
                      style={({ pressed }) => [styles.routineRow, { opacity: saving ? 0.4 : pressed ? 0.6 : 1 }]}
                    >
                      <Ionicons name="add" size={20} color={colors.accent} />
                      <Text style={[styles.routineText, { color: colors.accent }]}>Nova rotina</Text>
                    </Pressable>
                  </RoutineCard>
                </View>
              );
            })}
          </>
        ) : null}
      </RoutinePage>
      {dialog ? (
        <Modal animationType="slide" onRequestClose={() => show(null)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            {dialog.kind === "import" ? (
              <ImportSheet token={token} onCancel={() => show(null)} onBusyChange={(busy) => { importing.current = busy; }}
                onSaved={() => {
                  importing.current = false;
                  show(null);
                  reload();
                }} />
            ) : dialog.kind === "code" ? (
              <ImportCodeSheet token={token} onCancel={() => show(null)} onBusyChange={(busy) => { importing.current = busy; }}
                onSaved={() => { importing.current = false; show(null); reload(); }} />
            ) : dialog.kind === "share" ? (
              <ShareRoutineSheet routineId={dialog.id} name={dialog.name} token={token} onClose={() => show(null)} />
            ) : dialog.kind === "routine" ? (
              dialog.routine ? (
                <ExistingRoutine id={dialog.routine.id} token={token} folders={folders} saving={saving}
                  error={dialogError} onSave={save} onCancel={() => show(null)} />
              ) : (
                <RoutineEditor defaultFolder={dialog.folderId} folders={folders} saving={saving}
                  error={dialogError} onSave={(data) => save(data, null)} onCancel={() => show(null)} />
              )
            ) : dialog.kind === "folder" ? (
              <FolderEditor initial={dialog.folder} saving={saving} error={dialogError}
                onCancel={() => show(null)}
                onSave={(name) => void mutate(
                  (signal) => saveFolder(dialog.folder?.id ?? null, name, token, signal),
                  "Não foi possível salvar a ficha.",
                )} />
            ) : (
              <RoutinePage>
                <ScreenHeader compact title={`Excluir ${dialog.name}?`} />
                {dialog.resource === "routine-folders" ? (
                  <RoutineText>As rotinas ficam em Rotinas avulsas.</RoutineText>
                ) : null}
                {dialogError ? <RoutineText alert>{dialogError}</RoutineText> : null}
                <RoutineButton label="Confirmar exclusão" danger disabled={saving}
                  onPress={() => void mutate(
                    (signal) => deleteItem(dialog.resource, dialog.id, token, signal),
                    "Não foi possível excluir. Tente novamente.",
                  )} />
                <RoutineButton label="Cancelar" disabled={saving} onPress={() => show(null)} />
              </RoutinePage>
            )}
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

function IconButton({ icon, label, onPress, disabled }: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  folderHeader: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8, paddingLeft: 4 },
  folderTitle: { flex: 1, fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  routineRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 52, paddingLeft: 16, paddingRight: 8 },
  routineName: { flex: 1, minHeight: 52, justifyContent: "center" },
  routineText: { fontSize: 16, fontWeight: "600" },
  emptyRow: { padding: 16 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 10 },
});

function FolderEditor({ initial, saving, error, onCancel, onSave }: {
  initial: Folder | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  return (
    <RoutinePage>
      <ScreenHeader compact title={initial ? "Renomear ficha" : "Nova ficha"} />
      <AuthField label="Nome da ficha" accessibilityLabel="Nome da ficha" value={name}
        maxLength={100} editable={!saving} onChangeText={setName} />
      {error ? <RoutineText alert>{error}</RoutineText> : null}
      <RoutineButton label="Salvar ficha" primary disabled={saving || !name.trim()}
        onPress={() => onSave(name.trim())} />
      <RoutineButton label="Cancelar" disabled={saving} onPress={onCancel} />
    </RoutinePage>
  );
}
