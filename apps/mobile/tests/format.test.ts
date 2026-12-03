import { countLabel, errorMessage, formatClock, formatElapsed } from "@/format";

describe("countLabel", () => {
  it.each([
    [0, "0 treinos"],
    [1, "1 treino"],
    [2, "2 treinos"],
  ])("%i → %s", (count, expected) => {
    expect(countLabel(count, "treino", "treinos")).toBe(expected);
  });
});

describe("errorMessage", () => {
  it("usa a mensagem do Error", () => {
    expect(errorMessage(new Error("caiu"))).toBe("caiu");
  });

  it("converte o que não é Error", () => {
    expect(errorMessage("texto")).toBe("texto");
    expect(errorMessage(404)).toBe("404");
  });
});

describe("formatClock", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [75, "1:15"],
    [3600, "60:00"],
  ])("%i s → %s", (seconds, expected) => {
    expect(formatClock(seconds)).toBe(expected);
  });
});

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [59, "0:59"],
    [3599, "59:59"],
    [3600, "1h 00min"],
    [3725, "1h 02min"],
    [36000, "10h 00min"],
  ])("%i s → %s", (seconds, expected) => {
    expect(formatElapsed(seconds)).toBe(expected);
  });
});
