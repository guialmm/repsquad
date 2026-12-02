import { useRef, useState } from "react";
import { View } from "react-native";

import { AuthField } from "@/components/auth-field";
import { FlyerHeading } from "@/components/flyer-heading";
import type { Exercise } from "@/exercises/types";

import type { Folder, Routine, RoutineInput } from "./api";
import {
  canGroupWithNext, draftExercises, emptySet, groupWithNext, moveExercise,
  removeExercise, routineInput, ungroup, type DraftExercise,
} from "./draft";
import { ExercisePicker } from "./exercise-picker";
import { Targets } from "./targets";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText, routineStyles } from "./ui";

export function RoutineEditor({
  initial, names, defaultFolder, folders, saving, error, onSave, onCancel,
}: {
  initial?: Routine;
  names?: ReadonlyMap<number, string>;
  defaultFolder: number | null;
  folders: Folder[];
  saving: boolean;
  error: string | null;
  onSave: (data: RoutineInput) => void;
  onCancel: () => void;
}) {
  const [initialDraft] = useState(() => {
    let key = 0;
    const entries = initial ? draftExercises(initial, names ?? new Map(), () => key++) : [];
    return { entries, nextKey: key };
  });
  const keys = useRef(initialDraft.nextKey);
  const [entries, setEntries] = useState(initialDraft.entries);
  const [name, setName] = useState(initial?.name ?? "");
  const [folderId, setFolderId] = useState(initial ? initial.folder_id : defaultFolder);
  const [picking, setPicking] = useState(false);
  const [validation, setValidation] = useState<string | null>(null);

  function addExercise(exercise: Exercise) {
    const entry = {
      key: keys.current++, id: Number(exercise.id), name: exercise.name, superset: null,
      rest: "", sets: [emptySet(keys.current++)],
    };
    setEntries((previous) => [...previous, entry]);
    setPicking(false);
  }

  function update(entry: DraftExercise) {
    setEntries((previous) => previous.map((item) => item.key === entry.key ? entry : item));
  }

  function submit() {
    try {
      const data = routineInput(name, folderId ?? null, entries);
      setValidation(null);
      onSave(data);
    } catch (failure) {
      setValidation(failure instanceof Error ? failure.message : "Confira os dados da rotina.");
    }
  }

  return (
    <RoutinePage>
      <FlyerHeading compact title={initial ? "Editar rotina" : "Nova rotina"} />
      <AuthField label="Nome da rotina" accessibilityLabel="Nome da rotina" value={name}
        maxLength={100} onChangeText={setName} editable={!saving} />
      <RoutineText heading>Ficha</RoutineText>
      <View style={routineStyles.row}>
        <RoutineButton label="Sem ficha" selected={folderId == null} disabled={saving}
          onPress={() => setFolderId(null)} />
        {folders.map((folder) => (
          <RoutineButton key={folder.id} label={folder.name} selected={folderId === folder.id}
            disabled={saving} onPress={() => setFolderId(folder.id)} />
        ))}
      </View>
      <RoutineText heading>Exercícios</RoutineText>
      {picking ? <ExercisePicker onPick={addExercise} onClose={() => setPicking(false)} /> : (
        <RoutineButton label="Adicionar exercício" disabled={saving} onPress={() => setPicking(true)} />
      )}
      {entries.map((entry, index) => (
        <RoutineCard key={entry.key}>
          <RoutineText heading>{entry.name}</RoutineText>
          {entry.superset !== null ? <RoutineText>Superset {entry.superset}</RoutineText> : null}
          <View style={routineStyles.row}>
            <RoutineButton label="↑" accessibilityLabel={`Mover ${entry.name} para cima`}
              disabled={saving || moveExercise(entries, index, -1) === entries}
              onPress={() => setEntries(moveExercise(entries, index, -1))} />
            <RoutineButton label="↓" accessibilityLabel={`Mover ${entry.name} para baixo`}
              disabled={saving || moveExercise(entries, index, 1) === entries}
              onPress={() => setEntries(moveExercise(entries, index, 1))} />
            <RoutineButton label="Remover" accessibilityLabel={`Remover ${entry.name}`}
              disabled={saving} onPress={() => setEntries(removeExercise(entries, index))} />
          </View>
          {canGroupWithNext(entries, index) ? (
            <RoutineButton label="Agrupar com o próximo" disabled={saving}
              accessibilityLabel={`Agrupar ${entry.name} com o próximo`}
              onPress={() => setEntries(groupWithNext(entries, index))} />
          ) : null}
          {entry.superset !== null && entries[index - 1]?.superset !== entry.superset ? (
            <RoutineButton label="Desfazer superset" disabled={saving}
              onPress={() => setEntries(ungroup(entries, entry.superset!))} />
          ) : null}
          <Targets exercise={entry} onChange={update} disabled={saving}
            onAdd={() => update({ ...entry, sets: [...entry.sets, emptySet(keys.current++)] })} />
        </RoutineCard>
      ))}
      {validation || error ? <RoutineText alert>{validation ?? error}</RoutineText> : null}
      <View style={routineStyles.row}>
        <RoutineButton label={saving ? "Salvando…" : "Salvar rotina"} primary disabled={saving || picking}
          onPress={submit} />
        <RoutineButton label="Cancelar" disabled={saving} onPress={onCancel} />
      </View>
    </RoutinePage>
  );
}
