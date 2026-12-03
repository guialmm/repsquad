import { formatWeight, KG_PER_LB, toDisplayWeight, toStoredKg } from "@/preferences/units";

test("um valor em lb com até 2 casas volta igual depois de guardado em kg", () => {
  const values = [2.5, 5, 45, 47.5, 135, 0.01, 22.25];
  for (let lb = 0; lb <= 1000; lb += 2.5) values.push(lb);
  for (let cents = 1; cents <= 1000; cents += 7) values.push(cents / 100);

  for (const lb of values) {
    expect(toDisplayWeight(toStoredKg(lb, "lb"), "lb")).toBe(lb);
  }
});

test("um valor em kg com até 3 casas não muda", () => {
  for (const kg of [0, 1.25, 20, 22.5, 100.125, 300.001]) {
    expect(toDisplayWeight(toStoredKg(kg, "kg"), "kg")).toBe(kg);
  }
});

test("converte e arredonda nos dois sentidos", () => {
  expect(toStoredKg(1, "lb")).toBe(0.454);
  expect(toStoredKg(45, "lb")).toBe(20.412);
  expect(toDisplayWeight(20, "lb")).toBe(44.09);
  expect(toDisplayWeight(KG_PER_LB * 2.5, "lb")).toBe(2.5);
});

test("formata em pt-BR com a unidade", () => {
  expect(formatWeight(20.412, "lb")).toBe("45 lb");
  expect(formatWeight(21.319, "lb")).toBe("47 lb");
  expect(formatWeight(21.546, "lb")).toBe("47,5 lb");
  expect(formatWeight(22.5, "kg")).toBe("22,5 kg");
});
