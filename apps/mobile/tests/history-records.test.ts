import { isRecordSet } from "@/history/records";

type Record = Parameters<typeof isRecordSet>[2][number];

function record(kind: Record["kind"], valueKg: string, reps: number | null = null, exerciseId = 7): Record {
  return { exercise_id: exerciseId, kind, value_kg: valueKg, reps } as Record;
}

const set = { weightKg: 100, reps: 5, setType: "normal" as const };

describe("isRecordSet", () => {
  it("marca a maior carga", () => {
    expect(isRecordSet(set, 7, [record("max_weight", "100.000")])).toBe(true);
  });

  it("marca a carga por reps só com as mesmas reps", () => {
    expect(isRecordSet(set, 7, [record("weight_for_reps", "100.000", 5)])).toBe(true);
    expect(isRecordSet(set, 7, [record("weight_for_reps", "100.000", 6)])).toBe(false);
  });

  it("marca o 1RM estimado pela fórmula de Epley, com a tolerância do arredondamento", () => {
    expect(isRecordSet(set, 7, [record("estimated_1rm", "116.667")])).toBe(true);
    expect(isRecordSet({ ...set, reps: 1 }, 7, [record("estimated_1rm", "100.000")])).toBe(true);
    expect(isRecordSet(set, 7, [record("estimated_1rm", "116.700")])).toBe(false);
  });

  it("ignora recordes de outro exercício", () => {
    expect(isRecordSet(set, 8, [record("max_weight", "100.000")])).toBe(false);
  });

  it("não conta aquecimento nem série sem carga ou reps", () => {
    const records = [record("max_weight", "100.000")];
    expect(isRecordSet({ ...set, setType: "warmup" }, 7, records)).toBe(false);
    expect(isRecordSet({ ...set, weightKg: null }, 7, records)).toBe(false);
    expect(isRecordSet({ ...set, reps: 0 }, 7, records)).toBe(false);
  });
});
