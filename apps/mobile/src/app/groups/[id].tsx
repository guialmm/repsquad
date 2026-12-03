import { Stack, useLocalSearchParams } from "expo-router";

import { GroupDetail } from "@/groups/detail";
import { RoutinePage, RoutineText } from "@/routines/ui";

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = Number(id);
  return (
    <>
      <Stack.Screen options={{ title: "Grupo" }} />
      {Number.isInteger(groupId) && groupId > 0 ? (
        <GroupDetail id={groupId} />
      ) : (
        <RoutinePage><RoutineText alert>Grupo não encontrado.</RoutineText></RoutinePage>
      )}
    </>
  );
}
