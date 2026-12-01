import { useEffect, useState } from "react";

import { getExerciseCatalog } from "./api";
import type { ExerciseCatalog } from "./types";

export function useExerciseCatalog(attempt = 0) {
  const [result, setResult] = useState<{ attempt: number; data: ExerciseCatalog | null }>();

  useEffect(() => {
    const controller = new AbortController();
    getExerciseCatalog(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ attempt, data });
      },
      () => {
        if (!controller.signal.aborted) setResult({ attempt, data: null });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return result?.attempt === attempt ? result.data : undefined;
}
