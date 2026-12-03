import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import HistoryScreen from "@/app/(tabs)/history";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

test("o botão do Histórico abre as séries por grupo muscular", async () => {
  await render(<HistoryScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Séries por grupo muscular" }));
  expect(router.push).toHaveBeenCalledWith("/stats");
});
