import { Stack } from "expo-router";

import { GroupsHome } from "@/groups/home";

export default function GroupsScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "Modo turma" }} />
      <GroupsHome />
    </>
  );
}
