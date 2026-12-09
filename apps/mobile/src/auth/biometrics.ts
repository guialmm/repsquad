import Constants, { ExecutionEnvironment } from "expo-constants";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

function preferenceKey(userId: number) {
  return `repsquad_biometric_unlock_${userId}`;
}

export async function supportsBiometrics(): Promise<boolean> {
  if (Platform.OS !== "android" && Platform.OS !== "ios") return false;
  if (
    Platform.OS === "ios" &&
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient &&
    (await LocalAuthentication.supportedAuthenticationTypesAsync()).includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
    )
  ) return false;

  return await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
}

export async function readBiometricPreference(userId: number): Promise<boolean> {
  if (Platform.OS === "web") return false;
  return (await SecureStore.getItemAsync(preferenceKey(userId))) === "enabled";
}

export async function saveBiometricPreference(userId: number, enabled: boolean): Promise<void> {
  if (Platform.OS === "web") return;
  const key = preferenceKey(userId);
  if (enabled) await SecureStore.setItemAsync(key, "enabled");
  else await SecureStore.deleteItemAsync(key);
}

export async function confirmBiometrics(): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: "Desbloquear o RepSquad",
    cancelLabel: "Cancelar",
    disableDeviceFallback: true,
  });
  return result.success;
}
