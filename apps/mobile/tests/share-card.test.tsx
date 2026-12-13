import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";

import { ShareCardPager } from "@/workouts/share-card";
import type { WorkoutDraft } from "@/workouts/workout-draft";

jest.mock("react-native-view-shot", () => ({ captureRef: jest.fn(async () => "file:///tmp/cartao.png") }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => {}) }));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));

const start = new Date("2026-12-12T10:00:00.000Z");
const draft: WorkoutDraft = {
  client_id: "c1", name: "Treino A", start_time: start.toISOString(), routine_id: null,
  exercises: [{
    exercise_id: 1, load_mode: "total", name: "Supino reto",
    sets: [{ set_type: "normal", weight_kg: "40", reps: 10, completed: true }],
  }],
};
const endTime = start.getTime() + 45 * 60_000;

test("mostra o cartão com nome, números e exercícios", async () => {
  await render(<ShareCardPager draft={draft} endTime={endTime} />);
  expect(screen.getAllByText("Treino A").length).toBeGreaterThan(0);
  expect(screen.getAllByText("45:00").length).toBeGreaterThan(0);
  expect(screen.getAllByText("400 kg").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Supino reto").length).toBeGreaterThan(0);
});

test("compartilha o cartão como imagem pela folha do sistema", async () => {
  await render(<ShareCardPager draft={draft} endTime={endTime} />);
  await fireEvent.press(screen.getByRole("button", { name: "Compartilhar imagem" }));
  await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith("file:///tmp/cartao.png", { mimeType: "image/png" }));
  expect(captureRef).toHaveBeenCalledWith(expect.anything(), { format: "png", quality: 1 });
});

test("escolher uma foto cria um cartão com a foto de fundo; cancelar não muda nada", async () => {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({ canceled: true, assets: null });
  await render(<ShareCardPager draft={draft} endTime={endTime} />);
  await fireEvent.press(screen.getByRole("button", { name: "Usar uma foto" }));
  expect(screen.queryByLabelText("Foto de fundo do cartão")).toBeNull();

  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
    canceled: false, assets: [{ uri: "file:///tmp/foto.jpg", width: 10, height: 10 }],
  });
  await fireEvent.press(screen.getByRole("button", { name: "Usar uma foto" }));
  expect(await screen.findByLabelText("Foto de fundo do cartão")).toBeOnTheScreen();
});

test("avisa quando o aparelho não consegue compartilhar a imagem", async () => {
  jest.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
  await render(<ShareCardPager draft={draft} endTime={endTime} />);
  await fireEvent.press(screen.getByRole("button", { name: "Compartilhar imagem" }));
  expect(await screen.findByText("Não foi possível compartilhar a imagem neste aparelho.")).toBeOnTheScreen();
});

test("avisa quando a galeria não abre", async () => {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValueOnce(new Error("sem permissão"));
  await render(<ShareCardPager draft={draft} endTime={endTime} />);
  await fireEvent.press(screen.getByRole("button", { name: "Usar uma foto" }));
  expect(await screen.findByText("Não foi possível abrir a galeria. Tente de novo ou use um dos fundos prontos.")).toBeOnTheScreen();
});
