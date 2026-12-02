import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/auth/auth-context";

import { getExercisePage } from "./api";
import { useExercises } from "./exercises-context";
import { buildExerciseQueryParams, hasMoreExercises } from "./filters";
import type { ExerciseFilters } from "./types";
import { useExerciseCatalog } from "./use-exercise-catalog";

type Page = Awaited<ReturnType<typeof getExercisePage>>;

export function useExerciseLibrary(filters: ExerciseFilters) {
  const { revision } = useExercises();
  const { token } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [pageResult, setPageResult] = useState<{ key: string; data: Page | null }>();
  const [nextStatus, setNextStatus] = useState<{ key: string; state: "loading" | "error" }>();
  const nextRequest = useRef<AbortController | null>(null);

  const catalog = useExerciseCatalog(attempt);
  const query = catalog ? buildExerciseQueryParams(filters, catalog).toString() : null;
  const key = query === null ? null : JSON.stringify([token, revision, attempt, query]);
  const currentPage = pageResult?.key === key ? pageResult : undefined;
  const page = currentPage?.data;
  const status = nextStatus?.key === key ? nextStatus?.state : undefined;

  useEffect(() => {
    if (!catalog || query === null || key === null) return;
    const controller = new AbortController();
    getExercisePage(query, catalog, token, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setPageResult({ key, data });
        setNextStatus(undefined);
      },
      () => {
        if (!controller.signal.aborted) setPageResult({ key, data: null });
      },
    );
    return () => {
      controller.abort();
      nextRequest.current?.abort();
      nextRequest.current = null;
    };
  }, [catalog, query, key, token]);

  async function loadMore() {
    if (!catalog || key === null || !page || !hasMoreExercises(page) || nextRequest.current) return;
    const controller = new AbortController();
    nextRequest.current = controller;
    setNextStatus({ key, state: "loading" });
    try {
      const params = buildExerciseQueryParams(filters, catalog, page.page + 1, page.limit);
      const data = await getExercisePage(params.toString(), catalog, token, controller.signal);
      if (controller.signal.aborted) return;
      const items = [...new Map(
        [...page.items, ...data.items].map((item) => [item.id, item] as const),
      ).values()];
      setPageResult({ key, data: { ...data, items } });
      setNextStatus(undefined);
    } catch {
      if (!controller.signal.aborted) setNextStatus({ key, state: "error" });
    } finally {
      if (nextRequest.current === controller) nextRequest.current = null;
    }
  }

  return {
    catalog,
    page,
    loading: catalog === undefined || (catalog != null && !currentPage),
    usingExamples: catalog === null || currentPage?.data === null,
    hasMore: page ? hasMoreExercises(page) : false,
    loadingMore: status === "loading",
    pageError: status === "error",
    loadMore,
    retry: () => setAttempt((value) => value + 1),
  };
}
