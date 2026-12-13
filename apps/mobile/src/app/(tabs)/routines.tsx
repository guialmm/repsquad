import { router, useLocalSearchParams } from "expo-router";

import { RoutineLibrary } from "@/routines/library";

export default function RoutinesScreen() {
  const { action } = useLocalSearchParams<{ action?: string }>();
  return <RoutineLibrary openImport={action === "import"} onImportClosed={clearAction} />;
}

function clearAction() {
  router.setParams({ action: undefined });
}
