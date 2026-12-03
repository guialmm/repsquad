/** Textos curtos usados em várias telas. */

/** Número com a palavra no singular ou no plural: "1 treino", "2 treinos", "0 treinos". */
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Mensagem de um erro qualquer (`catch`), mesmo quando não é um `Error`. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Relógio em minutos e segundos: 75 → "1:15". */
export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${pad2(seconds % 60)}`;
}

/** Tempo de treino ao vivo: "12:05" até 1 hora; depois "1h 05min". */
export function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  if (hours === 0) return formatClock(seconds);
  return `${hours}h ${pad2(Math.floor((seconds % 3600) / 60))}min`;
}
