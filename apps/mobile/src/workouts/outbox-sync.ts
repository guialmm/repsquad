/**
 * Quando a fila de envio tenta mandar os treinos de novo (ADR 0008, issue #13).
 *
 * Além de quando o app abre, a fila é enviada quando o app volta para a tela (saiu para
 * outro app e voltou) e quando a internet volta. Esses avisos vêm de fora (AppState e
 * expo-network) e ficam aqui, separados, para os testes trocarem por avisos de mentira.
 */
import * as Network from "expo-network";
import { AppState } from "react-native";

/** Cada gatilho recebe quem avisar e devolve a função que para de avisar. */
export type SyncTriggers = {
  onForeground(listener: () => void): () => void;
  onReconnect(listener: () => void): () => void;
};

/** Com conexão e sem o sistema dizer que a internet está fora. */
export function isOnline(state: Network.NetworkState): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
}

/** Os avisos de verdade do celular. */
export const deviceTriggers: SyncTriggers = {
  onForeground(listener) {
    let current: string | null | undefined = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && current !== "active") listener();
      current = next;
    });
    return () => subscription.remove();
  },
  onReconnect(listener) {
    // Começa como "não sei": se o primeiro aviso já for "com internet", envia também.
    // Um envio a mais não duplica nada (a fila junta dois envios da mesma conta).
    let online: boolean | null = null;
    const subscription = Network.addNetworkStateListener((state) => {
      const now = isOnline(state);
      if (now && online !== true) listener();
      online = now;
    });
    return () => subscription.remove();
  },
};

/** Liga os gatilhos à função que envia a fila. Devolve a função que desliga tudo. */
export function startOutboxSync(flush: () => void, triggers: SyncTriggers): () => void {
  const stops = [triggers.onForeground(flush), triggers.onReconnect(flush)];
  return () => stops.forEach((stop) => stop());
}
