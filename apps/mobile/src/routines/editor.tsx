import { Fragment, useRef, useState } from "react";
import { View } from "react-native";

import { AuthField } from "@/components/auth-field";
import { ExerciseBlock, SeriesRow, seriesStyles } from "@/components/exercise-series";
import { ScreenHeader } from "@/components/screen-header";
import type { Exercise } from "@/exercises/types";

import type { Folder, Routine, RoutineInput } from "./api";
import {
  canGroupWithNext, draftExercises, emptySet, groupWithNext, moveExercise,
  removeExercise, routineInput, ungroup, type DraftExercise, type DraftSet,
} from "./draft";
import { ExercisePicker } from "./exercise-picker";
import { RoutineButton, RoutinePage, RoutineText, routineStyles } from "./ui";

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
  const [picking, setPicking] = useState<"add" | number | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const locked = saving || picking !== null;

  function pickExercise(exercise: Exercise) {
    if (saving) return;
    const id = Number(exercise.id);
    if (picking === "add") {
      const entry = {
        key: keys.current++, id, name: exercise.name, superset: null,
        rest: "", sets: [emptySet(keys.current++)],
      };
      setEntries((previous) => [...previous, entry]);
    } else if (picking !== null) {
      changeExercise(picking, (entry) => ({ ...entry, id, name: exercise.name }));
    }
    setPicking(null);
  }

  function changeExercise(key: number, change: (entry: DraftExercise) => DraftExercise) {
    setEntries((previous) => previous.map((entry) => entry.key === key ? change(entry) : entry));
  }

  function changeSets(key: number, change: (sets: DraftSet[]) => DraftSet[]) {
    changeExercise(key, (entry) => ({ ...entry, sets: change(entry.sets) }));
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
      <ScreenHeader compact title={initial ? "Editar rotina" : "Nova rotina"} />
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
      {entries.map((entry, index) => (
        <Fragment key={entry.key}>
          <ExerciseBlock name={entry.name} superset={entry.superset} locked={locked}
            moves={([-1, 1] as const).map((direction) => {
              const moved = moveExercise(entries, index, direction);
              return { direction, disabled: moved === entries, onPress: () => setEntries(moved) };
            })}
            onSwap={() => setPicking(entry.key)}
            onRemove={() => setEntries(removeExercise(entries, index))}
            onGroup={canGroupWithNext(entries, index) ? () => setEntries(groupWithNext(entries, index)) : undefined}
            onUngroup={entry.superset !== null && entries[index - 1]?.superset !== entry.superset
              ? () => setEntries(ungroup(entries, entry.superset!)) : undefined}
            menuExtra={<View style={{ width: "100%" }}>
              <AuthField label="Descanso (segundos)" accessibilityLabel={`Descanso de ${entry.name}`}
                keyboardType="number-pad" value={entry.rest} editable={!locked}
                onChangeText={(rest) => changeExercise(entry.key, (item) => ({ ...item, rest }))} />
            </View>}
          >
            {entry.sets.map((set, setIndex) => (
              <SeriesRow key={set.key} index={setIndex} name={entry.name} fields={set} disabled={locked}
                onChange={(patch) => changeSets(entry.key, (sets) =>
                  sets.map((item) => item.key === set.key ? { ...item, ...patch } : item))}
                onRemove={() => changeSets(entry.key, (sets) => sets.filter((item) => item.key !== set.key))} />
            ))}
            <View style={seriesStyles.addSet}>
              <RoutineButton label="Adicionar série" accessibilityLabel={`Adicionar série a ${entry.name}`}
                disabled={locked} onPress={() => {
                  const set = emptySet(keys.current++);
                  changeSets(entry.key, (sets) => [...sets, set]);
                }} />
            </View>
          </ExerciseBlock>
          {picking === entry.key && <ExercisePicker onPick={pickExercise} onClose={() => setPicking(null)} />}
        </Fragment>
      ))}
      {picking === "add" ? <ExercisePicker onPick={pickExercise} onClose={() => setPicking(null)} /> : (
        <RoutineButton label="Adicionar exercício" disabled={locked} onPress={() => setPicking("add")} />
      )}
      {validation || error ? <RoutineText alert>{validation ?? error}</RoutineText> : null}
      <View style={routineStyles.row}>
        <RoutineButton label={saving ? "Salvando…" : "Salvar rotina"} primary disabled={locked}
          onPress={submit} />
        <RoutineButton label="Cancelar" disabled={saving} onPress={onCancel} />
      </View>
    </RoutinePage>
  );
}
