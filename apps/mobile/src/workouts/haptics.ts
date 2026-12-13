import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";

export function playWorkoutHaptic() {
  // O retorno tátil é opcional e o aparelho pode estar sem suporte ou com a vibração desligada.
  void impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
}
