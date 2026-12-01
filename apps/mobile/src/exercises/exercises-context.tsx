import { createContext, useContext, useState, type ReactNode } from "react";

const ExercisesContext = createContext({
  revision: 0,
  refreshExercises: () => {},
});

export function ExercisesProvider({ children }: { children: ReactNode }) {
  const [revision, setRevision] = useState(0);
  return (
    <ExercisesContext.Provider
      value={{ revision, refreshExercises: () => setRevision((value) => value + 1) }}
    >
      {children}
    </ExercisesContext.Provider>
  );
}

export function useExercises() {
  return useContext(ExercisesContext);
}
