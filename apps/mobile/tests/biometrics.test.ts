import {
  readBiometricPreference,
  saveBiometricPreference,
} from "@/auth/biometrics";

test("a preferência é desligada por padrão, separada por conta e apagada ao sair", async () => {
  const owner = 71;
  const other = 72;
  expect(await readBiometricPreference(owner)).toBe(false);

  await saveBiometricPreference(owner, true);
  expect(await readBiometricPreference(owner)).toBe(true);
  expect(await readBiometricPreference(other)).toBe(false);

  await saveBiometricPreference(owner, false);
  expect(await readBiometricPreference(owner)).toBe(false);
});
