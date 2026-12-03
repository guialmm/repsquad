import { useEffect, useRef, useState } from "react";
import { Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiRequestError } from "@/api/client";
import { useAuth } from "@/auth/auth-context";
import { AuthField } from "@/components/auth-field";
import { ScreenHeader } from "@/components/screen-header";
import { useTheme } from "@/theme";

import {
  deleteItem, getRoutineLists, reorderRoutines, saveFolder, saveRoutine,
  type Folder, type RoutineInput, type RoutineList, type RoutineSummary,
} from "./api";
import { moveItem } from "./draft";
import { RoutineEditor } from "./editor";
import { ExistingRoutine } from "./existing-editor";
import { ImportSheet } from "./import-sheet";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText, routineStyles } from "./ui";

type Dialog =
  | { kind: "folder"; folder: Folder | null }
  | { kind: "routine"; routine: RoutineSummary | null; folderId: number | null }
  | { kind: "delete"; resource: "routine-folders" | "routines"; id: number; name: string }
  | { kind: "import" };

export function RoutineLibrary() {
  const { token, isLoading } = useAuth();
  if (isLoading) return <RoutinePage><RoutineText>Carregando fichas…</RoutineText></RoutinePage>;
  return token ? <AccountLibrary key={token} token={token} /> : null;
}

function AccountLibrary({ token }: { token: string }) {
  const { colors } = useTheme();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; lists: RoutineList[] | null }>();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [saving, setSaving] = useState(false);
  // A importação manda os próprios pedidos: enquanto grava, o diálogo não fecha.
  // É um ref, e não um estado, para valer já no instante em que o envio começa.
  const importing = useRef(false);
  const [listError, setListError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const currentMutation = useRef<AbortController | null>(null);
  const lists = result?.revision === revision ? result.lists : undefined;
  const folders = lists?.flatMap(({ folder }) => folder ? [folder] : []) ?? [];

  useEffect(() => {
    const controller = new AbortController();
    getRoutineLists(token, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ revision, lists: data }); },
      () => { if (!controller.signal.aborted) setResult({ revision, lists: null }); },
    );
    return () => controller.abort();
  }, [token, revision]);

  useEffect(() => () => currentMutation.current?.abort(), []);

  function show(next: Dialog | null) {
    if (currentMutation.current || importing.current) return;
    setDialogError(null);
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
        setRevision((value) => value + 1);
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
          setRevision((value) => value + 1);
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
        {lists === undefined ? <RoutineText>Carregando fichas…</RoutineText> : null}
        {lists === null ? (
          <>
            <RoutineText alert>Não foi possível carregar as fichas.</RoutineText>
            <RoutineButton label="Tentar novamente" onPress={() => setRevision((value) => value + 1)} />
          </>
        ) : null}
        {lists ? (
          <>
            <RoutineButton label="Nova ficha" primary disabled={saving}
              onPress={() => show({ kind: "folder", folder: null })} />
            <RoutineButton label="Importar ficha" disabled={saving}
              onPress={() => show({ kind: "import" })} />
            {listError ? <RoutineText alert>{listError}</RoutineText> : null}
            {lists.length === 1 && lists[0].routines.length === 0 ? (
              <RoutineText>Você ainda não tem fichas nem rotinas.</RoutineText>
            ) : null}
            {lists.map((list) => {
              const { folder, routines } = list;
              const title = folder?.name ?? "Rotinas avulsas";
              return (
                <RoutineCard key={folder?.id ?? "unfiled"}>
                  <RoutineText heading>{title}</RoutineText>
                  {folder ? (
                    <View style={routineStyles.row}>
                      <RoutineButton label="Renomear" accessibilityLabel={`Renomear ficha ${folder.name}`}
                        disabled={saving} onPress={() => show({ kind: "folder", folder })} />
                      <RoutineButton label="Excluir ficha" accessibilityLabel={`Excluir ficha ${folder.name}`}
                        disabled={saving} onPress={() => show({
                          kind: "delete", resource: "routine-folders", id: folder.id, name: folder.name,
                        })} />
                    </View>
                  ) : null}
                  {routines.length === 0 && (folder || lists.length > 1) ? <RoutineText>Nenhuma rotina aqui.</RoutineText> : null}
                  {routines.map((routine, index) => (
                    <View key={routine.id} style={routineStyles.row}>
                      <RoutineButton label={routine.name} accessibilityLabel={`Editar rotina ${routine.name}`}
                        disabled={saving} onPress={() => show({ kind: "routine", routine, folderId: folder?.id ?? null })} />
                      <RoutineButton label="↑" accessibilityLabel={`Subir rotina ${routine.name}`}
                        disabled={saving || index === 0} onPress={() => move(list, index, -1)} />
                      <RoutineButton label="↓" accessibilityLabel={`Descer rotina ${routine.name}`}
                        disabled={saving || index === routines.length - 1} onPress={() => move(list, index, 1)} />
                      <RoutineButton label="Excluir" accessibilityLabel={`Excluir rotina ${routine.name}`}
                        disabled={saving} onPress={() => show({
                          kind: "delete", resource: "routines", id: routine.id, name: routine.name,
                        })} />
                    </View>
                  ))}
                  <RoutineButton label="Nova rotina" accessibilityLabel={`Nova rotina: ${title}`}
                    disabled={saving}
                    onPress={() => show({ kind: "routine", routine: null, folderId: folder?.id ?? null })} />
                </RoutineCard>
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
                  setDialog(null);
                  setRevision((value) => value + 1);
                }} />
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
                <RoutineButton label="Confirmar exclusão" primary disabled={saving}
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
