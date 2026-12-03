import { Stack } from "expo-router";

import { WeeklySets } from "@/stats/weekly-sets";

export default function StatsScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "Estatísticas" }} />
      <WeeklySets />
    </>
  );
}
